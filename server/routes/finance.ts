import { addDays, format, parseISO } from 'date-fns';
import { Hono } from 'hono';
import { all, businessNo, get, id, now, run, today, transaction } from '../db.js';
import { check, linkOrder } from '../work.js';
import type { User } from '../../shared/types.js';
import { allow, type AppEnv } from '../auth.js';
import { mapLedger, mapOrder, mapPayment } from '../mappers.js';
import { insertLedger } from '../repo.js';

export const financeRoute = new Hono<AppEnv>();
financeRoute.use('*', allow('finance'));

function ordersWithDetails(rows: any[]) {
  if (!rows.length) return [];
  const ids = JSON.stringify(rows.map((row) => row.id));
  const items = all(
    'SELECT * FROM order_items WHERE order_id IN (SELECT value FROM json_each(?)) ORDER BY rowid',
    ids,
  );
  const payments = all(
    `SELECT p.*, c.name AS customer_name, o.order_no FROM payments p
     JOIN customers c ON c.id = p.customer_id
     LEFT JOIN orders o ON o.id = p.order_id
     WHERE p.order_id IN (SELECT value FROM json_each(?)) ORDER BY p.paid_at DESC`,
    ids,
  );
  const byOrder = (entries: any[]) => {
    const groups = new Map<string, any[]>();
    for (const entry of entries) {
      const group = groups.get(entry.order_id) ?? [];
      group.push(entry);
      groups.set(entry.order_id, group);
    }
    return groups;
  };
  const lines = byOrder(items);
  const receipts = byOrder(payments);
  return rows.map((row) => mapOrder(row, lines.get(row.id), receipts.get(row.id)?.map(mapPayment)));
}

function recordPayment(params: {
  orderId: string;
  customerId: string;
  amountCents: number;
  method: string;
  kind: string;
  note?: string | null;
  userId: string;
  paidAt?: string;
  cardId?: string;
}) {
  check(Number.isSafeInteger(params.amountCents) && params.amountCents > 0, '金额必须是正数，最多两位小数');
  check(
    ['deposit', 'balance', 'refund'].includes(params.kind) &&
      ['wechat', 'alipay', 'bank', 'card', 'cash', 'wallet'].includes(params.method),
    '支付方式或类型错误',
  );
  const current = get('SELECT * FROM orders WHERE id=?', params.orderId);
  check(current && current.status !== 'cancelled', '订单不可用');
  const refund = params.kind === 'refund';
  check(
    params.amountCents <= (refund ? current.paid_cents : current.total_cents - current.paid_cents),
    '金额超过可退或待收金额',
  );
  if (refund && params.method !== 'wallet') {
    const refundable = get(
      "SELECT COALESCE(SUM(amount_cents),0) AS n FROM payments WHERE order_id=? AND method!='wallet' AND status='completed'",
      params.orderId,
    );
    check(params.amountCents <= refundable.n, '储值支付部分需退回原卡');
  }
  const paymentId = id();
  const paidAt = params.paidAt || now();
  const amount = params.kind === 'refund' ? -Math.abs(params.amountCents) : Math.abs(params.amountCents);
  run(
    `INSERT INTO payments (id, payment_no, order_id, customer_id, amount_cents, method, kind, status, paid_at, received_by, note, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'completed', ?, ?, ?, ?)`,
    paymentId,
    businessNo('PAY'),
    params.orderId || null,
    params.customerId,
    amount,
    params.method || 'wechat',
    params.kind || 'balance',
    paidAt,
    params.userId,
    params.note || null,
    paidAt,
  );
  if (params.method === 'wallet') {
    const card = get(
      `SELECT m.* FROM member_cards m JOIN card_types t ON t.id=m.card_type_id WHERE m.id=? AND m.customer_id=? AND t.kind='stored_value'`,
      params.cardId || '',
      params.customerId,
    );
    check(card, '请选择客户本人的储值卡');
    if (refund) {
      const used = get(
        'SELECT -SUM(amount_cents) AS n FROM ledger_entries WHERE card_id=? AND order_id=? AND payment_id IS NOT NULL',
        card.id,
        params.orderId,
      );
      check(params.amountCents <= used.n, '超过本卡本单已支付金额');
    } else
      check(
        card.status === 'active' &&
          (!card.expires_at || card.expires_at.slice(0, 10) >= today()) &&
          card.balance_cents >= amount,
        '储值卡不可用或余额不足',
      );
    const balance = card.balance_cents - amount;
    run('UPDATE member_cards SET balance_cents=?,updated_at=? WHERE id=?', balance, now(), card.id);
    insertLedger({
      customerId: params.customerId,
      orderId: params.orderId,
      cardId: card.id,
      paymentId,
      entryType: refund ? 'refund' : 'consume',
      amountCents: -amount,
      balanceAfterCents: balance,
      createdBy: params.userId,
      note: params.note || current.order_no,
    });
  }
  const paid = current.paid_cents + amount;
  run(
    'UPDATE orders SET paid_cents=?,status=?,updated_at=? WHERE id=?',
    paid,
    paid === current.total_cents ? 'paid' : paid ? 'partial' : 'refunded',
    now(),
    current.id,
  );
  if (current.booking_id)
    run(
      `UPDATE bookings SET status=CASE WHEN deposit_cents>0 AND ?>=deposit_cents AND ?>0 THEN 'deposit_paid' WHEN deposit_cents=0 AND status='pending' THEN 'confirmed' WHEN status='deposit_paid' THEN 'confirmed' ELSE status END,updated_at=? WHERE id=? AND status IN ('pending','confirmed','deposit_paid')`,
      paid,
      paid,
      now(),
      current.booking_id,
    );
  return paymentId;
}

