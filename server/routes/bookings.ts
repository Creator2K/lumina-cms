import { Hono } from 'hono';
import { all, businessNo, get, id, now, run, transaction } from '../db.js';
import { check, validateSlot, notify } from '../work.js';
import { createOrder } from './finance.js';
import { allow, type AppEnv } from '../auth.js';
import { getBooking, listBookings, scheduleResources, visibleBooking } from '../repo.js';

export const bookingsRoute = new Hono<AppEnv>();

bookingsRoute.get('/options', (c) =>
  c.json({
    categories: all('SELECT * FROM schedule_categories ORDER BY rowid').map((r) => ({ ...r, internal: !!r.internal })),
    types: all(
      'SELECT DISTINCT type FROM bookings UNION SELECT category AS type FROM packages WHERE category IS NOT NULL',
    ).map((x) => x.type),
  }),
);
bookingsRoute.post('/categories', allow('schedule'), async (c) => {
  const b = await c.req.json().catch(() => null);
  const name = String(b?.name || '').trim();
  check(name && name.length <= 20 && /^#[\da-f]{6}$/i.test(b.color), '请输入分类和有效的颜色');
  run(
    'INSERT INTO schedule_categories VALUES(?,?,?) ON CONFLICT(name) DO UPDATE SET color=excluded.color',
    name,
    b.color,
    b.internal ? 1 : 0,
  );
  return c.json({ ok: true });
});
bookingsRoute.get('/events', (c) => {
  const user = c.get('user');
  const rows = all(
    'SELECT * FROM events WHERE end_at>? AND start_at<?',
    c.req.query('from') || '',
    c.req.query('to') || '9999',
  );
  const resources = scheduleResources(rows, 'event');
  return c.json(
    rows
      .map((e) => ({
        id: e.id,
        category: e.category,
        title: e.title,
        notes: e.notes,
        location: e.location,
        startAt: e.start_at,
        endAt: e.end_at,
        status: 'confirmed',
        resources: resources.get(e.id) || [],
      }))
      .filter((e) => user.access?.allBookings || e.resources.some((r) => r.userId === user.id)),
  );
});
bookingsRoute.delete('/events/:id', allow('schedule'), (c) => {
  check(
    c.get('user').access?.allBookings ||
      get(
        'SELECT 1 FROM event_resources er JOIN resources r ON r.id=er.resource_id WHERE er.event_id=? AND r.user_id=?',
        c.req.param('id'),
        c.get('user').id,
      ),
    '只能取消本人安排',
    403,
  );
  run('DELETE FROM events WHERE id=?', c.req.param('id'));
  return c.json({ ok: true });
});
bookingsRoute.get('/', (c) => {
  const from = c.req.query('from') || undefined;
  const to = c.req.query('to') || undefined;
  const customerId = c.req.query('customerId') || undefined;
  const status = (c.req.query('status') || '').split(',').filter(Boolean);
  const bookings = listBookings({
    userId: c.get('user').access?.allBookings ? undefined : c.get('user').id,
    from,
    to,
    customerId,
    status,
  });
  return c.json(bookings.map((b) => visibleBooking(b, c.get('user'))));
});

// Order picker needs a label, customer and price, not every booking's resources and payment history.
bookingsRoute.get('/order-options', allow('finance'), (c) => {
  const user = c.get('user');
  const own = !user.access?.allBookings;
  const restriction = own
    ? 'AND EXISTS (SELECT 1 FROM booking_resources br JOIN resources r ON r.id=br.resource_id WHERE br.booking_id=b.id AND r.user_id=?)'
    : '';
  return c.json(all(
    `SELECT b.id, b.title, b.customer_id AS customerId, b.total_cents AS totalCents, b.start_at AS startAt
     FROM bookings b WHERE b.status NOT IN ('cancelled','no_show') ${restriction} ORDER BY b.start_at`,
    ...(own ? [user.id] : []),
  ));
});

bookingsRoute.get('/:id', (c) => {
  const booking = getBooking(c.req.param('id'));
  if (!booking || (!c.get('user').access?.allBookings && !booking.resources?.some((r) => r.userId === c.get('user').id)))
    return c.json({ error: '预约不存在' }, 404);
  return c.json(visibleBooking(booking, c.get('user')));
});

bookingsRoute.post('/', allow('schedule'), async (c) => {
  const body = await c.req.json().catch(() => null);
  check(body?.title?.trim(), '请填写主题');
  const user = c.get('user');
  check(!body.customerId || user.access?.clients, '无权关联客户', 403);
  const resources: string[] = [...new Set<string>(body.resourceIds || [])];
  if (!user.access?.allBookings) {
    const mine = get('SELECT id FROM resources WHERE user_id=? AND active=1', user.id);
    check(mine && resources.includes(mine.id), '个人排期需选中本人', 403);
  }
  const category = get('SELECT * FROM schedule_categories WHERE name=?', body.category || '预约');
  check(category, '请先添加分类');
  validateSlot(resources, body.startAt, body.endAt);
  const bid = id(),
    stamp = now();
  if (category.internal) {
    check(resources.length, '请指定参与人员');
    transaction(() => {
      run(
        'INSERT INTO events VALUES(?,?,?,?,?,?,?)',
        bid,
        body.title,
        category.name,
        body.startAt,
        body.endAt,
        body.notes || null,
        body.location || null,
      );
      for (const rid of resources) {
        run('INSERT INTO event_resources VALUES(?,?)', bid, rid);
        const uid = get('SELECT user_id FROM resources WHERE id=?', rid)?.user_id;
        if (uid) notify(uid, `${body.startAt.slice(0, 16)} · ${category.name} · ${body.title}`);
      }
    });
    return c.json({ id: bid }, 201);
  }
  const total = body.totalCents ?? 0,
    deposit = body.depositCents ?? 0;
  check(
    Number.isSafeInteger(total) && Number.isSafeInteger(deposit) && total >= deposit && deposit >= 0,
    '请检查金额及定金',
  );
  transaction(() => {
    let cid = body.customerId;
    if (!cid) {
      check(body.guest?.name?.trim(), '请选择客户或填写临时客户姓名');
      cid = id();
      run(
        "INSERT INTO customers(id,name,phone,source,tags,created_at,updated_at) VALUES(?,?,?,'临时预约',?,?,?)",
        cid,
        body.guest.name.trim(),
        body.guest.phone || '',
        JSON.stringify(['临时客户']),
        stamp,
        stamp,
      );
    }
    check(get('SELECT id FROM customers WHERE id=?', cid), '客户不存在');
    run(
      `INSERT INTO bookings(id,booking_no,customer_id,title,type,status,start_at,end_at,location,notes,total_cents,deposit_cents,source,created_by,created_at,updated_at,category)
         VALUES(?,?,?,?,?,'pending',?,?,?,?,?,?,?,?,?,?,?)`,
      bid,
      businessNo('BK'),
      cid,
      body.title.trim(),
      body.type || 'portrait',
      body.startAt,
      body.endAt,
      body.location || null,
      body.notes || null,
      total,
      deposit,
      body.source || '门店',
      user.id,
      stamp,
      stamp,
      category.name,
    );
    for (const rid of resources) run('INSERT INTO booking_resources(booking_id,resource_id) VALUES(?,?)', bid, rid);
    run('UPDATE customers SET updated_at=? WHERE id=?', stamp, cid);
    if (body.createOrder) {
      check(user.access?.finance, '没有开单权限', 403);
      createOrder(
        {
          customerId: cid,
          bookingId: bid,
          items: [{ name: body.title, unitPriceCents: total, qty: 1 }],
          owners: body.owners,
        },
        user,
      );
    } else
      for (const r of getBooking(bid)?.resources || [])
        if (r.userId) notify(r.userId, `新预约 · ${body.title} · ${body.startAt.slice(0, 16)}`);
  });
  return c.json(visibleBooking(getBooking(bid)!, user), 201);
});

bookingsRoute.patch('/:id', allow('schedule'), async (c) => {
  const bookingId = c.req.param('id');
  const existing = getBooking(bookingId);
  if (!existing) return c.json({ error: '预约不存在' }, 404);
  const body = await c.req.json().catch(() => null);
  if (!body) return c.json({ error: '请求内容无效' }, 400);
  check(
    c.get('user').access?.allBookings || existing.resources?.some((r) => r.userId === c.get('user').id),
    '只能修改自己的排期',
    403,
  );
  check(!body.status || ['pending', 'confirmed', 'completed', 'cancelled', 'no_show'].includes(body.status), '状态无效');
  const linked = get("SELECT * FROM orders WHERE booking_id=? AND status!='cancelled'", bookingId);
  if (linked) {
    check(body.totalCents === undefined && !body.resourceIds, '已关联订单，请保留原始金额和参与人');
    if (['cancelled', 'no_show'].includes(body.status)) check(!linked.paid_cents, '请先退还已收款项');
    if (body.status === 'completed')
      check(
        !get('SELECT 1 FROM projects WHERE order_id=? AND json_array_length(completed)<4', linked.id),
        '请在项目进度中完成交付',
      );
  }
  const startAt = body.startAt || existing.startAt;
  const endAt = body.endAt || existing.endAt;
  if (startAt >= endAt) return c.json({ error: '结束时间必须晚于开始时间' }, 400);
  const resourceIds: string[] = Array.isArray(body.resourceIds)
    ? body.resourceIds
    : (existing.resources || []).map((r) => r.id);
  if (!['cancelled', 'no_show'].includes(body.status || existing.status))
    validateSlot(resourceIds, startAt, endAt, bookingId);
  const fields: string[] = [];
  const params: any[] = [];
  const set = (column: string, value: any) => {
    fields.push(`${column} = ?`);
    params.push(value);
  };
  if (body.title !== undefined) set('title', String(body.title).trim());
  if (body.type !== undefined) set('type', body.type);
  if (body.status !== undefined) set('status', body.status);
  if (body.startAt !== undefined) set('start_at', body.startAt);
  if (body.endAt !== undefined) set('end_at', body.endAt);
  if (body.location !== undefined) set('location', body.location || null);
  if (body.notes !== undefined) set('notes', body.notes || null);
  if (body.totalCents !== undefined) set('total_cents', Number(body.totalCents));
  if (body.depositCents !== undefined) set('deposit_cents', Number(body.depositCents));
  if (body.source !== undefined) set('source', body.source || null);
  set('updated_at', now());
  params.push(bookingId);

  transaction(() => {
    if (['cancelled', 'no_show'].includes(body.status))
      run("UPDATE orders SET status='cancelled' WHERE booking_id=?", bookingId);
    run(`UPDATE bookings SET ${fields.join(', ')} WHERE id = ?`, ...params);
    if (body.resourceIds !== undefined) {
      run('DELETE FROM booking_resources WHERE booking_id = ?', bookingId);
      for (const resourceId of resourceIds) {
        run(
          'INSERT OR IGNORE INTO booking_resources (booking_id, resource_id, role) VALUES (?, ?, ?)',
          bookingId,
          resourceId,
          'main',
        );
      }
    }
    if (body.status === 'completed') {
      run(
        'UPDATE customers SET last_visit_at = ?, updated_at = ? WHERE id = ?',
        existing.startAt,
        now(),
        existing.customerId,
      );
    }
  });
  return c.json(visibleBooking(getBooking(bookingId)!, c.get('user')));
});

bookingsRoute.delete('/:id', allow('schedule'), (c) => {
  const bookingId = c.req.param('id');
  check(
    c.get('user').access?.allBookings || getBooking(bookingId)?.resources?.some((r) => r.userId === c.get('user').id),
    '只能取消本人排期',
    403,
  );
  if (!get('SELECT id FROM bookings WHERE id = ?', bookingId)) return c.json({ error: '预约不存在' }, 404);
  check(!get("SELECT 1 FROM orders WHERE booking_id=? AND status!='cancelled'", bookingId), '请先处理关联订单');
  run("UPDATE bookings SET status = 'cancelled', updated_at = ? WHERE id = ?", now(), bookingId);
  return c.json({ ok: true });
});
