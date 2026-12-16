import { HTTPException } from 'hono/http-exception';
import { Hono } from 'hono';
import { addMinutes, format, isMatch, parseISO } from 'date-fns';
import { all, businessNo, get, id, now, run, transaction, audit } from './db.js';
import { type AppEnv, allow } from './auth.js';
import { jobName, stages } from '../shared/options.js';
import { findBookingConflicts } from './repo.js';
import type { Project, User } from '../shared/types.js';

export function check(ok: unknown, message: string, status: 400 | 403 | 409 = 400): asserts ok {
  if (!ok) throw new HTTPException(status, { message });
}
export function syncStaff() {
  run(`INSERT INTO resources(id,name,type,color,user_id,active,sort_order)
 SELECT 'staff-'||id,name,'photographer',avatar_color,id,1,10 FROM users u WHERE active=1 AND NOT EXISTS(SELECT 1 FROM resources r WHERE r.user_id=u.id)`);
}
export function notify(uid: string, message: string) {
  run('INSERT INTO notices(id,user_id,message,created_at) VALUES(?,?,?,?)', id(), uid, message, now());
}
export function validateSlot(resources: string[], start: string, end: string, exclude?: string) {
  check(
    Array.isArray(resources) &&
      resources.every((x) => typeof x === 'string' && get('SELECT 1 FROM resources WHERE id=? AND active=1', x)),
    '参与人员或场地不可用',
  );
  check(
    [start, end].every((t) => typeof t === 'string' && isMatch(t, 'yyyy-MM-dd HH:mm:ss')) && start < end,
    '请检查开始和结束时间',
  );
  if (!resources.length) return;
  const hit =
    all(
      `SELECT e.title FROM events e JOIN event_resources r ON r.event_id=e.id WHERE r.resource_id IN (${resources.map(() => '?')}) AND e.start_at<? AND e.end_at>?`,
      ...resources,
      end,
      start,
    )[0] || findBookingConflicts(resources, start, end, exclude)[0];
  check(!hit, '参与人员或场地已有安排，请更换时段', 409);
}
export function linkOrder(
  oid: string,
  customer: string,
  booking: string | null,
  total: number,
  title: string,
  body: any,
  user: User,
) {
  if (booking) {
    const b = get('SELECT * FROM bookings WHERE id=? AND customer_id=?', booking, customer);
    check(b && !['cancelled', 'no_show'].includes(b.status), '预约不可用或客户不匹配');
    check(total >= b.deposit_cents, '订单金额不能低于约定定金');
    run('UPDATE bookings SET total_cents=?,updated_at=? WHERE id=?', total, now(), booking);
    check(
      !get('SELECT id FROM orders WHERE booking_id=? AND id!=? AND status!=?', booking, oid, 'cancelled'),
      '该预约已关联订单，请直接收款',
      409,
    );
  } else {
    const resources: string[] = body.resourceIds || [];
    const start = body.startAt || now();
    check(typeof start === 'string' && isMatch(start, 'yyyy-MM-dd HH:mm:ss'), '请填写有效排期时间');
    const end = body.endAt || format(addMinutes(parseISO(start), 60), 'yyyy-MM-dd HH:mm:ss');
    validateSlot(resources, start, end);
    booking = id();
    run(
      `INSERT INTO bookings (id,booking_no,customer_id,title,type,status,start_at,end_at,total_cents,created_by,created_at,updated_at)
 VALUES (?,?,?,?,'other','confirmed',?,?,?,?,?,?)`,
      booking,
      businessNo('BK'),
      customer,
      title,
      start,
      end,
      total,
      user.id,
      now(),
      now(),
    );
    for (const rid of new Set(resources))
      run('INSERT INTO booking_resources(booking_id,resource_id) VALUES(?,?)', booking, rid);
    run('UPDATE orders SET booking_id=? WHERE id=?', booking, oid);
  }
  const staff = all(
    `SELECT DISTINCT u.* FROM booking_resources br JOIN resources r ON r.id=br.resource_id JOIN users u ON u.id=r.user_id WHERE br.booking_id=? AND u.active=1 ORDER BY br.rowid`,
    booking,
  );
  const owners = stages.map((_, i) => body.owners?.[i] || staff[0]?.id || user.id);
  for (const uid of new Set<string>(owners)) {
    const u = get('SELECT * FROM users WHERE id=? AND active=1', uid);
    check(u, '阶段负责人不可用');
    if (!staff.some((s) => s.id === uid)) staff.push(u);
  }
  check(staff.reduce((n, s) => n + s.rate, 0) <= 10000, '参与人员分成合计超过 100%，请调整比例');
  run('INSERT INTO projects(order_id,owners) VALUES(?,?)', oid, JSON.stringify(owners));
  for (const s of staff) {
    run('INSERT INTO participants VALUES(?,?,?,?)', oid, s.id, s.job || jobName(s.role), s.rate);
    notify(s.id, `新项目 · ${title}。前期负责人为 ${staff.find((x) => x.id === owners[0]).name}`);
  }
}
export const workRoute = new Hono<AppEnv>();
workRoute.get('/notices', (c) =>
  c.json(
    all(
      'SELECT id,message,created_at AS time,seen FROM notices WHERE user_id=? ORDER BY rowid DESC LIMIT 50',
      c.get('user').id,
    ),
  ),
);
workRoute.post('/notices/read', (c) => {
  run('UPDATE notices SET seen=1 WHERE user_id=?', c.get('user').id);
  return c.json({ ok: true });
});
workRoute.get('/projects', allow('tasks'), (c) => {
  const u = c.get('user');
  const names = new Map(all('SELECT id,name FROM users').map((s) => [s.id, s.name]));
  const rows = all(
    `SELECT p.*,o.order_no,b.title,b.start_at,b.id AS bid FROM projects p JOIN orders o ON o.id=p.order_id JOIN bookings b ON b.id=o.booking_id
 WHERE b.status NOT IN ('cancelled','no_show') AND o.status!='cancelled'
 ${u.role === 'owner' || u.access?.allBookings ? '' : 'AND EXISTS(SELECT 1 FROM participants t WHERE t.order_id=p.order_id AND t.user_id=?)'}
 ORDER BY b.start_at`,
    ...(u.role === 'owner' || u.access?.allBookings ? [] : [u.id]),
  );
  return c.json(
    rows.map((r): Project => {
      const owners: string[] = JSON.parse(r.owners),
        completed: string[] = JSON.parse(r.completed);
      return {
        id: r.order_id,
        title: r.title,
        orderNo: r.order_no,
        bookingId: r.bid,
        startAt: r.start_at,
        owners,
        completed,
        names: owners.map((k) => names.get(k)),
        stage: completed.length,
      };
    }),
  );
});
workRoute.post('/projects/:id/complete', allow('tasks'), async (c) => {
  const body = await c.req.json().catch(() => null);
  const uid = c.get('user').id,
    oid = c.req.param('id');
  transaction(() => {
    const project = get(
      `SELECT p.*,b.title,b.id AS bid FROM projects p JOIN orders o ON o.id=p.order_id JOIN bookings b ON b.id=o.booking_id WHERE o.id=? AND b.status NOT IN ('cancelled','no_show') AND o.status!='cancelled'`,
      oid,
    );
    check(project, '项目不存在或已取消');
    const done = JSON.parse(project.completed),
      owners = JSON.parse(project.owners),
      i = done.length;
    check(i < 4 && i === body?.stage, '进度已变更，请刷新', 409);
    check(owners[i] === uid || c.get('user').role === 'owner', '请由当前负责人完成', 403);
    done.push(now());
    run('UPDATE projects SET completed=? WHERE order_id=?', JSON.stringify(done), oid);
    audit(uid, 'complete', 'project', oid, { stage: i });
    if (i < 3) notify(owners[i + 1], `${project.title} · 请完成${stages[i + 1]}`);
    else {
      run("UPDATE bookings SET status='completed',updated_at=? WHERE id=?", now(), project.bid);
      run('UPDATE customers SET last_visit_at=? WHERE id=(SELECT customer_id FROM orders WHERE id=?)', now(), oid);
      for (const t of all('SELECT user_id FROM participants WHERE order_id=?', oid))
        notify(t.user_id, project.title + ' · 已交付');
    }
  });
  return c.json({ ok: true });
});
