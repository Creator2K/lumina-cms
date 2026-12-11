import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { Banknote, ChevronRight, CircleDollarSign, Plus, ReceiptText, Wallet } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { Avatar, Badge, Button, Card, CardHead, Field, Input, Modal, PageLoader, Select, StatusBadge, Textarea } from '@/components/ui';
import { MoneyInput } from '@/components/MoneyInput';
import { MethodBars, RevenueAreaChart } from '@/components/charts';
import { ORDER_STATUS, PAYMENT_KIND, PAYMENT_METHOD, formatDate, formatDateTime, money } from '@/lib/format';
import type { Customer, LedgerEntry, Order, Payment, ReportData } from '@shared/types';

type Summary = { from: string; to: string; revenueCents: number; refundCents: number; paymentMethods: Record<string, number> };
type Daily = { date: string; totalCents: number; refundCents: number; methods: Record<string, number>; payments: Payment[]; session: any };

export function FinancePage() {
  const queryClient = useQueryClient();
  const [orderOpen, setOrderOpen] = React.useState(false);
  const [paymentOrder, setPaymentOrder] = React.useState<Order | null>(null);
  const [closeOpen, setCloseOpen] = React.useState(false);
  const [statusFilter, setStatusFilter] = React.useState('all');

  const { data: orders = [], isLoading } = useQuery<Order[]>({ queryKey: ['orders'], queryFn: () => api.get('/finance/orders') });
  const { data: summary } = useQuery<Summary>({ queryKey: ['finance-summary'], queryFn: () => api.get('/finance/summary') });
  const { data: daily } = useQuery<Daily>({ queryKey: ['finance-daily'], queryFn: () => api.get('/finance/daily') });
  const { data: ledger = [] } = useQuery<LedgerEntry[]>({ queryKey: ['ledger'], queryFn: () => api.get('/finance/ledger?limit=30') });
  const { data: report } = useQuery<ReportData>({ queryKey: ['reports-finance'], queryFn: () => api.get('/reports') });

  const filteredOrders = statusFilter === 'all' ? orders : orders.filter((order) => order.status === statusFilter);
  const pendingAmount = orders.filter((order) => order.status !== 'paid' && order.status !== 'cancelled').reduce((sum, order) => sum + Math.max(0, order.totalCents - order.paidCents), 0);

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['orders'] });
    queryClient.invalidateQueries({ queryKey: ['finance-summary'] });
    queryClient.invalidateQueries({ queryKey: ['finance-daily'] });
    queryClient.invalidateQueries({ queryKey: ['ledger'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  };

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <div className="eyebrow">Revenue & Payments</div>
          <h1 className="page-title">订单收款</h1>
          <p className="page-subtitle">从定金到尾款，每一笔都清清楚楚；日结时账实相符。</p>
        </div>
        <div className="page-actions">
          <Button variant="secondary" icon={<ReceiptText size={15} />} onClick={() => setCloseOpen(true)}>今日日结</Button>
          <Button variant="primary" icon={<Plus size={15} />} onClick={() => setOrderOpen(true)}>新增订单</Button>
        </div>
      </div>

      <div className="kpi-grid kpi-grid-4" style={{ marginTop: 0 }}>
        <Card className="stat-card card-hover" style={{ minHeight: 116 }}>
          <div className="stat-top"><div><div className="stat-label">本月营收</div><div className="stat-value">{money(summary?.revenueCents || 0, { compact: true })}</div></div><span className="stat-icon sage"><Wallet size={18} /></span></div>
          <div className="stat-foot">已扣除退款 {money(summary?.refundCents || 0)}</div>
        </Card>
        <Card className="stat-card card-hover" style={{ minHeight: 116 }}>
          <div className="stat-top"><div><div className="stat-label">今日收款</div><div className="stat-value">{money(daily?.totalCents || 0, { compact: true })}</div></div><span className="stat-icon"><CircleDollarSign size={18} /></span></div>
          <div className="stat-foot">{daily?.payments.length || 0} 笔收款</div>
        </Card>
        <Card className="stat-card card-hover" style={{ minHeight: 116 }}>
          <div className="stat-top"><div><div className="stat-label">待收款</div><div className="stat-value">{money(pendingAmount, { compact: true })}</div></div><span className="stat-icon gold"><Banknote size={18} /></span></div>
          <div className="stat-foot">{orders.filter((o) => o.status === 'partial').length} 笔部分收款</div>
        </Card>
        <Card className="stat-card card-hover" style={{ minHeight: 116 }}>
          <div className="stat-top"><div><div className="stat-label">客单价</div><div className="stat-value">{money(report?.summary.avgOrderCents || 0)}</div></div><span className="stat-icon blue"><ReceiptText size={18} /></span></div>
          <div className="stat-foot">按本月已收款订单</div>
        </Card>
      </div>

      <div className="finance-grid" style={{ marginTop: 16 }}>
        <Card>
          <div style={{ padding: '18px 20px 12px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
            <CardHead title="订单流水" subtitle={`${orders.length} 笔订单 · 按创建时间倒序`} />
            <div className="filter-row">
              {[{ value: 'all', label: '全部' }, { value: 'pending', label: '待收款' }, { value: 'partial', label: '部分' }, { value: 'paid', label: '已结清' }].map((item) => (
                <button key={item.value} className={`filter-chip ${statusFilter === item.value ? 'active' : ''}`} onClick={() => setStatusFilter(item.value)}>{item.label}</button>
              ))}
            </div>
          </div>
          {isLoading ? <PageLoader /> : (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>订单 / 客户</th><th>金额</th><th>已收</th><th>状态</th><th>时间</th><th style={{ textAlign: 'right' }}>操作</th></tr></thead>
                <tbody>
                  {filteredOrders.map((order) => (
                    <tr key={order.id}>
                      <td>
                        <div className="cell-person">
                          <Avatar name={order.customer?.name} color="#B2603C" size="sm" />
                          <div><div className="name">{order.orderNo}</div><div className="sub">{order.customer?.name} · {order.type === 'package' ? '套餐' : order.type}</div></div>
                        </div>
                      </td>
                      <td className="cell-main">{money(order.totalCents)}</td>
                      <td>{money(order.paidCents)}</td>
                      <td><StatusBadge map={ORDER_STATUS} status={order.status} /></td>
                      <td>{formatDate(order.createdAt, 'M.d')}</td>
                      <td><div className="cell-actions"><Button variant="ghost" size="sm" onClick={() => setPaymentOrder(order)} disabled={order.status === 'paid' || order.status === 'cancelled'}>{order.status === 'paid' ? '已结清' : '收款'} <ChevronRight size={12} /></Button></div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <div style={{ display: 'grid', gap: 16 }}>
          <Card className="card-pad">
            <CardHead title="今日收款" subtitle={daily ? formatDate(daily.date, 'yyyy 年 M 月 d 日') : ''} action={<Badge tone="green">{daily?.session ? '已日结' : '待日结'}</Badge>} />
            <div className="daily-close">
              <div className="daily-total"><div className="k">今日实收</div><div className="v">{money(daily?.totalCents || 0)}</div></div>
              <MethodBars data={Object.entries(daily?.methods || {}).map(([method, amountCents]) => ({ method, amountCents }))} />
              <Button variant="secondary" block onClick={() => setCloseOpen(true)}>进行日结</Button>
            </div>
          </Card>

          <Card className="card-pad">
            <CardHead title="近 14 日营收" subtitle="按日汇总" />
            {report ? <RevenueAreaChart data={report.revenueTrend.slice(-14)} height={190} /> : <div className="skeleton" style={{ height: 190 }} />}
          </Card>
        </div>
      </div>

      <Card className="card-pad" style={{ marginTop: 16 }}>
        <CardHead title="储值卡流水" subtitle="充值、消费与开卡记录" action={<Badge tone="neutral" dot={false}>{ledger.length} 条</Badge>} />
        {ledger.length ? (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>时间</th><th>客户</th><th>类型</th><th>卡种</th><th>说明</th><th style={{ textAlign: 'right' }}>变动</th><th style={{ textAlign: 'right' }}>余额 / 次数</th></tr></thead>
              <tbody>
                {ledger.map((entry) => (
                  <tr key={entry.id}>
                    <td>{formatDateTime(entry.createdAt)}</td>
                    <td className="cell-main">{entry.customerName}</td>
                    <td><Badge tone={entry.entryType === 'recharge' ? 'green' : entry.entryType === 'consume' ? 'blue' : 'neutral'} dot={false}>{({ recharge: '充值', consume: '消费', issue: '开卡', refund: '退款', adjust: '调整' } as any)[entry.entryType]}</Badge></td>
                    <td>{entry.cardName || '—'}</td>
                    <td>{entry.note || '—'}</td>
                    <td style={{ textAlign: 'right' }}>{entry.amountCents ? money(entry.amountCents, { signed: true }) : `${entry.countDelta > 0 ? '+' : ''}${entry.countDelta} 次`}</td>
                    <td style={{ textAlign: 'right' }}>{entry.amountCents ? money(entry.balanceAfterCents) : `${entry.countAfter} 次`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <div className="empty" style={{ padding: 30 }}><h4>暂无储值流水</h4></div>}
      </Card>

      <NewOrderModal open={orderOpen} onOpenChange={setOrderOpen} onDone={() => { invalidate(); setOrderOpen(false); }} />
      <PaymentModal order={paymentOrder} onClose={() => setPaymentOrder(null)} onDone={() => { invalidate(); setPaymentOrder(null); }} />
      <DailyCloseModal open={closeOpen} onOpenChange={setCloseOpen} daily={daily} onDone={() => { invalidate(); setCloseOpen(false); }} />
    </div>
  );
}

function NewOrderModal({ open, onOpenChange, onDone }: { open: boolean; onOpenChange: (open: boolean) => void; onDone: () => void }) {
  const { data: customers = [] } = useQuery<Customer[]>({ queryKey: ['customers-for-select'], queryFn: () => api.get('/customers') });
  const [customerId, setCustomerId] = React.useState('');
  const [type, setType] = React.useState('package');
  const [note, setNote] = React.useState('');
  const [discount, setDiscount] = React.useState('0');
  const [items, setItems] = React.useState([{ name: '', qty: '1', unit: '' }]);
  const [payNow, setPayNow] = React.useState(true);
  const [method, setMethod] = React.useState('wechat');
  const [saving, setSaving] = React.useState(false);
  const total = items.reduce((sum, item) => sum + Number(item.qty || 0) * Number(item.unit || 0), 0) - Number(discount || 0);
  const submit = async () => {
    if (!customerId || !items.some((item) => item.name)) { toast.error('请选择客户并填写项目'); return; }
    setSaving(true);
    try {
      await api.post('/finance/orders', {
        customerId,
        type,
        note,
        discountCents: Math.round(Number(discount || 0) * 100),
        items: items.filter((item) => item.name).map((item) => ({ name: item.name, qty: Number(item.qty || 1), unitPriceCents: Math.round(Number(item.unit || 0) * 100) })),
        ...(payNow ? { payment: { amountCents: Math.round(Math.max(0, total) * 100), method, kind: 'balance' } } : {}),
      });
      toast.success('订单已创建');
      onDone();
    } catch (error) { toast.error((error as Error).message); } finally { setSaving(false); }
  };
  return (
    <Modal open={open} onOpenChange={onOpenChange} title="新增订单" subtitle="套餐、加购或单项服务，都可以开单。" wide footer={<><Button variant="ghost" onClick={() => onOpenChange(false)}>取消</Button><Button variant="primary" disabled={saving} onClick={submit}>{saving ? '保存中…' : '创建订单'}</Button></>}>
      <div className="form-grid">
        <Field label="客户" required><Select value={customerId} onChange={(e) => setCustomerId(e.target.value)}><option value="">选择客户</option>{customers.map((c) => <option key={c.id} value={c.id}>{c.name} · {c.phone}</option>)}</Select></Field>
        <Field label="订单类型"><Select value={type} onChange={(e) => setType(e.target.value)}><option value="package">套餐</option><option value="service">单项服务</option><option value="product">产品</option></Select></Field>
        <div className="span-2">
          <div className="eyebrow" style={{ marginBottom: 8 }}>订单项目</div>
          {items.map((item, index) => (
            <div key={index} style={{ display: 'grid', gridTemplateColumns: '1fr 70px 100px 32px', gap: 6, marginBottom: 6 }}>
              <Input placeholder="项目名称" value={item.name} onChange={(e) => setItems(items.map((x, i) => i === index ? { ...x, name: e.target.value } : x))} />
              <Input type="number" placeholder="数量" value={item.qty} onChange={(e) => setItems(items.map((x, i) => i === index ? { ...x, qty: e.target.value } : x))} />
              <Input type="number" placeholder="单价（元）" value={item.unit} onChange={(e) => setItems(items.map((x, i) => i === index ? { ...x, unit: e.target.value } : x))} />
              <button className="icon-btn" onClick={() => setItems(items.filter((_, i) => i !== index))} disabled={items.length === 1}>×</button>
            </div>
          ))}
          <Button variant="ghost" size="sm" onClick={() => setItems([...items, { name: '', qty: '1', unit: '' }])}><Plus size={13} /> 添加项目</Button>
        </div>
        <Field label="折扣（元）"><MoneyInput value={discount} onChange={setDiscount} /></Field>
        <Field label="订单备注"><Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="选填" /></Field>
        <div className="span-2" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0', borderTop: '1px solid var(--line)' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 11.5 }}><input type="checkbox" checked={payNow} onChange={(e) => setPayNow(e.target.checked)} /> 立即收款</label>
          {payNow ? <Select value={method} onChange={(e) => setMethod(e.target.value)} style={{ width: 140 }}>{Object.entries(PAYMENT_METHOD).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select> : null}
          <span style={{ marginLeft: 'auto', fontFamily: 'var(--font-display)', fontSize: 22 }}>应收 {money(Math.max(0, total) * 100)}</span>
        </div>
      </div>
    </Modal>
  );
}

function PaymentModal({ order, onClose, onDone }: { order: Order | null; onClose: () => void; onDone: () => void }) {
  const [amount, setAmount] = React.useState('');
  const [method, setMethod] = React.useState('wechat');
  const [kind, setKind] = React.useState('balance');
  const [note, setNote] = React.useState('');
  const [saving, setSaving] = React.useState(false);
  React.useEffect(() => {
    if (order) {
      setAmount(String(Math.max(0, order.totalCents - order.paidCents) / 100));
      setMethod('wechat');
      setKind(order.paidCents > 0 ? 'balance' : 'deposit');
      setNote('');
    }
  }, [order]);
  const submit = async () => {
    if (!order) return;
    setSaving(true);
    try {
      await api.post(`/finance/orders/${order.id}/payments`, { amountCents: Math.round(Number(amount || 0) * 100), method, kind, note });
      toast.success('收款已记录');
      onDone();
    } catch (error) { toast.error((error as Error).message); } finally { setSaving(false); }
  };
  return (
    <Modal open={!!order} onOpenChange={(open) => !open && onClose()} title="记录收款" subtitle={order ? `${order.orderNo} · ${order.customer?.name} · 应收 ${money(order.totalCents)}` : ''} footer={<><Button variant="ghost" onClick={onClose}>取消</Button><Button variant="primary" disabled={saving} onClick={submit}>{saving ? '保存中…' : '确认收款'}</Button></>}>
      <div className="form-grid">
        <Field label="收款金额（元）" required><MoneyInput value={amount} onChange={setAmount} /></Field>
        <Field label="款项类型"><Select value={kind} onChange={(e) => setKind(e.target.value)}><option value="deposit">定金</option><option value="balance">尾款 / 全款</option></Select></Field>
        <Field label="收款方式"><Select value={method} onChange={(e) => setMethod(e.target.value)}>{Object.entries(PAYMENT_METHOD).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select></Field>
        <Field label="备注" className="span-2"><Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="例如：尾款 / 加购相册" /></Field>
      </div>
    </Modal>
  );
}

function DailyCloseModal({ open, onOpenChange, daily, onDone }: { open: boolean; onOpenChange: (open: boolean) => void; daily?: Daily; onDone: () => void }) {
  const [opening, setOpening] = React.useState('500');
  const [closing, setClosing] = React.useState('');
  const [note, setNote] = React.useState('账实相符。');
  const [saving, setSaving] = React.useState(false);
  React.useEffect(() => { if (daily) { setClosing(String((daily.totalCents || 0) / 100)); setOpening('500'); } }, [daily]);
  const submit = async () => {
    setSaving(true);
    try {
      await api.post('/finance/daily-close', { date: daily?.date || format(new Date(), 'yyyy-MM-dd'), openingCents: Math.round(Number(opening || 0) * 100), closingCents: Math.round(Number(closing || 0) * 100), note });
      toast.success('日结完成');
      onDone();
    } catch (error) { toast.error((error as Error).message); } finally { setSaving(false); }
  };
  return (
    <Modal open={open} onOpenChange={onOpenChange} title="今日日结" subtitle={daily ? `${daily.date} · 实收 ${money(daily.totalCents)}` : ''} footer={<><Button variant="ghost" onClick={onOpenChange.bind(null, false)}>取消</Button><Button variant="primary" disabled={saving} onClick={submit}>{saving ? '保存中…' : '完成日结'}</Button></>}>
      <div className="form-grid">
        <Field label="备用金（元）"><MoneyInput value={opening} onChange={setOpening} /></Field>
        <Field label="现金盘点（元）"><MoneyInput value={closing} onChange={setClosing} /></Field>
        <Field label="备注" className="span-2"><Textarea value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}
