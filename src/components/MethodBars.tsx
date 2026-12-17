import { money } from '@/lib/format';

export function MethodBars({ data }: { data: { method: string; amountCents: number }[] }) {
  const total = data.reduce((sum, item) => sum + item.amountCents, 0) || 1;
  const colors: Record<string, string> = {
    wechat: '#22ae79',
    alipay: '#655de2',
    cash: '#ff9f0a',
    bank: '#f54e7c',
    card: 'var(--chart)',
  };
  return (
    <div>
      {data.map((item) => (
        <div className="method-row" key={item.method}>
          <span className="method-icon">
            <span style={{ width: 8, height: 8, borderRadius: 99, background: colors[item.method] || 'var(--chart)' }} />
          </span>
          <span className="method-name">
            {(
              { wechat: '微信支付', alipay: '支付宝', cash: '现金', bank: '银行转账', card: '刷卡' } as Record<
                string,
                string
              >
            )[item.method] || item.method}
          </span>
          <span className="method-bar">
            <span
              style={{
                width: `${Math.max(4, (item.amountCents / total) * 100)}%`,
                background: colors[item.method] || 'var(--chart)',
              }}
            />
          </span>
          <span className="method-amount">{money(item.amountCents, { compact: true })}</span>
        </div>
      ))}
    </div>
  );
}
