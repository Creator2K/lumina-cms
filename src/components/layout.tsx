import * as React from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Aperture,
  BarChart3,
  Bell,
  CalendarDays,
  ChevronDown,
  LayoutDashboard,
  ListTodo,
  LogOut,
  Package,
  Search,
  Settings,
  Users,
  Wallet,
} from 'lucide-react';
import { format } from 'date-fns';
import { useAuth } from '@/contexts/auth';
import { Avatar, Dropdown, DropdownContent, DropdownItem, DropdownSeparator, DropdownTrigger } from '@/components/ui';
import { cn } from '@/lib/format';

const navSections = [
  {
    label: '工作台',
    items: [
      { to: '/', label: '总览', icon: LayoutDashboard, end: true },
      { to: '/calendar', label: '档期日历', icon: CalendarDays },
    ],
  },
  {
    label: '经营',
    items: [
      { to: '/customers', label: '客户会员', icon: Users },
      { to: '/catalog', label: '套餐卡种', icon: Package },
      { to: '/finance', label: '订单收款', icon: Wallet },
      { to: '/tasks', label: '任务交付', icon: ListTodo },
      { to: '/reports', label: '经营报表', icon: BarChart3 },
    ],
  },
  {
    label: '系统',
    items: [{ to: '/settings', label: '工作室设置', icon: Settings }],
  },
];

const mobileItems = [
  { to: '/', label: '总览', icon: LayoutDashboard, end: true },
  { to: '/calendar', label: '档期', icon: CalendarDays },
  { to: '/customers', label: '客户', icon: Users },
  { to: '/finance', label: '收款', icon: Wallet },
  { to: '/tasks', label: '任务', icon: ListTodo },
];

function roleLabel(role?: string) {
  return role === 'owner' ? '主理人' : role === 'receptionist' ? '前台接待' : '摄影师';
}

export function AppLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [search, setSearch] = React.useState('');
  const today = new Date();

  const visibleSections = React.useMemo(() => {
    if (!user) return [];
    return navSections.map((section) => ({
      ...section,
      items: section.items.filter((item) => {
        if (user.role === 'photographer') {
          return ['/', '/calendar', '/customers', '/tasks'].includes(item.to);
        }
        if (user.role === 'receptionist') {
          return item.to !== '/settings';
        }
        return true;
      }),
    })).filter((section) => section.items.length > 0);
  }, [user]);

  const onSearch = (event: React.FormEvent) => {
    event.preventDefault();
    if (!search.trim()) return;
    navigate(`/customers?search=${encodeURIComponent(search.trim())}`);
    setSearch('');
  };

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="sidebar-brand">
          <span className="brand-mark">
            <Aperture size={21} strokeWidth={1.5} />
          </span>
          <div>
            <div className="brand-name">LUMINA</div>
            <div className="brand-sub">鹿鸣影像 · Studio OS</div>
          </div>
        </div>
        <nav className="nav-scroll">
          {visibleSections.map((section) => (
            <div className="nav-group" key={section.label}>
              <div className="nav-label">{section.label}</div>
              {section.items.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    className={({ isActive }) => cn('nav-item', isActive && 'active')}
                  >
                    <Icon size={17} strokeWidth={1.7} />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="sidebar-footer">
          <div className="sync-pill">
            <span className="sync-dot" />
            云端已同步 · {format(today, 'HH:mm')}
          </div>
          <Dropdown>
            <DropdownTrigger asChild>
              <button className="sidebar-user" style={{ width: '100%', border: 0, background: 'transparent', textAlign: 'left' }}>
                <Avatar name={user?.name} color={user?.avatarColor} size="sm" />
                <div className="meta">
                  <div className="name">{user?.name}</div>
                  <div className="role">{roleLabel(user?.role)}</div>
                </div>
                <ChevronDown size={14} color="var(--sidebar-muted)" />
              </button>
            </DropdownTrigger>
            <DropdownContent>
              <DropdownItem onSelect={() => navigate('/settings')}>账号与设置</DropdownItem>
              <DropdownSeparator />
              <DropdownItem danger onSelect={() => void logout()}>
                <LogOut size={14} /> 退出登录
              </DropdownItem>
            </DropdownContent>
          </Dropdown>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="mobile-brand">
            <span className="mark"><Aperture size={16} strokeWidth={1.5} /></span>
            LUMINA
          </div>
          <form className="topbar-search" onSubmit={onSearch}>
            <Search size={15} />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="搜索客户、手机号…"
              aria-label="搜索客户"
            />
            <kbd>⌘ K</kbd>
          </form>
          <div className="topbar-actions">
            <div className="topbar-date">
              <strong>{format(today, 'M 月 d 日')}</strong>
              <span>{['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'][today.getDay()]}</span>
            </div>
            <button className="icon-btn" aria-label="通知">
              <Bell size={17} strokeWidth={1.7} />
              <span className="dot" />
            </button>
            <Dropdown>
              <DropdownTrigger asChild>
                <button className="icon-btn" style={{ width: 'auto', padding: '0 6px' }} aria-label="账号菜单">
                  <Avatar name={user?.name} color={user?.avatarColor} size="sm" />
                </button>
              </DropdownTrigger>
              <DropdownContent>
                <div style={{ padding: '8px 10px 6px' }}>
                  <div style={{ fontSize: 12, fontWeight: 650 }}>{user?.name}</div>
                  <div style={{ fontSize: 10, color: 'var(--muted)' }}>{roleLabel(user?.role)} · @{user?.username}</div>
                </div>
                <DropdownSeparator />
                <DropdownItem onSelect={() => navigate('/settings')}>工作室设置</DropdownItem>
                <DropdownItem danger onSelect={() => void logout()}>
                  <LogOut size={14} /> 退出登录
                </DropdownItem>
              </DropdownContent>
            </Dropdown>
          </div>
        </header>

        <Outlet />
      </main>

      <nav className="mobile-nav" aria-label="移动端导航">
        {mobileItems.map((item) => {
          const Icon = item.icon;
          const active = item.end ? location.pathname === item.to : location.pathname.startsWith(item.to);
          return (
            <NavLink key={item.to} to={item.to} className={active ? 'active' : ''}>
              <Icon size={18} strokeWidth={1.8} />
              <span>{item.label}</span>
            </NavLink>
          );
        })}
      </nav>
    </div>
  );
}
