import { m } from 'motion/react';
import { Selection } from '@/components/Appearance';
import { usePhone } from '@/lib/device';
import { Progress, useProjects } from '@/components/Projects';
import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarClock, Plus, UserRound } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { Avatar, Badge, Button, Card, Field, Input, Modal, PageLoader, Select, Textarea } from '@/components/ui';
import { PRIORITY, TASK_TYPE, formatDate, formatTime, friendlyDate } from '@/lib/format';
import type { Task, User } from '@shared/types';

const COLUMNS: { key: 'todo' | 'doing' | 'done'; label: string; tone: string }[] = [
  { key: 'todo', label: '待处理', tone: '#ff9f0a' },
  { key: 'doing', label: '进行中', tone: '#655de2' },
  { key: 'done', label: '已完成', tone: '#22ae79' },
];

export function TasksPage() {
  const phone = usePhone();
  const [view, setView] = React.useState('todo');
  const { data: projects = [] } = useProjects();
  const queryClient = useQueryClient();
  const [assignee, setAssignee] = React.useState('all');
  const [createOpen, setCreateOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Task | null>(null);

  const { data: tasks = [], isLoading } = useQuery<Task[]>({
    queryKey: ['tasks', assignee],
    queryFn: () => api.get(`/tasks${assignee !== 'all' ? `?assignee=${assignee}` : ''}`),
  });
  const { data: team = [] } = useQuery<User[]>({ queryKey: ['users'], queryFn: () => api.get('/users') });

  const users = team.filter((u) => u.active);
  const update = useMutation({
    mutationFn: ({ id, body }: { id: string; body: any }) => api.patch<Task>(`/tasks/${id}`, body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      toast.success('任务已更新');
      setEditing(null);
    },
    onError: (error: Error) => toast.error(error.message),
  });

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <div className="eyebrow">Production Board</div>
          <h1 className="page-title">任务交付</h1>
          <p className="page-subtitle">拍摄、修片、交付，一条线走完；每个人都知道下一步做什么。</p>
        </div>
        <div className="page-actions">
          <div className="filter-row">
            <button className={`filter-chip ${assignee === 'all' ? 'active' : ''}`} onClick={() => setAssignee('all')}>
              全部
            </button>
            {users.map((user) => (
              <button
                key={user.id}
                className={`filter-chip ${assignee === user.id ? 'active' : ''}`}
                onClick={() => setAssignee(user.id)}
              >
                {user.name}
              </button>
            ))}
          </div>
          <Button variant="primary" icon={<Plus size={15} />} onClick={() => setCreateOpen(true)}>
            新增任务
          </Button>
        </div>
      </div>

      {phone && (
        <div className="switcher">
          {COLUMNS.map((c) => (
            <button key={c.key} aria-pressed={view === c.key} onClick={() => setView(c.key)}>
              {view === c.key && <Selection id="Tasks-mode" />}
              {c.label} {tasks.filter((t) => t.status === c.key).length}
            </button>
          ))}
          <button aria-pressed={view === 'progress'} onClick={() => setView('progress')}>
            {view === 'progress' && <Selection id="Tasks-mode" />}
            项目进度
          </button>
        </div>
      )}
      {(!phone || view === 'progress') && (
        <Card className="card-pad" style={{ marginBottom: 18 }}>
          <h3 className="card-title">项目进度</h3>
          <small>当前负责人勾选完成后，系统会提醒下一位负责人。</small>
          {!projects.length && <p className="hint">开单后在这里跟进交付。</p>}
          {projects
            .filter((p) => assignee === 'all' || p.owners.includes(assignee))
            .sort((a, b) => Number(a.stage === 4) - Number(b.stage === 4))
            .map((p) => (
              <Progress key={p.id} p={p} />
            ))}
        </Card>
      )}
      {isLoading ? (
        <PageLoader />
      ) : (
        <m.div key={phone ? view : 'board'} className="kanban" initial={{ opacity: 0, y: 7 }} animate={{ opacity: 1, y: 0 }}>
          {COLUMNS.filter((c) => !phone || view === c.key).map((column) => {
            const columnTasks = tasks.filter((task) => task.status === column.key);
            return (
              <div className="kanban-col" key={column.key}>
                <div className="kanban-head">
                  <span className="dot" style={{ background: column.tone }} />
                  <span className="title">{column.label}</span>
                  <span className="count">{columnTasks.length}</span>
                </div>
                {columnTasks.map((task) => (
                  <button
                    key={task.id}
                    className="task-card"
                    style={{ textAlign: 'left', border: '1px solid var(--line)' }}
                    onClick={() => setEditing(task)}
                  >
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 7 }}>
                      <span className={`priority-bar ${task.priority}`} />
                      <div style={{ flex: 1 }}>
                        <div className="task-card-title">{task.title}</div>
                        <div className="task-card-meta" style={{ marginTop: 5 }}>
                          <Badge
                            tone={task.priority === 'high' ? 'red' : task.priority === 'normal' ? 'blue' : 'neutral'}
                            dot={false}
                          >
                            {PRIORITY[task.priority]?.label}优先级
                          </Badge>
                          <span>{TASK_TYPE[task.type] || task.type}</span>
                          {task.customerName ? <span>· {task.customerName}</span> : null}
                        </div>
                      </div>
                    </div>
                    <div className="task-card-foot">
                      <span
                        style={{
                          fontSize: 12,
                          color: 'var(--muted)',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                        }}
                      >
                        <CalendarClock size={11} />{' '}
                        {task.dueAt ? `${friendlyDate(task.dueAt)} ${formatTime(task.dueAt)}` : '未设置截止'}
                      </span>
                      {task.assignee ? (
                        <Avatar name={task.assignee.name} color={task.assignee.avatarColor} size="sm" />
                      ) : (
                        <span style={{ fontSize: 12, color: 'var(--muted)' }}>未分配</span>
                      )}
                    </div>
                  </button>
                ))}
                {!columnTasks.length ? (
                  <div className="empty" style={{ padding: '30px 10px' }}>
                    <p>这里空着，很好。</p>
                  </div>
                ) : null}
              </div>
            );
          })}
        </m.div>
      )}

      <NewTaskModal
        open={createOpen}
        onOpenChange={setCreateOpen}
        users={users}
        onDone={() => {
          queryClient.invalidateQueries({ queryKey: ['tasks'] });
          setCreateOpen(false);
        }}
      />
      <TaskDrawer
        task={editing}
        users={users}
        onClose={() => setEditing(null)}
        onUpdate={(body) => editing && update.mutate({ id: editing.id, body })}
        saving={update.isPending}
      />
    </div>
  );
}

