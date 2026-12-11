import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { addDays, addMinutes, format, parseISO, startOfWeek } from 'date-fns';
import { CalendarDays, Check, ChevronLeft, ChevronRight, Clock, MapPin, Plus, Users } from 'lucide-react';
import { toast } from 'sonner';
import { api, ApiError } from '@/lib/api';
import { Avatar, Badge, Button, Card, Drawer, Field, Input, Modal, PageLoader, Select, StatusBadge, Textarea } from '@/components/ui';
import { BOOKING_STATUS, BOOKING_TYPE, formatDate, formatTime, money } from '@/lib/format';
import type { Booking, Customer, Resource } from '@shared/types';

const SLOT_HEIGHT = 64;
const START_HOUR = 9;
const END_HOUR = 21;

const STATUS_STYLE: Record<string, { color: string; bg: string }> = {
  pending: { color: '#B98532', bg: '#F8EDD7' },
  confirmed: { color: '#5B7A92', bg: '#E7EFF4' },
  deposit_paid: { color: '#5F7D5B', bg: '#E7EFE2' },
  completed: { color: '#7B7468', bg: '#EFEAE0' },
  cancelled: { color: '#A34A42', bg: '#F7E4E1' },
  no_show: { color: '#A34A42', bg: '#F7E4E1' },
};

function minutesSinceStart(value: string) {
  const date = parseISO(value.replace(' ', 'T'));
  return date.getHours() * 60 + date.getMinutes() - START_HOUR * 60;
}

function durationMinutes(start: string, end: string) {
  return (parseISO(end.replace(' ', 'T')).getTime() - parseISO(start.replace(' ', 'T')).getTime()) / 60000;
}

