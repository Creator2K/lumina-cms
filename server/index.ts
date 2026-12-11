import { Hono } from 'hono';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { initDb } from './db.js';
import { seed } from './seed.js';
import { requireAuth, type AppEnv } from './auth.js';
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
seed();

const app = new Hono();

app.use('*', async (c, next) => {
  await next();
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('X-Frame-Options', 'SAMEORIGIN');
  c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  c.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
});

app.get('/api/health', (c) => c.json({ ok: true, version: '0.1.0' }));
app.route('/api/auth', authRoute);

const api = new Hono<AppEnv>();
api.use('*', requireAuth);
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
  app.use('/*', serveStatic({ root: './dist/web' }));
  app.get('*', serveStatic({ path: './dist/web/index.html' }));
}

app.onError((error, c) => {
  console.error(error);
  return c.json({ error: '服务器开小差了，请稍后重试' }, 500);
});

const port = Number(process.env.PORT || 8787);
serve({ fetch: app.fetch, port }, (info) => {
  console.log(`LUMINA CMS API listening on http://localhost:${info.port}`);
});
