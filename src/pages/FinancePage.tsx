import { m } from 'motion/react';
import { Selection } from '@/components/Appearance';
import { Pager } from '@/components/Pager';
import { Owners } from '@/components/Projects';
import { useAuth } from '@/contexts/auth';
import { useSearchParams } from 'react-router-dom';
import type { Booking, MemberCard, Resource } from '@shared/types';
import { usePhone } from '@/lib/device';
import * as React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { Banknote, ChevronRight, CircleDollarSign, Plus, ReceiptText, Wallet } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardHead,
  Field,
  Input,
  Modal,
  PageLoader,
  Select,
  StatusBadge,
  Textarea,
} from '@/components/ui';
import { MoneyInput } from '@/components/MoneyInput';
import { MethodBars, RevenueAreaChart } from '@/components/charts';
import { ORDER_STATUS, PAYMENT_METHOD, formatDate, formatDateTime, money } from '@/lib/format';
import type { Customer, LedgerEntry, Order, Payment, ReportData } from '@shared/types';

type Summary = {
  pendingAmount: number;
  partial: number;
  from: string;
  to: string;
  revenueCents: number;
  refundCents: number;
  paymentMethods: Record<string, number>;
};
type Daily = {
  date: string;
  totalCents: number;
  refundCents: number;
  methods: Record<string, number>;
  payments: Payment[];
  session: any;
};

