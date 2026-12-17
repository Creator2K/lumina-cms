import { Hono } from 'hono';
import { getCookie } from 'hono/cookie';
import {
  clearSessionCookie,
  createSession,
  findUserById,
  findUserByUsername,
  hashToken,
  setSessionCookie,
  SESSION_COOKIE,
  verifyPassword,
  type AppEnv,
} from '../auth.js';
import { get, getSetting, run } from '../db.js';

export const authRoute = new Hono<AppEnv>();

const attempts = new Map<string, { count: number; resetAt: number }>();

authRoute.get('/brand', (c) => {
  const studio = getSetting('studio', { shortName: '' });
  const shortName = typeof studio?.shortName === 'string' ? studio.shortName.trim().slice(0, 30) : '';
  return c.json({ shortName: shortName || 'LUMINA' });
});

authRoute.post('/login', async (c) => {
  const body = await c.req.json().catch(() => null);
  if (!body?.username || !body?.password) return c.json({ error: '请输入账号和密码' }, 400);
  const key = `${c.req.header('x-forwarded-for') || 'local'}:${body.username}`;
  const record = attempts.get(key);
  if (record && record.resetAt > Date.now() && record.count >= 8) {
    return c.json({ error: '尝试次数过多，请稍后再试' }, 429);
  }
  const user = findUserByUsername(String(body.username).trim());
  if (!user || !verifyPassword(String(body.password), user.passwordHash)) {
    const next = record && record.resetAt > Date.now() ? { ...record, count: record.count + 1 } : { count: 1, resetAt: Date.now() + 5 * 60 * 1000 };
    attempts.set(key, next);
    return c.json({ error: '账号或密码不正确' }, 401);
  }
  attempts.delete(key);
  const token = createSession(user.id);
  setSessionCookie(c, token);
  const { passwordHash, ...safeUser } = user;
  return c.json({ user: safeUser });
});

authRoute.post('/logout', (c) => {
  const token = getCookie(c, SESSION_COOKIE);
  if (token) {
    run('DELETE FROM sessions WHERE token_hash = ?', hashToken(token));
  }
  clearSessionCookie(c);
  return c.json({ ok: true });
});

authRoute.get('/me', (c) => {
  const token = getCookie(c, SESSION_COOKIE);
  if (!token) return c.json({ error: '未登录' }, 401);
  const row = get<any>(
    `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > ? AND u.active = 1`,
    hashToken(token),
    new Date().toISOString(),
  );
  if (!row) return c.json({ error: '登录已过期' }, 401);
  const user = findUserById(row.id);
  if (!user) return c.json({ error: '账号不可用' }, 401);
  run('UPDATE sessions SET expires_at = ? WHERE token_hash = ?', new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(), hashToken(token));
  return c.json({ user });
});
