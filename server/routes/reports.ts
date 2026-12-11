import { Hono } from 'hono';
import { eachDayOfInterval, format, parseISO } from 'date-fns';
import { all, today } from '../db.js';
import { requireRoles, type AppEnv } from '../auth.js';
import type { ReportData } from '../../shared/types.js';

export const reportsRoute = new Hono<AppEnv>();
reportsRoute.use('*', requireRoles('owner', 'receptionist'));

reportsRoute.get('/', (c) => {
  const from = c.req.query('from') || `${today().slice(0, 8)}01`;
  const to = c.req.query('to') || today();

  const payments = all<any>(
    `SELECT p.*, c.name AS customer_name FROM payments p JOIN customers c ON c.id = p.customer_id
     WHERE p.status = 'completed' AND date(p.paid_at) >= date(?) AND date(p.paid_at) <= date(?)`,
    from,
    to,
  );
  let revenue = 0;
  let refund = 0;
  const methodMap: Record<string, number> = {};
  const customerMap: Record<string, { id: string; name: string; totalCents: number }> = {};
  for (const p of payments) {
    if (p.amount_cents < 0 || p.kind === 'refund') {
      refund += Math.abs(p.amount_cents);
    } else {
      revenue += p.amount_cents;
      methodMap[p.method] = (methodMap[p.method] || 0) + p.amount_cents;
      const entry = customerMap[p.customer_id] || { id: p.customer_id, name: p.customer_name, totalCents: 0 };
      entry.totalCents += p.amount_cents;
      customerMap[p.customer_id] = entry;
    }
  }

  const orderCount = all<any>(
    'SELECT COUNT(*) AS n FROM orders WHERE date(created_at) >= date(?) AND date(created_at) <= date(?)',
    from,
    to,
  )[0].n;
  const bookingCount = all<any>(
    "SELECT COUNT(*) AS n FROM bookings WHERE date(start_at) >= date(?) AND date(start_at) <= date(?) AND status NOT IN ('cancelled', 'no_show')",
    from,
    to,
  )[0].n;
  const newCustomers = all<any>(
    'SELECT COUNT(*) AS n FROM customers WHERE date(created_at) >= date(?) AND date(created_at) <= date(?)',
    from,
    to,
  )[0].n;
  const customerCount = all<any>('SELECT COUNT(*) AS n FROM customers')[0].n;

  const days = eachDayOfInterval({ start: parseISO(from), end: parseISO(to) }).slice(0, 62);
  const revenueTrend = days.map((day) => {
    const date = format(day, 'yyyy-MM-dd');
    const dayPayments = payments.filter((p) => p.paid_at.slice(0, 10) === date);
    const dayRevenue = dayPayments.filter((p) => p.amount_cents > 0 && p.kind !== 'refund').reduce((s, p) => s + p.amount_cents, 0);
    const dayRefund = dayPayments.filter((p) => p.amount_cents < 0 || p.kind === 'refund').reduce((s, p) => s + Math.abs(p.amount_cents), 0);
    return { date, revenue: dayRevenue, refund: dayRefund };
  });

  const bookingTypes = all<any>(
    `SELECT type, COUNT(*) AS count FROM bookings
     WHERE date(start_at) >= date(?) AND date(start_at) <= date(?) AND status NOT IN ('cancelled', 'no_show')
     GROUP BY type ORDER BY count DESC`,
    from,
    to,
  ).map((row) => ({ type: row.type, count: row.count }));

  const staffStats = all<any>(
    `SELECT u.id, u.name, COUNT(DISTINCT b.id) AS bookings,
       COALESCE(SUM(CASE WHEN b.status = 'completed' THEN b.total_cents ELSE 0 END), 0) AS revenue_cents
     FROM users u
     LEFT JOIN resources r ON r.user_id = u.id
     LEFT JOIN booking_resources br ON br.resource_id = r.id
     LEFT JOIN bookings b ON b.id = br.booking_id AND date(b.start_at) >= date(?) AND date(b.start_at) <= date(?)
     WHERE u.role = 'photographer' AND u.active = 1
     GROUP BY u.id, u.name`,
    from,
    to,
  ).map((row) => ({ id: row.id, name: row.name, bookings: row.bookings, revenueCents: row.revenue_cents }));

  const payload: ReportData = {
    range: { from, to },
    summary: {
      revenueCents: revenue,
      refundCents: refund,
      orderCount,
      bookingCount,
      newCustomers,
      customerCount,
      avgOrderCents: orderCount ? Math.round(revenue / orderCount) : 0,
    },
    revenueTrend,
    paymentMethods: Object.entries(methodMap).map(([method, amountCents]) => ({ method, amountCents })),
    bookingTypes,
    topCustomers: Object.values(customerMap).sort((a, b) => b.totalCents - a.totalCents).slice(0, 6),
    staffStats,
  };
  return c.json(payload);
});
