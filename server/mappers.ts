import { parseTags, toBool } from './db.js';
import type {
  Booking,
  CardType,
  Customer,
  Followup,
  LedgerEntry,
  MemberCard,
  Order,
  Payment,
  Resource,
  Task,
} from '../shared/types.js';

export function mapCustomer(row: any): Customer {
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    wechat: row.wechat,
    gender: row.gender,
    birthday: row.birthday,
    source: row.source,
    level: row.level,
    tags: parseTags(row.tags),
    notes: row.notes,
    lastVisitAt: row.last_visit_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    stats:
      row.total_spent_cents !== undefined
        ? {
            totalSpentCents: Number(row.total_spent_cents || 0),
            visitCount: Number(row.visit_count || 0),
            cardBalanceCents: Number(row.card_balance_cents || 0),
            lastVisitAt: row.last_visit_at,
          }
        : undefined,
  };
}

export function mapCardType(row: any): CardType {
  return {
    id: row.id,
    name: row.name,
    kind: row.kind,
    priceCents: row.price_cents,
    faceValueCents: row.face_value_cents,
    countTotal: row.count_total,
    validityDays: row.validity_days,
    description: row.description,
    color: row.color,
    active: toBool(row.active),
    createdAt: row.created_at,
  };
}

export function mapMemberCard(row: any): MemberCard {
  return {
    id: row.id,
    cardNo: row.card_no,
    customerId: row.customer_id,
    cardTypeId: row.card_type_id,
    balanceCents: row.balance_cents,
    remainingCount: row.remaining_count,
    status: row.status,
    issuedAt: row.issued_at,
    expiresAt: row.expires_at,
    note: row.note,
    cardType: row.type_name
      ? {
          id: row.card_type_id,
          name: row.type_name,
          kind: row.type_kind,
          priceCents: row.type_price_cents,
          faceValueCents: row.type_face_value_cents,
          countTotal: row.type_count_total,
          validityDays: row.type_validity_days,
          description: row.type_description,
          color: row.type_color,
          active: true,
        }
      : undefined,
  };
}

export function mapResource(row: any): Resource {
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    color: row.color,
    userId: row.user_id,
    active: toBool(row.active),
    sortOrder: row.sort_order,
  };
}

export function mapBooking(row: any, resources: Resource[] = []): Booking {
  return {
    id: row.id,
    category: row.category,
    bookingNo: row.booking_no,
    customerId: row.customer_id,
    title: row.title,
    type: row.type,
    status: row.status,
    startAt: row.start_at,
    endAt: row.end_at,
    location: row.location,
    notes: row.notes,
    totalCents: row.total_cents,
    depositCents: row.deposit_cents,
    source: row.source,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    paidCents: Number(row.paid_cents || 0),
    customer: row.customer_name
      ? {
          id: row.customer_id,
          name: row.customer_name,
          phone: row.customer_phone,
          level: row.customer_level,
          tags: parseTags(row.customer_tags),
        }
      : undefined,
    resources,
  };
}

export function mapOrder(row: any, items: any[] = [], payments: Payment[] = []): Order {
  return {
    id: row.id,
    orderNo: row.order_no,
    customerId: row.customer_id,
    bookingId: row.booking_id,
    type: row.type,
    status: row.status,
    totalCents: row.total_cents,
    discountCents: row.discount_cents,
    paidCents: row.paid_cents,
    note: row.note,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    customer: row.customer_name
      ? {
          id: row.customer_id,
          name: row.customer_name,
          phone: row.customer_phone,
          level: row.customer_level,
        }
      : undefined,
    items: items.map((item) => ({
      id: item.id,
      name: item.name,
      qty: item.qty,
      unitPriceCents: item.unit_price_cents,
      totalCents: item.total_cents,
      kind: item.kind,
    })),
    payments,
  };
}

export function mapPayment(row: any): Payment {
  return {
    id: row.id,
    paymentNo: row.payment_no,
    orderId: row.order_id,
    customerId: row.customer_id,
    amountCents: row.amount_cents,
    method: row.method,
    kind: row.kind,
    status: row.status,
    paidAt: row.paid_at,
    receivedBy: row.received_by,
    note: row.note,
    customerName: row.customer_name,
    orderNo: row.order_no,
  };
}

export function mapLedger(row: any): LedgerEntry {
  return {
    id: row.id,
    customerId: row.customer_id,
    cardId: row.card_id,
    orderId: row.order_id,
    paymentId: row.payment_id,
    entryType: row.entry_type,
    amountCents: row.amount_cents,
    balanceAfterCents: row.balance_after_cents,
    countDelta: row.count_delta,
    countAfter: row.count_after,
    note: row.note,
    createdAt: row.created_at,
    customerName: row.customer_name,
    cardName: row.card_name,
  };
}

export function mapFollowup(row: any): Followup {
  return {
    id: row.id,
    customerId: row.customer_id,
    type: row.type,
    content: row.content,
    nextAt: row.next_at,
    createdBy: row.created_by,
    createdAt: row.created_at,
    userName: row.user_name,
  };
}

export function mapTask(row: any): Task {
  return {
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
  };
}
