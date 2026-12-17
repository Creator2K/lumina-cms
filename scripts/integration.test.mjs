// Run after the production build. No existing studio database or live release feed is used.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { nextVersion } from './release-version.mjs';
test('release version follows stable tags and a higher package baseline', () => {
  assert.equal(nextVersion('0.3.0', ['v0.1.0', 'v2.1.0-rc']), '0.3.0');
  assert.equal(nextVersion('0.3.0', ['v0.3.10', 'v0.3.9', 'v0.3.0']), '0.3.11');
});
const dir = mkdtempSync(join(tmpdir(), 'lumina-test-'));
process.env.DATA_DIR = dir;
delete process.env.INITIAL_OWNER_PASSWORD;
delete process.env.UPDATE_TOKEN;
const { app } = await import('../dist/server/server/index.js');
const { initDb, db, setSetting, get, run } = await import('../dist/server/server/db.js');

process.once('exit', () => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});
test('upgrade a v2 database atomically and allow repeated starts', () => {
  const count = get('SELECT COUNT(*) AS n FROM users').n;
  db.exec(`UPDATE schema_meta SET value='2' WHERE key='version';
    DROP INDEX idx_events_start;
    DROP INDEX idx_jobs_status;
    CREATE TABLE idx_jobs_status(x);`);
  assert.throws(initDb);
  assert.equal(get("SELECT value FROM schema_meta WHERE key='version'").value, '2');
  assert.equal(get("SELECT 1 FROM sqlite_master WHERE name='idx_events_start'"), undefined);
  db.exec('DROP TABLE idx_jobs_status');
  initDb();
  initDb();
  assert.equal(get("SELECT value FROM schema_meta WHERE key='version'").value, '3');
  assert.equal(get('SELECT COUNT(*) AS n FROM users').n, count);
});
let cookie = '';
async function call(path, body, status = 200, method = body ? 'POST' : 'GET') {
  const res = await app.request('/api' + path, {
    method,
    headers: { cookie, 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  assert.equal(res.status, status, path + ' ' + JSON.stringify(data).slice(0, 300));
  if (res.headers.has('set-cookie')) cookie = res.headers.get('set-cookie').split(';')[0];
  return data;
}
await test('public branding returns only the configured display name', async () => {
  assert.deepEqual(await call('/auth/brand'), { shortName: 'LUMINA' });
});
const owner = (await call('/auth/login', { username: 'owner', password: 'studio123' })).user;
const ownerCookie = cookie;
const photo = (await call('/users')).find((u) => u.role === 'photographer');
const resource = (await call('/catalog/resources')).find((x) => x.userId === photo.id);
const slot = { title: '外景', startAt: '2030-03-04 10:00:00', endAt: '2030-03-04 12:00:00', resourceIds: [resource.id] };
await test('临客与请假冲突，未建档不会留下客户', async () => {
  await call('/bookings/categories', { name: '培训', color: '#ccaabb', internal: true });
  const event = await call('/bookings', { ...slot, category: '培训' }, 201);
  assert.equal((await call('/bookings/events')).length, 1);
  const before = (await call('/customers')).length;
  await call('/bookings', { ...slot, guest: { name: '临时' } }, 409);
  assert.equal((await call('/customers')).length, before);
  await call('/bookings/events/' + event.id, null, 200, 'DELETE');
  const b = await call('/bookings', { ...slot, guest: { name: '临时' } }, 201);
  assert.equal(b.customer.name, '临时');
  await call('/bookings', { ...slot, category: '请假' }, 409);
});
await test('已有客户可直接充值，不重复开通钱包', async () => {
  const customer = await call('/customers', { name: '充值', phone: '001' }, 201);
  const path = '/customers/' + customer.id + '/wallet';
  const body = { amountCents: 5000, method: 'cash' };
  await call(path, body, 201);
  await call(path, body, 409);
  const card = (await call('/customers/' + customer.id)).cards[0];
  await call('/catalog/member-cards/' + card.id + '/recharge', body);
  assert.equal((await call('/customers/' + customer.id)).cards[0].balanceCents, 10000);
});
await test('开单、会员扣款、原卡退款、分成快照和阶段交接', async () => {
  await call('/users/' + photo.id, { job: '主摄', rate: 10 }, 200, 'PATCH');
  const customer = await call(
    '/customers',
    { name: '测试', phone: '000', source: '社群', initialCents: 30000, method: 'cash' },
    201,
  );
  const customerId = customer.id;
  const card = (await call('/customers/' + customerId)).cards[0];
  const booking = await call(
    '/bookings',
    {
      ...slot,
      startAt: '2030-03-04 12:00:00',
      endAt: '2030-03-04 14:00:00',
      customerId,
      totalCents: 10000,
      depositCents: 2000,
      createOrder: true,
      owners: [photo.id, owner.id, owner.id, owner.id],
    },
    201,
  );
  const order = (await call('/finance/orders?bookingId=' + booking.id))[0];
  assert.equal(order.totalCents, 10000);
  const charge = { method: 'wallet', kind: 'balance', cardId: card.id, amountCents: 10000 };
  const path = '/finance/orders/' + order.id + '/payments';
  const revenue = (await call('/finance/summary')).revenueCents;
  await call(path, charge);
  await call(path, charge, 400);
  assert.equal((await call('/bookings/' + booking.id)).paidCents, 10000);
  await call(path, { ...charge, kind: 'refund', amountCents: 2000 });
  assert.equal((await call('/customers/' + customerId)).cards[0].balanceCents, 22000);
  assert.equal((await call('/customers/statement?customerId=' + customerId)).length, 3);
  assert.equal((await call('/finance/summary')).revenueCents, revenue);
  await call('/job-rate', { job: '主摄', rate: 20 }, 200, 'PATCH');
  const reports = await call('/reports');
  assert.equal(reports.commissions.find((x) => x.name === photo.name).share, 800);
  assert.ok(reports.sources.some((x) => x.name === '社群'));
  const complete = '/work/projects/' + order.id + '/complete';
  await call('/auth/login', { username: 'photo', password: 'studio123' });
  await call('/updates', undefined, 403);
  await call('/finance/orders', undefined, 403);
  assert.ok((await call('/work/notices')).length);
  await call(complete, { stage: 0 });
  await call(complete, { stage: 0 }, 409);
  await call(complete, { stage: 1 }, 403);
  cookie = ownerCookie;
  for (const stage of [1, 2, 3]) await call(complete, { stage });
  assert.equal((await call('/bookings/' + booking.id)).status, 'completed');
});
await test('财务、分页、导出与原子回滚', async () => {
  const customerId = (await call('/customers'))[0].id;
  const order = { customerId, items: [{ name: '测试', unitPriceCents: 10000, qty: 1 }] };
  const before = await call('/finance/summary');
  const count = (await call('/finance/orders?page=1')).total;
  await call('/finance/orders', { ...order, payment: { amountCents: 10001 } }, 400);
  assert.equal((await call('/finance/orders?page=1')).total, count);
  const o = await call('/finance/orders', { ...order, payment: { amountCents: 10000 } }, 201);
  await call('/finance/orders/' + o.id + '/payments', { kind: 'refund', amountCents: 2000 });
  assert.equal((await call('/finance/summary')).revenueCents - before.revenueCents, 8000);
  for (let i = 0; i < 101; i++) await call('/finance/orders', order, 201);
  assert.equal((await call('/finance/summary')).pendingAmount - before.pendingAmount, 1012000);
  const last = await call('/finance/orders?page=9999&size=10');
  assert.equal(last.page, Math.ceil(last.total / 10));
  assert.equal((await call('/reports?from=2026-01-01&to=2026-03-31')).revenueTrend.length, 90);
});
await test('权限更改对既有会话生效', async () => {
  await call('/auth/login', { username: 'front', password: 'studio123' });
  const front = cookie;
  cookie = ownerCookie;
  await call(
    '/permissions',
    { roles: { receptionist: { clients: true, finance: false } }, widgets: { 前台: ['today'] } },
    200,
    'PATCH',
  );
  cookie = front;
  await call('/finance/summary', null, 403);
  assert.deepEqual((await call('/auth/me')).user.widgets, ['today']);
  cookie = ownerCookie;
});
await test('正式版过滤、历史分页、离线缓存、更新快照与重复提交', async (t) => {
  const fake = Array.from({ length: 112 }, (_, i) => ({
    tag_name: 'v1.0.' + i,
    body: '版本' + i,
    published_at: '2026-01-01',
    prerelease: i === 111,
    draft: i === 110,
  }));
  t.mock.method(globalThis, 'fetch', async (url) => {
    const n = Number(new URL(url).searchParams.get('page'));
    return Response.json(fake.slice((n - 1) * 100, n * 100));
  });
  await call('/updates/check', {});
  const d = await call('/updates?page=2&size=5');
  assert.equal(d.latest, '1.0.109');
  assert.equal(d.history[0].version, '1.0.103');
  assert.equal(d.total, 112);
  await call('/updates/install', { version: d.latest }, 409);
  setSetting('updateWorker', { heartbeat: Date.now(), previous: '0.1.0' });
  await call('/updates/install', { version: d.latest }, 403);
  await call('/users/' + owner.id, { password: 'local-test-pass' }, 200, 'PATCH');
  await call('/auth/login', { username: 'owner', password: 'local-test-pass' });
  await call('/updates/install', { version: d.latest }, 202);
  assert.ok(readdirSync(join(dir, 'backups')).length);
  await call('/updates/install', { version: d.latest }, 409);
  run("UPDATE update_jobs SET status='success'");
  await call('/updates/rollback', { version: '0.1.0' }, 202);
  globalThis.fetch.mock.mockImplementation(async () => new Response(null, { status: 503 }));
  await call('/updates/check', {}, 502);
  assert.equal((await call('/updates')).available, false);
  assert.equal((await call('/updates')).latest, d.latest);
  assert.equal(get('PRAGMA integrity_check').integrity_check, 'ok');
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
});
