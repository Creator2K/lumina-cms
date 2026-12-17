import { lazy, Suspense, useRef, useState } from 'react';
import NumberFlow from '@number-flow/react';
import { m, AnimatePresence, useInView, useReducedMotion } from 'motion/react';
import { Selection } from '@/components/Appearance';
import { Progress, useProjects } from '@/components/Projects';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowUpRight,
  CalendarDays,
  Check,
  ChevronRight,
  ChartSpline,
  ChartColumn,
  UserRoundPlus,
  Layers3,
  ListTodo,
  Plus,
  Users,
  Wallet,
} from 'lucide-react';
import { format, startOfWeek, differenceInCalendarDays, addDays } from 'date-fns';
import { api } from '@/lib/api';
import { useAuth } from '@/contexts/auth';
import { Avatar, Badge, Button, Card, CardHead, PageLoader, StatusBadge } from '@/components/ui';
import { avatarColor, BOOKING_STATUS, formatTime, friendlyDate, money } from '@/lib/format';
import type { DashboardData, Task, Booking } from '@shared/types';
import { toast } from 'sonner';

const RevenueAreaChart = lazy(() => import('@/components/charts').then((m) => ({ default: m.RevenueAreaChart })));

function greeting() {
  const hour = new Date().getHours();
  if (hour < 6) return '夜深了';
  if (hour < 12) return '早上好';
  if (hour < 18) return '下午好';
  return '晚上好';
}