export function FinancePage() {
  const phone = usePhone();
  const [view, setView] = React.useState(0);
  const access = useAuth().user?.access;
  const queryClient = useQueryClient();
  const [orderOpen, setOrderOpen] = React.useState(false);
  const [paymentOrder, setPaymentOrder] = React.useState<Order | null>(null);
  const [closeOpen, setCloseOpen] = React.useState(false);
  const [statusFilter, setStatusFilter] = React.useState('all');

  const [params, setParams] = useSearchParams();
  const booking = params.get('bookingId') || '';
  const [page, go] = React.useState(1),
    [size, resize] = React.useState(10);
  const { data: result, isLoading } = useQuery<{ orders: Order[]; total: number; size: number; page: number }>({
    queryKey: ['orders', booking, page, size, statusFilter],
    queryFn: () =>
      api.get(
        `/finance/orders?page=${page}&size=${size}&bookingId=${encodeURIComponent(booking)}&status=${statusFilter === 'all' ? '' : statusFilter}`,
      ),
  });
  const filteredOrders = result?.orders || [];
  const { data: summary } = useQuery<Summary>({ queryKey: ['finance-summary'], queryFn: () => api.get('/finance/summary') });
  const { data: daily } = useQuery<Daily>({ queryKey: ['finance-daily'], queryFn: () => api.get('/finance/daily') });
  const { data: ledger = [] } = useQuery<LedgerEntry[]>({
    queryKey: ['ledger'],
    queryFn: () => api.get('/finance/ledger?limit=30'),
  });
  const { data: report } = useQuery<ReportData>({
    enabled: !!access?.reports,
    queryKey: ['reports-finance'],
    queryFn: () => api.get('/reports'),
  });

  const pendingAmount = summary?.pendingAmount || 0;
  const invalidate = () => {
    void queryClient.invalidateQueries();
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
          <Button variant="secondary" icon={<ReceiptText size={15} />} onClick={() => setCloseOpen(true)}>
            今日日结
          </Button>
          {access?.schedule && access.clients && (
            <Button
              variant="primary"
              icon={<Plus size={15} />}
              disabled={!!booking && !!result?.total}
              onClick={() => setOrderOpen(true)}
            >
              新增订单
            </Button>
          )}
        </div>
      </div>

      {booking && (
        <div className="flexline" style={{ marginBottom: 16 }}>
          正在查看所选预约的关联订单{' '}
          <Button
            size="sm"
            onClick={() => {
              setParams({});
              go(1);
            }}
          >
            全部订单
          </Button>
        </div>
      )}
      <div className="kpi-grid kpi-grid-4" style={{ marginTop: 0 }}>
        <Card className="stat-card card-hover" style={{ minHeight: 116 }}>
          <div className="stat-top">
            <div>
              <div className="stat-label">本月净收款</div>
              <div className="stat-value">{money(summary?.revenueCents || 0, { compact: true })}</div>
            </div>
            <span className="stat-icon sage">
              <Wallet size={18} />
            </span>
          </div>
          <div className="stat-foot">已扣除退款 {money(summary?.refundCents || 0)}</div>
        </Card>
        <Card className="stat-card card-hover" style={{ minHeight: 116 }}>
          <div className="stat-top">
            <div>
              <div className="stat-label">今日净收款</div>
              <div className="stat-value">{money(daily?.totalCents || 0, { compact: true })}</div>
            </div>
            <span className="stat-icon">
              <CircleDollarSign size={18} />
            </span>
          </div>
          <div className="stat-foot">{daily?.payments.length || 0} 笔收款</div>
        </Card>
        <Card className="stat-card card-hover" style={{ minHeight: 116 }}>
          <div className="stat-top">
            <div>
              <div className="stat-label">待收款</div>
              <div className="stat-value">{money(pendingAmount, { compact: true })}</div>
            </div>
            <span className="stat-icon gold">
              <Banknote size={18} />
            </span>
          </div>
          <div className="stat-foot">{summary?.partial || 0} 笔部分收款</div>
        </Card>
        <Card className="stat-card card-hover" style={{ minHeight: 116 }}>
          <div className="stat-top">
            <div>
              <div className="stat-label">客单价</div>
              <div className="stat-value">{money(report?.summary.avgOrderCents || 0)}</div>
            </div>
            <span className="stat-icon blue">
              <ReceiptText size={18} />
            </span>
          </div>
          <div className="stat-foot">本月净收款 / 新建订单</div>
        </Card>
      </div>

      {phone && (
        <div className="switcher">
          {['订单收款', '日结', '储值流水'].map((label, i) => (
            <button key={label} aria-pressed={view === i} onClick={() => setView(i)}>
              {view === i && <Selection id="Finance-mode" />}
              {label}
            </button>
          ))}
        </div>
      )}
      <m.div key={phone ? view : 'board'} initial={{ opacity: 0, y: 7 }} animate={{ opacity: 1, y: 0 }}>
        {(!phone || view !== 2) && (
          <div className="finance-grid" style={{ marginTop: 16 }}>
            {(!phone || view === 0) && (
              <Card>
                <div
                  style={{
                    padding: '18px 20px 12px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    flexWrap: 'wrap',
                  }}
                >
                  <CardHead title="订单流水" subtitle={`${result?.total || 0} 笔订单 · 按创建时间倒序`} />
                  <div className="filter-row">
                    {[
                      { value: 'all', label: '全部' },
                      { value: 'pending', label: '待收款' },
                      { value: 'partial', label: '部分' },
                      { value: 'paid', label: '已结清' },
                      { value: 'refunded', label: '已退款' },
                    ].map((item) => (
                      <button
                        key={item.value}
                        className={`filter-chip ${statusFilter === item.value ? 'active' : ''}`}
                        onClick={() => {
                          go(1);
                          setStatusFilter(item.value);
                        }}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>
                {isLoading ? (
                  <PageLoader />
                ) : (
                  <div className="table-wrap">
                    {!filteredOrders.length && (
                      <p className="empty">
                        {booking && statusFilter === 'all' ? '该预约还没有订单，可点击新增订单关联。' : '暂无符合条件的订单'}
                      </p>
                    )}
                    <table className="table">
                      <thead>
                        <tr>
                          <th>订单 / 客户</th>
                          <th>金额</th>
                          <th>已收</th>
                          <th>状态</th>
                          <th>时间</th>
                          <th style={{ textAlign: 'right' }}>操作</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredOrders.map((order) => (
                          <tr key={order.id}>
                            <td data-label="订单 / 客户">
                              <div className="cell-person">
                                <Avatar name={order.customer?.name} color="#087aff" size="sm" />
                                <div>
                                  <div className="name">{order.orderNo}</div>
                                  <div className="sub">{order.items?.map((i) => i.name).join('、')}</div>
                                  <div className="sub">
                                    {order.customer?.name} · {order.type === 'package' ? '套餐' : order.type}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td data-label="金额" className="cell-main">
                              {money(order.totalCents)}
                            </td>
                            <td data-label="已收">{money(order.paidCents)}</td>
                            <td data-label="状态">
                              <StatusBadge map={ORDER_STATUS} status={order.status} />
                            </td>
                            <td data-label="时间">{formatDate(order.createdAt, 'M.d')}</td>
                            <td data-label="操作">
                              <div className="cell-actions">
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => setPaymentOrder(order)}
                                  disabled={order.status === 'cancelled'}
                                >
                                  {order.status === 'paid' ? '退款' : '收款'} <ChevronRight size={12} />
                                </Button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                {result && (
                  <Pager
                    {...result}
                    sizes={[10, 20, 50, 100]}
                    change={(n, s) => {
                      go(n);
                      resize(s);
                    }}
                  />
                )}
              </Card>
            )}

            {(!phone || view === 1) && (
              <div style={{ display: 'grid', gap: 16 }}>
                <Card className="card-pad">
                  <CardHead
                    title="今日净收款"
                    subtitle={daily ? formatDate(daily.date, 'yyyy 年 M 月 d 日') : ''}
                    action={<Badge tone="green">{daily?.session ? '已日结' : '待日结'}</Badge>}
                  />
                  <div className="daily-close">
                    <div className="daily-total">
                      <div className="k">今日实收</div>
                      <div className="v">{money(daily?.totalCents || 0)}</div>
                    </div>
                    <MethodBars
                      data={Object.entries(daily?.methods || {}).map(([method, amountCents]) => ({ method, amountCents }))}
                    />
                    <Button variant="secondary" block onClick={() => setCloseOpen(true)}>
                      进行日结
                    </Button>
                  </div>
                </Card>

                <Card className="card-pad">
                  <CardHead title="近期净收款" subtitle="按日汇总" />
                  {!access?.reports ? (
                    <small>需要经营报表权限</small>
                  ) : report ? (
                    <RevenueAreaChart data={report.revenueTrend.slice(-14)} height={190} />
                  ) : (
                    <div className="skeleton" style={{ height: 190 }} />
                  )}
                </Card>
              </div>
            )}
          </div>
        )}

        {(!phone || view === 2) && (
          <Card className="card-pad" style={{ marginTop: 16 }}>
            <CardHead
              title="储值卡流水"
              subtitle="充值、消费与开卡记录"
              action={
                <Badge tone="neutral" dot={false}>
                  {ledger.length} 条
                </Badge>
              }
            />
            {ledger.length ? (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>时间</th>
                      <th>客户</th>
                      <th>类型</th>
                      <th>卡种</th>
                      <th>说明</th>
                      <th style={{ textAlign: 'right' }}>变动</th>
                      <th style={{ textAlign: 'right' }}>余额 / 次数</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ledger.map((entry) => (
                      <tr key={entry.id}>
                        <td data-label="时间">{formatDateTime(entry.createdAt)}</td>
                        <td data-label="客户" className="cell-main">
                          {entry.customerName}
                        </td>
                        <td data-label="类型">
                          <Badge
                            tone={
                              entry.entryType === 'recharge' ? 'green' : entry.entryType === 'consume' ? 'blue' : 'neutral'
                            }
                            dot={false}
                          >
                            {
                              ({ recharge: '充值', consume: '消费', issue: '开卡', refund: '退款', adjust: '调整' } as any)[
                                entry.entryType
                              ]
                            }
                          </Badge>
                        </td>
                        <td data-label="卡种">{entry.cardName || '—'}</td>
                        <td data-label="说明">{entry.note || '—'}</td>
                        <td data-label="变动" style={{ textAlign: 'right' }}>
                          {entry.amountCents
                            ? money(entry.amountCents, { signed: true })
                            : `${entry.countDelta > 0 ? '+' : ''}${entry.countDelta} 次`}
                        </td>
                        <td data-label="余额 / 次数" style={{ textAlign: 'right' }}>
                          {entry.amountCents ? money(entry.balanceAfterCents) : `${entry.countAfter} 次`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="empty" style={{ padding: 30 }}>
                <h4>暂无储值流水</h4>
              </div>
            )}
          </Card>
        )}
      </m.div>
      {orderOpen && (
        <NewOrderModal
          open={orderOpen}
          onOpenChange={setOrderOpen}
          onDone={() => {
            invalidate();
            setOrderOpen(false);
            go(1);
            setStatusFilter('all');
          }}
        />
      )}
      <PaymentModal
        order={paymentOrder}
        onClose={() => setPaymentOrder(null)}
        onDone={() => {
          invalidate();
          setPaymentOrder(null);
        }}
      />
      <DailyCloseModal
        open={closeOpen}
        onOpenChange={setCloseOpen}
        daily={daily}
        onDone={() => {
          invalidate();
          setCloseOpen(false);
        }}
      />
    </div>
  );
}

function NewOrderModal({
  open,
  onOpenChange,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
}) {
  const { data: customers = [] } = useQuery<Customer[]>({
    queryKey: ['customers-for-select'],
    queryFn: () => api.get('/customers'),
  });
  const [params] = useSearchParams();
  const [bookingId, link] = React.useState(params.get('bookingId') || '');
  const [owners, assign] = React.useState<string[]>([]);
  const [resourceIds, choose] = React.useState<string[]>([]);
  const [start, setStart] = React.useState(format(new Date(), "yyyy-MM-dd'T'HH:mm"));
  const { data: resources = [] } = useQuery<Resource[]>({
    queryKey: ['resources'],
    queryFn: () => api.get('/catalog/resources'),
  });
  const { data: bookings = [] } = useQuery<Booking[]>({ queryKey: ['order-bookings'], queryFn: () => api.get('/bookings') });
  const [customerId, setCustomerId] = React.useState('');
  const [type, setType] = React.useState('package');
  const [note, setNote] = React.useState('');
  const [discount, setDiscount] = React.useState('0');
  const [items, setItems] = React.useState([{ name: '', qty: '1', unit: '' }]);
  const [payNow, setPayNow] = React.useState(true);
  const canWallet = useAuth().user?.access?.cards;
  const [cardId, setCard] = React.useState('');
  const [method, setMethod] = React.useState('wechat');
  const [saving, setSaving] = React.useState(false);
  React.useEffect(() => {
    const b = bookings.find((b) => b.id === bookingId);
    if (b) {
      setCustomerId(b.customerId);
      setItems([{ name: b.title, unit: String(b.totalCents / 100), qty: '1' }]);
    }
  }, [bookingId, bookings]);
  const total =
    items.filter((i) => i.name.trim()).reduce((sum, item) => sum + Number(item.qty || 0) * Number(item.unit || 0), 0) -
    Number(discount || 0);
  const submit = async () => {
    if (!customerId || !items.some((item) => item.name)) {
      toast.error('请选择客户并填写项目');
      return;
    }
    setSaving(true);
    try {
      await api.post('/finance/orders', {
        customerId,
        bookingId: bookingId || undefined,
        owners,
        resourceIds,
        startAt: start.replace('T', ' ') + ':00',
        type,
        note,
        discountCents: Math.round(Number(discount || 0) * 100),
        items: items
          .filter((item) => item.name)
          .map((item) => ({
            name: item.name,
            qty: Number(item.qty || 1),
            unitPriceCents: Math.round(Number(item.unit || 0) * 100),
          })),
        ...(payNow
          ? { payment: { amountCents: Math.round(Math.max(0, total) * 100), method, cardId, kind: 'balance' } }
          : {}),
      });
      toast.success('订单已创建');
      onDone();
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title="新增订单"
      subtitle="套餐、加购或单项服务，都可以开单。"
      wide
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button variant="primary" disabled={saving} onClick={submit}>
            {saving ? '保存中…' : '创建订单'}
          </Button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="客户" required>
          <Select
            value={customerId}
            onChange={(e) => {
              setCustomerId(e.target.value);
              link('');
              setCard('');
            }}
          >
            <option value="">选择客户</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} · {c.phone}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="订单类型">
          <Select value={type} onChange={(e) => setType(e.target.value)}>
            <option value="package">套餐</option>
            <option value="service">单项服务</option>
            <option value="product">产品</option>
          </Select>
        </Field>
        <div className="span-2">
          <Field label="关联预约">
            <Select value={bookingId} onChange={(e) => link(e.target.value)}>
              <option value="">新建档期</option>
              {bookings
                .filter((b) => (!customerId || b.customerId === customerId) && !['cancelled', 'no_show'].includes(b.status))
                .map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.title} · {formatDateTime(b.startAt)}
                  </option>
                ))}
            </Select>
          </Field>
          {!bookingId && (
            <div className="detail-stack">
              <Field label="排期时间（默认一小时）">
                <Input type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} />
              </Field>
              <div className="flexline">
                {resources.map((r) => (
                  <button
                    className={'filter-chip ' + (resourceIds.includes(r.id) ? 'active' : '')}
                    key={r.id}
                    onClick={() =>
                      choose(resourceIds.includes(r.id) ? resourceIds.filter((i) => i !== r.id) : [...resourceIds, r.id])
                    }
                  >
                    {r.name}
                  </button>
                ))}
              </div>
            </div>
          )}
          <Owners value={owners} change={assign} />
          <div className="eyebrow" style={{ marginBottom: 8 }}>
            订单项目
          </div>
          {items.map((item, index) => (
            <div
              key={index}
              style={{ display: 'grid', gridTemplateColumns: '1fr 70px 100px 32px', gap: 6, marginBottom: 6 }}
            >
              <Input
                placeholder="项目名称"
                value={item.name}
                onChange={(e) => setItems(items.map((x, i) => (i === index ? { ...x, name: e.target.value } : x)))}
              />
              <Input
                type="number"
                placeholder="数量"
                value={item.qty}
                onChange={(e) => setItems(items.map((x, i) => (i === index ? { ...x, qty: e.target.value } : x)))}
              />
              <Input
                type="number"
                placeholder="单价（元）"
                value={item.unit}
                onChange={(e) => setItems(items.map((x, i) => (i === index ? { ...x, unit: e.target.value } : x)))}
              />
              <button
                className="icon-btn"
                onClick={() => setItems(items.filter((_, i) => i !== index))}
                disabled={items.length === 1}
              >
                ×
              </button>
            </div>
          ))}
          <Button variant="ghost" size="sm" onClick={() => setItems([...items, { name: '', qty: '1', unit: '' }])}>
            <Plus size={13} /> 添加项目
          </Button>
        </div>
        <Field label="折扣（元）">
          <MoneyInput value={discount} onChange={setDiscount} />
        </Field>
        <Field label="订单备注">
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="选填" />
        </Field>
        <div
          className="span-2"
          style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0', borderTop: '1px solid var(--line)' }}
        >
          <label style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 11.5 }}>
            <input type="checkbox" checked={payNow} onChange={(e) => setPayNow(e.target.checked)} /> 立即收款
          </label>
          {payNow ? (
            <Select value={method} onChange={(e) => setMethod(e.target.value)} style={{ width: 140 }}>
              {Object.entries({ ...PAYMENT_METHOD, ...(canWallet ? { wallet: '会员储值' } : {}) }).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          ) : null}
          <span style={{ marginLeft: 'auto', fontFamily: 'var(--font-display)', fontSize: 22 }}>
            应收 {money(Math.max(0, total) * 100)}
          </span>
        </div>
        {payNow && method === 'wallet' && <WalletSelect cid={customerId} value={cardId} set={setCard} />}
      </div>
    </Modal>
  );
}

function WalletSelect({ cid, value, set }: { cid: string; value: string; set: (v: string) => void }) {
  const { data = [] } = useQuery<MemberCard[]>({
    queryKey: ['wallet', cid],
    queryFn: () => api.get('/catalog/member-cards?customerId=' + cid),
    enabled: !!cid,
  });
  return (
    <Field label="储值卡" className="span-2">
      <Select value={value} onChange={(e) => set(e.target.value)}>
        <option value="">请选择储值卡</option>
        {data
          .filter((c) => c.cardType?.kind === 'stored_value')
          .map((c) => (
            <option key={c.id} value={c.id}>
              {c.cardNo} · 余额 {money(c.balanceCents)}
            </option>
          ))}
      </Select>
    </Field>
  );
}

function PaymentModal({ order, onClose, onDone }: { order: Order | null; onClose: () => void; onDone: () => void }) {
  const [amount, setAmount] = React.useState('');
  const canWallet = useAuth().user?.access?.cards;
  const [cardId, setCard] = React.useState('');
  const [method, setMethod] = React.useState('wechat');
  const [kind, setKind] = React.useState('balance');
  const [note, setNote] = React.useState('');
  const [saving, setSaving] = React.useState(false);
  React.useEffect(() => {
    if (order) {
      setAmount(String(Math.max(0, order.totalCents - order.paidCents) / 100));
      setMethod('wechat');
      setCard('');
      if (order.status === 'paid') {
        if (order.payments?.some((p) => p.method === 'wallet')) setMethod('wallet');
        setKind('refund');
        setAmount(String(order.paidCents / 100));
      } else setKind(order.paidCents > 0 ? 'balance' : 'deposit');
      setNote('');
    }
  }, [order]);
  const submit = async () => {
    if (!order) return;
    setSaving(true);
    try {
      await api.post(`/finance/orders/${order.id}/payments`, {
        amountCents: Math.round(Number(amount || 0) * 100),
        method,
        cardId,
        kind,
        note,
      });
      toast.success(kind === 'refund' ? '已记录退款' : '收款已记录');
      onDone();
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal
      open={!!order}
      onOpenChange={(open) => !open && onClose()}
      title={kind === 'refund' ? '记录退款' : '记录收款'}
      subtitle={order ? `${order.orderNo} · ${order.customer?.name} · 应收 ${money(order.totalCents)}` : ''}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            取消
          </Button>
          <Button variant="primary" disabled={saving} onClick={submit}>
            {saving ? '保存中…' : kind === 'refund' ? '确认退款' : '确认收款'}
          </Button>
        </>
      }
    >
      <div className="form-grid">
        <Field label={kind === 'refund' ? '退款金额（元）' : '收款金额（元）'} required>
          <MoneyInput value={amount} onChange={setAmount} />
        </Field>
        <Field label="款项类型">
          <Select
            value={kind}
            onChange={(e) => {
              setKind(e.target.value);
              if (order)
                setAmount(
                  String((e.target.value === 'refund' ? order.paidCents : order.totalCents - order.paidCents) / 100),
                );
            }}
          >
            {' '}
            {!!order?.paidCents && <option value="refund">退款</option>}
            {order?.status !== 'paid' && (
              <>
                <option value="deposit">定金</option>
                <option value="balance">尾款 / 全款</option>
              </>
            )}
          </Select>
        </Field>
        {order && method === 'wallet' && <WalletSelect cid={order.customerId} value={cardId} set={setCard} />}
        <Field label={kind === 'refund' ? '退款方式' : '收款方式'}>
          <Select value={method} onChange={(e) => setMethod(e.target.value)}>
            {Object.entries({ ...PAYMENT_METHOD, ...(canWallet ? { wallet: '会员储值' } : {}) }).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="备注" className="span-2">
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="例如：尾款 / 加购相册" />
        </Field>
      </div>
    </Modal>
  );
}

function DailyCloseModal({
  open,
  onOpenChange,
  daily,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  daily?: Daily;
  onDone: () => void;
}) {
  const [opening, setOpening] = React.useState('500');
  const [closing, setClosing] = React.useState('');
  const [note, setNote] = React.useState('');
  const [saving, setSaving] = React.useState(false);
  React.useEffect(() => {
    if (open && daily) {
      const cash = daily.payments.filter((p) => p.method === 'cash').reduce((s, p) => s + p.amountCents, 0);
      const initial = daily.session?.opening_cents ?? 50000;
      setOpening(String(initial / 100));
      setClosing(String((daily.session?.closing_cents ?? initial + cash) / 100));
      setNote(daily.session?.note || '');
    }
  }, [open, daily]);
  const submit = async () => {
    setSaving(true);
    try {
      await api.post('/finance/daily-close', {
        date: daily?.date || format(new Date(), 'yyyy-MM-dd'),
        openingCents: Math.round(Number(opening || 0) * 100),
        closingCents: Math.round(Number(closing || 0) * 100),
        note,
      });
      toast.success('日结完成');
      onDone();
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title="今日日结"
      subtitle={daily ? `${daily.date} · 实收 ${money(daily.totalCents)}` : ''}
      footer={
        <>
          <Button variant="ghost" onClick={onOpenChange.bind(null, false)}>
            取消
          </Button>
          <Button variant="primary" disabled={saving} onClick={submit}>
            {saving ? '保存中…' : '完成日结'}
          </Button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="备用金（元）">
          <MoneyInput value={opening} onChange={setOpening} />
        </Field>
        <Field label="现金盘点（元）">
          <MoneyInput value={closing} onChange={setClosing} />
        </Field>
        <Field label="备注" className="span-2">
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}
