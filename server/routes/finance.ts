import { Hono } from 'hono';
import { all, businessNo, get, id, now, run, today, transaction } from '../db.js';
import { requireRoles, type AppEnv } from '../auth.js';
import { mapLedger, mapOrder, mapPayment } from '../mappers.js';
import { insertLedger } from '../repo.js';

export const financeRoute = new Hono<AppEnv>();
financeRoute.use('*', requireRoles('owner', 'receptionist'));

function paymentsForOrder(orderId: string) {
  return all<any>(
    `SELECT p.*, c.name AS customer_name, o.order_no FROM payments p
     JOIN customers c ON c.id = p.customer_id
     LEFT JOIN orders o ON o.id = p.order_id
     WHERE p.order_id = ? ORDER BY p.paid_at DESC`,
    orderId,
  ).map(mapPayment);
}

function recordPayment(params: {
  orderId?: string | null;
  customerId: string;
  amountCents: number;
  method: string;
  kind: string;
  note?: string | null;
  userId: string;
  paidAt?: string;
}) {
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
  if (params.orderId) {
    const order = get<any>('SELECT * FROM orders WHERE id = ?', params.orderId);
    if (order) {
      const paid = all<any>("SELECT COALESCE(SUM(amount_cents), 0) AS n FROM payments WHERE order_id = ? AND status = 'completed'", params.orderId)[0].n;
      const status = paid >= order.total_cents ? (order.total_cents === 0 ? 'paid' : 'paid') : paid > 0 ? 'partial' : 'pending';
      run('UPDATE orders SET paid_cents = ?, status = ?, updated_at = ? WHERE id = ?', paid, status, now(), params.orderId);
    }
  }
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
  const rows = all<any>(
    `SELECT o.*, c.name AS customer_name, c.phone AS customer_phone, c.level AS customer_level
     FROM orders o JOIN customers c ON c.id = o.customer_id
     WHERE ${where.join(' AND ')}
     ORDER BY o.created_at DESC LIMIT 100`,
    ...params,
  );
  return c.json(
    rows.map((order) => {
      const items = all<any>('SELECT * FROM order_items WHERE order_id = ?', order.id);
      return mapOrder(order, items, paymentsForOrder(order.id));
    }),
  );
});

financeRoute.post('/orders', requireRoles('owner', 'receptionist'), async (c) => {
  const body = await c.req.json().catch(() => null);
  if (!body?.customerId || !Array.isArray(body.items) || !body.items.length) {
    return c.json({ error: '请选择客户并至少添加一个项目' }, 400);
  }
  const items = body.items.map((item: any) => {
    const qty = Math.max(1, Number(item.qty || 1));
    const unit = Math.max(0, Number(item.unitPriceCents || 0));
    return { name: String(item.name || '项目'), qty, unit, total: qty * unit, kind: item.kind || 'service' };
  });
  const subtotal = items.reduce((sum: number, item: any) => sum + item.total, 0);
  const discount = Math.max(0, Number(body.discountCents || 0));
  const total = Math.max(0, subtotal - discount);
  const user = c.get('user');
  const oid = id();
  const stamp = now();
  transaction(() => {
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
    if (body.payment?.amountCents) {
      recordPayment({
        orderId: oid,
        customerId: body.customerId,
        amountCents: Number(body.payment.amountCents),
        method: body.payment.method || 'wechat',
        kind: body.payment.kind || 'balance',
        note: body.payment.note || '订单收款',
        userId: user.id,
      });
    }
  });
  const row = get<any>(
    `SELECT o.*, c.name AS customer_name, c.phone AS customer_phone, c.level AS customer_level
     FROM orders o JOIN customers c ON c.id = o.customer_id WHERE o.id = ?`,
    oid,
  );
  return c.json(mapOrder(row, all<any>('SELECT * FROM order_items WHERE order_id = ?', oid), paymentsForOrder(oid)), 201);
});

financeRoute.post('/orders/:id/payments', requireRoles('owner', 'receptionist'), async (c) => {
  const orderId = c.req.param('id');
  const order = get<any>('SELECT * FROM orders WHERE id = ?', orderId);
  if (!order) return c.json({ error: '订单不存在' }, 404);
  const body = await c.req.json().catch(() => null);
  const amount = Number(body?.amountCents || 0);
  if (!amount) return c.json({ error: '收款金额不能为 0' }, 400);
  if (order.status === 'cancelled') return c.json({ error: '已取消订单不能收款' }, 400);
  const user = c.get('user');
  const paymentId = recordPayment({
    orderId,
    customerId: order.customer_id,
    amountCents: amount,
    method: body.method || 'wechat',
    kind: body.kind || 'balance',
    note: body.note || null,
    userId: user.id,
  });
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
  const limit = Math.min(Number(c.req.query('limit') || 50), 200);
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
    `SELECT method, kind, amount_cents FROM payments
     WHERE status = 'completed' AND date(paid_at) >= date(?) AND date(paid_at) <= date(?)`,
    from,
    to,
  );
  let revenue = 0;
  let refund = 0;
  const methods: Record<string, number> = {};
  for (const row of rows) {
    if (row.amount_cents < 0 || row.kind === 'refund') {
      refund += Math.abs(row.amount_cents);
    } else {
      revenue += row.amount_cents;
      methods[row.method] = (methods[row.method] || 0) + row.amount_cents;
    }
  }
  return c.json({ from, to, revenueCents: revenue, refundCents: refund, paymentMethods: methods });
});

financeRoute.get('/daily', (c) => {
  const date = c.req.query('date') || today();
  const rows = all<any>(
    `SELECT p.method, p.kind, p.amount_cents, p.paid_at, p.note, p.payment_no, c.name AS customer_name
     FROM payments p JOIN customers c ON c.id = p.customer_id
     WHERE p.status = 'completed' AND date(p.paid_at) = date(?) ORDER BY p.paid_at DESC`,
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
  return c.json({ date, totalCents: total, refundCents: refund, methods, payments: rows.map(mapPayment), session });
});

financeRoute.post('/daily-close', requireRoles('owner', 'receptionist'), async (c) => {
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
