import { Hono } from 'hono';
import { all, get, id, now, run } from '../db.js';
import { requireRoles, type AppEnv } from '../auth.js';
import { mapCustomer, mapFollowup, mapLedger, mapMemberCard, mapOrder } from '../mappers.js';
import { customerWithStats, listBookings } from '../repo.js';

export const customersRoute = new Hono<AppEnv>();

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
  const rows = all<any>(
    `SELECT c.*,
       COALESCE((SELECT SUM(p.amount_cents) FROM payments p WHERE p.customer_id = c.id AND p.status = 'completed' AND p.kind != 'recharge'), 0) AS total_spent_cents,
       (SELECT COUNT(*) FROM bookings b WHERE b.customer_id = c.id AND b.status IN ('completed', 'confirmed', 'deposit_paid')) AS visit_count,
       COALESCE((SELECT SUM(mc.balance_cents) FROM member_cards mc WHERE mc.customer_id = c.id), 0) AS card_balance_cents
     FROM customers c
     WHERE ${where.join(' AND ')}
     ORDER BY c.updated_at DESC`,
    ...params,
  );
  return c.json(rows.map(mapCustomer));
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
    bookings: listBookings({ customerId: row.id }),
    orders,
    followups,
    ledger,
  });
});

customersRoute.post('/', requireRoles('owner', 'receptionist'), async (c) => {
  const body = await c.req.json().catch(() => null);
  if (!body?.name || !body?.phone) return c.json({ error: '姓名和手机号不能为空' }, 400);
  const cid = id();
  const stamp = now();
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
  const row = customerWithStats(cid);
  return c.json(mapCustomer(row!), 201);
});

customersRoute.patch('/:id', requireRoles('owner', 'receptionist'), async (c) => {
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

customersRoute.post('/:id/followups', requireRoles('owner', 'receptionist', 'photographer'), async (c) => {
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
