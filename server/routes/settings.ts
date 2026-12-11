import { Hono } from 'hono';
import { mkdirSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { all, db, DATA_DIR, get, getSetting, id, now, run, setSetting } from '../db.js';
import { hashPassword, requireRoles, type AppEnv } from '../auth.js';
import type { User } from '../../shared/types.js';

export const settingsRoute = new Hono<AppEnv>();

function mapUser(row: any): User {
  return {
    id: row.id,
    username: row.username,
    name: row.name,
    role: row.role,
    phone: row.phone,
    avatarColor: row.avatar_color,
    active: row.active === 1,
    createdAt: row.created_at,
  };
}

settingsRoute.get('/users', (c) => {
  return c.json(all<any>('SELECT * FROM users WHERE active = 1 ORDER BY created_at ASC').map(mapUser));
});

settingsRoute.post('/users', requireRoles('owner'), async (c) => {
  const body = await c.req.json().catch(() => null);
  if (!body?.name || !body?.username || !body?.password) {
    return c.json({ error: '姓名、账号和密码不能为空' }, 400);
  }
  if (get('SELECT id FROM users WHERE username = ?', body.username)) {
    return c.json({ error: '账号已存在' }, 400);
  }
  const uid = id();
  const stamp = now();
  run(
    `INSERT INTO users (id, username, password_hash, name, role, phone, avatar_color, active, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
    uid,
    String(body.username).trim(),
    hashPassword(String(body.password)),
    String(body.name).trim(),
    body.role || 'receptionist',
    body.phone || null,
    body.avatarColor || '#B2603C',
    stamp,
    stamp,
  );
  return c.json(mapUser(get<any>('SELECT * FROM users WHERE id = ?', uid)), 201);
});

settingsRoute.patch('/users/:id', requireRoles('owner'), async (c) => {
  const userId = c.req.param('id');
  if (!get('SELECT id FROM users WHERE id = ?', userId)) return c.json({ error: '员工不存在' }, 404);
  const body = await c.req.json().catch(() => null);
  if (!body) return c.json({ error: '请求内容无效' }, 400);
  const fields: string[] = [];
  const params: any[] = [];
  const set = (column: string, value: any) => {
    fields.push(`${column} = ?`);
    params.push(value);
  };
  if (body.name !== undefined) set('name', String(body.name).trim());
  if (body.role !== undefined) set('role', body.role);
  if (body.phone !== undefined) set('phone', body.phone || null);
  if (body.avatarColor !== undefined) set('avatar_color', body.avatarColor);
  if (body.active !== undefined) set('active', body.active ? 1 : 0);
  if (body.password) set('password_hash', hashPassword(String(body.password)));
  set('updated_at', now());
  params.push(userId);
  run(`UPDATE users SET ${fields.join(', ')} WHERE id = ?`, ...params);
  return c.json(mapUser(get<any>('SELECT * FROM users WHERE id = ?', userId)));
});

settingsRoute.get('/settings', (c) => {
  return c.json({
    studio: getSetting('studio', {}),
    backup: getSetting('backup', {}),
  });
});

settingsRoute.patch('/settings/studio', requireRoles('owner'), async (c) => {
  const body = await c.req.json().catch(() => null);
  if (!body) return c.json({ error: '请求内容无效' }, 400);
  setSetting('studio', body);
  return c.json({ ok: true, studio: body });
});

settingsRoute.get('/settings/backups', requireRoles('owner'), (c) => {
  const dir = path.join(DATA_DIR, 'backups');
  mkdirSync(dir, { recursive: true });
  const files = readdirSync(dir)
    .filter((name) => name.endsWith('.db'))
    .map((name) => {
      const full = path.join(dir, name);
      const stat = statSync(full);
      return { name, size: stat.size, createdAt: stat.mtime.toISOString() };
    })
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  return c.json({ backup: getSetting('backup', {}), files });
});

settingsRoute.post('/settings/backup', requireRoles('owner'), (c) => {
  const dir = path.join(DATA_DIR, 'backups');
  mkdirSync(dir, { recursive: true });
  const name = `lumina-${now().replace(/[-: ]/g, '').slice(0, 14)}.db`;
  const target = path.join(dir, name);
  db.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`);
  const stat = statSync(target);
  const backup = { ...getSetting<any>('backup', {}), enabled: true, lastBackupAt: now(), target: '本地快照 · data/backups' };
  setSetting('backup', backup);
  return c.json({ ok: true, file: { name, size: stat.size, createdAt: stat.mtime.toISOString() }, backup });
});

settingsRoute.get('/settings/export', requireRoles('owner'), (c) => {
  const tables = ['customers', 'card_types', 'member_cards', 'packages', 'resources', 'bookings', 'booking_resources', 'orders', 'order_items', 'payments', 'ledger_entries', 'tasks', 'followups', 'users'];
  const payload: Record<string, unknown> = { exportedAt: now(), version: 1 };
  for (const table of tables) {
    payload[table] =
      table === 'users'
        ? all<any>('SELECT id, username, name, role, phone, avatar_color, active, created_at FROM users')
        : all<any>(`SELECT * FROM ${table}`);
  }
  return c.json(payload);
});
