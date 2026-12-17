import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { format, addDays } from 'date-fns';

export const DATA_DIR = process.env.DATA_DIR || path.resolve(process.cwd(), 'data');
mkdirSync(DATA_DIR, { recursive: true });

export const db = new DatabaseSync(path.join(DATA_DIR, 'lumina.db'));

// WAL 在部分环境（老内核的 overlayfs、NFS/ossfs 等网络盘）会直接抛 SQLITE_IOERR。
// 这种情况不该让整个应用起不来：退回 DELETE journal 模式继续可用，只是并发写入性能略降。
try {
  db.exec('PRAGMA journal_mode = WAL;');
} catch (walError) {
  const detail = walError instanceof Error ? walError.message : String(walError);
  console.warn(`[db] 无法启用 WAL（DATA_DIR=${DATA_DIR}）：${detail}`);
  console.warn('[db] 退回 DELETE journal 模式，功能不受影响，仅并发写入性能下降');
  try {
    db.exec('PRAGMA journal_mode = DELETE;');
  } catch (fallbackError) {
    console.warn(
      `[db] 退回 DELETE journal 仍然失败：${fallbackError instanceof Error ? fallbackError.message : String(fallbackError)}`,
    );
  }
}

db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA busy_timeout = 5000;');
db.exec('PRAGMA synchronous = NORMAL;');

export const id = () => randomUUID();
export const now = () => format(new Date(), 'yyyy-MM-dd HH:mm:ss');
export const today = () => format(new Date(), 'yyyy-MM-dd');
export const at = (dayOffset: number, hour = 10, minute = 0) =>
  format(
    addDays(new Date(), dayOffset),
    `yyyy-MM-dd ${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00`,
  );

export function all<T = any>(sql: string, ...params: any[]): T[] {
  return db.prepare(sql).all(...(params as any[])) as T[];
}

export function get<T = any>(sql: string, ...params: any[]): T | undefined {
  return db.prepare(sql).get(...(params as any[])) as T | undefined;
}

export function run(sql: string, ...params: any[]) {
  return db.prepare(sql).run(...(params as any[]));
}

