import { all, get, id, now, run } from './db.js';
import { mapBooking, mapResource } from './mappers.js';
import type { Booking, Resource, User } from '../shared/types.js';

// Apply the same field visibility to the calendar, dashboard and customer detail.
export function visibleBooking(booking: Booking, user: User): Booking {
  const result = { ...booking };
  if (!user.access?.clients) delete result.customer;
  if (!user.access?.finance) {
    result.totalCents = 0;
    result.depositCents = 0;
    delete result.paidCents;
  }
  return result;
}

// One bound JSON array keeps large calendars below SQLite's variable limit.
export function scheduleResources(rows: { id: string }[], kind: 'booking' | 'event') {
  const groups = new Map<string, Resource[]>();
  if (!rows.length) return groups;
  const resources = all(
    `SELECT link.${kind}_id AS parent_id, r.* FROM ${kind}_resources link
     JOIN resources r ON r.id = link.resource_id
     WHERE link.${kind}_id IN (SELECT value FROM json_each(?))
     ORDER BY link.${kind}_id, r.sort_order, r.id`,
    JSON.stringify(rows.map((row) => row.id)),
  );
  for (const row of resources) {
    const group = groups.get(row.parent_id) ?? [];
    group.push(mapResource(row));
    groups.set(row.parent_id, group);
  }
  return groups;
}

function mapBookings(rows: any[]) {
  const resources = scheduleResources(rows, 'booking');
  return rows.map((row) => mapBooking(row, resources.get(row.id)));
}

export function getBooking(bookingId: string): Booking | null {
  const row = get<any>(
    `SELECT b.*, c.name AS customer_name, c.phone AS customer_phone, c.level AS customer_level, c.tags AS customer_tags,
       COALESCE((SELECT SUM(p.amount_cents) FROM payments p JOIN orders o ON o.id = p.order_id
                 WHERE o.booking_id = b.id AND p.status = 'completed'), 0) AS paid_cents
     FROM bookings b JOIN customers c ON c.id = b.customer_id
     WHERE b.id = ?`,
    bookingId,
  );
  return row ? mapBookings([row])[0] : null;
}

export function listBookings(
  options: { userId?: string; from?: string; to?: string; customerId?: string; status?: string[]; limit?: number } = {},
): Booking[] {
  const where: string[] = ['1 = 1'];
  const params: any[] = [];
  if (options.userId) {
    where.push(
      'EXISTS(SELECT 1 FROM booking_resources br JOIN resources r ON br.resource_id=r.id WHERE br.booking_id=b.id AND r.user_id=?)',
    );
    params.push(options.userId);
  }
  if (options.from) {
    where.push('b.end_at > ?');
    params.push(options.from);
  }
  if (options.to) {
    where.push('b.start_at < ?');
    params.push(options.to);
  }
  if (options.customerId) {
    where.push('b.customer_id = ?');
    params.push(options.customerId);
  }
  if (options.status?.length) {
    where.push(`b.status IN (${options.status.map(() => '?').join(',')})`);
    params.push(...options.status);
  }
  const sql = `SELECT b.*, c.name AS customer_name, c.phone AS customer_phone, c.level AS customer_level, c.tags AS customer_tags,
      COALESCE((SELECT SUM(p.amount_cents) FROM payments p JOIN orders o ON o.id = p.order_id
                WHERE o.booking_id = b.id AND p.status = 'completed'), 0) AS paid_cents
    FROM bookings b JOIN customers c ON c.id = b.customer_id
    WHERE ${where.join(' AND ')}
    ORDER BY b.start_at ASC
    ${options.limit ? `LIMIT ${Number(options.limit)}` : ''}`;
  return mapBookings(all(sql, ...params));
}

export function findBookingConflicts(
  resourceIds: string[],
  startAt: string,
  endAt: string,
  excludeBookingId?: string,
): Booking[] {
  if (!resourceIds.length) return [];
  const placeholders = resourceIds.map(() => '?').join(',');
  const rows = all<any>(
    `SELECT DISTINCT b.*, c.name AS customer_name, c.phone AS customer_phone, c.level AS customer_level, c.tags AS customer_tags
     FROM bookings b
     JOIN booking_resources br ON br.booking_id = b.id
     JOIN customers c ON c.id = b.customer_id
     WHERE br.resource_id IN (${placeholders})
       AND b.status NOT IN ('cancelled', 'no_show')
       AND b.start_at < ? AND b.end_at > ?
       ${excludeBookingId ? 'AND b.id != ?' : ''}
     ORDER BY b.start_at`,
    ...resourceIds,
    endAt,
    startAt,
    ...(excludeBookingId ? [excludeBookingId] : []),
  );
  return mapBookings(rows);
}

export function customerWithStats(customerId: string) {
  return get<any>(
    `SELECT c.*,
       COALESCE((SELECT SUM(p.amount_cents) FROM payments p WHERE p.customer_id = c.id AND p.status = 'completed' AND p.kind != 'recharge'), 0) AS total_spent_cents,
       (SELECT COUNT(*) FROM bookings b WHERE b.customer_id = c.id AND b.status IN ('completed', 'confirmed', 'deposit_paid')) AS visit_count,
       COALESCE((SELECT SUM(mc.balance_cents) FROM member_cards mc WHERE mc.customer_id = c.id), 0) AS card_balance_cents
     FROM customers c WHERE c.id = ?`,
    customerId,
  );
}

export function insertLedger(params: {
  customerId: string;
  cardId?: string | null;
  orderId?: string | null;
  paymentId?: string | null;
  entryType: string;
  amountCents?: number;
  balanceAfterCents?: number;
  countDelta?: number;
  countAfter?: number;
  note?: string | null;
  createdBy?: string | null;
  createdAt?: string;
}) {
  run(
    `INSERT INTO ledger_entries (id, customer_id, card_id, order_id, payment_id, entry_type, amount_cents, balance_after_cents, count_delta, count_after, note, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id(),
    params.customerId,
    params.cardId || null,
    params.orderId || null,
    params.paymentId || null,
    params.entryType,
    params.amountCents || 0,
    params.balanceAfterCents || 0,
    params.countDelta || 0,
    params.countAfter || 0,
    params.note || null,
    params.createdBy || null,
    params.createdAt || now(),
  );
}

export function cardWithType(cardId: string) {
  return get<any>(
    `SELECT mc.*, ct.name AS type_name, ct.kind AS type_kind, ct.price_cents AS type_price_cents,
       ct.face_value_cents AS type_face_value_cents, ct.count_total AS type_count_total,
       ct.validity_days AS type_validity_days, ct.description AS type_description, ct.color AS type_color
     FROM member_cards mc JOIN card_types ct ON ct.id = mc.card_type_id
     WHERE mc.id = ?`,
    cardId,
  );
}
