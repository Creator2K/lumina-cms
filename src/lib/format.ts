import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { format, isToday, isTomorrow, parseISO } from 'date-fns';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function money(cents: number | null | undefined, options: { compact?: boolean; signed?: boolean } = {}) {
  const value = (cents || 0) / 100;
  const abs = Math.abs(value);
  let text: string;
  if (options.compact && abs >= 10000) {
    text = `¥${(abs / 10000).toFixed(abs >= 100000 ? 0 : 1)}万`;
  } else {
    text = `¥${abs.toLocaleString('zh-CN', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
  }
  if (options.signed && value < 0) return `-${text}`;
  return text;
}

export function parseDate(value?: string | null) {
  if (!value) return null;
  try {
    return parseISO(value.replace(' ', 'T'));
  } catch {
    return null;
  }
}

export function formatDate(value?: string | null, pattern = 'yyyy.MM.dd') {
  const date = parseDate(value);
  return date ? format(date, pattern) : '—';
}

export function formatTime(value?: string | null) {
  return formatDate(value, 'HH:mm');
}

export function formatDateTime(value?: string | null) {
  return formatDate(value, 'yyyy.MM.dd HH:mm');
}

export function friendlyDate(value?: string | null) {
  const date = parseDate(value);
  if (!date) return '—';
  if (isToday(date)) return '今天';
  if (isTomorrow(date)) return '明天';
  return format(date, 'M月d日');
}

export function weekdayCN(value?: string | null) {
  const date = parseDate(value);
  return date ? ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][date.getDay()] : '';
}

export function initials(name?: string | null) {
  if (!name) return '?';
  return name.trim().slice(0, 1);
}

const AVATAR_COLORS = ['#B2603C', '#6F7E6A', '#657A8C', '#B76E79', '#8C7B6B', '#9A7852', '#7C6A8A'];
export function avatarColor(name?: string | null) {
  if (!name) return AVATAR_COLORS[0];
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash);
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

export const BOOKING_STATUS: Record<string, { label: string; tone: string }> = {
  pending: { label: '待确认', tone: 'amber' },
  confirmed: { label: '已确认', tone: 'blue' },
  deposit_paid: { label: '已付定金', tone: 'green' },
  completed: { label: '已完成', tone: 'neutral' },
  cancelled: { label: '已取消', tone: 'red' },
  no_show: { label: '未到店', tone: 'red' },
};

export const ORDER_STATUS: Record<string, { label: string; tone: string }> = {
  pending: { label: '待收款', tone: 'amber' },
  partial: { label: '部分收款', tone: 'blue' },
  paid: { label: '已结清', tone: 'green' },
  refunded: { label: '已退款', tone: 'red' },
  cancelled: { label: '已取消', tone: 'neutral' },
};

export const TASK_STATUS: Record<string, { label: string; tone: string }> = {
  todo: { label: '待处理', tone: 'amber' },
  doing: { label: '进行中', tone: 'blue' },
  done: { label: '已完成', tone: 'green' },
};

export const PRIORITY: Record<string, { label: string; tone: string }> = {
  low: { label: '低', tone: 'neutral' },
  normal: { label: '中', tone: 'blue' },
  high: { label: '高', tone: 'red' },
};

export const PAYMENT_METHOD: Record<string, string> = {
  wechat: '微信支付',
  alipay: '支付宝',
  cash: '现金',
  bank: '银行转账',
  card: '刷卡',
};

export const PAYMENT_KIND: Record<string, string> = {
  deposit: '定金',
  balance: '尾款',
  recharge: '充值',
  refund: '退款',
};

export const BOOKING_TYPE: Record<string, string> = {
  portrait: '个人写真',
  couple: '情侣写真',
  family: '全家福',
  wedding: '婚纱',
  commercial: '商务形象',
  other: '其他',
};

export const TASK_TYPE: Record<string, string> = {
  shoot: '拍摄',
  edit: '修片',
  deliver: '交付',
  followup: '跟进',
  other: '其他',
};