financeRoute.get('/orders', (c) => {
  const status = c.req.query('status');
  const customerId = c.req.query('customerId');
  const from = c.req.query('from');
  const to = c.req.query('to');
  const where: string[] = ['1 = 1'];
  const params: any[] = [];
  if (status) {
    where.push('o.status = ?');
    params.push(status);
  }
  if (customerId) {
    where.push('o.customer_id = ?');
    params.push(customerId);
  }
  if (from) {
    where.push('o.created_at >= ?');
    params.push(from);
  }
  if (to) {
    where.push('o.created_at < ?');
    params.push(to);
  }
  const bookingId = c.req.query('bookingId');
  if (bookingId) {
    where.push('o.booking_id=?');
    params.push(bookingId);
  }
  const count = get(`SELECT COUNT(*) AS n FROM orders o WHERE ${where.join(' AND ')}`, ...params).n;
  const size = [10, 20, 50, 100].includes(Number(c.req.query('size'))) ? Number(c.req.query('size')) : 100;
  const page = Math.min(Math.max(1, Math.floor(Number(c.req.query('page')) || 1)), Math.ceil(count / size) || 1);
  const rows = all<any>(
    `SELECT o.*, c.name AS customer_name, c.phone AS customer_phone, c.level AS customer_level
     FROM orders o JOIN customers c ON c.id = o.customer_id
     WHERE ${where.join(' AND ')}
     ORDER BY o.created_at DESC,o.rowid DESC LIMIT ? OFFSET ?`,
    ...params,
    size,
    (page - 1) * size,
  );
  const orders = ordersWithDetails(rows);
  return c.json(c.req.query('page') ? { orders, total: count, page, size } : orders);
});

financeRoute.post('/orders', async (c) => {
  const body = await c.req.json().catch(() => null);
  const order = transaction(() => createOrder(body, c.get('user')));
  return c.json(order, 201);
});