export function CalendarPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [selectedDate, setSelectedDate] = React.useState(() => new Date());
  const [resourceFilter, setResourceFilter] = React.useState<'all' | 'photographer' | 'studio'>('all');
  const [selectedBooking, setSelectedBooking] = React.useState<Booking | null>(null);
  const [newOpen, setNewOpen] = React.useState(searchParams.get('new') === '1');

  React.useEffect(() => {
    if (searchParams.get('new') === '1') setNewOpen(true);
  }, [searchParams]);

  const weekStart = startOfWeek(selectedDate, { weekStartsOn: 1 });
  const weekEnd = addDays(weekStart, 7);
  const from = `${format(weekStart, 'yyyy-MM-dd')} 00:00:00`;
  const to = `${format(weekEnd, 'yyyy-MM-dd')} 00:00:00`;

  const { data: bookings = [], isLoading } = useQuery<Booking[]>({
    queryKey: ['bookings', from, to],
    queryFn: () => api.get(`/bookings?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`),
  });
  const { data: resources = [] } = useQuery<Resource[]>({
    queryKey: ['resources'],
    queryFn: () => api.get('/catalog/resources'),
  });
  const { data: customers = [] } = useQuery<Customer[]>({
    queryKey: ['customers-for-select'],
    queryFn: () => api.get('/customers'),
  });

  const visibleResources = resources.filter((resource) => {
    if (resource.type === 'makeup') return false;
    if (resourceFilter === 'all') return true;
    return resource.type === resourceFilter;
  });

  const dayBookings = bookings.filter((booking) => booking.startAt.slice(0, 10) === format(selectedDate, 'yyyy-MM-dd'));
  const days = Array.from({ length: 7 }, (_, index) => addDays(weekStart, index));
  const hours = Array.from({ length: END_HOUR - START_HOUR }, (_, index) => START_HOUR + index);

  const openNew = () => {
    setNewOpen(true);
    setSearchParams({ new: '1' }, { replace: true });
  };
  const closeNew = (open: boolean) => {
    setNewOpen(open);
    if (!open) setSearchParams({}, { replace: true });
  };

  const updateStatus = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) => api.patch<Booking>(`/bookings/${id}`, { status }),
    onSuccess: (booking) => {
      toast.success('预约状态已更新');
      setSelectedBooking(booking);
      queryClient.invalidateQueries({ queryKey: ['bookings'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <div className="eyebrow">Studio Schedule</div>
          <h1 className="page-title">档期日历</h1>
          <p className="page-subtitle">按摄影师与影棚查看当天安排，冲突会在创建时自动拦截。</p>
        </div>
        <div className="page-actions">
          <Button variant="secondary" size="sm" icon={<CalendarDays size={14} />} onClick={() => setSelectedDate(new Date())}>今天</Button>
          <Button variant="primary" icon={<Plus size={15} />} onClick={openNew}>新增预约</Button>
        </div>
      </div>

      <div className="calendar-shell">
        <div className="calendar-toolbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <button className="icon-btn" onClick={() => setSelectedDate(addDays(selectedDate, -7))} aria-label="上一周"><ChevronLeft size={17} /></button>
            <button className="icon-btn" onClick={() => setSelectedDate(addDays(selectedDate, 7))} aria-label="下一周"><ChevronRight size={17} /></button>
          </div>
          <div className="day-strip">
            {days.map((day) => {
              const dayKey = format(day, 'yyyy-MM-dd');
              const count = bookings.filter((booking) => booking.startAt.slice(0, 10) === dayKey && booking.status !== 'cancelled').length;
              const active = dayKey === format(selectedDate, 'yyyy-MM-dd');
              return (
                <button
                  key={dayKey}
                  className={`day-pill ${active ? 'active' : ''} ${count ? 'has-booking' : ''}`}
                  onClick={() => setSelectedDate(day)}
                >
                  <span className="dow">{['一', '二', '三', '四', '五', '六', '日'][days.indexOf(day)]}</span>
                  <span className="dom">{format(day, 'd')}</span>
                  <span className="count" />
                </button>
              );
            })}
          </div>
          <div className="tabs">
            {[
              { value: 'all', label: '全部' },
              { value: 'photographer', label: '摄影师' },
              { value: 'studio', label: '影棚' },
            ].map((item) => (
              <button
                key={item.value}
                className={`tab ${resourceFilter === item.value ? 'active' : ''}`}
                onClick={() => setResourceFilter(item.value as any)}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div className="calendar-legend">
          {Object.entries(STATUS_STYLE).filter(([key]) => ['pending', 'confirmed', 'deposit_paid', 'completed'].includes(key)).map(([key, style]) => (
            <span className="legend-item" key={key}>
              <span className="legend-dot" style={{ background: style.color }} />
              {BOOKING_STATUS[key]?.label}
            </span>
          ))}
          <span style={{ marginLeft: 'auto' }}>{format(selectedDate, 'yyyy 年 M 月 d 日')} · {dayBookings.filter((b) => b.status !== 'cancelled').length} 组</span>
        </div>

        {isLoading ? <PageLoader /> : (
          <div className="calendar-board">
            <div
              className="calendar-grid"
              style={{ ['--cols' as any]: visibleResources.length || 1 }}
            >
              <div className="calendar-head corner" style={{ height: 52 }}>时间</div>
              {visibleResources.map((resource) => (
                <div className="calendar-head" key={resource.id}>
                  <span className="head-dot" style={{ background: resource.color }} />
                  {resource.name}
                </div>
              ))}
              <div className="calendar-time-col">
                {hours.map((hour) => (
                  <div className="calendar-time" key={hour} style={{ height: SLOT_HEIGHT }}>{String(hour).padStart(2, '0')}:00</div>
                ))}
              </div>
              {visibleResources.map((resource) => {
                const resourceBookings = dayBookings.filter((booking) =>
                  booking.status !== 'cancelled' && (booking.resources || []).some((item) => item.id === resource.id),
                );
                return (
                  <div className="calendar-col" key={resource.id} style={{ height: hours.length * SLOT_HEIGHT }}>
                    {hours.map((hour) => (
                      <React.Fragment key={hour}>
                        <div className="calendar-cell" style={{ height: SLOT_HEIGHT / 2 }} />
                        <div className="calendar-cell half" style={{ height: SLOT_HEIGHT / 2 }} />
                      </React.Fragment>
                    ))}
                    {resourceBookings.map((booking) => {
                      const top = Math.max(0, minutesSinceStart(booking.startAt));
                      const height = Math.max(30, durationMinutes(booking.startAt, booking.endAt));
                      const style = STATUS_STYLE[booking.status] || STATUS_STYLE.confirmed;
                      return (
                        <button
                          key={booking.id}
                          className="booking-block"
                          style={{
                            top: (top / 60) * SLOT_HEIGHT + 2,
                            height: (height / 60) * SLOT_HEIGHT - 4,
                            ['--block-color' as any]: style.color,
                            ['--block-bg' as any]: style.bg,
                          }}
                          onClick={() => setSelectedBooking(booking)}
                        >
                          <span className="b-time">{formatTime(booking.startAt)} – {formatTime(booking.endAt)}</span>
                          <span className="b-title">{booking.title}</span>
                          <span className="b-customer">{booking.customer?.name} · {booking.status === 'deposit_paid' ? '已付定金' : BOOKING_STATUS[booking.status]?.label}</span>
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      <BookingDrawer
        booking={selectedBooking}
        onClose={() => setSelectedBooking(null)}
        onStatus={(status) => selectedBooking && updateStatus.mutate({ id: selectedBooking.id, status })}
        onOpenCustomer={(id) => navigate(`/customers/${id}`)}
      />

      <NewBookingModal
        open={newOpen}
        onOpenChange={closeNew}
        customers={customers}
        resources={resources}
        defaultDate={format(selectedDate, 'yyyy-MM-dd')}
        onCreated={() => {
          queryClient.invalidateQueries({ queryKey: ['bookings'] });
          queryClient.invalidateQueries({ queryKey: ['dashboard'] });
          closeNew(false);
        }}
      />
    </div>
  );
}

function BookingDrawer({
  booking,
  onClose,
  onStatus,
  onOpenCustomer,
}: {
  booking: Booking | null;
  onClose: () => void;
  onStatus: (status: string) => void;
  onOpenCustomer: (id: string) => void;
}) {
  return (
    <Drawer
      open={!!booking}
      onOpenChange={(open) => !open && onClose()}
      title={booking?.title || '预约详情'}
      subtitle={booking ? `${formatDate(booking.startAt, 'yyyy 年 M 月 d 日')} · ${formatTime(booking.startAt)} – ${formatTime(booking.endAt)}` : ''}
    >
      {booking ? (
        <div style={{ display: 'grid', gap: 18 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <Avatar name={booking.customer?.name} color={booking.customer?.level === 'vip' ? '#C3A268' : '#B2603C'} />
              <div>
                <button
                  onClick={() => onOpenCustomer(booking.customerId)}
                  style={{ border: 0, background: 'transparent', padding: 0, fontWeight: 650, fontSize: 13 }}
                >
                  {booking.customer?.name}
                </button>
                <div style={{ fontSize: 10.5, color: 'var(--muted)' }}>{booking.customer?.phone}</div>
              </div>
            </div>
            <StatusBadge map={BOOKING_STATUS} status={booking.status} />
          </div>

          <div className="info-list">
            <div className="info-row"><span className="k">预约编号</span><span className="v">{booking.bookingNo}</span></div>
            <div className="info-row"><span className="k">类型</span><span className="v">{BOOKING_TYPE[booking.type] || booking.type}</span></div>
            <div className="info-row"><span className="k">地点</span><span className="v">{booking.location || '门店'}</span></div>
            <div className="info-row"><span className="k">订单金额</span><span className="v">{money(booking.totalCents)}</span></div>
            <div className="info-row"><span className="k">已收 / 定金</span><span className="v">{money(booking.paidCents || 0)} / {money(booking.depositCents)}</span></div>
            <div className="info-row"><span className="k">来源</span><span className="v">{booking.source || '门店'}</span></div>
          </div>

          <div>
            <div className="eyebrow" style={{ marginBottom: 8 }}>参与人员 / 场地</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {(booking.resources || []).map((resource) => (
                <span className="resource-chip" key={resource.id} style={{ height: 26, padding: '0 10px' }}>
                  <span className="resource-dot" style={{ background: resource.color }} />
                  {resource.name}
                </span>
              ))}
            </div>
          </div>

          {booking.notes ? (
            <div>
              <div className="eyebrow" style={{ marginBottom: 6 }}>备注</div>
              <p style={{ margin: 0, fontSize: 11.5, color: 'var(--ink-2)', lineHeight: 1.7 }}>{booking.notes}</p>
            </div>
          ) : null}

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', paddingTop: 8, borderTop: '1px solid var(--line)' }}>
            {booking.status === 'pending' ? <Button variant="primary" size="sm" icon={<Check size={14} />} onClick={() => onStatus('confirmed')}>确认预约</Button> : null}
            {['confirmed', 'deposit_paid'].includes(booking.status) ? <Button variant="primary" size="sm" icon={<Check size={14} />} onClick={() => onStatus('completed')}>标记完成</Button> : null}
            {booking.status !== 'cancelled' ? <Button variant="danger" size="sm" onClick={() => onStatus('cancelled')}>取消预约</Button> : null}
          </div>
        </div>
      ) : null}
    </Drawer>
  );
}

function NewBookingModal({
  open,
  onOpenChange,
  customers,
  resources,
  defaultDate,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  customers: Customer[];
  resources: Resource[];
  defaultDate: string;
  onCreated: () => void;
}) {
  const [form, setForm] = React.useState({
    customerId: '',
    title: '',
    type: 'portrait',
    date: defaultDate,
    start: '10:00',
    duration: 120,
    resourceIds: [] as string[],
    total: '1299',
    deposit: '500',
    notes: '',
  });
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    setForm((value) => ({ ...value, date: defaultDate }));
  }, [defaultDate]);

  const toggleResource = (id: string) => {
    setForm((value) => ({
      ...value,
      resourceIds: value.resourceIds.includes(id) ? value.resourceIds.filter((item) => item !== id) : [...value.resourceIds, id],
    }));
  };

  const submit = async () => {
    if (!form.customerId || !form.title) {
      toast.error('请选择客户并填写拍摄主题');
      return;
    }
    setSaving(true);
    try {
      const startAt = `${form.date} ${form.start}:00`;
      const endAt = format(addMinutes(parseISO(startAt.replace(' ', 'T')), Number(form.duration)), 'yyyy-MM-dd HH:mm:ss');
      await api.post('/bookings', {
        customerId: form.customerId,
        title: form.title,
        type: form.type,
        startAt,
        endAt,
        resourceIds: form.resourceIds,
        totalCents: Math.round(Number(form.total || 0) * 100),
        depositCents: Math.round(Number(form.deposit || 0) * 100),
        notes: form.notes,
      });
      toast.success('预约已创建');
      setForm((value) => ({ ...value, customerId: '', title: '', notes: '', resourceIds: [] }));
      onCreated();
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : '创建失败');
    } finally {
      setSaving(false);
    }
  };

  const visibleResources = resources.filter((resource) => resource.type !== 'makeup');

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title="新增预约"
      subtitle="选择客户、时间与参与人员，系统会自动检测档期冲突。"
      wide
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>取消</Button>
          <Button variant="primary" onClick={submit} disabled={saving}>{saving ? '创建中…' : '创建预约'}</Button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="客户" required>
          <Select value={form.customerId} onChange={(event) => setForm({ ...form, customerId: event.target.value })}>
            <option value="">选择客户</option>
            {customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.name} · {customer.phone}</option>)}
          </Select>
        </Field>
        <Field label="拍摄主题" required>
          <Input value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="例如：秋日肖像 · 复拍" />
        </Field>
        <Field label="类型">
          <Select value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value })}>
            {Object.entries(BOOKING_TYPE).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </Select>
        </Field>
        <Field label="日期">
          <Input type="date" value={form.date} onChange={(event) => setForm({ ...form, date: event.target.value })} />
        </Field>
        <Field label="开始时间">
          <Input type="time" value={form.start} onChange={(event) => setForm({ ...form, start: event.target.value })} />
        </Field>
        <Field label="时长">
          <Select value={form.duration} onChange={(event) => setForm({ ...form, duration: Number(event.target.value) })}>
            {[30, 60, 90, 120, 150, 180, 240].map((minutes) => <option key={minutes} value={minutes}>{minutes} 分钟</option>)}
          </Select>
        </Field>
        <Field label="订单金额（元）">
          <Input type="number" value={form.total} onChange={(event) => setForm({ ...form, total: event.target.value })} />
        </Field>
        <Field label="定金（元）">
          <Input type="number" value={form.deposit} onChange={(event) => setForm({ ...form, deposit: event.target.value })} />
        </Field>
        <Field label="参与人员 / 场地" className="span-2" hint="可多选；同一时间段被占用时会提示冲突。">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {visibleResources.map((resource) => {
              const active = form.resourceIds.includes(resource.id);
              return (
                <button
                  key={resource.id}
                  type="button"
                  className={`filter-chip ${active ? 'active' : ''}`}
                  onClick={() => toggleResource(resource.id)}
                  style={{ height: 30, fontSize: 10.5 }}
                >
                  <span className="resource-dot" style={{ background: active ? '#F4EEE3' : resource.color, display: 'inline-block', marginRight: 5 }} />
                  {resource.name}
                </button>
              );
            })}
          </div>
        </Field>
        <Field label="备注" className="span-2">
          <Textarea value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} placeholder="服装、妆造、场地或其他注意事项…" />
        </Field>
      </div>
    </Modal>
  );
}
