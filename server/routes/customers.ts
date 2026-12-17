import { Hono } from 'hono';
import { check } from '../work.js';
import { insertLedger } from '../repo.js';
import { all, transaction, businessNo, get, id, now, run } from '../db.js';
import { allow, type AppEnv } from '../auth.js';
import { mapCustomer, mapFollowup, mapLedger, mapMemberCard, mapOrder } from '../mappers.js';
import { customerWithStats, listBookings, visibleBooking } from '../repo.js';

export const customersRoute = new Hono<AppEnv>();

customersRoute.use('*', allow('clients'));
customersRoute.get('/statement', allow('export'), (c) => {
  const cid = c.req.query('customerId');
  return c.json(
    all(
      `SELECT c.name,l.amount_cents AS amount,l.balance_after_cents AS balance,l.count_delta AS delta,l.count_after AS remaining,l.entry_type AS kind,l.created_at AS time,l.note,
 (SELECT group_concat(name,'、') FROM order_items i WHERE i.order_id=l.order_id) AS item
 FROM ledger_entries l JOIN customers c ON c.id=l.customer_id WHERE (?='' OR l.customer_id=?) ORDER BY l.created_at DESC,l.rowid DESC`,
      cid || '',
      cid || '',
    ),
  );
});
// Pickers do not need balances, booking counts, tags or notes.
customersRoute.get('/options', (c) =>
  c.json(all('SELECT id, name, phone FROM customers ORDER BY updated_at DESC, rowid DESC')),
);
customersRoute.get('/sources', (c) =>
  c.json(all("SELECT DISTINCT source FROM customers WHERE source IS NOT NULL AND source != '' ORDER BY source").map((r) => r.source)),
);
customersRoute.get('/', (c) => {
  const q = (c.req.query('search') || '').trim();
  const level = c.req.query('level') || '';
  const where: string[] = ['1 = 1'];
  const params: any[] = [];
  if (q) {
    where.push('(c.name LIKE ? OR c.phone LIKE ? OR c.wechat LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like);
  }
  if (level === 'vip' || level === 'normal') {
    where.push('c.level = ?');
    params.push(level);
  }
  const filter = where.join(' AND ');
  const paged = c.req.query('page') !== undefined;
  const requested = Number(c.req.query('size'));
  const size = [10, 20, 50, 100].includes(requested) ? requested : 20;
  const totals = paged ? get(
    `SELECT COUNT(*) AS total, COUNT(*) FILTER (WHERE c.level = 'vip') AS vipCount
     FROM customers c WHERE ${filter}`,
    ...params,
  ) : null;
  const page = Math.min(Math.max(1, Math.floor(Number(c.req.query('page')) || 1)), Math.ceil((totals?.total || 0) / size) || 1);
  const rows = all<any>(
    `SELECT c.*,
       COALESCE((SELECT SUM(p.amount_cents) FROM payments p WHERE p.customer_id = c.id AND p.status = 'completed' AND p.kind != 'recharge'), 0) AS total_spent_cents,
       (SELECT COUNT(*) FROM bookings b WHERE b.customer_id = c.id AND b.status IN ('completed', 'confirmed', 'deposit_paid')) AS visit_count,
       COALESCE((SELECT SUM(mc.balance_cents) FROM member_cards mc WHERE mc.customer_id = c.id), 0) AS card_balance_cents
     FROM customers c
     WHERE ${filter}
     ORDER BY c.updated_at DESC, c.rowid DESC ${paged ? 'LIMIT ? OFFSET ?' : ''}`,
    ...params,
    ...(paged ? [size, (page - 1) * size] : []),
  );
  const customers = rows.map(mapCustomer);
  if (!paged) return c.json(customers);
  const totalSpent = get(
    `SELECT COALESCE(SUM(p.amount_cents), 0) AS n FROM payments p
     JOIN customers c ON c.id = p.customer_id
     WHERE p.status = 'completed' AND p.kind != 'recharge' AND ${filter}`,
    ...params,
  ).n;
  return c.json({ customers, ...totals, totalSpent, page, size });
});

customersRoute.get('/:id', (c) => {
  const row = customerWithStats(c.req.param('id'));
  if (!row) return c.json({ error: '客户不存在' }, 404);

  const cards = all<any>(
    `SELECT mc.*, ct.name AS type_name, ct.kind AS type_kind, ct.price_cents AS type_price_cents,
       ct.face_value_cents AS type_face_value_cents, ct.count_total AS type_count_total,
       ct.validity_days AS type_validity_days, ct.description AS type_description, ct.color AS type_color
     FROM member_cards mc JOIN card_types ct ON ct.id = mc.card_type_id
     WHERE mc.customer_id = ? ORDER BY mc.created_at DESC`,
    row.id,
  ).map(mapMemberCard);

  const orders = all<any>(
    `SELECT o.*, c.name AS customer_name, c.phone AS customer_phone, c.level AS customer_level
     FROM orders o JOIN customers c ON c.id = o.customer_id
     WHERE o.customer_id = ? ORDER BY o.created_at DESC LIMIT 12`,
    row.id,
  ).map((order) => {
    const items = all<any>('SELECT * FROM order_items WHERE order_id = ?', order.id);
    return mapOrder(order, items);
  });

  const followups = all<any>(
    `SELECT f.*, u.name AS user_name FROM followups f
     LEFT JOIN users u ON u.id = f.created_by
     WHERE f.customer_id = ? ORDER BY f.created_at DESC LIMIT 20`,
    row.id,
  ).map(mapFollowup);

  const ledger = all<any>(
    `SELECT le.*, ct.name AS card_name FROM ledger_entries le
     LEFT JOIN member_cards mc ON mc.id = le.card_id
     LEFT JOIN card_types ct ON ct.id = mc.card_type_id
     WHERE le.customer_id = ? ORDER BY le.created_at DESC LIMIT 30`,
    row.id,
  ).map(mapLedger);

  return c.json({
    customer: mapCustomer(row),
    cards,
    bookings: listBookings({
      userId: c.get('user').access?.allBookings ? undefined : c.get('user').id,
      customerId: row.id,
    }).map((b) => visibleBooking(b, c.get('user'))),
    orders: c.get('user').access?.finance ? orders : [],
    followups,
    ledger,
  });
});

customersRoute.post('/', allow('editClients'), async (c) => {
  const body = await c.req.json().catch(() => null);
  if (!body?.name || !body?.phone) return c.json({ error: '姓名和手机号不能为空' }, 400);
  const cid = id();
  const stamp = now();
  const amount = body.initialCents ?? 0;
  check(Number.isSafeInteger(amount) && amount >= 0, '首次充值金额无效');
  check(!amount || c.get('user').access?.cards, '没有充值权限', 403);
  transaction(() => {
    run(
      `INSERT INTO customers (id, name, phone, wechat, gender, birthday, source, level, tags, notes, last_visit_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`,
      cid,
      String(body.name).trim(),
      String(body.phone).trim(),
      body.wechat || null,
      body.gender || null,
      body.birthday || null,
      body.source || null,
      body.level === 'vip' ? 'vip' : 'normal',
      JSON.stringify(Array.isArray(body.tags) ? body.tags : []),
      body.notes || null,
      stamp,
      stamp,
    );
    if (amount) openWallet(cid, amount, body.method, c.get('user').id);
  });
  const row = customerWithStats(cid);
  return c.json(mapCustomer(row!), 201);
});

customersRoute.patch('/:id', allow('editClients'), async (c) => {
  const customerId = c.req.param('id');
  const existing = get<any>('SELECT * FROM customers WHERE id = ?', customerId);
  if (!existing) return c.json({ error: '客户不存在' }, 404);
  const body = await c.req.json().catch(() => null);
  if (!body) return c.json({ error: '请求内容无效' }, 400);

  const fields: string[] = [];
  const params: any[] = [];
  const set = (column: string, value: any) => {
    fields.push(`${column} = ?`);
    params.push(value);
  };
  if (body.name !== undefined) set('name', String(body.name).trim());
  if (body.phone !== undefined) set('phone', String(body.phone).trim());
  if (body.wechat !== undefined) set('wechat', body.wechat || null);
  if (body.gender !== undefined) set('gender', body.gender || null);
  if (body.birthday !== undefined) set('birthday', body.birthday || null);
  if (body.source !== undefined) set('source', body.source || null);
  if (body.level !== undefined) set('level', body.level === 'vip' ? 'vip' : 'normal');
  if (body.tags !== undefined) set('tags', JSON.stringify(Array.isArray(body.tags) ? body.tags : []));
  if (body.notes !== undefined) set('notes', body.notes || null);
  set('updated_at', now());
  params.push(customerId);
  run(`UPDATE customers SET ${fields.join(', ')} WHERE id = ?`, ...params);
  return c.json(mapCustomer(customerWithStats(customerId)!));
});

customersRoute.post('/:id/followups', allow('editClients'), async (c) => {
  const customerId = c.req.param('id');
  const customer = get('SELECT id FROM customers WHERE id = ?', customerId);
  if (!customer) return c.json({ error: '客户不存在' }, 404);
  const body = await c.req.json().catch(() => null);
  if (!body?.content) return c.json({ error: '跟进内容不能为空' }, 400);
  const user = c.get('user');
  const fid = id();
  run(
    `INSERT INTO followups (id, customer_id, type, content, next_at, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    fid,
    customerId,
    ['call', 'wechat', 'visit', 'note'].includes(body.type) ? body.type : 'note',
    String(body.content).trim(),
    body.nextAt || null,
    user.id,
    now(),
  );
  run('UPDATE customers SET updated_at = ? WHERE id = ?', now(), customerId);
  const row = get<any>(
    `SELECT f.*, u.name AS user_name FROM followups f LEFT JOIN users u ON u.id = f.created_by WHERE f.id = ?`,
    fid,
  );
  return c.json(mapFollowup(row!), 201);
});

function openWallet(cid: string, amount: number, method: string, uid: string) {
  check(Number.isSafeInteger(amount) && amount > 0, '充值金额必须为正数');
  check(get('SELECT id FROM customers WHERE id=?', cid), '客户不存在');
  check(
    !get("SELECT 1 FROM member_cards WHERE customer_id=? AND card_type_id='studio-wallet'", cid),
    '已有储值账户，请重新选择',
    409,
  );
  const stamp = now(),
    typeId = 'studio-wallet',
    cardId = id(),
    paymentId = id();
  check(['wechat', 'alipay', 'cash', 'bank', 'card'].includes(method), '请选择充值方式');
  run(
    "INSERT OR IGNORE INTO card_types(id,name,kind,validity_days,created_at) VALUES(?,'会员储值账户','stored_value',0,?)",
    typeId,
    stamp,
  );
  run(
    'INSERT INTO member_cards(id,card_no,customer_id,card_type_id,balance_cents,issued_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)',
    cardId,
    'VIP-' + cardId.slice(0, 12),
    cid,
    typeId,
    amount,
    stamp,
    stamp,
    stamp,
  );
  run(
    "INSERT INTO payments(id,payment_no,customer_id,amount_cents,method,kind,paid_at,received_by,created_at) VALUES(?,?,?,?,?,'recharge',?,?,?)",
    paymentId,
    businessNo('PAY'),
    cid,
    amount,
    method,
    stamp,
    uid,
    stamp,
  );
  insertLedger({
    customerId: cid,
    cardId,
    paymentId,
    entryType: 'recharge',
    amountCents: amount,
    balanceAfterCents: amount,
    createdBy: uid,
    note: '首次充值',
  });
}
customersRoute.post('/:id/wallet', allow('cards'), async (c) => {
  const b = await c.req.json().catch(() => null);
  transaction(() => openWallet(c.req.param('id'), b?.amountCents, b?.method, c.get('user').id));
  return c.json({ ok: true }, 201);
});
