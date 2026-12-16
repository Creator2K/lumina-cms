import { api } from './api';
import { toast } from 'sonner';

export function csv(name: string, rows: (string | number)[][]) {
  const encode = (x: string | number) => {
    const value = typeof x === 'string' && /^\s*[=+@-]/.test(x) ? "'" + x : String(x ?? '');
    return '"' + value.replaceAll('"', '""') + '"';
  };
  const blob = new Blob(['\uFEFF' + rows.map((r) => r.map(encode).join(',')).join('\r\n')], {
    type: 'text/csv;charset=utf-8',
  });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name + '.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export async function statement(id = '') {
  try {
    const rows = await api.get<
      {
        name: string;
        kind: string;
        item: string;
        balance: number;
        amount: number;
        time: string;
        note: string;
        delta: number;
        remaining: number;
      }[]
    >('/customers/statement?customerId=' + id);
    const labels: Record<string, string> = {
      issue: '开卡',
      recharge: '充值',
      consume: '消费',
      refund: '退款',
      adjust: '调整',
    };
    csv('会员流水' + (id ? '-' + id.slice(0, 8) : ''), [
      ['客户姓名', '客户余额', '消费项目', '消费时期', '消费结余', '客户签字', '备注'],
      ...rows.map((r) => [
        r.name,
        r.delta ? r.remaining - r.delta + '次' : ((r.balance - r.amount) / 100).toFixed(2),
        [r.item || labels[r.kind], r.delta ? r.delta + '次' : (r.amount / 100).toFixed(2) + '元'].join(' '),
        r.time,
        r.delta ? r.remaining + '次' : (r.balance / 100).toFixed(2),
        '',
        r.note || '',
      ]),
    ]);
  } catch (e) {
    toast.error((e as Error).message);
  }
}