export function DashboardPage() {
  const { user } = useAuth();
  const { data: projects = [] } = useProjects();
  const pending = projects.filter((p) => p.stage < 4);
  const a = user?.access;
  const show = (key: string) =>
    user?.widgets?.includes(key) &&
    (!['trend', 'income'].includes(key) || a?.finance) &&
    (!['customers', 'recent'].includes(key) || a?.clients) &&
    (!['todo', 'progress', 'next'].includes(key) || a?.tasks);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery<DashboardData>({
    queryKey: ['dashboard'],
    queryFn: () => api.get('/dashboard'),
  });

  const toggleTask = useMutation({
    mutationFn: (task: Task) => api.patch(`/tasks/${task.id}`, { status: task.status === 'done' ? 'todo' : 'done' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  if (isLoading || !data)
    return (
      <div className="page">
        <PageLoader />
      </div>
    );

  const date = new Date();
  const countMine = pending.filter((p) => p.owners[p.stage] === user?.id).length;
  const metrics = [
    {
      key: 'today',
      title: '今日预约',
      value: data.today.bookings,
      icon: CalendarDays,
      info: data.todayBookings.length ? '首场 ' + formatTime(data.todayBookings[0].startAt) : '今天暂无拍摄',
      to: '/calendar',
    },
    {
      key: 'income',
      title: '本月净收款',
      value: data.month.revenueCents / 100,
      icon: Wallet,
      info: '今日 ' + money(data.today.revenueCents, { compact: true }),
      to: '/finance',
    },
    {
      key: 'customers',
      title: '客户档案',
      value: data.month.customers,
      icon: Users,
      info: '今日新增 ' + data.today.newCustomers + ' 位',
      to: '/customers',
    },
    {
      key: 'progress',
      title: '项目进行中',
      value: pending.length,
      icon: Layers3,
      info: '待我处理 ' + countMine + ' 项',
      to: '/tasks',
    },
    { key: 'todo', title: '待办任务', value: data.today.pendingTasks, icon: ListTodo, info: '待处理与进行中', to: '/tasks' },
  ].filter((item) => show(item.key) && !(item.key === 'todo' && show('next')));
  return (
    <div className="page home">
      <div className="welcome">
        <div>
          <h1>
            {greeting()}，{user?.name}
          </h1>
          <p>
            {format(date, 'M月d日')}　星期{'日一二三四五六'[date.getDay()]}
          </p>
        </div>
        <div className="hero-quick">
          {a?.schedule && (
            <Button variant="primary" icon={<Plus size={17} />} onClick={() => navigate('/calendar?new=1')}>
              新增预约
            </Button>
          )}
          {a?.editClients && (
            <Button icon={<UserRoundPlus size={16} />} onClick={() => navigate('/customers?new=1')}>
              新增客户
            </Button>
          )}
        </div>
      </div>
      {!!metrics.length && (
        <section className="metrics card" aria-label="经营概览">
          {metrics.map(({ key, title, value, icon: Icon, info, to }, i) => (
            <m.button
              key={key}
              title={info}
              onClick={() => navigate(to)}
              className={'metric ' + key}
              whileTap={{ scale: 0.96 }}
              initial={{ y: 9, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ delay: i * 0.018, duration: 0.2 }}
            >
              <span className="metric-symbol">
                <Icon size={18} />
              </span>
              <span className="metric-title">{title}</span>
              <strong>
                <Figure value={value} currency={key === 'income'} />
              </strong>
              <small>{info}</small>
            </m.button>
          ))}
        </section>
      )}
      <div className="dashboard-grid">
        <div className="dashboard-stack">
          {show('calendar') && <Schedule today={data.todayBookings} />}
          {show('recent') && (
            <Card className="card-pad recent">
              <CardHead
                title="最近建档"
                subtitle="新客户与复购客户"
                action={
                  <Link to="/customers" className="btn btn-ghost btn-sm">
                    全部 <ChevronRight size={13} />
                  </Link>
                }
              />
              <div>
                {data.recentCustomers.map((customer) => (
                  <Link
                    key={customer.id}
                    to={`/customers/${customer.id}`}
                    className="task-mini"
                    style={{ textDecoration: 'none' }}
                  >
                    <Avatar name={customer.name} color={avatarColor(customer.name)} size="sm" />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="title">
                        {customer.name}{' '}
                        {customer.level === 'vip' ? (
                          <Badge tone="gold" dot={false}>
                            VIP
                          </Badge>
                        ) : null}
                      </div>
                      <div className="meta">
                        {customer.phone} · {customer.tags.slice(0, 2).join(' / ') || customer.source || '新客户'}
                      </div>
                    </div>
                    <ArrowUpRight size={14} color="var(--muted-2)" />
                  </Link>
                ))}
              </div>
            </Card>
          )}
        </div>
        <div className="dashboard-stack">
          {show('trend') && <Trend data={data.revenueTrend} />}
          {show('next') && (
            <Card className="card-pad next">
              <CardHead
                title={show('todo') ? '待办任务 · ' + data.today.pendingTasks : '接下来要做'}
                action={
                  <Link to="/tasks" className="btn btn-ghost btn-sm">
                    全部 <ChevronRight size={13} />
                  </Link>
                }
              />
              <div>
                {[...pending]
                  .sort((x, y) => Number(y.owners[y.stage] === user?.id) - Number(x.owners[x.stage] === user?.id))
                  .slice(0, 4)
                  .map((p) => (
                    <Progress key={p.id} p={p} />
                  ))}
                <AnimatePresence initial={false}>
                  {data.upcomingTasks.map((task) => (
                    <m.div
                      layout="position"
                      exit={{ opacity: 0, x: 16, transition: { duration: 0.18 } }}
                      className="task-mini"
                      key={task.id}
                    >
                      <button
                        className={`task-check ${task.status === 'done' ? 'done' : ''}`}
                        disabled={toggleTask.isPending}
                        onClick={() => toggleTask.mutate(task)}
                        aria-label="切换任务状态"
                      >
                        <Check size={11} />
                      </button>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div className="title">{task.title}</div>
                        <div className="meta">
                          {task.assignee?.name || '未分配'} · {friendlyDate(task.dueAt)} {formatTime(task.dueAt)}
                        </div>
                      </div>
                    </m.div>
                  ))}
                </AnimatePresence>
                {!data.upcomingTasks.length && !pending.length ? (
                  <div className="empty" style={{ padding: '24px 0' }}>
                    <h4>暂无待办</h4>
                  </div>
                ) : null}
              </div>
            </Card>
          )}

          {show('activity') && (
            <Card className="card-pad">
              <CardHead title="最近动态" subtitle="收款、预约与跟进" />
              <div className="activity-list">
                {data.activity.map((item) => (
                  <div className="activity-item" key={item.id}>
                    <span className={`activity-dot ${item.type}`} />
                    <div>
                      <div className="activity-text">{item.text}</div>
                      <div className="activity-time">{item.time.slice(5, 16)}</div>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

function Figure({ value, currency = false }: { value: number; currency?: boolean }) {
  const reduced = useReducedMotion();
  const compact = currency && Math.abs(value) >= 100000;
  return (
    <NumberFlow
      locales="zh-CN"
      value={compact ? value / 10000 : value}
      prefix={currency ? '¥' : ''}
      suffix={compact ? '万' : ''}
      animated={!reduced}
      format={{ maximumFractionDigits: compact ? 1 : 2 }}
    />
  );
}

function Trend({ data }: { data: DashboardData['revenueTrend'] }) {
  const [bars, setBars] = useState(false);
  const graph = useRef<HTMLDivElement>(null);
  const visible = useInView(graph, { once: true, margin: '120px' });
  const total = data.reduce((sum, day) => sum + day.revenue, 0);
  return (
    <Card className="card-pad trend">
      <CardHead
        title="近 7 日净收款"
        action={
          <div className="tabs chart-options">
            {([ChartSpline, ChartColumn] as const).map((Icon, index) => (
              <button
                key={index}
                className="tab"
                aria-pressed={bars === !!index}
                aria-label={index ? '柱状图' : '折线图'}
                onClick={() => setBars(!!index)}
              >
                {bars === !!index && <Selection id="chart-mode" />}
                <Icon size={16} />
              </button>
            ))}
          </div>
        }
      />
      <strong>
        <Figure value={total / 100} currency />
      </strong>
      <div ref={graph} className="trend-plot">
        {visible && (
          <Suspense fallback={<div className="skeleton" style={{ height: 220 }} />}>
            <RevenueAreaChart data={data} bars={bars} height={220} />
          </Suspense>
        )}
      </div>
    </Card>
  );
}

function Schedule({ today }: { today: DashboardData['todayBookings'] }) {
  const [offset, setOffset] = useState(0);
  const day = new Date();
  const start = startOfWeek(day, { weekStartsOn: 1 });
  const week = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const key = (d: Date) => format(d, 'yyyy-MM-dd');
  const selected = key(addDays(day, offset));
  const range = '?from=' + key(start) + '&to=' + key(addDays(start, 7));
  const schedule = useQuery<Booking[]>({
    queryKey: ['bookings', 'week', range],
    queryFn: () => api.get('/bookings' + range),
  });
  const bookingsFor = (d: string) =>
    d === key(day)
      ? today
      : (schedule.data || []).filter(
          (b) => !['cancelled', 'no_show'].includes(b.status) && b.startAt.slice(0, 10) <= d && b.endAt > d + ' 00:00:00',
        );
  const entries = bookingsFor(selected);
  const pending = offset !== 0 && schedule.isLoading;
  const error = offset !== 0 && schedule.isError;
  return (
    <Card className="card-pad shoot-plan">
      <CardHead
        title={offset === 0 ? '今日档期' : format(addDays(day, offset), 'M月d日') + ' 档期'}
        action={
          <Link to={'/calendar?day=' + selected} className="btn btn-sm btn-ghost">
            查看日历
            <ChevronRight size={15} />
          </Link>
        }
      />
      <div className="week">
        {week.map((d, i) => {
          const date = key(d);
          return (
            <button
              key={date}
              aria-label={date}
              aria-pressed={date === selected}
              onClick={() => setOffset(differenceInCalendarDays(d, day))}
            >
              {date === selected && <Selection id="week-selection" />}
              <span>{'一二三四五六日'[i]}</span>
              <b>{d.getDate()}</b>
              <i className={bookingsFor(date).length ? 'has-plan' : ''} />
            </button>
          );
        })}
      </div>
      <m.div key={selected} initial={{ opacity: 0, y: 5 }} animate={{ opacity: 1, y: 0 }} className="shoots">
        {pending ? (
          <div className="skeleton" style={{ height: 120 }} />
        ) : error ? (
          <Button onClick={() => schedule.refetch()}>档期加载失败，重试</Button>
        ) : entries.length ? (
          entries.map((b) => (
            <Link className="shoot" key={b.id} to={'/calendar?day=' + selected + '&booking=' + encodeURIComponent(b.id)}>
              <div className="hours">
                <b>{formatTime(b.startAt)}</b>
                <small>{formatTime(b.endAt)}</small>
              </div>
              <div className="shoot-body">
                <b>{b.title}</b>
                <small>
                  {[...new Set([b.customer?.name, b.location, ...(b.resources || []).map((r) => r.name)])]
                    .filter(Boolean)
                    .join(' · ')}
                </small>
              </div>
              <StatusBadge map={BOOKING_STATUS} status={b.status} />
            </Link>
          ))
        ) : (
          <div className="empty">
            <CalendarDays size={28} />
            <h4>当天暂无预约</h4>
          </div>
        )}
      </m.div>
    </Card>
  );
}
