import { check, syncStaff } from '../work.js';
import { rights, modules, jobName } from '../../shared/options.js';
import { audit, transaction } from '../db.js';
import { Hono } from 'hono';
import { lstatSync, mkdirSync, readdirSync, statSync, unlinkSync } from 'node:fs';
import path from 'node:path';
import { all, db, DATA_DIR, get, getSetting, id, now, run, setSetting } from '../db.js';
import { hashPassword, requireRoles, type AppEnv } from '../auth.js';
import type { User } from '../../shared/types.js';

export const settingsRoute = new Hono<AppEnv>();

function mapUser(row: any): User {
  return {
    id: row.id,
    username: row.username,
    job: row.job || jobName(row.role),
    rate: row.rate / 100,
    name: row.name,
    role: row.role,
    phone: row.phone,
    avatarColor: row.avatar_color,
    active: row.active === 1,
    createdAt: row.created_at,
  };
}

settingsRoute.get('/users', (c) => {
  const owner = c.get('user').role === 'owner';
  return c.json(
    all('SELECT * FROM users WHERE active=1 OR ?=1 ORDER BY created_at ASC', Number(owner)).map((row) => {
      const u = mapUser(row);
      return owner ? u : { ...u, rate: undefined, phone: undefined, username: undefined };
    }),
  );
});

