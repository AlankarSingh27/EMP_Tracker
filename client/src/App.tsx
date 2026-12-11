import { ReactNode, useEffect } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useAppDispatch, useAppSelector } from './app/hooks';
import { useMeQuery } from './api/endpoints';
import { tokenStore } from './api/baseApi';
import { setUser } from './features/auth/authSlice';
import { AppShell } from './components/AppShell';
import type { Role } from './api/types';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import EmployeesPage from './pages/EmployeesPage';
import TimelinePage from './pages/TimelinePage';
import AnalyticsPage from './pages/AnalyticsPage';
import CompanyPage from './pages/CompanyPage';
import ProductsPage from './pages/ProductsPage';
import TeamHistoryPage from './pages/TeamHistoryPage';
import SettingsPage from './pages/SettingsPage';

function Protected({ children, roles }: { children: ReactNode; roles?: Role[] }) {
  const dispatch = useAppDispatch();
  const user = useAppSelector((state) => state.auth.user);
  const token = tokenStore.access;
  const { data: me } = useMeQuery(undefined, { skip: !token });

  useEffect(() => {
    if (me) dispatch(setUser(me));
  }, [me, dispatch]);

  if (!token || !user) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to="/dashboard" replace />;

  return <AppShell>{children}</AppShell>;
}

export default function App() {
  const user = useAppSelector((state) => state.auth.user);
  const token = tokenStore.access;

  if (!token || !user) {
    return (
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    );
  }

  return (
    <Routes>
      <Route path="/login" element={<Navigate to="/dashboard" replace />} />
      <Route
        path="/dashboard"
        element={
          <Protected>
            <DashboardPage />
          </Protected>
        }
      />
      <Route
        path="/employees"
        element={
          <Protected roles={['admin', 'manager']}>
            <EmployeesPage />
          </Protected>
        }
      />
      <Route
        path="/timeline"
        element={
          <Protected>
            <TimelinePage />
          </Protected>
        }
      />
      <Route
        path="/analytics"
        element={
          <Protected>
            <AnalyticsPage />
          </Protected>
        }
      />
      <Route
        path="/company"
        element={
          <Protected roles={['admin']}>
            <CompanyPage />
          </Protected>
        }
      />
      <Route
        path="/products"
        element={
          <Protected roles={['admin', 'manager']}>
            <ProductsPage />
          </Protected>
        }
      />
      <Route
        path="/team-history"
        element={
          <Protected roles={['admin', 'manager']}>
            <TeamHistoryPage />
          </Protected>
        }
      />
      <Route
        path="/settings"
        element={
          <Protected>
            <SettingsPage />
          </Protected>
        }
      />
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
}
