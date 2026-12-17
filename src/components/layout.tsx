import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import * as React from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Download,
  CircleEllipsis,
  PanelLeft,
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
import { m, useMotionValueEvent, useScroll } from 'motion/react';
import { Selection, ThemeButton } from './Appearance';
import { useAuth, useBrand } from '@/contexts/auth';
import { Modal, Avatar, Dropdown, DropdownContent, DropdownItem, DropdownSeparator, DropdownTrigger } from '@/components/ui';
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
    items: [
      { to: '/settings', label: '工作室设置', icon: Settings },
      { to: '/updates', label: '版本更新', icon: Download },
    ],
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
  const brand = useBrand();
  const navigate = useNavigate();
  const location = useLocation();
  const [search, setSearch] = React.useState('');
  const [menu, setMenu] = React.useState(false);
  const [rail, setRail] = React.useState(false);
  const searchBox = React.useRef<HTMLInputElement>(null);
  const { scrollY } = useScroll();
  const [scrolled, setScrolled] = React.useState(false);
  useMotionValueEvent(scrollY, 'change', (y) => setScrolled(y > 24));
  React.useEffect(() => {
    const shortcut = (e: KeyboardEvent) => {
      if (
        (e.metaKey || e.ctrlKey) &&
        e.key.toLowerCase() === 'k' &&
        searchBox.current &&
        !document.querySelector('[role="dialog"]')
      ) {
        e.preventDefault();
        const input = document.querySelector<HTMLInputElement>('.customer-page .topbar-search input') || searchBox.current;
        input.select();
      }
    };
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, []);
  React.useEffect(() => {
    setMenu(false);
    window.scrollTo(0, 0);
  }, [location.pathname]);

  const cache = useQueryClient();
  React.useEffect(() => {
    void cache.invalidateQueries();
  }, [cache, user?.id, JSON.stringify(user?.access)]);
  const a = user?.access;
  const rights: Record<string, boolean | undefined> = {
    '/': true,
    '/calendar': true,
    '/customers': a?.clients,
    '/catalog': a?.catalog,
    '/tasks': a?.tasks,
    '/finance': a?.finance,
    '/reports': a?.reports,
    '/settings': user?.role === 'owner',
    '/updates': user?.role === 'owner',
  };
  const visibleSections = navSections
    .map((s) => ({ ...s, items: s.items.filter((i) => rights[i.to]) }))
    .filter((s) => s.items.length);
  const notices = useQuery<{ id: string; message: string; time: string; seen: number }[]>({
    queryKey: ['notices', user?.id],
    queryFn: () => api.get('/work/notices'),
    refetchInterval: 20000,
  });
  const onSearch = (event: React.FormEvent) => {
    event.preventDefault();
    if (!search.trim()) return;
    navigate(`/customers?search=${encodeURIComponent(search.trim())}`);
    setSearch('');
  };

  const current = visibleSections.flatMap((s) => s.items).find((i) => i.to === '/' + location.pathname.split('/')[1]);
  const tabs = mobileItems.filter((i) => rights[i.to]).slice(0, 4);
  const other = visibleSections.flatMap((s) => s.items).filter((i) => !tabs.some((t) => t.to === i.to));
  return (
    <div className={cn('app-shell', rail && 'rail')}>
      <aside className="sidebar">
        <div className="sidebar-brand">
          <span className="brand-mark">
            <Aperture size={25} strokeWidth={1.5} />
          </span>
          <div>
            <div className="brand-name">{brand}</div>
            <div className="brand-sub">摄影工作室</div>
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
                    title={item.label}
                    to={item.to}
                    end={item.end}
                    className={({ isActive }) => cn('nav-item', isActive && 'active')}
                  >
                    {({ isActive }) => (
                      <>
                        {isActive && <Selection id="sidebar-active" />}
                        <Icon size={19} strokeWidth={1.8} />
                        <span>{item.label}</span>
                      </>
                    )}
                  </NavLink>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="sidebar-footer">
          <Dropdown>
            <DropdownTrigger asChild>
              <button
                aria-label="个人账号"
                className="sidebar-user"
                style={{ width: '100%', border: 0, background: 'transparent', textAlign: 'left' }}
              >
                <Avatar name={user?.name} color={user?.avatarColor} size="sm" />
                <div className="meta">
                  <div className="name">{user?.name}</div>
                  <div className="role">{roleLabel(user?.role)}</div>
                </div>
                <ChevronDown size={14} color="var(--sidebar-muted)" />
              </button>
            </DropdownTrigger>
            <DropdownContent>
              {rights['/settings'] && <DropdownItem onSelect={() => navigate('/settings')}>账号与设置</DropdownItem>}
              <DropdownItem danger onSelect={() => void logout()}>
                <LogOut size={14} /> 退出登录
              </DropdownItem>
            </DropdownContent>
          </Dropdown>
        </div>
      </aside>

      <main className="main-area">
        <header className={cn('topbar', scrolled && 'scrolled')}>
          <button
            className="icon-btn rail-toggle"
            aria-label={rail ? '展开侧栏' : '收起侧栏'}
            onClick={() => setRail(!rail)}
          >
            <PanelLeft size={19} />
          </button>
          <div className="route-label">{current?.label}</div>
          <div className="mobile-brand">
            <span className="brand-mark">
              <Aperture size={19} />
            </span>
            {!a?.clients && brand}
          </div>
          {a?.clients && (
            <form className="topbar-search" onSubmit={onSearch}>
              <Search size={15} />
              <input
                type="search"
                ref={searchBox}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="搜索客户、手机号…"
                aria-label="搜索客户"
              />
              <kbd>{/Mac/.test(navigator.platform) ? '⌘ K' : 'Ctrl K'}</kbd>
            </form>
          )}
          <div className="topbar-actions">
            <ThemeButton />
            <Dropdown>
              <DropdownTrigger asChild>
                <button className="icon-btn" aria-label="通知">
                  <Bell size={19} />
                  {notices.data?.some((x) => !x.seen) && <span className="dot" />}
                </button>
              </DropdownTrigger>
              <DropdownContent>
                <DropdownItem
                  onSelect={async () => {
                    await api.post('/work/notices/read');
                    void notices.refetch();
                  }}
                >
                  {notices.data?.length ? '全部标记已读' : '暂无通知'}
                </DropdownItem>
                {notices.data?.map((n) => (
                  <DropdownItem key={n.id} onSelect={() => navigate(a?.tasks ? '/tasks' : '/calendar')}>
                    <div style={{ maxWidth: 260, whiteSpace: 'normal' }}>
                      {!n.seen ? '● ' : ''}
                      {n.message}
                      <br />
                      <small>{n.time}</small>
                    </div>
                  </DropdownItem>
                ))}
              </DropdownContent>
            </Dropdown>
            <Dropdown>
              <DropdownTrigger asChild>
                <button className="icon-btn profile-trigger" aria-label="账号菜单">
                  <Avatar name={user?.name} color={user?.avatarColor} size="sm" />
                </button>
              </DropdownTrigger>
              <DropdownContent>
                <div style={{ padding: '8px 10px 6px' }}>
                  <div style={{ fontSize: 12, fontWeight: 650 }}>{user?.name}</div>
                  <div style={{ fontSize: 10, color: 'var(--muted)' }}>
                    {roleLabel(user?.role)} · @{user?.username}
                  </div>
                </div>
                <DropdownSeparator />
                <DropdownItem danger onSelect={() => void logout()}>
                  <LogOut size={14} /> 退出登录
                </DropdownItem>
              </DropdownContent>
            </Dropdown>
          </div>
        </header>

        <React.Suspense
          fallback={
            <div className="route-wait" role="status">
              载入中…
            </div>
          }
        >
          <m.div
            key={location.pathname}
            className="route-content"
            initial={{ opacity: 0.35, y: 5 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          >
            {rights['/' + location.pathname.split('/')[1]] === false ? (
              <div className="page">当前账号没有访问权限</div>
            ) : (
              <Outlet />
            )}
          </m.div>
        </React.Suspense>
      </main>

      <nav className="mobile-nav" aria-label="移动端导航">
        {tabs.map((item) => {
          const Icon = item.icon;
          const active = item.end ? location.pathname === item.to : location.pathname.startsWith(item.to);
          return (
            <NavLink key={item.to} to={item.to} className={active ? 'active' : ''}>
              {active && <Selection id="dock-active" />}
              <Icon size={22} strokeWidth={1.8} />
              <span>{item.label}</span>
            </NavLink>
          );
        })}
        {other.length > 0 && (
          <button onClick={() => setMenu(true)} className={other.some((i) => location.pathname === i.to) ? 'active' : ''}>
            {other.some((i) => location.pathname === i.to) && <Selection id="dock-active" />}
            <CircleEllipsis size={22} />
            <span>更多</span>
          </button>
        )}
      </nav>
      <Modal open={menu} onOpenChange={setMenu} title="更多功能">
        <nav className="more-grid">
          {other.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} onClick={() => setMenu(false)}>
              <Icon size={24} />
              {label}
            </NavLink>
          ))}
        </nav>
      </Modal>
    </div>
  );
}
