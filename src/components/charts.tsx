import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useReducedMotion } from 'motion/react';
import { money } from '@/lib/format';

function axisMoney(value: number) {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(value >= 10_000_000 ? 0 : 1)}万`;
  return `${Math.round(value / 100)}`;
}

export function RevenueAreaChart({
  data,
  height = 230,
  bars = false,
}: {
  bars?: boolean;
  data: { date: string; revenue: number }[];
  height?: number;
}) {
  const reduced = useReducedMotion();
  const Chart = bars ? BarChart : AreaChart;
  return (
    <div className="chart-wrap" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <Chart data={data} margin={{ top: 10, right: 6, left: -18, bottom: 0 }}>
          <defs>
            <linearGradient id="revenueFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--chart)" stopOpacity={0.28} />
              <stop offset="100%" stopColor="var(--chart)" stopOpacity={0.01} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="var(--line)" strokeDasharray="3 5" />
          <XAxis
            dataKey="date"
            tickFormatter={(value: string) => value.slice(5).replace('-', '.')}
            axisLine={false}
            tickLine={false}
            tick={{ fill: 'var(--muted)', fontSize: 11 }}
            dy={8}
          />
          <YAxis axisLine={false} tickLine={false} tick={{ fill: 'var(--muted)', fontSize: 11 }} tickFormatter={axisMoney} />
          <Tooltip
            cursor={{ stroke: 'var(--line-strong)', strokeDasharray: '3 4' }}
            content={({ active, payload, label }) => {
              if (!active || !payload?.length) return null;
              return (
                <div className="chart-tooltip">
                  <span style={{ color: 'var(--muted)' }}>{String(label).slice(5).replace('-', '月')}日</span>
                  <strong>{money(Number(payload[0].value))}</strong>
                </div>
              );
            }}
          />
          {bars ? (
            <Bar
              dataKey="revenue"
              radius={[6, 6, 6, 6]}
              maxBarSize={22}
              fill="var(--chart)"
              isAnimationActive={!reduced}
              animationDuration={460}
            />
          ) : (
            <Area
              type="monotone"
              dataKey="revenue"
              stroke="var(--chart)"
              strokeWidth={2}
              fill="url(#revenueFill)"
              isAnimationActive={!reduced}
              animationDuration={620}
              activeDot={{ r: 4, fill: 'var(--chart)', stroke: '#ffffff', strokeWidth: 2 }}
            />
          )}
        </Chart>
      </ResponsiveContainer>
    </div>
  );
}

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

export function BookingTypeChart({ data }: { data: { type: string; count: number }[] }) {
  const labels: Record<string, string> = {
    portrait: '个人写真',
    couple: '情侣',
    family: '全家福',
    wedding: '婚纱',
    commercial: '商务',
    other: '其他',
  };
  const colors = ['var(--chart)', '#ff9f0a', '#22ae79', '#655de2', '#f54e7c', '#50bce6'];
  return (
    <div className="chart-wrap" style={{ height: 220 }}>
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={data}
            dataKey="count"
            nameKey="type"
            innerRadius={58}
            outerRadius={82}
            paddingAngle={4}
            strokeWidth={0}
            isAnimationActive={false}
          >
            {data.map((entry, index) => (
              <Cell key={entry.type} fill={colors[index % colors.length]} />
            ))}
          </Pie>
          <Tooltip
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const item = payload[0];
              return (
                <div className="chart-tooltip">
                  <span style={{ color: 'var(--muted)' }}>{labels[String(item.name)] || item.name}</span>
                  <strong>{item.value} 组</strong>
                </div>
              );
            }}
          />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}

export function MiniBarChart({ data }: { data: { date: string; revenue: number; refund: number }[] }) {
  return (
    <div className="chart-wrap" style={{ height: 220 }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 10, right: 6, left: -18, bottom: 0 }} barGap={2}>
          <CartesianGrid vertical={false} stroke="var(--line)" strokeDasharray="3 5" />
          <XAxis
            dataKey="date"
            tickFormatter={(v: string) => v.slice(5).replace('-', '.')}
            axisLine={false}
            tickLine={false}
            tick={{ fill: 'var(--muted)', fontSize: 11 }}
            dy={8}
          />
          <YAxis axisLine={false} tickLine={false} tick={{ fill: 'var(--muted)', fontSize: 11 }} tickFormatter={axisMoney} />
          <Tooltip
            cursor={{ fill: 'rgba(178,96,60,.05)' }}
            content={({ active, payload, label }) => {
              if (!active || !payload?.length) return null;
              return (
                <div className="chart-tooltip">
                  <span style={{ color: 'var(--muted)' }}>{label}</span>
                  <strong>{money(Number(payload[0]?.value || 0))}</strong>
                </div>
              );
            }}
          />
          <Bar dataKey="revenue" fill="var(--chart)" radius={[4, 4, 0, 0]} maxBarSize={26} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
