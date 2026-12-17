import { HTTPException } from 'hono/http-exception';
import { Hono } from 'hono';
import { compress } from 'hono/compress';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { pathToFileURL } from 'node:url';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { syncStaff, workRoute } from './work.js';
import { updateRoute, version } from './routes/updates.js';
import { get, id, now, run, initDb } from './db.js';
import { seed } from './seed.js';
import { hashPassword, requireAuth, type AppEnv } from './auth.js';
import { authRoute } from './routes/auth.js';
import { customersRoute } from './routes/customers.js';
import { catalogRoute } from './routes/catalog.js';
import { bookingsRoute } from './routes/bookings.js';
import { financeRoute } from './routes/finance.js';
import { tasksRoute } from './routes/tasks.js';
import { dashboardRoute } from './routes/dashboard.js';
import { reportsRoute } from './routes/reports.js';
import { settingsRoute } from './routes/settings.js';

initDb();
// For a new live studio the operator can bootstrap just the owner, without demo records.
if (process.env.INITIAL_OWNER_PASSWORD && !get('SELECT 1 FROM users LIMIT 1')) {
  const stamp = now();
  run(
    "INSERT INTO users(id,username,name,role,password_hash,created_at,updated_at) VALUES(?,'owner','主理人','owner',?,?,?)",
    id(),
    hashPassword(process.env.INITIAL_OWNER_PASSWORD),
    stamp,
    stamp,
  );
} else if (!get('SELECT 1 FROM users LIMIT 1')) seed();
syncStaff();

export const app = new Hono();

app.use('*', async (c, next) => {
  await next();
  if (c.req.path.startsWith('/api/')) c.header('Cache-Control', 'private, no-store');
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('X-Frame-Options', 'SAMEORIGIN');
  c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  c.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
});

app.get('/api/health', (c) => c.json({ ok: true, version }));
app.route('/api/auth', authRoute);

const api = new Hono<AppEnv>();
api.use('*', requireAuth);
// Limit streaming compression to business lists and reports. Small polling responses stay lightweight.
const compressJson = compress({ contentTypeFilter: /^application\/json/ });
for (const route of ['/dashboard', '/customers', '/bookings', '/finance', '/reports', '/tasks', '/catalog']) {
  api.get(route + '/*', compressJson);
}
api.route('/updates', updateRoute);
api.route('/work', workRoute);
api.route('/customers', customersRoute);
api.route('/catalog', catalogRoute);
api.route('/bookings', bookingsRoute);
api.route('/finance', financeRoute);
api.route('/tasks', tasksRoute);
api.route('/dashboard', dashboardRoute);
api.route('/reports', reportsRoute);
api.route('/', settingsRoute);
app.route('/api', api);

const dist = path.resolve(process.cwd(), 'dist/web');
if (existsSync(dist)) {
  app.use('/*', async (c, next) => {
    await next();
    if (!c.res.ok) return;
    if (c.req.path.startsWith('/assets/')) {
      c.header('Cache-Control', 'public, max-age=31536000, immutable');
      c.header('Vary', 'Accept-Encoding');
    } else if (c.req.path === '/sw.js' || c.res.headers.get('Content-Type')?.startsWith('text/html')) {
      c.header('Cache-Control', 'no-cache');
    }
  });
  app.use('/*', serveStatic({ root: './dist/web', precompressed: true }));
  app.get('/assets/*', (c) => c.notFound());
  app.get('*', serveStatic({ path: './dist/web/index.html' }));
}

app.onError((error, c) => {
  if (error instanceof HTTPException) return c.json({ error: error.message }, error.status);
  console.error(error);
  return c.json({ error: '服务器开小差了，请稍后重试' }, 500);
});

const port = Number(process.env.PORT || 8787);
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url)
  serve({ fetch: app.fetch, port }, (info) => {
    console.log(`LUMINA CMS API listening on http://localhost:${info.port}`);
  });
