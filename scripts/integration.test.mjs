// Run after the production build. No existing studio database or live release feed is used.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { brotliDecompressSync, gunzipSync } from 'node:zlib';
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
await test('压缩的首屏资源与最终构建文件一致，入口不长期缓存', async () => {
  const html = await app.request('/');
  assert.equal(html.headers.get('cache-control'), 'no-cache');
  const entry = (await html.text()).match(/src="(\/assets\/index-[^"]+\.js)"/)[1];
  const plain = await (await app.request(entry)).arrayBuffer();
  for (const [encoding, decode] of [
    ['br', brotliDecompressSync],
    ['gzip', gunzipSync],
  ]) {
    const asset = await app.request(entry, { headers: { 'accept-encoding': encoding } });
    assert.equal(asset.headers.get('content-encoding'), encoding);
    assert.match(asset.headers.get('cache-control'), /immutable/);
    assert.deepEqual(decode(Buffer.from(await asset.arrayBuffer())), Buffer.from(plain));
  }
  assert.equal((await app.request('/assets/missing.js')).status, 404);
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
const slot = {
  title: '外景',
  startAt: '2030-03-04 10:00:00',
  endAt: '2030-03-04 12:00:00',
  resourceIds: [resource.id],
};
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
  await call('/bookings/order-options', undefined, 403);
  const personal = await call('/dashboard');
  assert.equal(personal.month.revenueCents, 0);
  assert.deepEqual(personal.revenueTrend, []);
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
await test('客户分页、筛选汇总和精简选择列表保持一致', async () => {
  const all = await call('/customers');
  assert.ok(all.length > 10);
  const page = await call('/customers?page=1&size=10');
  assert.equal(page.total, all.length);
  assert.deepEqual(page.customers, all.slice(0, 10));
  assert.equal(page.vipCount, all.filter((c) => c.level === 'vip').length);
  assert.equal(
    page.totalSpent,
    all.reduce((sum, c) => sum + c.stats.totalSpentCents, 0),
  );
  const last = await call('/customers?page=999&size=10');
  assert.deepEqual(last.customers, all.slice((last.page - 1) * 10));
  const match = await call('/customers?page=1&level=normal&search=000');
  assert.deepEqual(match.customers, await call('/customers?level=normal&search=000'));
  const options = await call('/customers/options');
  assert.deepEqual(
    options,
    all.map(({ id, name, phone }) => ({ id, name, phone })),
  );
  assert.ok((await call('/customers/sources')).includes('社群'));
  const gz = await app.request('/api/customers?page=1', { headers: { cookie, 'accept-encoding': 'gzip' } });
  assert.equal(gz.headers.get('content-encoding'), 'gzip');
  assert.match(gz.headers.get('cache-control'), /no-store/);
  assert.equal(JSON.parse(gunzipSync(Buffer.from(await gz.arrayBuffer()))).total, all.length);
});
await test('批量读取的资源、订单明细、分日收款与原始记录一致', async () => {
  const bookings = await call('/bookings');
  for (const b of bookings) {
    const ids = db
      .prepare('SELECT resource_id FROM booking_resources WHERE booking_id=?')
      .all(b.id)
      .map((r) => r.resource_id);
    assert.deepEqual(b.resources.map((r) => r.id).sort(), ids.sort());
  }
  const choices = await call('/bookings/order-options');
  assert.deepEqual(
    choices.map((b) => b.id).sort(),
    bookings
      .filter((b) => !['cancelled', 'no_show'].includes(b.status))
      .map((b) => b.id)
      .sort(),
  );
  for (const order of (await call('/finance/orders?page=1&size=100')).orders) {
    assert.equal(order.items.length, get('SELECT count(*) AS n FROM order_items WHERE order_id=?', order.id).n);
    assert.equal(order.payments.length, get('SELECT count(*) AS n FROM payments WHERE order_id=?', order.id).n);
    assert.ok(order.payments.every((p) => p.orderId === order.id));
  }
  const summary = await call('/finance/summary?trend=1');
  const report = await call('/reports');
  assert.equal(summary.avgOrderCents, report.summary.avgOrderCents);
  assert.deepEqual(
    summary.revenueTrend,
    report.revenueTrend.slice(-14).map(({ date, revenue }) => ({ date, revenue })),
  );
  const home = await call('/dashboard');
  assert.equal(home.revenueTrend.length, 7);
  for (const day of home.revenueTrend) {
    assert.equal(
      day.revenue,
      get(
        "SELECT COALESCE(SUM(amount_cents),0) AS n FROM payments WHERE status='completed' AND method!='wallet' AND date(paid_at)=?",
        day.date,
      ).n,
    );
  }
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
await test('仅主理人能删除指定备份，越界路径、重复请求和非备份文件安全拒绝', async () => {
  const path = '/settings/backups/';
  const first = (await call('/settings/backup', {})).file;
  const second = (await call('/settings/backup', {})).file;
  await call('/auth/login', { username: 'photo', password: 'studio123' });
  await call(path + first.name, null, 403, 'DELETE');
  cookie = ownerCookie;
  for (const name of ['lumina.db', '..%2Flumina.db', '..%5Clumina.db', 'unknown.db']) {
    await call(path + name, null, 400, 'DELETE');
  }
  await call(path + second.name, null, 200, 'DELETE');
  await call(path + second.name, null, 404, 'DELETE');
  const remaining = await call('/settings/backups');
  assert.deepEqual(
    remaining.files.map((f) => f.name),
    [first.name],
  );
  assert.equal(remaining.backup.lastBackupAt, remaining.files[0].createdAt);
  await call(path + first.name, null, 200, 'DELETE');
  const empty = await call('/settings/backups');
  assert.deepEqual(empty.files, []);
  assert.equal(empty.backup.lastBackupAt, undefined);
  assert.equal(get('PRAGMA integrity_check').integrity_check, 'ok');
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
  const [snapshot] = readdirSync(join(dir, 'backups'));
  assert.match(snapshot, /^before-install-/);
  await call('/settings/backups/' + snapshot, null, 409, 'DELETE');
  await call('/updates/install', { version: d.latest }, 409);
  run("UPDATE update_jobs SET status='success'");
  await call('/settings/backups/' + snapshot, null, 200, 'DELETE');
  await call('/updates/rollback', { version: '0.1.0' }, 202);
  globalThis.fetch.mock.mockImplementation(async () => new Response(null, { status: 503 }));
  await call('/updates/check', {}, 502);
  assert.equal((await call('/updates')).available, false);
  assert.equal((await call('/updates')).latest, d.latest);
  assert.equal(get('PRAGMA integrity_check').integrity_check, 'ok');
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
});
