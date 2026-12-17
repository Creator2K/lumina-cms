import { useAuth } from '@/contexts/auth';
import { statement } from '@/lib/export';
import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, CalendarPlus, CreditCard, MessageCircle, Phone, Plus } from 'lucide-react';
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
  Tabs,
  Textarea,
} from '@/components/ui';
import {
  BOOKING_STATUS,
  ORDER_STATUS,
  avatarColor,
  formatDate,
  formatDateTime,
  formatTime,
  money,
  PAYMENT_METHOD,
} from '@/lib/format';
import type { Booking, CardType, Customer, Followup, LedgerEntry, MemberCard, Order } from '@shared/types';

type CustomerDetail = {
  customer: Customer;
  cards: MemberCard[];
  bookings: Booking[];
  orders: Order[];
  followups: Followup[];
  ledger: LedgerEntry[];
};

type TabKey = 'overview' | 'cards' | 'orders' | 'followups';

export function CustomerDetailPage() {
  const a = useAuth().user?.access;
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [tab, setTab] = React.useState<TabKey>('overview');
  const [followupOpen, setFollowupOpen] = React.useState(false);
  const [editOpen, setEditOpen] = React.useState(false);
  const [issueOpen, setIssueOpen] = React.useState(false);
  const [cardAction, setCardAction] = React.useState<{ card: MemberCard; mode: 'recharge' | 'consume' } | null>(null);

  const { data, isLoading } = useQuery<CustomerDetail>({
    queryKey: ['customer', id],
    queryFn: () => api.get(`/customers/${id}`),
    enabled: !!id,
  });

  const { data: cardTypes = [] } = useQuery<CardType[]>({
    queryKey: ['card-types'],
    queryFn: () => api.get('/catalog/card-types'),
  });

  const addFollowup = useMutation({
    mutationFn: (body: { type: string; content: string; nextAt?: string }) => api.post(`/customers/${id}/followups`, body),
    onSuccess: () => {
      queryClient.invalidateQueries();
      setFollowupOpen(false);
      toast.success('跟进已记录');
    },
    onError: (error: Error) => toast.error(error.message),
  });

  if (isLoading || !data)
    return (
      <div className="page">
        <PageLoader />
      </div>
    );
  const { customer, cards, bookings, orders, followups, ledger } = data;
  const totalSpent = customer.stats?.totalSpentCents ?? orders.reduce((sum, order) => sum + (order.paidCents || 0), 0);

  return (
    <div className="page">
      <button
        onClick={() => navigate('/customers')}
        className="btn btn-ghost btn-sm"
        style={{ marginBottom: 14, paddingLeft: 0 }}
      >
        <ArrowLeft size={14} /> 返回客户列表
      </button>

      <Card style={{ marginBottom: 16 }}>
        <div className="profile-hero">
          <Avatar name={customer.name} color={avatarColor(customer.name)} size="xl" />
          <div className="profile-main">
            <h1 className="profile-name">
              {customer.name}
              {customer.level === 'vip' ? <Badge tone="gold">VIP</Badge> : null}
            </h1>
            <div className="profile-meta">
              {customer.phone && <a href={'tel:'+customer.phone} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, color:'var(--accent)' }}>
                <Phone size={14} /> {customer.phone}
              </a>}
              {customer.wechat ? (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <MessageCircle size={12} /> {customer.wechat}
                </span>
              ) : null}
              <span>来源 · {customer.source || '门店'}</span>
              <span>建档 · {formatDate(customer.createdAt, 'yyyy.MM.dd')}</span>
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 11 }}>
              {customer.tags.map((tag) => (
                <Badge key={tag} tone="neutral" dot={false}>
                  {tag}
                </Badge>
              ))}
              {!customer.tags.length ? <span style={{ fontSize: 10.5, color: 'var(--muted)' }}>暂无标签</span> : null}
            </div>
            <div className="profile-stats">
              <div className="profile-stat">
                <div className="v">{money(totalSpent, { compact: true })}</div>
                <div className="k">累计消费</div>
              </div>
              <div className="profile-stat">
                <div className="v">
                  {customer.stats?.visitCount ?? bookings.filter((b) => b.status === 'completed').length}
                </div>
                <div className="k">到店次数</div>
              </div>
              <div className="profile-stat">
                <div className="v">
                  {money(
                    cards.reduce((sum, card) => sum + card.balanceCents, 0),
                    { compact: true },
                  )}
                </div>
                <div className="k">卡内余额</div>
              </div>
            </div>
          </div>
          <div className="page-actions" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
            {a?.export && <Button onClick={() => statement(customer.id)}>导出流水</Button>}
            {a?.schedule && (
              <Button
                variant="primary"
                icon={<CalendarPlus size={15} />}
                onClick={() => navigate('/calendar?new=1&customerId=' + customer.id)}
              >
                新增预约
              </Button>
            )}
            {a?.editClients && (
              <Button variant="secondary" icon={<MessageCircle size={15} />} onClick={() => setFollowupOpen(true)}>
                记录跟进
              </Button>
            )}
            {a?.editClients && (
              <Button variant="ghost" size="sm" onClick={() => setEditOpen(true)}>
                编辑资料
              </Button>
            )}
          </div>
        </div>
      </Card>

      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 14,
          gap: 10,
          flexWrap: 'wrap',
        }}
      >
        <Tabs<TabKey>
          value={tab}
          onChange={setTab}
          items={[
            { value: 'overview', label: '概览' },
            { value: 'cards', label: `会员卡 ${cards.length}` },
            { value: 'orders', label: `订单 ${orders.length}` },
            { value: 'followups', label: `跟进 ${followups.length}` },
          ]}
        />
        <span style={{ fontSize: 10.5, color: 'var(--muted)' }}>
          最近到店 · {customer.lastVisitAt ? formatDate(customer.lastVisitAt, 'M月d日') : '暂无记录'}
        </span>
      </div>

      {tab === 'overview' ? (
        <div className="detail-grid">
          <div style={{ display: 'grid', gap: 16 }}>
            <Card className="card-pad">
              <CardHead
                title="最近预约"
                subtitle="按时间倒序"
                action={
                  <Link to="/calendar" className="btn btn-ghost btn-sm">
                    日历 <ArrowLeft size={12} style={{ transform: 'rotate(180deg)' }} />
                  </Link>
                }
              />
              {bookings.length ? (
                <div className="timeline-list">
                  {bookings.slice(0, 5).map((booking) => (
                    <div className="timeline-item" key={booking.id}>
                      <div className="timeline-time">
                        {formatDate(booking.startAt, 'M.d')}
                        <small>{formatTime(booking.startAt)}</small>
                      </div>
                      <div className="timeline-body">
                        <div className="timeline-title">
                          {booking.title} <StatusBadge map={BOOKING_STATUS} status={booking.status} />
                        </div>
                        <div className="timeline-meta">
                          {booking.bookingNo} · {booking.resources?.map((r) => r.name).join(' / ') || '未分配'}
                        </div>
                      </div>
                      <div style={{ textAlign: 'right', fontSize: 11, color: 'var(--ink-2)' }}>
                        {a?.finance ? money(booking.totalCents) : '—'}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="empty" style={{ padding: 24 }}>
                  <h4>还没有预约</h4>
                  <p>从日历里为她安排第一次拍摄。</p>
                </div>
              )}
            </Card>

            <Card className="card-pad">
              <CardHead title="消费与储值流水" subtitle="每一笔都有记录" />
              {ledger.length ? (
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>时间</th>
                        <th>类型</th>
                        <th>说明</th>
                        <th style={{ textAlign: 'right' }}>金额 / 次数</th>
                        <th style={{ textAlign: 'right' }}>余额</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ledger.slice(0, 8).map((entry) => (
                        <tr key={entry.id}>
                          <td data-label="时间">{formatDate(entry.createdAt, 'M.d')}</td>
                          <td data-label="类型">
                            <Badge
                              tone={
                                entry.entryType === 'recharge' ? 'green' : entry.entryType === 'consume' ? 'blue' : 'neutral'
                              }
                              dot={false}
                            >
                              {
                                (
                                  { recharge: '充值', consume: '消费', issue: '开卡', refund: '退款', adjust: '调整' } as any
                                )[entry.entryType]
                              }
                            </Badge>
                          </td>
                          <td data-label="说明" className="cell-main">{entry.note || entry.cardName || '—'}</td>
                          <td data-label="金额 / 次数" style={{ textAlign: 'right' }}>
                            {entry.amountCents
                              ? money(entry.amountCents, { signed: true })
                              : `${entry.countDelta > 0 ? '+' : ''}${entry.countDelta} 次`}
                          </td>
                          <td data-label="余额" style={{ textAlign: 'right' }}>
                            {entry.amountCents ? money(entry.balanceAfterCents) : `${entry.countAfter} 次`}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="empty" style={{ padding: 24 }}>
                  <h4>暂无流水</h4>
                </div>
              )}
            </Card>
          </div>

          <div style={{ display: 'grid', gap: 16 }}>
            <Card className="card-pad">
              <CardHead title="客户信息" />
              <div className="info-list">
                <div className="info-row">
                  <span className="k">生日</span>
                  <span className="v">{customer.birthday || '未填写'}</span>
                </div>
                <div className="info-row">
                  <span className="k">性别</span>
                  <span className="v">{customer.gender || '未填写'}</span>
                </div>
                <div className="info-row">
                  <span className="k">微信号</span>
                  <span className="v">{customer.wechat || '未填写'}</span>
                </div>
                <div className="info-row">
                  <span className="k">来源</span>
                  <span className="v">{customer.source || '门店'}</span>
                </div>
                <div className="info-row">
                  <span className="k">档案编号</span>
                  <span className="v" style={{ fontSize: 10 }}>
                    {customer.id.slice(0, 8)}
                  </span>
                </div>
              </div>
              {customer.notes ? (
                <p
                  style={{
                    margin: '14px 0 0',
                    paddingTop: 14,
                    borderTop: '1px solid var(--line)',
                    fontSize: 11,
                    color: 'var(--ink-2)',
                    lineHeight: 1.7,
                  }}
                >
                  {customer.notes}
                </p>
              ) : null}
            </Card>

            <Card className="card-pad">
              <CardHead
                title="最近跟进"
                action={
                  a?.editClients && (
                    <Button variant="ghost" size="sm" onClick={() => setFollowupOpen(true)}>
                      <Plus size={13} /> 记录
                    </Button>
                  )
                }
              />
              {followups.length ? (
                followups.slice(0, 4).map((followup) => (
                  <div className="followup-item" key={followup.id}>
                    <span className="followup-icon">
                      <MessageCircle size={13} />
                    </span>
                    <div>
                      <div className="followup-text">{followup.content}</div>
                      <div className="followup-meta">
                        {followup.userName || '系统'} · {formatDate(followup.createdAt, 'M月d日 HH:mm')}
                      </div>
                    </div>
                  </div>
                ))
              ) : (
                <div className="empty" style={{ padding: 20 }}>
                  <h4>还没有跟进记录</h4>
                </div>
              )}
            </Card>
          </div>
        </div>
      ) : null}

      {tab === 'cards' ? (
        <div style={{ display: 'grid', gap: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <div>
              <div className="eyebrow">Member Cards</div>
              <div style={{ marginTop: 4, fontSize: 12, color: 'var(--muted)' }}>储值卡与次卡，权益一目了然。</div>
            </div>
            {a?.cards && (
              <Button variant="primary" size="sm" icon={<Plus size={13} />} onClick={() => setIssueOpen(true)}>
                开卡
              </Button>
            )}
          </div>
          <div className="catalog-grid">
            {cards.map((card) => (
              <Card
                className="card-pad"
                key={card.id}
                style={{ background: 'linear-gradient(135deg, #263853, #171824)', color: 'white' }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <div>
                    <div style={{ fontSize: 9, letterSpacing: '0.18em', color: 'rgba(244,238,227,.45)' }}>
                      {card.cardType?.name || '会员卡'}
                    </div>
                    <div style={{ fontFamily: 'var(--font-display)', fontSize: 27, marginTop: 6 }}>
                      {card.cardType?.kind === 'count' ? `${card.remainingCount} 次` : money(card.balanceCents)}
                    </div>
                  </div>
                  <span style={{ color: 'var(--gold)' }}>
                    <CreditCard size={22} strokeWidth={1.4} />
                  </span>
                </div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    marginTop: 22,
                    fontSize: 10,
                    color: 'rgba(244,238,227,.55)',
                  }}
                >
                  <span>{card.cardNo}</span>
                  <span>有效期至 {card.expiresAt ? formatDate(card.expiresAt, 'yyyy.MM.dd') : '长期'}</span>
                </div>
                <div style={{ display: 'flex', gap: 7, marginTop: 14 }}>
                  {a?.cards && card.cardType?.kind === 'stored_value' && (
                    <Button
                      variant="ghost"
                      size="sm"
                      style={{ color: 'var(--gold)' }}
                      onClick={() => setCardAction({ card, mode: 'recharge' })}
                    >
                      充值
                    </Button>
                  )}
                  {a?.cards && (
                    <Button
                      variant="ghost"
                      size="sm"
                      style={{ color: 'rgba(244,238,227,.7)' }}
                      onClick={() => setCardAction({ card, mode: 'consume' })}
                    >
                      扣减
                    </Button>
                  )}
                </div>
              </Card>
            ))}
            <Card
              className="card-pad"
              style={{ borderStyle: 'dashed', display: 'grid', placeItems: 'center', minHeight: 190, color: 'var(--muted)' }}
            >
              <div style={{ textAlign: 'center' }}>
                <CreditCard size={22} style={{ margin: '0 auto 8px' }} />
                <div style={{ fontSize: 11 }}>共 {cardTypes.length} 种卡种</div>
                <div style={{ fontSize: 9.5, marginTop: 3 }}>可前往「套餐卡种」新建</div>
              </div>
            </Card>
          </div>
          <Card className="card-pad">
            <CardHead title="全部会员卡" />
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>卡号</th>
                    <th>卡种</th>
                    <th>余额</th>
                    <th>剩余次数</th>
                    <th>状态</th>
                    <th>开卡时间</th>
                  </tr>
                </thead>
                <tbody>
                  {cards.map((card) => (
                    <tr key={card.id}>
                      <td data-label="卡号" className="cell-main">{card.cardNo}</td>
                      <td data-label="卡种">{card.cardType?.name}</td>
                      <td data-label="余额">{money(card.balanceCents)}</td>
                      <td data-label="剩余次数">{card.remainingCount} 次</td>
                      <td data-label="状态">
                        <Badge tone={card.status === 'active' ? 'green' : 'neutral'}>
                          {card.status === 'active' ? '正常' : card.status}
                        </Badge>
                      </td>
                      <td data-label="开卡时间">{formatDate(card.issuedAt, 'yyyy.MM.dd')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      ) : null}

      {tab === 'orders' ? (
        <Card>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>订单号</th>
                  <th>类型</th>
                  <th>金额</th>
                  <th>已收</th>
                  <th>状态</th>
                  <th>创建时间</th>
                  <th style={{ textAlign: 'right' }}>操作</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((order) => (
                  <tr key={order.id}>
                    <td data-label="订单号" className="cell-main">{order.orderNo}</td>
                    <td data-label="类型">{order.type === 'package' ? '套餐' : order.type}</td>
                    <td data-label="金额">{money(order.totalCents)}</td>
                    <td data-label="已收">{money(order.paidCents)}</td>
                    <td data-label="状态">
                      <StatusBadge map={ORDER_STATUS} status={order.status} />
                    </td>
                    <td data-label="创建时间">{formatDate(order.createdAt, 'yyyy.MM.dd HH:mm')}</td>
                    <td data-label="操作">
                      <div className="cell-actions">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => navigate('/finance' + (order.bookingId ? '?bookingId=' + order.bookingId : ''))}
                        >
                          收款
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!orders.length ? (
            <div className="empty" style={{ padding: 36 }}>
              <h4>暂无订单</h4>
            </div>
          ) : null}
        </Card>
      ) : null}

      {tab === 'followups' ? (
        <div className="detail-grid">
          <Card className="card-pad">
            <CardHead
              title="跟进时间线"
              action={
                a?.editClients && (
                  <Button variant="primary" size="sm" icon={<Plus size={13} />} onClick={() => setFollowupOpen(true)}>
                    新增跟进
                  </Button>
                )
              }
            />
            {followups.map((followup) => (
              <div className="followup-item" key={followup.id}>
                <span className="followup-icon">
                  <MessageCircle size={13} />
                </span>
                <div>
                  <div className="followup-text">{followup.content}</div>
                  <div className="followup-meta">
                    {followup.userName || '系统'} · {formatDateTime(followup.createdAt)}{' '}
                    {followup.nextAt ? ` · 下次 ${formatDate(followup.nextAt, 'M月d日')}` : ''}
                  </div>
                </div>
              </div>
            ))}
            {!followups.length ? (
              <div className="empty" style={{ padding: 30 }}>
                <h4>还没有跟进记录</h4>
              </div>
            ) : null}
          </Card>
          <Card className="card-pad">
            <CardHead title="客户偏好" />
            <p style={{ fontSize: 11.5, color: 'var(--ink-2)', lineHeight: 1.8, margin: 0 }}>
              {customer.notes || '暂无备注。记录客户的风格偏好、禁忌和重要日期，下次沟通会更顺畅。'}
            </p>
            <div style={{ marginTop: 16, paddingTop: 16, borderTop: '1px solid var(--line)' }}>
              <div className="eyebrow" style={{ marginBottom: 8 }}>
                标签
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                {customer.tags.map((tag) => (
                  <Badge key={tag} tone="neutral" dot={false}>
                    {tag}
                  </Badge>
                ))}
              </div>
            </div>
          </Card>
        </div>
      ) : null}

      <FollowupModal
        open={followupOpen}
        onOpenChange={setFollowupOpen}
        onSubmit={(body) => addFollowup.mutate(body)}
        saving={addFollowup.isPending}
      />
      <EditCustomerModal
        customer={customer}
        open={editOpen}
        onOpenChange={setEditOpen}
        onDone={() => queryClient.invalidateQueries()}
      />
      <IssueCardModal
        customerId={customer.id}
        cardTypes={cardTypes.filter((c) => c.id !== 'studio-wallet' && c.active)}
        open={issueOpen}
        onOpenChange={setIssueOpen}
        onDone={() => queryClient.invalidateQueries()}
      />
      <CardActionModal
        action={cardAction}
        onClose={() => setCardAction(null)}
        onDone={() => queryClient.invalidateQueries()}
      />
    </div>
  );
}

function FollowupModal({
  open,
  onOpenChange,
  onSubmit,
  saving,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (body: { type: string; content: string; nextAt?: string }) => void;
  saving: boolean;
}) {
  const [type, setType] = React.useState('wechat');
  const [content, setContent] = React.useState('');
  const [nextAt, setNextAt] = React.useState('');
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title="记录跟进"
      subtitle="写下来，下一次就不会忘记。"
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button
            variant="primary"
            disabled={saving || !content.trim()}
            onClick={() => {
              onSubmit({ type, content, nextAt: nextAt || undefined });
              setContent('');
              setNextAt('');
            }}
          >
            {saving ? '保存中…' : '保存跟进'}
          </Button>
        </>
      }
    >
      <div style={{ display: 'grid', gap: 14 }}>
        <Field label="跟进方式">
          <Select value={type} onChange={(e) => setType(e.target.value)}>
            <option value="wechat">微信</option>
            <option value="call">电话</option>
            <option value="visit">到店</option>
            <option value="note">备注</option>
          </Select>
        </Field>
        <Field label="内容" required>
          <Textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="例如：已发送选片链接，提醒 7 天内确认…"
          />
        </Field>
        <Field label="下次跟进">
          <Input type="date" value={nextAt} onChange={(e) => setNextAt(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}

type CustomerFormState = {
  name: string;
  phone: string;
  wechat: string;
  gender: string;
  birthday: string;
  source: string;
  level: 'normal' | 'vip';
  notes: string;
  tags: string;
};

function EditCustomerModal({
  customer,
  open,
  onOpenChange,
  onDone,
}: {
  customer: Customer;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
}) {
  const [form, setForm] = React.useState<CustomerFormState>({
    name: customer.name,
    phone: customer.phone,
    wechat: customer.wechat || '',
    gender: customer.gender || '女',
    birthday: customer.birthday || '',
    source: customer.source || '',
    level: customer.level,
    notes: customer.notes || '',
    tags: customer.tags.join(' '),
  });
  const [saving, setSaving] = React.useState(false);
  React.useEffect(() => {
    setForm({
      name: customer.name,
      phone: customer.phone,
      wechat: customer.wechat || '',
      gender: customer.gender || '女',
      birthday: customer.birthday || '',
      source: customer.source || '',
      level: customer.level,
      notes: customer.notes || '',
      tags: customer.tags.join(' '),
    });
  }, [customer]);
  const submit = async () => {
    if (!form.name || !form.phone) {
      toast.error('姓名和手机号不能为空');
      return;
    }
    setSaving(true);
    try {
      await api.patch(`/customers/${customer.id}`, { ...form, tags: form.tags.split(/[,，\s]+/).filter(Boolean) });
      toast.success('客户资料已更新');
      onDone();
      onOpenChange(false);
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
      title="编辑客户资料"
      subtitle="保持信息新鲜，关系才会长久。"
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button variant="primary" disabled={saving} onClick={submit}>
            {saving ? '保存中…' : '保存修改'}
          </Button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="姓名" required>
          <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </Field>
        <Field label="手机号" required>
          <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
        </Field>
        <Field label="微信号">
          <Input value={form.wechat} onChange={(e) => setForm({ ...form, wechat: e.target.value })} />
        </Field>
        <Field label="性别">
          <Select value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })}>
            <option>女</option>
            <option>男</option>
            <option>其他</option>
          </Select>
        </Field>
        <Field label="生日">
          <Input type="date" value={form.birthday} onChange={(e) => setForm({ ...form, birthday: e.target.value })} />
        </Field>
        <Field label="来源">
          <Input value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })} />
        </Field>
        <Field label="等级">
          <Select
            value={form.level}
            onChange={(e) => setForm({ ...form, level: e.target.value as CustomerFormState['level'] })}
          >
            <option value="normal">普通客户</option>
            <option value="vip">VIP 会员</option>
          </Select>
        </Field>
        <Field label="标签" hint="空格分隔">
          <Input value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} />
        </Field>
        <Field label="备注" className="span-2">
          <Textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
        </Field>
      </div>
    </Modal>
  );
}

function IssueCardModal({
  customerId,
  cardTypes,
  open,
  onOpenChange,
  onDone,
}: {
  customerId: string;
  cardTypes: CardType[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
}) {
  const [cardTypeId, setCardTypeId] = React.useState(cardTypes[0]?.id || '');
  const [balance, setBalance] = React.useState('');
  const [count, setCount] = React.useState('');
  const [note, setNote] = React.useState('门店开卡');
  const [saving, setSaving] = React.useState(false);
  const selected = cardTypes.find((item) => item.id === cardTypeId);
  React.useEffect(() => {
    if (cardTypes[0] && !cardTypeId) setCardTypeId(cardTypes[0].id);
  }, [cardTypes, cardTypeId]);
  React.useEffect(() => {
    if (selected) {
      setBalance(String((selected.faceValueCents || selected.priceCents) / 100));
      setCount(String(selected.countTotal || ''));
    }
  }, [selected?.id]);
  const submit = async () => {
    if (!cardTypeId) {
      toast.error('请选择卡种');
      return;
    }
    setSaving(true);
    try {
      await api.post('/catalog/member-cards', {
        customerId,
        cardTypeId,
        balanceCents: selected?.kind === 'stored_value' ? Math.round(Number(balance || 0) * 100) : undefined,
        remainingCount: selected?.kind === 'count' ? Number(count || 0) : undefined,
        note,
      });
      toast.success('会员卡已开通');
      onDone();
      onOpenChange(false);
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
      title="为客户开卡"
      subtitle="选择卡种，设置初始余额或次数。"
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button variant="primary" disabled={saving} onClick={submit}>
            {saving ? '开卡中…' : '确认开卡'}
          </Button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="卡种" className="span-2">
          <Select value={cardTypeId} onChange={(e) => setCardTypeId(e.target.value)}>
            <option value="">选择卡种</option>
            {cardTypes.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name} · {item.kind === 'count' ? `${item.countTotal} 次` : `面值 ${money(item.faceValueCents)}`}
              </option>
            ))}
          </Select>
        </Field>
        {selected?.kind === 'stored_value' ? (
          <Field label="初始余额（元）">
            <Input type="number" value={balance} onChange={(e) => setBalance(e.target.value)} />
          </Field>
        ) : (
          <Field label="初始次数">
            <Input type="number" value={count} onChange={(e) => setCount(e.target.value)} />
          </Field>
        )}
        <Field label="备注">
          <Input value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}

function CardActionModal({
  action,
  onClose,
  onDone,
}: {
  action: { card: MemberCard; mode: 'recharge' | 'consume' } | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const [amount, setAmount] = React.useState('');
  const [count, setCount] = React.useState('');
  const [method, setMethod] = React.useState('wechat');
  const [note, setNote] = React.useState('');
  const [saving, setSaving] = React.useState(false);
  React.useEffect(() => {
    setAmount('');
    setCount('');
    setNote('');
  }, [action]);
  const submit = async () => {
    if (!action) return;
    setSaving(true);
    try {
      if (action.mode === 'recharge') {
        await api.post(`/catalog/member-cards/${action.card.id}/recharge`, {
          amountCents: Math.round(Number(amount || 0) * 100),
          method,
          note,
        });
        toast.success('充值成功');
      } else {
        await api.post(`/catalog/member-cards/${action.card.id}/consume`, {
          amountCents: Math.round(Number(amount || 0) * 100),
          countDelta: Number(count || 0),
          note,
        });
        toast.success('扣减成功');
      }
      onDone();
      onClose();
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal
      open={!!action}
      onOpenChange={(open) => !open && onClose()}
      title={action?.mode === 'recharge' ? '会员卡充值' : '会员卡扣减'}
      subtitle={action ? `${action.card.cardType?.name || ''} · ${action.card.cardNo}` : ''}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            取消
          </Button>
          <Button variant="primary" onClick={submit} disabled={saving}>
            {saving ? '处理中…' : '确认'}
          </Button>
        </>
      }
    >
      <div className="form-grid">
        {action?.card.cardType?.kind !== 'count' && (
          <Field
            label="金额（元）"
            hint={
              action?.mode === 'recharge'
                ? `当前余额 ${money(action.card.balanceCents)}`
                : `可扣余额 ${money(action?.card.balanceCents || 0)}`
            }
          >
            <Input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" />
          </Field>
        )}
        {action?.mode === 'consume' && action.card.cardType?.kind === 'count' ? (
          <Field label="扣减次数">
            <Input type="number" value={count} onChange={(e) => setCount(e.target.value)} placeholder="0" />
          </Field>
        ) : null}
        {action?.mode === 'recharge' ? (
          <Field label="支付方式">
            <Select value={method} onChange={(e) => setMethod(e.target.value)}>
              {Object.entries(PAYMENT_METHOD).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
        <Field label="备注" className="span-2">
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="选填" />
        </Field>
      </div>
    </Modal>
  );
}
