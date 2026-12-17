import { Hono } from 'hono';
import { addDays, addMonths, format } from 'date-fns';
import { all, get } from '../db.js';
import type { AppEnv } from '../auth.js';
import { mapCustomer } from '../mappers.js';
import { listBookings, visibleBooking } from '../repo.js';
import type { DashboardData } from '../../shared/types.js';

export const dashboardRoute = new Hono<AppEnv>();

dashboardRoute.get('/', (c) => {
  const user = c.get('user'),
    a = user.access!;
  const personal = !a.allBookings;
  const current = new Date();
  const todayStr = format(current, 'yyyy-MM-dd');
  const tomorrow = format(addDays(current, 1), 'yyyy-MM-dd');
  const monthStart = format(current, 'yyyy-MM-01');
  const nextMonth = format(addMonths(current, 1), 'yyyy-MM-01');

  const todayBookings = listBookings({
    userId: personal ? user.id : undefined,
    from: `${todayStr} 00:00:00`,
    to: `${tomorrow} 00:00:00`,
  }).filter((booking) => booking.status !== 'cancelled' && booking.status !== 'no_show');

  const revenueTrend: DashboardData['revenueTrend'] = [];
  if (a.finance) {
    const daily = all<{ day: string; revenue: number }>(
      `SELECT substr(paid_at,1,10) AS day, SUM(amount_cents) AS revenue FROM payments
       WHERE method!='wallet' AND status='completed' AND paid_at>=? AND paid_at<? GROUP BY day`,
      format(addDays(current, -6), 'yyyy-MM-dd'),
      tomorrow,
    );
    const sums = new Map(daily.map((row) => [row.day, row.revenue]));
    for (let i = 6; i >= 0; i--) {
      const date = format(addDays(current, -i), 'yyyy-MM-dd');
      revenueTrend.push({ date, revenue: sums.get(date) ?? 0 });
    }
  }

  const todayNewCustomers = a.clients
    ? get('SELECT COUNT(*) AS n FROM customers WHERE created_at >= ? AND created_at < ?', todayStr, tomorrow).n
    : 0;

  const ownTasks = user.role === 'photographer';
  const pendingTasks = a.tasks
    ? get(
        "SELECT COUNT(*) AS n FROM tasks WHERE status!='done' AND (?=0 OR assignee_id=? OR assignee_id IS NULL)",
        Number(ownTasks),
        user.id,
      ).n
    : 0;
  const { monthRevenue, monthOrderCount } = a.finance
    ? get(
        `SELECT COALESCE(SUM(amount_cents), 0) AS monthRevenue, COUNT(DISTINCT order_id) AS monthOrderCount
         FROM payments WHERE method!='wallet' AND status='completed' AND paid_at>=? AND paid_at<?`,
        monthStart,
        nextMonth,
      )
    : { monthRevenue: 0, monthOrderCount: 0 };

  const monthBookings = get(
    "SELECT COUNT(*) AS n FROM bookings WHERE start_at>=? AND start_at<? AND status NOT IN ('cancelled', 'no_show')",
    monthStart,
    nextMonth,
  ).n;
  const customerCount = a.clients ? get('SELECT COUNT(*) AS n FROM customers').n : 0;

  const upcomingTasks = !a.tasks
    ? []
    : all<any>(
        `SELECT t.*, u.name AS assignee_name, u.avatar_color AS assignee_color,
       c.name AS customer_name, b.booking_no AS booking_no
     FROM tasks t LEFT JOIN users u ON u.id = t.assignee_id
     LEFT JOIN customers c ON c.id = t.customer_id LEFT JOIN bookings b ON b.id = t.booking_id
     WHERE t.status != 'done' AND (?=0 OR t.assignee_id=? OR t.assignee_id IS NULL) ORDER BY t.due_at ASC LIMIT 5`,
        Number(ownTasks),
        user.id,
      ).map((row) => ({
        id: row.id,
        bookingId: row.booking_id,
        customerId: row.customer_id,
        title: row.title,
        type: row.type,
        status: row.status,
        priority: row.priority,
        assigneeId: row.assignee_id,
        dueAt: row.due_at,
        notes: row.notes,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        completedAt: row.completed_at,
        assignee: row.assignee_name
          ? { id: row.assignee_id, name: row.assignee_name, avatarColor: row.assignee_color }
          : undefined,
        customerName: row.customer_name,
        bookingNo: row.booking_no,
      }));

  const recentCustomers = !a.clients
    ? []
    : all<any>(
        `SELECT c.*,
       COALESCE((SELECT SUM(p.amount_cents) FROM payments p WHERE p.customer_id = c.id AND p.status = 'completed' AND p.kind != 'recharge'), 0) AS total_spent_cents,
       (SELECT COUNT(*) FROM bookings b WHERE b.customer_id = c.id AND b.status IN ('completed', 'confirmed', 'deposit_paid')) AS visit_count,
       COALESCE((SELECT SUM(mc.balance_cents) FROM member_cards mc WHERE mc.customer_id = c.id), 0) AS card_balance_cents
     FROM customers c ORDER BY c.created_at DESC LIMIT 5`,
      ).map(mapCustomer);

  const activities: { id: string; text: string; time: string; type: string }[] = [];
  if (!personal && a.finance)
    all<any>(
      `SELECT p.id, p.amount_cents, p.paid_at AS time, c.name AS customer_name
     FROM payments p JOIN customers c ON c.id = p.customer_id
     WHERE p.status = 'completed' ORDER BY p.paid_at DESC LIMIT 4`,
    ).forEach((row) => {
      activities.push({
        id: row.id,
        text: `${row.customer_name} 完成收款 ${row.amount_cents < 0 ? '-' : ''}¥${Math.abs(row.amount_cents / 100).toLocaleString('zh-CN')}`,
        time: row.time,
        type: 'payment',
      });
    });
  if (!personal && a.clients)
    all<any>(
      `SELECT b.id, b.title, b.created_at AS time, c.name AS customer_name
     FROM bookings b JOIN customers c ON c.id = b.customer_id
     ORDER BY b.created_at DESC LIMIT 3`,
    ).forEach((row) => {
      activities.push({
        id: row.id,
        text: `新预约 · ${row.customer_name}「${row.title}」`,
        time: row.time,
        type: 'booking',
      });
    });
  if (!personal && a.clients)
    all<any>(
      `SELECT f.id, f.content, f.created_at AS time, c.name AS customer_name
     FROM followups f JOIN customers c ON c.id = f.customer_id
     ORDER BY f.created_at DESC LIMIT 2`,
    ).forEach((row) => {
      activities.push({ id: row.id, text: `${row.customer_name} · ${row.content}`, time: row.time, type: 'followup' });
    });
  activities.sort((a, b) => (a.time < b.time ? 1 : -1));

  const payload: DashboardData = {
    today: {
      bookings: todayBookings.length,
      revenueCents: revenueTrend.at(-1)?.revenue ?? 0,
      newCustomers: todayNewCustomers,
      pendingTasks,
    },
    month: {
      revenueCents: monthRevenue,
      bookings: monthBookings,
      customers: customerCount,
      avgOrderCents: monthOrderCount ? Math.round(monthRevenue / monthOrderCount) : 0,
    },
    todayBookings: todayBookings.map((b) => visibleBooking(b, user)),
    upcomingTasks,
    recentCustomers,
    revenueTrend,
    activity: activities.slice(0, 6),
  };
  if (personal)
    payload.activity = all(
      "SELECT id,message AS text,created_at AS time,'booking' AS type FROM notices WHERE user_id=? ORDER BY rowid DESC LIMIT 6",
      user.id,
    );
  return c.json(payload);
});
