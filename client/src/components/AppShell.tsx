import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  Building2,
  History,
  LayoutDashboard,
  LogOut,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Users,
} from 'lucide-react';
import { useAppDispatch, useAppSelector } from '../app/hooks';
import { clearSession } from '../features/auth/authSlice';
import { toggleSidebar } from '../features/ui/uiSlice';
import { tokenStore } from '../api/baseApi';
import { connectSocket, disconnectSocket } from '../lib/socket';
import { Avatar, ToastHost } from './ui';
import type { Role } from '../api/types';

interface NavEntry {
  to: string;
  label: string;
  icon: ReactNode;
  roles: Role[];
}

const NAV: NavEntry[] = [
  { to: '/dashboard', label: 'Dashboard', icon: <LayoutDashboard size={18} />, roles: ['admin', 'manager', 'employee'] },
  { to: '/employees', label: 'Employee', icon: <Users size={18} />, roles: ['admin', 'manager'] },
  { to: '/timeline', label: 'Activity Timeline', icon: <Activity size={18} />, roles: ['admin', 'manager', 'employee'] },
  { to: '/analytics', label: 'Analytics', icon: <BarChart3 size={18} />, roles: ['admin', 'manager', 'employee'] },
  { to: '/company', label: 'Company', icon: <Building2 size={18} />, roles: ['admin'] },
  { to: '/products', label: 'Products', icon: <Package size={18} />, roles: ['admin', 'manager'] },
  { to: '/team-history', label: 'Team History', icon: <History size={18} />, roles: ['admin', 'manager'] },
  { to: '/settings', label: 'Settings', icon: <Settings size={18} />, roles: ['admin', 'manager', 'employee'] },
];

const PAGE_TITLE: Record<string, { title: string; subtitle: string }> = {
  '/dashboard': { title: 'Dashboard', subtitle: 'Live workforce activity and today’s productivity' },
  '/employees': { title: 'Employee', subtitle: 'People, devices and their day so far' },
  '/timeline': { title: 'Activity Timeline', subtitle: 'Hour-by-hour states, apps and screenshots' },
  '/analytics': { title: 'Analytics', subtitle: 'Trends, app usage and productivity reports' },
  '/company': { title: 'Company', subtitle: 'Profile, working hours and teams' },
  '/products': { title: 'Products', subtitle: 'Projects and the time invested in them' },
  '/team-history': { title: 'Team History', subtitle: 'Team changes and their productivity trend' },
  '/settings': { title: 'Settings', subtitle: 'Tracking rules, scoring weights and account' },
};

type ActionRenderer = () => ReactNode;

const TopbarContext = createContext<{ register: (renderer: ActionRenderer | null) => void }>({
  register: () => undefined,
});

/** Lets a page render controls (employee picker, date picker…) inside the sticky top bar. */
export function useTopbarActions(renderer: ActionRenderer | null, deps: unknown[] = []) {
  const { register } = useContext(TopbarContext);
  useEffect(() => {
    register(renderer);
    return () => register(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

export function AppShell({ children }: { children: ReactNode }) {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const user = useAppSelector((state) => state.auth.user);
  const collapsed = useAppSelector((state) => state.ui.sidebarCollapsed);
  const connected = useAppSelector((state) => state.realtime.connected);
  const [actions, setActions] = useState<ReactNode>(null);

  const register = useCallback((renderer: ActionRenderer | null) => {
    setActions(renderer ? renderer() : null);
  }, []);

  useEffect(() => {
    connectSocket();
    return () => disconnectSocket();
  }, []);

  const contextValue = useMemo(() => ({ register }), [register]);
  const page = PAGE_TITLE[location.pathname] ?? { title: 'Sugmya Metrics', subtitle: '' };
  const nav = NAV.filter((entry) => !user || entry.roles.includes(user.role));

  const logout = async () => {
    const refreshToken = tokenStore.refresh;
    try {
      if (refreshToken) {
        await fetch(`${import.meta.env.VITE_API_URL ?? '/api/v1'}/auth/logout`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ refreshToken }),
        });
      }
    } catch {
      // signing out locally is enough when the API is unreachable
    }
    disconnectSocket();
    tokenStore.clear();
    dispatch(clearSession());
    navigate('/login', { replace: true });
  };

  return (
    <TopbarContext.Provider value={contextValue}>
      <div className="app-shell">
        <aside className={`sidebar ${collapsed ? 'collapsed' : ''}`}>
          <div className="brand">
            <div className="brand-mark">
              <Activity size={20} />
            </div>
            <div className="brand-text">
              <div className="brand-name">
                SUGMYA <span>METRICS</span>
              </div>
              <div className="brand-tag">Workforce intelligence</div>
            </div>
          </div>

          <nav className="nav">
            {nav.map((entry) => (
              <NavLink
                key={entry.to}
                to={entry.to}
                className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
                title={collapsed ? entry.label : undefined}
              >
                {entry.icon}
                <span className="nav-label">{entry.label}</span>
              </NavLink>
            ))}
          </nav>

          <div className="sidebar-footer">
            {user ? <Avatar name={user.name} color={user.avatarColor} /> : null}
            <div className="sidebar-user sidebar-footer-text">
              <div className="sidebar-user-name">{user?.name ?? 'Signed out'}</div>
              <div className="sidebar-user-role">{user?.role ?? ''}</div>
            </div>
            <button className="btn ghost icon" onClick={logout} title="Sign out" aria-label="Sign out">
              <LogOut size={16} />
            </button>
          </div>
        </aside>

        <div className="main">
          <header className="topbar">
            <button
              className="btn ghost icon"
              onClick={() => dispatch(toggleSidebar())}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
            </button>
            <div>
              <div className="topbar-title">{page.title}</div>
              <div className="topbar-subtitle">{page.subtitle}</div>
            </div>
            <div className="topbar-spacer" />
            {actions}
            <span className={`live-pill ${connected ? '' : 'offline'}`} title="Realtime stream">
              <span className="live-dot" />
              {connected ? 'Live' : 'Offline'}
            </span>
          </header>

          <main className="content">{children}</main>
        </div>

        <ToastHost />
      </div>
    </TopbarContext.Provider>
  );
}
