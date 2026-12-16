import type { Access, Role } from './types.js';
export const rights: Record<keyof Access, string> = {
  clients: '查看客户',
  editClients: '建档、编辑与跟进',
  cards: '开卡、充值与扣减',
  catalog: '维护套餐与卡种',
  schedule: '新增、修改和取消排期',
  allBookings: '查看全员档期',
  tasks: '任务与项目交付',
  finance: '订单、收款与日结',
  reports: '经营报表与分成',
  export: '导出流水和报表',
};
export const modules = {
  today: '今日预约',
  progress: '项目进度',
  todo: '待办事件',
  income: '本月营业额',
  customers: '客户档案',
  calendar: '今日档期',
  next: '接下来要做',
  activity: '最近动态',
  trend: '营收趋势',
  recent: '最近建档',
};
export const stages = ['前期', '后期', '制作', '交付'];
export const defaults = (role: Role) =>
  Object.fromEntries(
    Object.keys(rights).map((k) => [
      k,
      role === 'owner' || (role === 'receptionist' ? k !== 'catalog' : ['clients', 'tasks'].includes(k)),
    ]),
  ) as Access;
export const jobName = (role: Role) => (role === 'owner' ? '主理人' : role === 'receptionist' ? '前台' : '摄影师');
export const defaultWidgets = (role: Role) =>
  role === 'photographer' ? ['today', 'progress', 'todo', 'calendar', 'next', 'activity'] : Object.keys(modules);
