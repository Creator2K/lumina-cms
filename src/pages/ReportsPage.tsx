import { useAuth } from '@/contexts/auth';
import { csv } from '@/lib/export';
import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { format, startOfMonth } from 'date-fns';
import { BarChart3, CalendarRange, Download, TrendingUp, Users, Wallet } from 'lucide-react';
import { api } from '@/lib/api';
import { Badge, Button, Card, CardHead, Input, PageLoader } from '@/components/ui';
import { MethodBars } from '@/components/MethodBars';
import { BookingTypeChart, MiniBarChart } from '@/components/charts';
import { money } from '@/lib/format';
import type { ReportData } from '@shared/types';

export function ReportsPage() {
  const canExport = useAuth().user?.access?.export;
  const [from, setFrom] = React.useState(format(startOfMonth(new Date()), 'yyyy-MM-dd'));
  const [to, setTo] = React.useState(format(new Date(), 'yyyy-MM-dd'));
  const { data, isLoading, error } = useQuery<ReportData>({
    queryKey: ['reports', from, to],
    queryFn: () => api.get(`/reports?from=${from}&to=${to}`),
  });

  const exportCsv = () => {
    if (!data) return;
    const rows = [
      ['日期', '净收款（元）', '退款（元）'],
      ...data.revenueTrend.map((item) => [item.date, (item.revenue / 100).toFixed(2), (item.refund / 100).toFixed(2)]),
    ];
    const csv = '\uFEFF' + rows.map((row) => row.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `lumina-report-${from}-${to}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <div className="eyebrow">Business Review</div>
          <h1 className="page-title">经营报表</h1>
          <p className="page-subtitle">看营收，也看谁在创造营收；把感觉变成可以复盘的数。</p>
        </div>
        <div className="page-actions">
          <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
            <Input type="date" aria-label="开始日期" value={from} onChange={(e) => setFrom(e.target.value)} style={{ width: 140, height: 38 }} />
            <span style={{ color: 'var(--muted)', fontSize: 11 }}>至</span>
            <Input type="date" aria-label="结束日期" value={to} onChange={(e) => setTo(e.target.value)} style={{ width: 140, height: 38 }} />
          </div>
          {canExport && (
            <Button variant="secondary" icon={<Download size={14} />} onClick={exportCsv}>
              导出 CSV
            </Button>
          )}
        </div>
      </div>

      {error ? (
        <p>{error.message}</p>
      ) : isLoading || !data ? (
        <PageLoader />
      ) : (
        <>
          <div className="kpi-grid kpi-grid-4" style={{ marginTop: 0 }}>
            <Card className="stat-card card-hover" style={{ minHeight: 116 }}>
              <div className="stat-top">
                <div>
                  <div className="stat-label">期间净收款</div>
                  <div className="stat-value">{money(data.summary.revenueCents, { compact: true })}</div>
                </div>
                <span className="stat-icon sage">
                  <Wallet size={18} />
                </span>
              </div>
              <div className="stat-foot">退款 {money(data.summary.refundCents)}</div>
            </Card>
            <Card className="stat-card card-hover" style={{ minHeight: 116 }}>
              <div className="stat-top">
                <div>
                  <div className="stat-label">订单数</div>
                  <div className="stat-value">
                    {data.summary.orderCount}
                    <small> 笔</small>
                  </div>
                </div>
                <span className="stat-icon">
                  <BarChart3 size={18} />
                </span>
              </div>
              <div className="stat-foot">客单价 {money(data.summary.avgOrderCents)}</div>
            </Card>
            <Card className="stat-card card-hover" style={{ minHeight: 116 }}>
              <div className="stat-top">
                <div>
                  <div className="stat-label">拍摄场次</div>
                  <div className="stat-value">
                    {data.summary.bookingCount}
                    <small> 组</small>
                  </div>
                </div>
                <span className="stat-icon blue">
                  <CalendarRange size={18} />
                </span>
              </div>
              <div className="stat-foot">新增客户 {data.summary.newCustomers} 位</div>
            </Card>
            <Card className="stat-card card-hover" style={{ minHeight: 116 }}>
              <div className="stat-top">
                <div>
                  <div className="stat-label">客户总量</div>
                  <div className="stat-value">
                    {data.summary.customerCount}
                    <small> 位</small>
                  </div>
                </div>
                <span className="stat-icon gold">
                  <Users size={18} />
                </span>
              </div>
              <div className="stat-foot">
                TOP 客户贡献{' '}
                {money(
                  data.topCustomers.reduce((sum, item) => sum + item.totalCents, 0),
                  { compact: true },
                )}
              </div>
            </Card>
          </div>

          <div className="report-grid" style={{ marginTop: 16 }}>
            <Card className="card-pad">
              <CardHead
                title="每日营收"
                subtitle={`${data.range.from} 至 ${data.range.to}`}
                action={
                  <Badge tone="green">
                    <TrendingUp size={11} /> 趋势
                  </Badge>
                }
              />
              <MiniBarChart data={data.revenueTrend} />
            </Card>
            <Card className="card-pad">
              <CardHead title="收款方式" subtitle="按金额占比" />
              <MethodBars data={data.paymentMethods} />
              <div
                style={{
                  marginTop: 16,
                  paddingTop: 14,
                  borderTop: '1px solid var(--line)',
                  display: 'flex',
                  justifyContent: 'space-between',
                }}
              >
                <span style={{ fontSize: 10.5, color: 'var(--muted)' }}>合计收款</span>
                <strong style={{ fontFamily: 'var(--font-display)', fontSize: 20 }}>
                  {money(data.paymentMethods.reduce((sum, item) => sum + item.amountCents, 0))}
                </strong>
              </div>
            </Card>
          </div>

          <div className="report-grid" style={{ marginTop: 16 }}>
            <Card className="card-pad">
              <CardHead title="拍摄类型分布" subtitle="按预约数量" />
              {data.bookingTypes.length ? (
                <BookingTypeChart data={data.bookingTypes} />
              ) : (
                <div className="empty" style={{ padding: 30 }}>
                  <h4>期间暂无预约</h4>
                </div>
              )}
            </Card>
            <Card className="card-pad">
              <CardHead title="客户贡献榜" subtitle="按期间收款金额" />
              <div className="rank-list">
                {data.topCustomers.map((customer, index) => (
                  <div className="rank-item" key={customer.id}>
                    <span className="rank-no">0{index + 1}</span>
                    <span className="rank-name">{customer.name}</span>
                    <span className="rank-value">{money(customer.totalCents, { compact: true })}</span>
                  </div>
                ))}
                {!data.topCustomers.length ? (
                  <div className="empty" style={{ padding: 30 }}>
                    <h4>暂无数据</h4>
                  </div>
                ) : null}
              </div>
            </Card>
          </div>

          <Card className="card-pad" style={{ marginTop: 16 }}>
            <CardHead title="客户来源分析" subtitle="本期新建客户，按来源统计" />
            {data.sources.map((x) => (
              <div className="source-bar" key={x.name}>
                <span>{x.name}</span>
                <div>
                  <i style={{ width: (100 * x.count) / data.sources[0].count + '%' }} />
                </div>
                <span>
                  {x.count} 人 · {Math.round((100 * x.count) / data.summary.newCustomers)}%
                </span>
              </div>
            ))}
            {!data.sources.length && <small>本期无新增客户</small>}
          </Card>
          <Card className="card-pad" style={{ marginTop: 16 }}>
            <CardHead
              title="项目分成"
              subtitle={
                '按期间项目净收款和开单时比例计算，含储值消费。合计 ' +
                money(data.commissions.reduce((s, x) => s + x.share, 0))
              }
              action={
                canExport && (
                  <Button
                    size="sm"
                    onClick={() =>
                      csv('项目分成-' + from + '-' + to, [
                        ['订单', '项目', '姓名', '工种', '比例', '净收款（元）', '分成（元）'],
                        ...data.commissions.map((c) => [
                          c.orderNo,
                          c.project,
                          c.name,
                          c.job,
                          c.rate + '%',
                          c.net / 100,
                          c.share / 100,
                        ]),
                      ])
                    }
                  >
                    导出分成表
                  </Button>
                )
              }
            />
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    {['订单', '项目', '姓名', '工种', '比例', '净收款', '分成'].map((s) => (
                      <th key={s}>{s}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.commissions.map((c, i) => (
                    <tr key={i}>
                      <td data-label="订单">{c.orderNo}</td>
                      <td data-label="项目">{c.project}</td>
                      <td data-label="姓名">{c.name}</td>
                      <td data-label="工种">{c.job}</td>
                      <td data-label="比例">{c.rate}%</td>
                      <td data-label="净收款">{money(c.net)}</td>
                      <td data-label="分成">{money(c.share)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!data.commissions.length && <small>本期暂无项目收款</small>}
          </Card>
          <Card className="card-pad" style={{ marginTop: 16 }}>
            <CardHead title="摄影师业绩" subtitle="按期间预约与完成金额统计" />
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>摄影师</th>
                    <th>预约场次</th>
                    <th>完成金额</th>
                    <th>场均金额</th>
                    <th>状态</th>
                  </tr>
                </thead>
                <tbody>
                  {data.staffStats.map((staff) => (
                    <tr key={staff.id}>
                      <td data-label="摄影师" className="cell-main">{staff.name}</td>
                      <td data-label="预约场次">{staff.bookings} 组</td>
                      <td data-label="完成金额">{money(staff.revenueCents)}</td>
                      <td data-label="场均金额">{money(staff.bookings ? staff.revenueCents / staff.bookings : 0)}</td>
                      <td data-label="状态">
                        <Badge tone={staff.bookings ? 'green' : 'neutral'}>{staff.bookings ? '档期活跃' : '暂无档期'}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