function NewTaskModal({
  open,
  onOpenChange,
  users,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  users: User[];
  onDone: () => void;
}) {
  const [form, setForm] = React.useState({
    title: '',
    type: 'shoot',
    priority: 'normal',
    assigneeId: '',
    dueAt: '',
    notes: '',
  });
  const [saving, setSaving] = React.useState(false);
  const submit = async () => {
    if (!form.title) {
      toast.error('请填写任务标题');
      return;
    }
    setSaving(true);
    try {
      await api.post('/tasks', { ...form, dueAt: form.dueAt || undefined });
      toast.success('任务已创建');
      setForm({ title: '', type: 'shoot', priority: 'normal', assigneeId: '', dueAt: '', notes: '' });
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
      title="新增任务"
      subtitle="把下一步写清楚，交付就不会掉链子。"
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button variant="primary" disabled={saving} onClick={submit}>
            {saving ? '保存中…' : '创建任务'}
          </Button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="任务标题" required className="span-2">
          <Input
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            placeholder="例如：精修 · 沈知夏 12 张"
          />
        </Field>
        <Field label="类型">
          <Select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
            {Object.entries(TASK_TYPE).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="优先级">
          <Select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
            <option value="low">低</option>
            <option value="normal">中</option>
            <option value="high">高</option>
          </Select>
        </Field>
        <Field label="负责人">
          <Select value={form.assigneeId} onChange={(e) => setForm({ ...form, assigneeId: e.target.value })}>
            <option value="">未分配</option>
            {users.map((user) => (
              <option key={user.id} value={user.id}>
                {user.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="截止时间">
          <Input
            type="datetime-local"
            value={form.dueAt}
            onChange={(e) => setForm({ ...form, dueAt: e.target.value.replace('T', ' ') + ':00' })}
          />
        </Field>
        <Field label="备注" className="span-2">
          <Textarea
            value={form.notes}
            onChange={(e) => setForm({ ...form, notes: e.target.value })}
            placeholder="交付标准、参考图、注意事项…"
          />
        </Field>
      </div>
    </Modal>
  );
}

function TaskDrawer({
  task,
  users,
  onClose,
  onUpdate,
  saving,
}: {
  task: Task | null;
  users: User[];
  onClose: () => void;
  onUpdate: (body: any) => void;
  saving: boolean;
}) {
  const [status, setStatus] = React.useState('todo');
  const [assigneeId, setAssigneeId] = React.useState('');
  const [priority, setPriority] = React.useState('normal');
  const [notes, setNotes] = React.useState('');
  React.useEffect(() => {
    if (task) {
      setStatus(task.status);
      setAssigneeId(task.assigneeId || '');
      setPriority(task.priority);
      setNotes(task.notes || '');
    }
  }, [task]);
  return (
    <Modal
      open={!!task}
      onOpenChange={(open) => !open && onClose()}
      title={task?.title || '任务详情'}
      subtitle={task ? `${TASK_TYPE[task.type] || task.type} · 创建于 ${formatDate(task.createdAt, 'M月d日')}` : ''}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            取消
          </Button>
          <Button
            variant="primary"
            disabled={saving}
            onClick={() => onUpdate({ status, assigneeId: assigneeId || null, priority, notes })}
          >
            {saving ? '保存中…' : '保存修改'}
          </Button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="状态">
          <Select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="todo">待处理</option>
            <option value="doing">进行中</option>
            <option value="done">已完成</option>
          </Select>
        </Field>
        <Field label="优先级">
          <Select value={priority} onChange={(e) => setPriority(e.target.value)}>
            <option value="low">低</option>
            <option value="normal">中</option>
            <option value="high">高</option>
          </Select>
        </Field>
        <Field label="负责人">
          <Select value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)}>
            <option value="">未分配</option>
            {users.map((user) => (
              <option key={user.id} value={user.id}>
                {user.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="截止时间">
          <Input value={task?.dueAt || ''} disabled />
        </Field>
        <Field label="备注" className="span-2">
          <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        {task?.customerName ? (
          <div className="span-2">
            <span className="eyebrow">关联客户</span>
            <div style={{ marginTop: 6, display: 'flex', alignItems: 'center', gap: 7, fontSize: 11.5 }}>
              <UserRound size={13} /> {task.customerName}{' '}
              {task.bookingNo ? <span style={{ color: 'var(--muted)' }}>· {task.bookingNo}</span> : null}
            </div>
          </div>
        ) : null}
      </div>
    </Modal>
  );
}
