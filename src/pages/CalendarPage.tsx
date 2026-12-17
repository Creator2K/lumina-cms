import { CustomerSelect } from '@/components/CustomerSelect';
import { Selection } from '@/components/Appearance';
import { m } from 'motion/react';
import { useCompact } from '@/lib/device';
import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  addDays,
  addMinutes,
  format,
  parseISO,
  startOfWeek,
  addMonths,
  endOfMonth,
  endOfWeek,
  eachDayOfInterval,
} from 'date-fns';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { Button, Card, CardHead, Field, Input, Modal, PageLoader, Select, StatusBadge, Textarea } from '@/components/ui';
import { BOOKING_STATUS, BOOKING_TYPE, formatDate, formatTime, money } from '@/lib/format';
import type { Booking, Resource, Category, Package } from '@shared/types';

import { useAuth } from '@/contexts/auth';
import { Owners, Progress, useProjects } from '@/components/Projects';
const dayKey = (d: Date) => format(d, 'yyyy-MM-dd');
type Options = { categories: Category[]; types: string[] };
export function CalendarPage() {
  const { user } = useAuth(),
    cache = useQueryClient(),
    navigate = useNavigate();
  const a = user?.access;
  const [params, setParams] = useSearchParams();
  const [day, setDay] = React.useState(() => {
    const key = params.get('day') || '';
    const date = parseISO(key);
    return /^\d{4}-\d{2}-\d{2}$/.test(key) && !Number.isNaN(date.getTime()) ? date : new Date();
  });
  const compact = useCompact();
  const swipe = React.useRef<{ x: number; y: number } | null>(null);
  const [focus, setFocus] = React.useState(params.get('booking') || '');
  const [staff, setStaff] = React.useState('');
  const [adding, setAdding] = React.useState(params.has('new'));
  const [manage, setManage] = React.useState(false);
  const [category, setCategory] = React.useState<Category>({ name: '', color: '#657a8c', internal: true });
  const month = format(day, 'yyyy-MM');
  const days = React.useMemo(() => {
    const first = parseISO(month + '-01');
    const start = startOfWeek(first, { weekStartsOn: 1 });
    const end = endOfWeek(endOfMonth(first), { weekStartsOn: 1 });
    return eachDayOfInterval({ start, end }).map((date) => ({ date, key: dayKey(date) }));
  }, [month]);
  const selected = dayKey(day);
  const today = dayKey(new Date());
  const range = '?from=' + days[0].key + '&to=' + dayKey(addDays(days.at(-1)!.date, 1));
  const { data: options = { categories: [], types: [] } } = useQuery<Options>({
    queryKey: ['schedule-options'],
    queryFn: () => api.get('/bookings/options'),
  });
  const { data: resources = [] } = useQuery<Resource[]>({
    queryKey: ['resources'],
    queryFn: () => api.get('/catalog/resources'),
  });
  const { data: projects = [] } = useProjects();
  const query = useQuery<Booking[]>({
    queryKey: ['bookings', range],
    queryFn: async ({ signal }) =>
      (await Promise.all([api.get<Booking[]>('/bookings' + range, signal), api.get<Booking[]>('/bookings/events' + range, signal)]))
        .flat()
        .sort((x, y) => x.startAt.localeCompare(y.startAt)),
  });
  const { grouped, list } = React.useMemo(() => {
    const list = (query.data || []).filter((b) => !staff || b.resources?.some((r) => r.id === staff));
    const grouped = new Map<string, Booking[]>(days.map(({ key }) => [key, []]));
    // The API returns overlapping intervals. Exclude the end day when an event ends at midnight.
    for (const booking of list) {
      const start = booking.startAt.slice(0, 10);
      const end = booking.endAt.slice(0, 10);
      if (start === end) grouped.get(start)?.push(booking);
      else {
        for (const [key, entries] of grouped) {
          if (key >= start && booking.endAt > key + ' 00:00:00') entries.push(booking);
        }
      }
    }
    return { grouped, list };
  }, [query.data, staff, days]);
  const active = list.find((b) => b.id === focus);
  const selectedBookings = grouped.get(selected) || [];
  const project = projects.find((p) => p.bookingId === focus);
  const refresh = () => {
    void cache.invalidateQueries();
  };
  const save = useMutation({
    mutationFn: async (status: string) =>
      status === 'remove' ? api.delete('/bookings/events/' + focus) : api.patch('/bookings/' + focus, { status }),
    onSuccess: () => {
      setFocus('');
      refresh();
      toast.success('已更新档期');
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const saveCategory = useMutation({
    mutationFn: () => api.post('/bookings/categories', category),
    onSuccess: () => {
      refresh();
      setManage(false);
      toast.success('分类已保存');
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const color = (b: Booking) =>
    b.status === 'cancelled' ? '#958b7a' : options.categories.find((c) => c.name === b.category)?.color || '#39845c';
  const open = (b: Booking) => {
    setDay(parseISO(b.startAt));
    setFocus(b.id);
  };
  const close = () => {
    setAdding(false);
    setParams({}, { replace: true });
  };
  return (
    <div className="page">
      <div className="page-header">
        <div>
          <div className="eyebrow">Studio calendar</div>
          <h1 className="page-title">档期日历</h1>
        </div>
        <div className="page-actions">
          {a?.schedule && (
            <>
              <Button
                onClick={() => {
                  setCategory({ name: '', internal: true, color: '#657a8c' });
                  setManage(true);
                }}
              >
                分类与颜色
              </Button>
              <Button variant="primary" icon={<Plus size={15} />} onClick={() => setAdding(true)}>
                新增预约
              </Button>
            </>
          )}
        </div>
      </div>
      <div className="agenda">
        <Card className="card-pad">
          <div className="flexline month-toolbar">
            <button className="icon-btn" aria-label="上月" onClick={() => setDay(addMonths(day, -1))}>
              <ChevronLeft size={18} />
            </button>
            <h2>{format(day, 'yyyy 年 M 月')}</h2>
            <button className="icon-btn" aria-label="下月" onClick={() => setDay(addMonths(day, 1))}>
              <ChevronRight size={18} />
            </button>
            <Button size="sm" onClick={() => setDay(new Date())}>
              今天
            </Button>
            <Select
              aria-label="筛选人员场地"
              style={{ width: 150 }}
              value={staff}
              onChange={(e) => setStaff(e.target.value)}
            >
              <option value="">全部人员 / 场地</option>
              {resources.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </Select>
            <div className="flexline" style={{ marginLeft: 'auto' }}>
              {options.categories.map((c) => (
                <span key={c.name}>
                  <i style={{ background: c.color }} />
                  {c.name}
                </span>
              ))}
            </div>
          </div>
          {query.isLoading ? (
            <PageLoader />
          ) : query.isError ? (
            <Button onClick={() => query.refetch()}>档期加载失败，重试</Button>
          ) : (
            <m.div
              key={month}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              className="month-grid"
              onTouchStart={(e) => {
                const t = e.touches[0];
                swipe.current = compact && e.touches.length === 1 ? { x: t.clientX, y: t.clientY } : null;
              }}
              onTouchEnd={(e) => {
                const t = e.changedTouches[0],
                  from = swipe.current;
                swipe.current = null;
                if (!from) return;
                const dx = t.clientX - from.x;
                if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(t.clientY - from.y) * 2)
                  setDay(addMonths(day, dx < 0 ? 1 : -1));
              }}
            >
              {Array.from('一二三四五六日').map((s) => (
                <header key={s}>周{s}</header>
              ))}
              {days.map(({ date: d, key }) => (
                <div
                  className={
                    (d.getMonth() !== day.getMonth() ? 'outside ' : '') + (key === selected ? 'selected' : '')
                  }
                  key={key}
                >
                  <button
                    className="date"
                    aria-current={key === today ? 'date' : undefined}
                    aria-pressed={key === selected}
                    aria-label={key}
                    onClick={() => setDay(d)}
                  >
                    {key === selected && <Selection id="month-date" />}
                    {d.getDate()}
                    {key === today && <small> 今</small>}
                    {compact && (
                      <span className="date-dots">
                        {grouped.get(key)!
                          .slice(0, 4)
                          .map((b) => (
                            <i key={b.id} style={{ background: color(b) }} />
                          ))}
                      </span>
                    )}
                  </button>
                  {!compact &&
                    grouped.get(key)!.map((b) => (
                      <button
                        className="slot"
                        key={b.id}
                        title={b.title}
                        style={{ color: color(b), textDecoration: b.status === 'cancelled' ? 'line-through' : '' }}
                        onClick={() => open(b)}
                      >
                        <time>{formatTime(b.startAt)}</time> {b.title}
                      </button>
                    ))}
                </div>
              ))}
            </m.div>
          )}
        </Card>
        <Card className="card-pad" style={{ marginTop: 16 }}>
          <CardHead
            title={format(day, 'M 月 d 日') + ' · 当日安排'}
            action={
              a?.schedule ? (
                <Button size="sm" onClick={() => setAdding(true)}>
                  添加安排
                </Button>
              ) : null
            }
          />
          {!query.isLoading && !query.isError && !selectedBookings.length && <small>当天暂无安排</small>}
          {selectedBookings.map((b) => (
            <button className="day-row" key={b.id} onClick={() => open(b)}>
              <b style={{ color: color(b) }}>
                {formatTime(b.startAt)} – {formatTime(b.endAt)}　{b.category}
              </b>
              <span>
                {b.title} · {b.customer?.name || b.location}
              </span>
              <small>{b.resources?.map((r) => r.name).join('、')}</small>
              <StatusBadge map={BOOKING_STATUS} status={b.status} />
            </button>
          ))}
        </Card>
      </div>
      {adding && (
        <NewBooking
          day={dayKey(day)}
          options={options}
          resources={resources}
          cid={params.get('customerId') || ''}
          close={close}
          done={(d) => {
            setDay(parseISO(d));
            setStaff('');
            refresh();
            close();
          }}
        />
      )}
      <Modal
        open={manage}
        onOpenChange={setManage}
        title="档期分类与颜色"
        subtitle="选择已有分类修改颜色，或输入新名称添加分类。"
        footer={
          <Button variant="primary" disabled={saveCategory.isPending} onClick={() => saveCategory.mutate()}>
            保存分类
          </Button>
        }
      >
        <div className="flexline">
          {options.categories.map((c) => (
            <Button size="sm" key={c.name} onClick={() => setCategory(c)}>
              {c.name}
            </Button>
          ))}
        </div>
        <div className="form-grid">
          <Field label="分类名称">
            <Input value={category.name} onChange={(e) => setCategory({ ...category, name: e.target.value })} />
          </Field>
          <Field label="颜色">
            <Input
              type="color"
              value={category.color}
              onChange={(e) => setCategory({ ...category, color: e.target.value })}
            />
          </Field>
          <label className="span-2">
            <input
              type="checkbox"
              disabled={options.categories.some((c) => c.name === category.name)}
              checked={category.internal}
              onChange={(e) => setCategory({ ...category, internal: e.target.checked })}
            />{' '}
            人员安排，无需客户和订单
          </label>
        </div>
      </Modal>
      {active && (
        <Modal
          open
          onOpenChange={() => setFocus('')}
          title={active.title}
          subtitle={
            active.category +
            ' · ' +
            formatDate(active.startAt) +
            ' ' +
            formatTime(active.startAt) +
            ' – ' +
            formatTime(active.endAt)
          }
        >
          <div className="detail-stack">
            <div>
              {active.resources?.map((r) => r.name).join('、')}　{active.location}
            </div>
            {active.customer && (
              <div>
                {active.customer.name}　{active.customer.phone}　{BOOKING_TYPE[active.type] || active.type}
                {a?.finance && (
                  <p>
                    订单 {money(active.totalCents)}　定金 {money(active.depositCents)}　已收 {money(active.paidCents)}
                  </p>
                )}
              </div>
            )}
            <p>{active.notes}</p>
            {project && <Progress p={project} />}
            <div className="flexline">
              {active.customerId && a?.clients && (
                <Button onClick={() => navigate('/customers/' + active.customerId)}>客户详情</Button>
              )}
              {active.customerId && a?.finance && active.status !== 'cancelled' && (
                <Button variant="primary" onClick={() => navigate('/finance?bookingId=' + active.id)}>
                  关联订单 / 收款
                </Button>
              )}
              {a?.schedule && active.status !== 'cancelled' && (
                <>
                  {active.status === 'pending' && active.customerId && (
                    <Button onClick={() => save.mutate('confirmed')}>确认预约</Button>
                  )}
                  {active.customerId && !project && active.status !== 'completed' && (
                    <Button onClick={() => save.mutate('completed')}>完成预约</Button>
                  )}
                  <Button
                    variant="danger"
                    disabled={save.isPending}
                    onClick={() => {
                      if (window.confirm('确认取消这项安排？')) save.mutate(active.customerId ? 'cancelled' : 'remove');
                    }}
                  >
                    取消安排
                  </Button>
                </>
              )}
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

function NewBooking({
  day,
  cid,
  resources,
  options,
  close,
  done,
}: {
  day: string;
  cid: string;
  resources: Resource[];
  options: Options;
  close: () => void;
  done: (day: string) => void;
}) {
  const { user } = useAuth(),
    cache = useQueryClient();
  const a = user?.access;
  const [form, set] = React.useState({
    date: day,
    time: '10:00',
    minutes: 120,
    customerId: cid,
    category: '预约',
    guest: !a?.clients,
    name: '',
    phone: '',
    type: '个人写真',
    title: '',
    location: '',
    total: '',
    deposit: '',
    notes: '',
    createOrder: !!a?.finance,
  });
  const [ids, select] = React.useState<string[]>(
      a?.allBookings ? [] : resources.filter((r) => r.userId === user?.id).map((r) => r.id),
    ),
    [owners, assign] = React.useState<string[]>([]);
  const [extra, setExtra] = React.useState(''),
    [kind, setKind] = React.useState('photographer');
  const internal = options.categories.find((c) => c.name === form.category)?.internal;
  const { data: packages = [] } = useQuery<Package[]>({
    queryKey: ['packages'],
    queryFn: () => api.get('/catalog/packages'),
  });
  const add = useMutation({
    mutationFn: () => api.post<Resource>('/catalog/resources', { name: extra.trim(), type: kind }),
    onSuccess: (r) => {
      select([...ids, r.id]);
      setExtra('');
      void cache.invalidateQueries({ queryKey: ['resources'] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const save = useMutation({
    mutationFn: () => {
      const startAt = form.date + ' ' + form.time + ':00';
      const endAt = format(addMinutes(parseISO(startAt), form.minutes), 'yyyy-MM-dd HH:mm:ss');
      return api.post('/bookings', {
        ...form,
        type: Object.keys(BOOKING_TYPE).find((key) => BOOKING_TYPE[key] === form.type) || form.type,
        customerId: form.guest ? '' : form.customerId,
        guest: form.guest ? { name: form.name, phone: form.phone } : undefined,
        resourceIds: ids,
        owners,
        startAt,
        endAt,
        totalCents: Math.round(+form.total * 100),
        depositCents: Math.round(+form.deposit * 100),
      });
    },
    onSuccess: () => {
      toast.success(internal ? '已添加安排' : form.createOrder ? '已生成预约与订单' : '已保存预约');
      done(form.date);
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const field = (key: keyof typeof form) => ({
    value: String(form[key]),
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
      set({ ...form, [key]: e.target.value }),
  });
  return (
    <Modal
      wide
      open
      onOpenChange={close}
      title={internal ? '新增人员安排' : '新增预约'}
      subtitle="同一时间自动检查人员、场地、外派和请假冲突。"
      footer={
        <>
          <Button onClick={close}>取消</Button>
          <Button variant="primary" disabled={save.isPending || add.isPending} onClick={() => save.mutate()}>
            {internal ? '保存安排' : form.createOrder ? '创建预约与订单' : '创建预约'}
          </Button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="档期分类">
          <Select {...field('category')}>
            {options.categories.map((c) => (
              <option key={c.name}>{c.name}</option>
            ))}
          </Select>
        </Field>
        <Field label="主题" required>
          <Input {...field('title')} placeholder={internal ? '例如，陈野外派' : '拍摄主题'} />
        </Field>
        {!internal && (
          <>
            <CustomerSelect
              guest
              enabled={!!a?.clients}
              value={form.guest ? 'guest' : form.customerId}
              change={(id) => set({ ...form, guest: id === 'guest', customerId: id })}
            />
            <Field label="拍摄类型">
              <Input list="shoot-types" {...field('type')} />
              <datalist id="shoot-types">
                {[...new Set([...Object.values(BOOKING_TYPE), ...options.types.map((t) => BOOKING_TYPE[t] || t)])].map(
                  (s) => (
                    <option key={s}>{s}</option>
                  ),
                )}
              </datalist>
            </Field>
            {form.guest && (
              <>
                <Field label="临时客户姓名" required>
                  <Input {...field('name')} />
                </Field>
                <Field label="电话（选填）">
                  <Input {...field('phone')} />
                </Field>
              </>
            )}
            <Field label="套用套餐" className="span-2">
              <Select
                defaultValue=""
                onChange={(e) => {
                  const p = packages.find((x) => x.id === e.target.value);
                  if (p) set({ ...form, title: p.name, type: p.category || form.type, total: String(p.priceCents / 100) });
                }}
              >
                <option value="">自定义项目</option>
                {packages
                  .filter((p) => p.active)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} · {money(p.priceCents)}
                    </option>
                  ))}
              </Select>
            </Field>
            <Field label="订单金额（元）">
              <Input type="number" min={0} {...field('total')} />
            </Field>
            <Field label="约定定金（元）" hint="实际收款请在订单中登记">
              <Input type="number" min={0} {...field('deposit')} />
            </Field>
          </>
        )}
        <Field label="日期">
          <Input type="date" {...field('date')} />
        </Field>
        <Field label="开始时间">
          <Input type="time" {...field('time')} />
        </Field>
        <Field label="时长（分钟）">
          <Input type="number" min={1} value={form.minutes} onChange={(e) => set({ ...form, minutes: +e.target.value })} />
        </Field>
        <Field label="拍摄地点 / 外派地址">
          <Input {...field('location')} placeholder="棚拍、外派地址等" />
        </Field>
        <div className="span-2 detail-stack">
          <b>参与人员 / 场地</b>
          <div className="flexline">
            {resources.map((r) => (
              <button
                key={r.id}
                className={'filter-chip ' + (ids.includes(r.id) ? 'active' : '')}
                onClick={() => select(ids.includes(r.id) ? ids.filter((i) => i !== r.id) : [...ids, r.id])}
              >
                {r.name}
              </button>
            ))}
          </div>
          <div className="quick-add">
            <Select aria-label="新增资源类型" value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="photographer">外部人员</option>
              <option value="studio">场地</option>
            </Select>
            <Input
              aria-label="名称"
              value={extra}
              onChange={(e) => setExtra(e.target.value)}
              placeholder="参与人或场地名称"
            />
            <Button size="sm" disabled={!extra.trim() || add.isPending} onClick={() => add.mutate()}>
              添加
            </Button>
          </div>
          <small>站内提醒和分成只关联有账号的员工。</small>
        </div>
        {!internal && a?.finance && (
          <>
            <label className="span-2">
              <input
                type="checkbox"
                checked={form.createOrder}
                onChange={(e) => set({ ...form, createOrder: e.target.checked })}
              />{' '}
              同时生成订单和交付项目
            </label>
            {form.createOrder && <Owners value={owners} change={assign} />}
          </>
        )}
        <Field label="备注" className="span-2">
          <Textarea {...field('notes')} />
        </Field>
      </div>
    </Modal>
  );
}
