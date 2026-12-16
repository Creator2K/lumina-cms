import { Progress, useProjects } from '@/components/Projects';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowUpRight,
  CalendarDays,
  Check,
  ChevronRight,
  CircleDollarSign,
  ListTodo,
  Plus,
  Sparkles,
  Users,
  Wallet,
} from 'lucide-react';
import { format } from 'date-fns';
import { api } from '@/lib/api';
import { useAuth } from '@/contexts/auth';
import { Avatar, Badge, Button, Card, CardHead, PageLoader, StatusBadge } from '@/components/ui';
import { RevenueAreaChart } from '@/components/charts';
import { avatarColor, BOOKING_STATUS, formatTime, friendlyDate, money } from '@/lib/format';
import type { DashboardData, Task } from '@shared/types';
import { toast } from 'sonner';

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
  const todayLabel = `${format(date, 'M 月 d 日')} · ${['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'][date.getDay()]}`;

  return (
    <div className="page">
      <div className="dashboard-hero">
        <div className="hero-copy">
          <div className="eyebrow">LUMINA STUDIO · TODAY</div>
          <h2>
            {greeting()}，{user?.name}。
          </h2>
          <p>
            {user?.job} · {todayLabel}
          </p>
        </div>
        <div className="hero-meta">
          <div className="hero-date">
            {format(date, 'dd')}
            <small>{todayLabel}</small>
          </div>
          <div className="hero-quick">
            {a?.schedule && (
              <Button variant="ghost" size="sm" icon={<Plus size={13} />} onClick={() => navigate('/calendar?new=1')}>
                新增预约
              </Button>
            )}
            {a?.editClients && (
              <Button variant="ghost" size="sm" icon={<Users size={13} />} onClick={() => navigate('/customers?new=1')}>
                新增客户
              </Button>
            )}
          </div>
        </div>
      </div>

      <div className="kpi-grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(min(180px,100%),1fr))' }}>
        {show('today') && (
          <Card className="stat-card card-hover">
            <div className="stat-top">
              <div>
                <div className="stat-label">今日预约</div>
                <div className="stat-value">
                  {data.today.bookings}
                  <small> 组</small>
                </div>
              </div>
              <span className="stat-icon">
                <CalendarDays size={18} />
              </span>
            </div>
            <div className="stat-foot">
              <span className="trend-up">今日档期</span> · 按计划进行
            </div>
          </Card>
        )}
        {show('income') && (
          <Card className="stat-card card-hover">
            <div className="stat-top">
              <div>
                <div className="stat-label">本月净收款</div>
                <div className="stat-value">{money(data.month.revenueCents, { compact: true })}</div>
              </div>
              <span className="stat-icon sage">
                <Wallet size={18} />
              </span>
            </div>
            <div className="stat-foot">
              <span className="trend-up">+{data.month.bookings} 组</span> · 本月已确认档期
            </div>
          </Card>
        )}
        {show('customers') && (
          <Card className="stat-card card-hover">
            <div className="stat-top">
              <div>
                <div className="stat-label">客户档案</div>
                <div className="stat-value">
                  {data.month.customers}
                  <small> 位</small>
                </div>
              </div>
              <span className="stat-icon blue">
                <Users size={18} />
              </span>
            </div>
            <div className="stat-foot">
              今日新增 <span className="trend-up">{data.today.newCustomers}</span> 位
            </div>
          </Card>
        )}
        {show('progress') && (
          <Card className="stat-card card-hover">
            <div className="stat-label">项目进度</div>
            <div className="stat-value">
              {pending.length}
              <small> 个进行中</small>
            </div>
            <div className="stat-foot">当前待我处理 {pending.filter((p) => p.owners[p.stage] === user?.id).length} 项</div>
          </Card>
        )}
        {show('todo') && (
          <Card className="stat-card card-hover">
            <div className="stat-top">
              <div>
                <div className="stat-label">待办任务</div>
                <div className="stat-value">
                  {data.today.pendingTasks}
                  <small> 件</small>
                </div>
              </div>
              <span className="stat-icon gold">
                <ListTodo size={18} />
              </span>
            </div>
            <div className="stat-foot">待处理与进行中的任务</div>
          </Card>
        )}
      </div>

      <div className="dashboard-grid">
        <div className="dashboard-stack">
          {show('calendar') && (
            <Card className="card-pad">
              <CardHead
                title="今日档期"
                subtitle={todayLabel}
                action={
                  <Link to="/calendar" className="btn btn-ghost btn-sm">
                    查看日历 <ChevronRight size={13} />
                  </Link>
                }
              />
              {data.todayBookings.length ? (
                <div className="timeline-list">
                  {data.todayBookings.map((booking) => (
                    <button
                      key={booking.id}
                      className="timeline-item"
                      style={{ border: 0, background: 'transparent', textAlign: 'left', width: '100%' }}
                      onClick={() => navigate('/calendar')}
                    >
                      <div className="timeline-time">
                        {formatTime(booking.startAt)}
                        <small>{formatTime(booking.endAt)} 结束</small>
                      </div>
                      <div className="timeline-body">
                        <div className="timeline-title">
                          {booking.title}
                          <StatusBadge map={BOOKING_STATUS} status={booking.status} />
                        </div>
                        <div className="timeline-meta">
                          {[booking.customer?.name, booking.customer?.phone, booking.location || '门店']
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                        <div className="timeline-avatars">
                          {(booking.resources || []).map((resource) => (
                            <span className="resource-chip" key={resource.id}>
                              <span className="resource-dot" style={{ background: resource.color }} />
                              {resource.name}
                            </span>
                          ))}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="empty" style={{ padding: '28px 0' }}>
                  <div className="empty-icon">
                    <Sparkles size={20} />
                  </div>
                  <h4>今天没有预约</h4>
                  <p>适合整理客片，或者给老客户发一条问候。</p>
                </div>
              )}
            </Card>
          )}

          {show('trend') && (
            <Card className="card-pad">
              <CardHead
                title="近 7 日净收款"
                subtitle="按收款时间统计"
                action={
                  <span className="badge badge-gold no-dot">
                    <CircleDollarSign size={11} />{' '}
                    {money(
                      data.revenueTrend.reduce((sum, item) => sum + item.revenue, 0),
                      { compact: true },
                    )}
                  </span>
                }
              />
              <RevenueAreaChart data={data.revenueTrend} />
            </Card>
          )}
        </div>

        <div className="dashboard-stack">
          {show('next') && (
            <Card className="card-pad">
              <CardHead
                title="接下来要做"
                subtitle="项目进度与待办事件"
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
                {data.upcomingTasks.map((task) => (
                  <div className="task-mini" key={task.id}>
                    <button
                      className={`task-check ${task.status === 'done' ? 'done' : ''}`}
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
                  </div>
                ))}
                {!data.upcomingTasks.length && !pending.length ? (
                  <div className="empty" style={{ padding: '24px 0' }}>
                    <h4>暂无待办</h4>
                  </div>
                ) : null}
              </div>
            </Card>
          )}

          {show('recent') && (
            <Card className="card-pad">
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