export function transaction<T>(fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function getSetting<T = any>(key: string, fallback: T): T {
  const row = get<{ value: string }>('SELECT value FROM settings WHERE key = ?', key);
  if (!row) return fallback;
  try {
    return JSON.parse(row.value) as T;
  } catch {
    return fallback;
  }
}

export function setSetting(key: string, value: unknown) {
  run(
    `INSERT INTO settings (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    key,
    JSON.stringify(value),
  );
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS update_jobs(
 id INTEGER PRIMARY KEY AUTOINCREMENT,action TEXT NOT NULL,source TEXT NOT NULL,target TEXT NOT NULL,
 status TEXT NOT NULL,message TEXT NOT NULL,created INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS schema_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'receptionist',
  phone TEXT,
  avatar_color TEXT NOT NULL DEFAULT '#B2603C',
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS customers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  wechat TEXT,
  gender TEXT,
  birthday TEXT,
  source TEXT,
  level TEXT NOT NULL DEFAULT 'normal',
  tags TEXT NOT NULL DEFAULT '[]',
  notes TEXT,
  last_visit_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_customers_created_at ON customers(created_at);
CREATE INDEX IF NOT EXISTS idx_customers_updated_at ON customers(updated_at);
CREATE INDEX IF NOT EXISTS idx_customers_phone ON customers(phone);
CREATE INDEX IF NOT EXISTS idx_customers_name ON customers(name);

CREATE TABLE IF NOT EXISTS card_types (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL,
  price_cents INTEGER NOT NULL DEFAULT 0,
  face_value_cents INTEGER NOT NULL DEFAULT 0,
  count_total INTEGER NOT NULL DEFAULT 0,
  validity_days INTEGER NOT NULL DEFAULT 365,
  description TEXT,
  color TEXT NOT NULL DEFAULT '#B2603C',
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS member_cards (
  id TEXT PRIMARY KEY,
  card_no TEXT NOT NULL UNIQUE,
  customer_id TEXT NOT NULL REFERENCES customers(id),
  card_type_id TEXT NOT NULL REFERENCES card_types(id),
  balance_cents INTEGER NOT NULL DEFAULT 0,
  remaining_count INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active',
  issued_at TEXT NOT NULL,
  expires_at TEXT,
  note TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_member_cards_customer ON member_cards(customer_id);

CREATE TABLE IF NOT EXISTS packages (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT,
  price_cents INTEGER NOT NULL,
  description TEXT,
  items TEXT NOT NULL DEFAULT '[]',
  color TEXT NOT NULL DEFAULT '#C3A268',
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS resources (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '#B2603C',
  user_id TEXT REFERENCES users(id),
  active INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS bookings (
  id TEXT PRIMARY KEY,
  booking_no TEXT NOT NULL UNIQUE,
  customer_id TEXT NOT NULL REFERENCES customers(id),
  title TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'portrait',
  status TEXT NOT NULL DEFAULT 'pending',
  start_at TEXT NOT NULL,
  end_at TEXT NOT NULL,
  location TEXT,
  notes TEXT,
  total_cents INTEGER NOT NULL DEFAULT 0,
  deposit_cents INTEGER NOT NULL DEFAULT 0,
  source TEXT,
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_bookings_created_at ON bookings(created_at);
CREATE INDEX IF NOT EXISTS idx_bookings_start ON bookings(start_at);
CREATE INDEX IF NOT EXISTS idx_bookings_customer ON bookings(customer_id);

CREATE TABLE IF NOT EXISTS booking_resources (
  booking_id TEXT NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  resource_id TEXT NOT NULL REFERENCES resources(id),
  role TEXT NOT NULL DEFAULT 'main',
  PRIMARY KEY (booking_id, resource_id)
);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  order_no TEXT NOT NULL UNIQUE,
  customer_id TEXT NOT NULL REFERENCES customers(id),
  booking_id TEXT REFERENCES bookings(id),
  type TEXT NOT NULL DEFAULT 'package',
  status TEXT NOT NULL DEFAULT 'pending',
  total_cents INTEGER NOT NULL DEFAULT 0,
  discount_cents INTEGER NOT NULL DEFAULT 0,
  paid_cents INTEGER NOT NULL DEFAULT 0,
  note TEXT,
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders(created_at);
CREATE INDEX IF NOT EXISTS idx_orders_customer ON orders(customer_id);

CREATE TABLE IF NOT EXISTS order_items (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  qty INTEGER NOT NULL DEFAULT 1,
  unit_price_cents INTEGER NOT NULL DEFAULT 0,
  total_cents INTEGER NOT NULL DEFAULT 0,
  kind TEXT NOT NULL DEFAULT 'service'
);

CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  payment_no TEXT NOT NULL UNIQUE,
  order_id TEXT REFERENCES orders(id),
  customer_id TEXT NOT NULL REFERENCES customers(id),
  amount_cents INTEGER NOT NULL,
  method TEXT NOT NULL DEFAULT 'wechat',
  kind TEXT NOT NULL DEFAULT 'balance',
  status TEXT NOT NULL DEFAULT 'completed',
  paid_at TEXT NOT NULL,
  received_by TEXT REFERENCES users(id),
  note TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_payments_paid_at ON payments(paid_at);

CREATE TABLE IF NOT EXISTS ledger_entries (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES customers(id),
  card_id TEXT REFERENCES member_cards(id),
  order_id TEXT REFERENCES orders(id),
  payment_id TEXT REFERENCES payments(id),
  entry_type TEXT NOT NULL,
  amount_cents INTEGER NOT NULL DEFAULT 0,
  balance_after_cents INTEGER NOT NULL DEFAULT 0,
  count_delta INTEGER NOT NULL DEFAULT 0,
  count_after INTEGER NOT NULL DEFAULT 0,
  note TEXT,
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ledger_customer ON ledger_entries(customer_id);

CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  booking_id TEXT REFERENCES bookings(id),
  customer_id TEXT REFERENCES customers(id),
  title TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'shoot',
  status TEXT NOT NULL DEFAULT 'todo',
  priority TEXT NOT NULL DEFAULT 'normal',
  assignee_id TEXT REFERENCES users(id),
  due_at TEXT,
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  completed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);

CREATE TABLE IF NOT EXISTS followups (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES customers(id),
  type TEXT NOT NULL DEFAULT 'note',
  content TEXT NOT NULL,
  next_at TEXT,
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_followups_created_at ON followups(created_at);
CREATE INDEX IF NOT EXISTS idx_followups_customer ON followups(customer_id);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id),
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_id TEXT,
  detail TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS cash_sessions (
  id TEXT PRIMARY KEY,
  session_date TEXT NOT NULL UNIQUE,
  opening_cents INTEGER NOT NULL DEFAULT 0,
  closing_cents INTEGER NOT NULL DEFAULT 0,
  note TEXT,
  closed_by TEXT REFERENCES users(id),
  closed_at TEXT
);
`;

// Append backward-compatible changes in order. All pending steps share a
// transaction so a failed upgrade cannot leave a partly migrated database.
const migrations: [number, string][] = [
  [
    2,
    `
      ALTER TABLE users ADD COLUMN job TEXT NOT NULL DEFAULT '';
      ALTER TABLE users ADD COLUMN rate INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE bookings ADD COLUMN category TEXT NOT NULL DEFAULT '预约';
      CREATE TABLE schedule_categories(name TEXT PRIMARY KEY,color TEXT NOT NULL,internal INTEGER NOT NULL);
      INSERT INTO schedule_categories VALUES ('预约','#39845c',0),('外派','#db7924',1),('请假','#c94b48',1);
      CREATE TABLE events(id TEXT PRIMARY KEY,title TEXT NOT NULL,category TEXT REFERENCES schedule_categories(name),start_at TEXT NOT NULL,end_at TEXT NOT NULL,notes TEXT,location TEXT);
      CREATE TABLE event_resources(event_id TEXT REFERENCES events(id) ON DELETE CASCADE,resource_id TEXT REFERENCES resources(id),PRIMARY KEY(event_id,resource_id));
      CREATE TABLE projects(order_id TEXT PRIMARY KEY REFERENCES orders(id), owners TEXT NOT NULL, completed TEXT NOT NULL DEFAULT '[]');
      CREATE TABLE participants(order_id TEXT REFERENCES orders(id),user_id TEXT REFERENCES users(id),job TEXT,rate INTEGER, PRIMARY KEY(order_id,user_id));
      CREATE TABLE notices(id TEXT PRIMARY KEY,user_id TEXT REFERENCES users(id), message TEXT NOT NULL,created_at TEXT,seen INTEGER DEFAULT 0);
      CREATE INDEX idx_notice_user ON notices(user_id,seen);
      CREATE INDEX idx_payments_order ON payments(order_id);
      CREATE INDEX idx_payments_customer ON payments(customer_id);
      CREATE INDEX idx_orders_booking ON orders(booking_id);
      CREATE INDEX idx_items_order ON order_items(order_id);
      INSERT INTO schema_meta VALUES ('studio_v2','1');
      DELETE FROM settings WHERE key='backup' AND json_extract(value,'$.target')='对象存储 · 每日加密快照';
  `,
  ],
  [
    3,
    `
      CREATE INDEX IF NOT EXISTS idx_events_start ON events(start_at);
      CREATE INDEX IF NOT EXISTS idx_jobs_status ON update_jobs(status,id);
      CREATE INDEX IF NOT EXISTS idx_notices_time ON notices(user_id,created_at DESC);
  `,
  ],
];

export function initDb() {
  transaction(() => {
    db.exec(SCHEMA);
    const revision = Number(get("SELECT value FROM schema_meta WHERE key='version'")?.value || 1);
    for (const [step, sql] of migrations) {
      if (step <= revision) continue;
      if (step !== 2 || !get("SELECT 1 FROM schema_meta WHERE key='studio_v2'")) db.exec(sql);
      run("INSERT OR REPLACE INTO schema_meta VALUES ('version',?)", String(step));
    }
  });
}

export function audit(userId: string | null, action: string, entity: string, entityId?: string, detail?: unknown) {
  run(
    'INSERT INTO audit_logs (id, user_id, action, entity, entity_id, detail, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    id(),
    userId,
    action,
    entity,
    entityId || null,
    detail ? JSON.stringify(detail) : null,
    now(),
  );
}

export function businessNo(prefix: string): string {
  const stamp = format(new Date(), 'yyyyMMdd');
  const row = get<{ n: number }>(
    `SELECT COUNT(*) AS n FROM (
       SELECT booking_no AS no FROM bookings WHERE booking_no LIKE ?
       UNION ALL SELECT order_no FROM orders WHERE order_no LIKE ?
       UNION ALL SELECT payment_no FROM payments WHERE payment_no LIKE ?
     )`,
    `${prefix}${stamp}%`,
    `${prefix}${stamp}%`,
    `${prefix}${stamp}%`,
  );
  const seq = String((row?.n || 0) + 1).padStart(3, '0');
  return `${prefix}${stamp}${seq}`;
}

export function parseTags(value: unknown): string[] {
  if (Array.isArray(value)) return value as string[];
  if (typeof value !== 'string' || !value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function toBool(value: unknown): boolean {
  return value === 1 || value === true || value === '1';
}
