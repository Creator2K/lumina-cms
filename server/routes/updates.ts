import { Hono } from 'hono';
import { readFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { requireRoles, verifyPassword, type AppEnv } from '../auth.js';
import { audit, db, DATA_DIR, get, getSetting, id, run, setSetting } from '../db.js';
import { check } from '../work.js';
import type { Release } from '../../shared/types.js';

export const version: string = JSON.parse(readFileSync('package.json', 'utf8')).version;
const repo = process.env.UPDATE_REPO || 'Creator2K/lumina-cms';
const url = 'https://github.com/' + repo + '/releases';
const stable = /^v?(\d{1,7}\.\d{1,7}\.\d{1,7})$/;
const local: Release[] = [
  {
    version: '0.3.0',
    date: '',
    notes: '重新设计工作台和登录页，优化不同设备上的排期、客户和收款操作。\n自动发布版本镜像，一键安装并迁移数据库。',
  },
  {
    version: '0.2.0',
    date: '',
    notes:
      '新增按月排期、外派和请假，支持临时客户与自定义拍摄类型。\n预约与订单关联，支持分阶段交付、提醒和项目分成。\n支持会员储值支付、流水导出、工种总览配置和在线更新。',
  },
  {
    version: '0.1.0',
    date: '2026-12-11',
    notes: '首次提供工作室总览、客户、档期、套餐、收款、任务与经营报表。支持 Docker 部署。',
  },
];
export function compare(a: string, b: string) {
  const x = a.split('.').map(Number),
    y = b.split('.').map(Number);
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
}
export async function releases() {
  const result: Release[] = [];
  const signal = AbortSignal.timeout(15000);
  for (let page = 1; ; page++) {
    const res = await fetch(`https://api.github.com/repos/${repo}/releases?per_page=100&page=${page}`, {
      signal,
      headers: {
        Accept: 'application/vnd.github+json',
        ...(process.env.UPDATE_TOKEN ? { Authorization: 'Bearer ' + process.env.UPDATE_TOKEN } : {}),
      },
    });
    if (!res.ok) throw new Error('发布源返回 HTTP ' + res.status);
    const rows = (await res.json()) as any[];
    for (const row of rows) {
      const v = stable.exec(row.tag_name)?.[1];
      if (v && !row.draft && !row.prerelease)
        result.push({
          version: v,
          date: row.published_at,
          notes: String(row.body || row.name || '无发布说明').slice(0, 24000),
          url: url + '/tag/' + encodeURIComponent(row.tag_name),
        });
    }
    if (rows.length < 100) break;
  }
  return result.sort((a, b) => compare(b.version, a.version));
}
type Feed = { checkedAt: string; error: string; list: Release[] };
function feed() {
  return getSetting<Feed>('releaseFeed', { checkedAt: '', error: '', list: [] });
}
function status() {
  const worker = getSetting('updateWorker', { heartbeat: 0, previous: '' });
  const job = get('SELECT * FROM update_jobs ORDER BY id DESC LIMIT 1');
  const enabled = Date.now() - worker.heartbeat < 30000;
  return { enabled, previous: worker.previous, state: job?.status || 'idle', message: job?.message || '' };
}
export const updateRoute = new Hono<AppEnv>();
updateRoute.use('*', requireRoles('owner'));
updateRoute.get('/', (c) => {
  const { list, checkedAt, error } = feed();
  const latest = list[0]?.version || '';
  const rows = [...new Map([...local, ...list].map((r) => [r.version, r])).values()].sort((a, b) =>
    compare(b.version, a.version),
  );
  const featured = rows.shift()!;
  const size = [5, 10, 20, 50].includes(Number(c.req.query('size'))) ? Number(c.req.query('size')) : 5;
  const page = Math.min(Math.max(1, Math.floor(Number(c.req.query('page')) || 1)), Math.ceil(rows.length / size) || 1);
  return c.json({
    current: version,
    builtAt: process.env.BUILD_DATE || '',
    revision: process.env.BUILD_SHA?.slice(0, 8) || '',
    url,
    latest,
    checkedAt,
    error,
    available: !!latest && !error && compare(latest, version) > 0,
    ...status(),
    featured,
    history: rows.slice((page - 1) * size, page * size),
    total: rows.length,
    size,
    page,
  });
});
let checking: Promise<Release[]> | undefined;
updateRoute.post('/check', async (c) => {
  const last = feed();
  try {
    checking ??= releases().finally(() => {
      checking = undefined;
    });
    const list = await checking;

    setSetting('releaseFeed', { list, checkedAt: new Date().toISOString(), error: '' });
  } catch (e) {
    const error = e instanceof Error && e.message.startsWith('发布源') ? e.message : '暂时无法连接发布源';
    setSetting('releaseFeed', { ...last, checkedAt: new Date().toISOString(), error });
    return c.json({ error }, 502);
  }
  return c.json({ ok: true });
});
updateRoute.post('/:action', async (c) => {
  const body = await c.req.json().catch(() => null);
  const action = c.req.param('action'),
    user = c.get('user');
  check(action === 'install' || action === 'rollback', '操作无效');
  const { enabled, previous, state } = status();
  check(enabled, '更新服务未连接', 409);
  check(!['queued', 'running'].includes(state), '已有任务正在执行', 409);
  check(
    !verifyPassword('studio123', get('SELECT password_hash FROM users WHERE id=?', user.id).password_hash),
    '请先在设置中更换演示密码',
    403,
  );
  const { list, error, checkedAt } = feed();
  const target = action === 'install' ? list[0]?.version : previous;
  check(target && target === body?.version && stable.test(target) && target !== version, '目标版本已变化，请刷新', 409);
  if (action === 'install')
    check(!error && compare(target, version) > 0 && Date.now() - Date.parse(checkedAt) < 3600000, '请重新检查更新', 409);
  const directory = path.join(DATA_DIR, 'backups');
  mkdirSync(directory, { recursive: true });
  const file = 'before-' + action + '-' + id() + '.db';
  db.prepare('VACUUM INTO ?').run(path.join(directory, file));
  run(
    "INSERT INTO update_jobs(action,source,target,status,message,created) VALUES(?,?,?,'queued','快照已保存，等待切换版本',?)",
    action,
    version,
    target,
    Date.now(),
  );
  audit(user.id, action, 'version', target, { file });
  return c.json({ ok: true }, 202);
});
