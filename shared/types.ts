export type Role = 'owner' | 'receptionist' | 'photographer';

export type BookingStatus = 'pending' | 'confirmed' | 'deposit_paid' | 'completed' | 'cancelled' | 'no_show';

export type OrderStatus = 'pending' | 'partial' | 'paid' | 'refunded' | 'cancelled';
export type PaymentMethod = 'wechat' | 'alipay' | 'cash' | 'bank' | 'card' | 'wallet';
export type PaymentKind = 'deposit' | 'balance' | 'recharge' | 'refund';
export type TaskStatus = 'todo' | 'doing' | 'done';
export type TaskPriority = 'low' | 'normal' | 'high';

export interface User {
  id: string;
  job?: string;
  rate?: number;
  access?: Access;
  widgets?: string[];
  username: string;
  name: string;
  role: Role;
  phone?: string | null;
  avatarColor: string;
  active: boolean;
  createdAt?: string;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  wechat?: string | null;
  gender?: string | null;
  birthday?: string | null;
  source?: string | null;
  level: 'normal' | 'vip';
  tags: string[];
  notes?: string | null;
  lastVisitAt?: string | null;
  createdAt: string;
  updatedAt: string;
  stats?: {
    totalSpentCents: number;
    visitCount: number;
    cardBalanceCents: number;
    lastVisitAt?: string | null;
  };
}

export interface CardType {
  id: string;
  name: string;
  kind: 'stored_value' | 'count';
  priceCents: number;
  faceValueCents: number;
  countTotal: number;
  validityDays: number;
  description?: string | null;
  color: string;
  active: boolean;
  createdAt?: string;
}

export interface MemberCard {
  id: string;
  cardNo: string;
  customerId: string;
  cardTypeId: string;
  balanceCents: number;
  remainingCount: number;
  status: 'active' | 'expired' | 'frozen' | 'used_up';
  issuedAt: string;
  expiresAt?: string | null;
  note?: string | null;
  cardType?: CardType;
}

export interface Package {
  id: string;
  name: string;
  category?: string | null;
  priceCents: number;
  description?: string | null;
  items: { name: string; qty: number }[];
  color: string;
  active: boolean;
  createdAt?: string;
}

export interface Resource {
  id: string;
  name: string;
  type: 'photographer' | 'studio' | 'makeup';
  color: string;
  userId?: string | null;
  active: boolean;
  sortOrder?: number;
}

export interface Booking {
  id: string;
  category?: string;
  bookingNo: string;
  customerId: string;
  title: string;
  type: string;
  status: BookingStatus;
  startAt: string;
  endAt: string;
  location?: string | null;
  notes?: string | null;
  totalCents: number;
  depositCents: number;
  source?: string | null;
  createdBy?: string | null;
  createdAt: string;
  updatedAt: string;
  customer?: Pick<Customer, 'id' | 'name' | 'phone' | 'level' | 'tags'>;
  resources?: Resource[];
  paidCents?: number;
}

export interface OrderItem {
  id: string;
  name: string;
  qty: number;
  unitPriceCents: number;
  totalCents: number;
  kind: string;
}

export interface Order {
  id: string;
  orderNo: string;
  customerId: string;
  bookingId?: string | null;
  type: string;
  status: OrderStatus;
  totalCents: number;
  discountCents: number;
  paidCents: number;
  note?: string | null;
  createdAt: string;
  updatedAt: string;
  customer?: Pick<Customer, 'id' | 'name' | 'phone' | 'level'>;
  items?: OrderItem[];
  payments?: Payment[];
}

export interface Payment {
  id: string;
  paymentNo: string;
  orderId?: string | null;
  customerId: string;
  amountCents: number;
  method: PaymentMethod;
  kind: PaymentKind;
  status: 'completed' | 'refunded';
  paidAt: string;
  receivedBy?: string | null;
  note?: string | null;
  customerName?: string;
  orderNo?: string | null;
}

export interface LedgerEntry {
  id: string;
  customerId: string;
  cardId?: string | null;
  orderId?: string | null;
  paymentId?: string | null;
  entryType: 'recharge' | 'consume' | 'refund' | 'adjust' | 'issue';
  amountCents: number;
  balanceAfterCents: number;
  countDelta: number;
  countAfter: number;
  note?: string | null;
  createdAt: string;
  customerName?: string;
  cardName?: string;
}

export interface Task {
  id: string;
  bookingId?: string | null;
  customerId?: string | null;
  title: string;
  type: 'shoot' | 'edit' | 'deliver' | 'followup' | 'other';
  status: TaskStatus;
  priority: TaskPriority;
  assigneeId?: string | null;
  dueAt?: string | null;
  notes?: string | null;
  createdAt: string;
  updatedAt: string;
  completedAt?: string | null;
  assignee?: Pick<User, 'id' | 'name' | 'avatarColor'>;
  customerName?: string;
  bookingNo?: string;
}

export interface Followup {
  id: string;
  customerId: string;
  type: 'call' | 'wechat' | 'visit' | 'note';
  content: string;
  nextAt?: string | null;
  createdBy?: string | null;
  createdAt: string;
  userName?: string;
}

export interface CashSession {
  id: string;
  sessionDate: string;
  openingCents: number;
  closingCents: number;
  note?: string | null;
  closedBy?: string | null;
  closedAt?: string | null;
}

export interface DashboardData {
  today: {
    bookings: number;
    revenueCents: number;
    newCustomers: number;
    pendingTasks: number;
  };
  month: {
    revenueCents: number;
    bookings: number;
    customers: number;
    avgOrderCents: number;
  };
  todayBookings: Booking[];
  upcomingTasks: Task[];
  recentCustomers: Customer[];
  revenueTrend: { date: string; revenue: number }[];
  activity: { id: string; text: string; time: string; type: string }[];
}

export interface ReportData {
  commissions: Commission[];
  sources: { name: string; count: number }[];
  range: { from: string; to: string };
  summary: {
    revenueCents: number;
    refundCents: number;
    orderCount: number;
    bookingCount: number;
    newCustomers: number;
    customerCount: number;
    avgOrderCents: number;
  };
  revenueTrend: { date: string; revenue: number; refund: number }[];
  paymentMethods: { method: string; amountCents: number }[];
  bookingTypes: { type: string; count: number }[];
  topCustomers: { id: string; name: string; totalCents: number }[];
  staffStats: { id: string; name: string; bookings: number; revenueCents: number }[];
}

export interface ApiError {
  error: string;
  detail?: string;
}

export type Access = Record<
  'clients' | 'editClients' | 'cards' | 'catalog' | 'schedule' | 'allBookings' | 'tasks' | 'finance' | 'reports' | 'export',
  boolean
>;
export interface Commission {
  orderNo: string;
  project: string;
  name: string;
  job: string;
  rate: number;
  net: number;
  share: number;
}
export type Category = { name: string; color: string; internal: boolean };
export type Project = {
  id: string;
  title: string;
  bookingId: string;
  startAt: string;
  orderNo: string;
  stage: number;
  owners: string[];
  names: string[];
  completed: string[];
};
export type Release = { version: string; date: string; notes: string; url?: string };
export type UpdateInfo = {
  current: string;
  revision: string;
  builtAt: string;
  latest: string;
  checkedAt: string;
  previous: string;
  enabled: boolean;
  available: boolean;
  message: string;
  state: string;
  error: string;
  url: string;
  featured: Release;
  history: Release[];
  page: number;
  total: number;
  size: number;
};
