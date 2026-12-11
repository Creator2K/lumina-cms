import { Hono } from 'hono';
import { all, businessNo, get, id, now, run, transaction } from '../db.js';
import { requireRoles, type AppEnv } from '../auth.js';
import { findBookingConflicts, getBooking, listBookings } from '../repo.js';

export const bookingsRoute = new Hono<AppEnv>();

bookingsRoute.get('/', (c) => {
  const from = c.req.query('from') || undefined;
  const to = c.req.query('to') || undefined;
  const customerId = c.req.query('customerId') || undefined;
  const status = (c.req.query('status') || '').split(',').filter(Boolean);
  const bookings = listBookings({ from, to, customerId, status });
  return c.json(bookings);
});

bookingsRoute.get('/:id', (c) => {
  const booking = getBooking(c.req.param('id'));
  if (!booking) return c.json({ error: '预约不存在' }, 404);
  return c.json(booking);
});

bookingsRoute.post('/', requireRoles('owner', 'receptionist'), async (c) => {
  const body = await c.req.json().catch(() => null);
  if (!body?.customerId || !body?.title || !body?.startAt || !body?.endAt) {
    return c.json({ error: '客户、主题、开始和结束时间不能为空' }, 400);
  }
  if (body.startAt >= body.endAt) return c.json({ error: '结束时间必须晚于开始时间' }, 400);
  const resourceIds: string[] = Array.isArray(body.resourceIds) ? body.resourceIds : [];
  const conflicts = findBookingConflicts(resourceIds, body.startAt, body.endAt);
  if (conflicts.length) {
    return c.json(
      {
        error: `该时段与「${conflicts[0].title}」冲突，请调整时间或人员`,
        conflicts,
      },
      409,
    );
  }
  const user = c.get('user');
  const bid = id();
  const stamp = now();
  const bookingNo = businessNo('BK');
  transaction(() => {
    run(
      `INSERT INTO bookings (id, booking_no, customer_id, title, type, status, start_at, end_at, location, notes, total_cents, deposit_cents, source, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      bid,
      bookingNo,
      body.customerId,
      String(body.title).trim(),
      body.type || 'portrait',
      body.status || 'pending',
      body.startAt,
      body.endAt,
      body.location || null,
      body.notes || null,
      Number(body.totalCents || 0),
      Number(body.depositCents || 0),
      body.source || '门店',
      user.id,
      stamp,
      stamp,
    );
    for (const resourceId of resourceIds) {
      run('INSERT OR IGNORE INTO booking_resources (booking_id, resource_id, role) VALUES (?, ?, ?)', bid, resourceId, 'main');
    }
    run('UPDATE customers SET updated_at = ? WHERE id = ?', stamp, body.customerId);
  });
  return c.json(getBooking(bid), 201);
});

bookingsRoute.patch('/:id', requireRoles('owner', 'receptionist', 'photographer'), async (c) => {
  const bookingId = c.req.param('id');
  const existing = getBooking(bookingId);
  if (!existing) return c.json({ error: '预约不存在' }, 404);
  const body = await c.req.json().catch(() => null);
  if (!body) return c.json({ error: '请求内容无效' }, 400);
  const user = c.get('user');
  if (user.role === 'photographer') {
    const mine = (existing.resources || []).some((r) => r.userId === user.id);
    if (!mine) return c.json({ error: '只能修改自己的档期' }, 403);
    if (body.startAt || body.endAt || body.resourceIds || body.totalCents !== undefined) {
      return c.json({ error: '摄影师只能更新预约状态或备注' }, 403);
    }
  }

  const startAt = body.startAt || existing.startAt;
  const endAt = body.endAt || existing.endAt;
  if (startAt >= endAt) return c.json({ error: '结束时间必须晚于开始时间' }, 400);
  const resourceIds: string[] = Array.isArray(body.resourceIds)
    ? body.resourceIds
    : (existing.resources || []).map((r) => r.id);
  if (body.startAt || body.endAt || body.resourceIds) {
    const conflicts = findBookingConflicts(resourceIds, startAt, endAt, bookingId);
    if (conflicts.length) {
      return c.json(
        {
          error: `该时段与「${conflicts[0].title}」冲突，请调整时间或人员`,
          conflicts,
        },
        409,
      );
    }
  }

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
    run(`UPDATE bookings SET ${fields.join(', ')} WHERE id = ?`, ...params);
    if (body.resourceIds !== undefined) {
      run('DELETE FROM booking_resources WHERE booking_id = ?', bookingId);
      for (const resourceId of resourceIds) {
        run('INSERT OR IGNORE INTO booking_resources (booking_id, resource_id, role) VALUES (?, ?, ?)', bookingId, resourceId, 'main');
      }
    }
    if (body.status === 'completed') {
      run('UPDATE customers SET last_visit_at = ?, updated_at = ? WHERE id = ?', existing.startAt, now(), existing.customerId);
    }
  });
  return c.json(getBooking(bookingId));
});

bookingsRoute.delete('/:id', requireRoles('owner', 'receptionist'), (c) => {
  const bookingId = c.req.param('id');
  if (!get('SELECT id FROM bookings WHERE id = ?', bookingId)) return c.json({ error: '预约不存在' }, 404);
  run("UPDATE bookings SET status = 'cancelled', updated_at = ? WHERE id = ?", now(), bookingId);
  return c.json({ ok: true });
});
