import type { Context, MiddlewareHandler, Next } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { addDays } from 'date-fns';
import { defaults, jobName, defaultWidgets } from '../shared/options.js';
import type { Access } from '../shared/types.js';
import { getSetting, all, get, id, now, run } from './db.js';
import type { Role, User } from '../shared/types.js';

export const SESSION_COOKIE = 'lumina_session';
const SESSION_DAYS = 7;

export type SessionUser = User;

export type AppEnv = {
  Variables: {
    user: SessionUser;
  };
};

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(':');
  if (!salt || !hash) return false;
  const candidate = scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, 'hex');
  return expected.length === candidate.length && timingSafeEqual(candidate, expected);
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function createSession(userId: string): string {
  const token = randomBytes(32).toString('hex');
  const expires = addDays(new Date(), SESSION_DAYS);
  run(
    'INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)',
    id(),
    userId,
    hashToken(token),
    expires.toISOString(),
    now(),
  );
  return token;
}

export function setSessionCookie(c: Context, token: string) {
  setCookie(c, SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'Lax',
    secure: process.env.NODE_ENV === 'production' && process.env.COOKIE_SECURE !== 'false',
    path: '/',
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  });
}

export function clearSessionCookie(c: Context) {
  deleteCookie(c, SESSION_COOKIE, { path: '/' });
}

function rowToUser(row: any): SessionUser {
  const job = row.job || jobName(row.role);
  const config = getSetting<any>('permissions', {});
  const access = { ...defaults(row.role), ...(row.role === 'owner' ? {} : config.roles?.[row.role]) };
  if (!access.clients) access.editClients = access.cards = false;
  return {
    id: row.id,
    username: row.username,
    job,
    access,
    widgets: config.widgets?.[job] || defaultWidgets(row.role),
    name: row.name,
    role: row.role as Role,
    phone: row.phone,
    avatarColor: row.avatar_color,
    active: row.active === 1,
  };
}

export function findUserByUsername(username: string): (SessionUser & { passwordHash: string }) | null {
  const row = get<any>('SELECT * FROM users WHERE username = ? AND active = 1', username);
  if (!row) return null;
  return { ...rowToUser(row), passwordHash: row.password_hash };
}

export function findUserById(userId: string): SessionUser | null {
  const row = get<any>('SELECT * FROM users WHERE id = ? AND active = 1', userId);
  return row ? rowToUser(row) : null;
}

export function getCurrentUser(c: Context<AppEnv>): SessionUser {
  return c.get('user');
}

export const requireAuth: MiddlewareHandler<AppEnv> = async (c, next) => {
  const token = getCookie(c, SESSION_COOKIE);
  if (!token) {
    return c.json({ error: '请先登录' }, 401);
  }
  const row = get<any>(
    `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > ? AND u.active = 1`,
    hashToken(token),
    new Date().toISOString(),
  );
  if (!row) {
    clearSessionCookie(c);
    return c.json({ error: '登录已过期，请重新登录' }, 401);
  }
  c.set('user', rowToUser(row));
  await next();
};

export function requireRoles(...roles: Role[]): MiddlewareHandler<AppEnv> {
  return async (c: Context<AppEnv>, next: Next) => {
    const user = c.get('user');
    if (!user) return c.json({ error: '请先登录' }, 401);
    if (!roles.includes(user.role)) {
      return c.json({ error: '没有权限执行此操作' }, 403);
    }
    await next();
  };
}

export function allow(key: keyof Access): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    if (!c.get('user').access?.[key]) return c.json({ error: '当前账号无此权限' }, 403);
    await next();
  };
}

export function listActiveUsers(): SessionUser[] {
  return all<any>(
    "SELECT * FROM users WHERE active = 1 ORDER BY CASE role WHEN 'owner' THEN 0 WHEN 'receptionist' THEN 1 ELSE 2 END, created_at",
  ).map(rowToUser);
}