function rate(value: unknown) {
  const n = Number(value);
  check(Number.isFinite(n) && n >= 0 && n <= 100, '分成比例应为 0 到 100');
  return Math.round(n * 100);
}
settingsRoute.get('/permissions', requireRoles('owner'), (c) =>
  c.json(getSetting('permissions', { roles: {}, widgets: {} })),
);
settingsRoute.patch('/permissions', requireRoles('owner'), async (c) => {
  const b = await c.req.json().catch(() => null);
  check(b?.roles && b.widgets, '请检查权限设置');
  const roles = Object.fromEntries(
    ['receptionist', 'photographer'].map((r) => [
      r,
      Object.fromEntries(Object.keys(rights).map((k) => [k, b.roles[r]?.[k] === true])),
    ]),
  );
  const widgets = Object.fromEntries(
    Object.entries(b.widgets).map(([job, keys]) => [
      job,
      Array.isArray(keys) ? keys.filter((k) => Object.hasOwn(modules, k)) : [],
    ]),
  );
  setSetting('permissions', { roles, widgets });
  audit(c.get('user').id, 'permissions', 'settings');
  return c.json({ ok: true });
});
settingsRoute.patch('/job-rate', requireRoles('owner'), async (c) => {
  const body = await c.req.json().catch(() => null);
  check(typeof body?.job === 'string' && body.job.trim(), '请选择工种');
  const value = rate(body.rate);
  const employees = all('SELECT id,job,role FROM users WHERE active=1').filter(
    (u) => (u.job || jobName(u.role)) === body.job,
  );
  check(employees.length, '找不到该工种的员工');
  transaction(() => {
    for (const employee of employees) run('UPDATE users SET rate=?,updated_at=? WHERE id=?', value, now(), employee.id);
    audit(c.get('user').id, 'job-rate', 'users', body.job, { rate: value, count: employees.length });
  });
  return c.json({ count: employees.length });
});
settingsRoute.post('/users', requireRoles('owner'), async (c) => {
  const body = await c.req.json().catch(() => null);
  if (!body?.name || !body?.username || !body?.password) {
    return c.json({ error: '姓名、账号和密码不能为空' }, 400);
  }
  if (get('SELECT id FROM users WHERE username = ?', body.username)) {
    return c.json({ error: '账号已存在' }, 400);
  }
  check(['owner', 'receptionist', 'photographer'].includes(body.role || 'receptionist'), '角色无效');
  const basis = rate(body.rate || 0);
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
  run('UPDATE users SET job=?,rate=? WHERE id=?', String(body.job || '').trim(), basis, uid);
  syncStaff();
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
  if (body.role !== undefined) check(['owner', 'receptionist', 'photographer'].includes(body.role), '角色无效');
  if (userId === c.get('user').id)
    check(body.active !== false && (!body.role || body.role === 'owner'), '不能停用本人或移除自己的管理权限');
  if (body.job !== undefined) set('job', String(body.job).trim());
  if (body.rate !== undefined) set('rate', rate(body.rate));
  if (body.role !== undefined) set('role', body.role);
  if (body.phone !== undefined) set('phone', body.phone || null);
  if (body.avatarColor !== undefined) set('avatar_color', body.avatarColor);
  if (body.active !== undefined) set('active', body.active ? 1 : 0);
  if (body.password) set('password_hash', hashPassword(String(body.password)));
  set('updated_at', now());
  params.push(userId);
  run(`UPDATE users SET ${fields.join(', ')} WHERE id = ?`, ...params);
  const updated = get('SELECT * FROM users WHERE id=?', userId);
  syncStaff();
  run('UPDATE resources SET name=?,active=? WHERE user_id=?', updated.name, updated.active, userId);
  if (body.password || !updated.active) run('DELETE FROM sessions WHERE user_id=?', userId);
  return c.json(mapUser(updated));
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

const backupDir = path.join(DATA_DIR, 'backups');
// Only snapshots created by the app, backup script or version switch can be removed.
const managedBackup = /^(?:lumina-(?:\d{13}|\d{8}-\d{6})|before-(?:install|rollback)-[a-f0-9-]{36})\.db$/;

function listBackups() {
  mkdirSync(backupDir, { recursive: true });
  return readdirSync(backupDir)
    .filter((name) => name.endsWith('.db'))
    .flatMap((name) => {
      const stat = lstatSync(path.join(backupDir, name), { throwIfNoEntry: false });
      if (!stat?.isFile()) return [];
      return [{ name, size: stat.size, createdAt: stat.mtime.toISOString(), deletable: managedBackup.test(name) }];
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

settingsRoute.get('/settings/backups', requireRoles('owner'), (c) =>
  c.json({ backup: getSetting('backup', {}), files: listBackups() }),
);

settingsRoute.delete('/settings/backups/:name', requireRoles('owner'), (c) => {
  const name = c.req.param('name');
  check(managedBackup.test(name), '无效的备份文件名');
  if (name.startsWith('before-')) {
    check(
      !get("SELECT 1 FROM update_jobs WHERE status IN ('queued','running')"),
      '版本切换中，暂时无法删除更新快照',
      409,
    );
  }
  const files = listBackups();
  const file = files.find((item) => item.name === name);
  if (!file) return c.json({ error: '备份已不存在，请刷新列表' }, 404);
  try {
    unlinkSync(path.join(backupDir, name));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return c.json({ error: '备份已不存在，请刷新列表' }, 404);
    throw error;
  }
  const latest = files.find((item) => item !== file);
  setSetting('backup', { ...getSetting('backup', {}), enabled: !!latest, lastBackupAt: latest?.createdAt });
  audit(c.get('user').id, 'delete', 'backup', name, { size: file.size });
  return c.json({ ok: true });
});

settingsRoute.post('/settings/backup', requireRoles('owner'), (c) => {
  mkdirSync(backupDir, { recursive: true });
  const name = 'lumina-' + Date.now() + '.db';
  const target = path.join(backupDir, name);
  db.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`);
  const stat = statSync(target);
  const backup = {
    ...getSetting<any>('backup', {}),
    enabled: true,
    lastBackupAt: now(),
    target: '本地快照 · data/backups',
  };
  setSetting('backup', backup);
  return c.json({ ok: true, file: { name, size: stat.size, createdAt: stat.mtime.toISOString() }, backup });
});

settingsRoute.get('/settings/export', requireRoles('owner'), (c) => {
  const tables = [
    'customers',
    'card_types',
    'member_cards',
    'packages',
    'resources',
    'bookings',
    'booking_resources',
    'orders',
    'order_items',
    'payments',
    'ledger_entries',
    'tasks',
    'followups',
    'events',
    'event_resources',
    'schedule_categories',
    'cash_sessions',
    'projects',
    'participants',
    'users',
  ];
  const payload: Record<string, unknown> = {
    exportedAt: now(),
    version: 2,
    studio: getSetting('studio', {}),
    permissions: getSetting('permissions', {}),
  };
  for (const table of tables) {
    payload[table] =
      table === 'users'
        ? all<any>('SELECT id, username, name, role, phone, avatar_color, active, job, rate, created_at FROM users')
        : all<any>(`SELECT * FROM ${table}`);
  }
  return c.json(payload);
});