export function createOrder(body: any, user: User) {
  check(
    body?.customerId &&
      get('SELECT 1 FROM customers WHERE id=?', body.customerId) &&
      Array.isArray(body.items) &&
      body.items.length,
    '请选择客户和项目',
  );
  check(
    body.items.every(
      (i: any) =>
        i.name?.trim() &&
        Number.isSafeInteger(i.qty ?? 1) &&
        (i.qty ?? 1) > 0 &&
        Number.isSafeInteger(i.unitPriceCents) &&
        i.unitPriceCents >= 0,
    ),
    '请检查项目名称、数量和单价',
  );
  check(user.access?.clients, '开单需要客户查看权限', 403);
  check(user.access?.schedule, '开单并关联排期需要排期权限', 403);
  if (!user.access?.allBookings) {
    const mine = get('SELECT id FROM resources WHERE user_id=? AND active=1', user.id);
    check(
      mine &&
        (body.bookingId
          ? get('SELECT 1 FROM booking_resources WHERE booking_id=? AND resource_id=?', body.bookingId, mine.id)
          : body.resourceIds?.includes(mine.id)),
      '只能为本人档期开单',
      403,
    );
  }
  if (body.bookingId)
    check(get('SELECT 1 FROM bookings WHERE id=? AND customer_id=?', body.bookingId, body.customerId), '预约与客户不匹配');
  if (body.payment?.method === 'wallet') check(user.access?.cards, '没有扣款权限', 403);
  const items = body.items.map((item: any) => {
    const qty = Math.max(1, Number(item.qty || 1));
    const unit = Math.max(0, Number(item.unitPriceCents || 0));
    return { name: String(item.name || '项目'), qty, unit, total: qty * unit, kind: item.kind || 'service' };
  });
  const subtotal = items.reduce((sum: number, item: any) => sum + item.total, 0);
  const discount = body.discountCents ?? 0;
  check(discount >= 0, '折扣不能为负');
  const total = Math.max(0, subtotal - discount);
  check(Number.isSafeInteger(subtotal) && Number.isSafeInteger(discount) && discount <= subtotal, '折扣或金额无效');
  const oid = id();
  const stamp = now();
  run(
    `INSERT INTO orders (id, order_no, customer_id, booking_id, type, status, total_cents, discount_cents, paid_cents, note, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'pending', ?, ?, 0, ?, ?, ?, ?)`,
    oid,
    businessNo('ORD'),
    body.customerId,
    body.bookingId || null,
    body.type || 'package',
    total,
    discount,
    body.note || null,
    user.id,
    stamp,
    stamp,
  );
  for (const item of items) {
    run(
      `INSERT INTO order_items (id, order_id, name, qty, unit_price_cents, total_cents, kind)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      id(),
      oid,
      item.name,
      item.qty,
      item.unit,
      item.total,
      item.kind,
    );
  }
  linkOrder(oid, body.customerId, body.bookingId || null, total, items[0].name, body, user);
  if (!total) run("UPDATE orders SET status='paid' WHERE id=?", oid);
  if (body.payment?.amountCents) {
    recordPayment({
      orderId: oid,
      customerId: body.customerId,
      amountCents: Number(body.payment.amountCents),
      cardId: body.payment.cardId,
      method: body.payment.method || 'wechat',
      kind: body.payment.kind || 'balance',
      note: body.payment.note || '订单收款',
      userId: user.id,
    });
  }
  const row = get<any>(
    `SELECT o.*, c.name AS customer_name, c.phone AS customer_phone, c.level AS customer_level
     FROM orders o JOIN customers c ON c.id = o.customer_id WHERE o.id = ?`,
    oid,
  );
  return ordersWithDetails([row])[0];
}

financeRoute.post('/orders/:id/payments', allow('finance'), async (c) => {
  const orderId = c.req.param('id');
  const order = get<any>('SELECT * FROM orders WHERE id = ?', orderId);
  if (!order) return c.json({ error: '订单不存在' }, 404);
  const body = await c.req.json().catch(() => null);
  const amount = Number(body?.amountCents || 0);
  if (!amount) return c.json({ error: '收款金额不能为 0' }, 400);
  if (order.status === 'cancelled') return c.json({ error: '已取消订单不能收款' }, 400);
  const user = c.get('user');
  if (body.method === 'wallet') check(user.access?.cards, '没有扣款权限', 403);
  const paymentId = transaction(() =>
    recordPayment({
      cardId: body.cardId,
      orderId,
      customerId: order.customer_id,
      amountCents: amount,
      method: body.method || 'wechat',
      kind: body.kind || 'balance',
      note: body.note || null,
      userId: user.id,
    }),
  );
  return c.json({ id: paymentId, ok: true });
});

financeRoute.get('/payments', (c) => {
  const from = c.req.query('from');
  const to = c.req.query('to');
  const method = c.req.query('method');
  const where: string[] = ['1 = 1'];
  const params: any[] = [];
  if (from) {
    where.push('p.paid_at >= ?');
    params.push(from);
  }
  if (to) {
    where.push('p.paid_at < ?');
    params.push(to);
  }
  if (method) {
    where.push('p.method = ?');
    params.push(method);
  }
  const rows = all<any>(
    `SELECT p.*, c.name AS customer_name, o.order_no FROM payments p
     JOIN customers c ON c.id = p.customer_id
     LEFT JOIN orders o ON o.id = p.order_id
     WHERE ${where.join(' AND ')}
     ORDER BY p.paid_at DESC LIMIT 200`,
    ...params,
  );
  return c.json(rows.map(mapPayment));
});

financeRoute.get('/ledger', (c) => {
  const customerId = c.req.query('customerId');
  const limit = Math.max(1, Math.min(Math.floor(Number(c.req.query('limit')) || 50), 200));
  const rows = customerId
    ? all<any>(
        `SELECT le.*, c.name AS customer_name, ct.name AS card_name
         FROM ledger_entries le JOIN customers c ON c.id = le.customer_id
         LEFT JOIN member_cards mc ON mc.id = le.card_id LEFT JOIN card_types ct ON ct.id = mc.card_type_id
         WHERE le.customer_id = ? ORDER BY le.created_at DESC LIMIT ${limit}`,
        customerId,
      )
    : all<any>(
        `SELECT le.*, c.name AS customer_name, ct.name AS card_name
         FROM ledger_entries le JOIN customers c ON c.id = le.customer_id
         LEFT JOIN member_cards mc ON mc.id = le.card_id LEFT JOIN card_types ct ON ct.id = mc.card_type_id
         ORDER BY le.created_at DESC LIMIT ${limit}`,
      );
  return c.json(rows.map(mapLedger));
});

financeRoute.get('/summary', (c) => {
  const from = c.req.query('from') || `${today().slice(0, 8)}01`;
  const to = c.req.query('to') || today();
  const rows = all<any>(
    `SELECT method, kind, paid_at, amount_cents FROM payments
     WHERE status = 'completed' AND method!='wallet' AND paid_at >= date(?) AND paid_at < date(?, '+1 day')`,
    from,
    to,
  );
  let revenue = 0;
  let refund = 0;
  const methods: Record<string, number> = {};
  const daily = new Map<string, number>();
  for (const row of rows) {
    const day = row.paid_at.slice(0, 10);
    daily.set(day, (daily.get(day) ?? 0) + row.amount_cents);
    if (row.amount_cents < 0 || row.kind === 'refund') {
      refund += Math.abs(row.amount_cents);
    } else {
      revenue += row.amount_cents;
      methods[row.method] = (methods[row.method] || 0) + row.amount_cents;
    }
  }
  const pending = get(
    "SELECT COALESCE(SUM(total_cents-paid_cents),0) AS pendingAmount,COUNT(CASE WHEN status='partial' THEN 1 END) AS partial FROM orders WHERE status IN ('pending','partial')",
  );
  const summary = { ...pending, from, to, revenueCents: revenue - refund, refundCents: refund, paymentMethods: methods };
  if (!c.get('user').access?.reports || c.req.query('trend') !== '1') return c.json(summary);
  const count = get("SELECT COUNT(*) AS n FROM orders WHERE created_at >= ? AND created_at < date(?, '+1 day')", from, to).n;
  const revenueTrend = [];
  const end = parseISO(to);
  if (Number.isNaN(end.getTime())) return c.json({ error: '请检查日期' }, 400);
  for (let i = 13; i >= 0; i--) {
    const date = format(addDays(end, -i), 'yyyy-MM-dd');
    if (date >= from) revenueTrend.push({ date, revenue: daily.get(date) ?? 0 });
  }
  return c.json({ ...summary, avgOrderCents: count ? Math.round(summary.revenueCents / count) : 0, revenueTrend });
});

financeRoute.get('/daily', (c) => {
  const date = c.req.query('date') || today();
  const rows = all<any>(
    `SELECT p.*, c.name AS customer_name
     FROM payments p JOIN customers c ON c.id = p.customer_id
     WHERE p.status = 'completed' AND p.method!='wallet' AND date(p.paid_at) = date(?) ORDER BY p.paid_at DESC`,
    date,
  );
  const methods: Record<string, number> = {};
  let total = 0;
  let refund = 0;
  for (const row of rows) {
    if (row.amount_cents < 0 || row.kind === 'refund') {
      refund += Math.abs(row.amount_cents);
    } else {
      total += row.amount_cents;
      methods[row.method] = (methods[row.method] || 0) + row.amount_cents;
    }
  }
  const session = get<any>('SELECT * FROM cash_sessions WHERE session_date = ?', date);
  return c.json({ date, totalCents: total - refund, refundCents: refund, methods, payments: rows.map(mapPayment), session });
});

financeRoute.post('/daily-close', allow('finance'), async (c) => {
  const body = await c.req.json().catch(() => null);
  if (!body?.date) return c.json({ error: '请选择日期' }, 400);
  const user = c.get('user');
  const existing = get<any>('SELECT id FROM cash_sessions WHERE session_date = ?', body.date);
  if (existing) {
    run(
      'UPDATE cash_sessions SET opening_cents = ?, closing_cents = ?, note = ?, closed_by = ?, closed_at = ? WHERE id = ?',
      Number(body.openingCents || 0),
      Number(body.closingCents || 0),
      body.note || null,
      user.id,
      now(),
      existing.id,
    );
  } else {
    run(
      `INSERT INTO cash_sessions (id, session_date, opening_cents, closing_cents, note, closed_by, closed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      id(),
      body.date,
      Number(body.openingCents || 0),
      Number(body.closingCents || 0),
      body.note || null,
      user.id,
      now(),
    );
  }
  return c.json({ ok: true });
});

export { recordPayment };
