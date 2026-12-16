import { Hono } from 'hono';
import { all, get, id, now, run } from '../db.js';
import { allow, type AppEnv } from '../auth.js';
import { mapTask } from '../mappers.js';

export const tasksRoute = new Hono<AppEnv>();

function taskQuery(where: string[], params: any[]) {
  return all<any>(
    `SELECT t.*, u.name AS assignee_name, u.avatar_color AS assignee_color,
       c.name AS customer_name, b.booking_no AS booking_no
     FROM tasks t
     LEFT JOIN users u ON u.id = t.assignee_id
     LEFT JOIN customers c ON c.id = t.customer_id
     LEFT JOIN bookings b ON b.id = t.booking_id
     WHERE ${where.join(' AND ')}
     ORDER BY CASE t.status WHEN 'doing' THEN 0 WHEN 'todo' THEN 1 ELSE 2 END,
              CASE t.priority WHEN 'high' THEN 0 WHEN 'normal' THEN 1 ELSE 2 END,
              t.due_at ASC`,
    ...params,
  ).map(mapTask);
}

tasksRoute.use('*', allow('tasks'));
tasksRoute.get('/', (c) => {
  const status = c.req.query('status');
  const assignee = c.req.query('assignee');
  const user = c.get('user');
  const where: string[] = ['1 = 1'];
  const params: any[] = [];
  if (status) {
    where.push('t.status = ?');
    params.push(status);
  }
  if (assignee) {
    where.push('t.assignee_id = ?');
    params.push(assignee);
  }
  if (user.role === 'photographer') {
    where.push('(t.assignee_id = ? OR t.assignee_id IS NULL)');
    params.push(user.id);
  }
  return c.json(taskQuery(where, params));
});

tasksRoute.post('/', async (c) => {
  const body = await c.req.json().catch(() => null);
  if (!body?.title) return c.json({ error: '任务标题不能为空' }, 400);
  const user = c.get('user');
  if (user.role === 'photographer' && body.assigneeId && body.assigneeId !== user.id)
    return c.json({ error: '只能创建自己的任务' }, 403);
  const tid = id();
  const stamp = now();
  run(
    `INSERT INTO tasks (id, booking_id, customer_id, title, type, status, priority, assignee_id, due_at, notes, created_at, updated_at, completed_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
    tid,
    body.bookingId || null,
    body.customerId || null,
    String(body.title).trim(),
    body.type || 'other',
    body.status || 'todo',
    body.priority || 'normal',
    body.assigneeId || user.id,
    body.dueAt || null,
    body.notes || null,
    stamp,
    stamp,
  );
  const row = all<any>(
    `SELECT t.*, u.name AS assignee_name, u.avatar_color AS assignee_color,
       c.name AS customer_name, b.booking_no AS booking_no
     FROM tasks t LEFT JOIN users u ON u.id = t.assignee_id
     LEFT JOIN customers c ON c.id = t.customer_id LEFT JOIN bookings b ON b.id = t.booking_id
     WHERE t.id = ?`,
    tid,
  )[0];
  return c.json(mapTask(row), 201);
});

tasksRoute.patch('/:id', async (c) => {
  const taskId = c.req.param('id');
  const task = get<any>('SELECT * FROM tasks WHERE id = ?', taskId);
  if (!task) return c.json({ error: '任务不存在' }, 404);
  const user = c.get('user');
  if (user.role === 'photographer' && task.assignee_id && task.assignee_id !== user.id) {
    return c.json({ error: '只能更新自己的任务' }, 403);
  }
  const body = await c.req.json().catch(() => null);
  if (!body) return c.json({ error: '请求内容无效' }, 400);
  if (user.role === 'photographer' && body.assigneeId && body.assigneeId !== user.id)
    return c.json({ error: '不能将任务分配给其他员工' }, 403);
  const fields: string[] = [];
  const params: any[] = [];
  const set = (column: string, value: any) => {
    fields.push(`${column} = ?`);
    params.push(value);
  };
  if (body.title !== undefined) set('title', String(body.title).trim());
  if (body.type !== undefined) set('type', body.type);
  if (body.status !== undefined) set('status', body.status);
  if (body.priority !== undefined) set('priority', body.priority);
  if (body.assigneeId !== undefined) set('assignee_id', body.assigneeId || null);
  if (body.dueAt !== undefined) set('due_at', body.dueAt || null);
  if (body.notes !== undefined) set('notes', body.notes || null);
  set('updated_at', now());
  if (body.status === 'done') {
    set('completed_at', now());
  } else if (body.status !== undefined) {
    set('completed_at', null);
  }
  params.push(taskId);
  run(`UPDATE tasks SET ${fields.join(', ')} WHERE id = ?`, ...params);
  const row = all<any>(
    `SELECT t.*, u.name AS assignee_name, u.avatar_color AS assignee_color,
       c.name AS customer_name, b.booking_no AS booking_no
     FROM tasks t LEFT JOIN users u ON u.id = t.assignee_id
     LEFT JOIN customers c ON c.id = t.customer_id LEFT JOIN bookings b ON b.id = t.booking_id
     WHERE t.id = ?`,
    taskId,
  )[0];
  return c.json(mapTask(row));
});

tasksRoute.delete('/:id', (c) => {
  if (c.get('user').role === 'photographer') return c.json({ error: '没有删除权限' }, 403);
  run('DELETE FROM tasks WHERE id = ?', c.req.param('id'));
  return c.json({ ok: true });
});
