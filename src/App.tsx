import * as React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Toaster } from 'sonner';
import { AuthProvider, RequireAuth, useAuth } from '@/contexts/auth';
import { PageLoader } from '@/components/ui';
import { AppLayout } from '@/components/layout';
import { NotFoundPage } from '@/pages/NotFoundPage';
import './styles.css';

const UpdatesPage = React.lazy(() => import('@/pages/UpdatesPage').then((m) => ({ default: m.UpdatesPage })));
const LoginPage = React.lazy(() => import('@/pages/LoginPage').then((m) => ({ default: m.LoginPage })));
const DashboardPage = React.lazy(() => import('@/pages/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const CalendarPage = React.lazy(() => import('@/pages/CalendarPage').then((m) => ({ default: m.CalendarPage })));
const CustomersPage = React.lazy(() => import('@/pages/CustomersPage').then((m) => ({ default: m.CustomersPage })));
const CustomerDetailPage = React.lazy(() =>
  import('@/pages/CustomerDetailPage').then((m) => ({ default: m.CustomerDetailPage })),
);
const CatalogPage = React.lazy(() => import('@/pages/CatalogPage').then((m) => ({ default: m.CatalogPage })));
const FinancePage = React.lazy(() => import('@/pages/FinancePage').then((m) => ({ default: m.FinancePage })));
const TasksPage = React.lazy(() => import('@/pages/TasksPage').then((m) => ({ default: m.TasksPage })));
const ReportsPage = React.lazy(() => import('@/pages/ReportsPage').then((m) => ({ default: m.ReportsPage })));
const SettingsPage = React.lazy(() => import('@/pages/SettingsPage').then((m) => ({ default: m.SettingsPage })));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 20_000,
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

function LoginGate() {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return null;
  if (user) {
    const from = (location.state as any)?.from;
    return <Navigate to={from && from !== '/login' ? from : '/'} replace />;
  }
  return <LoginPage />;
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <React.Suspense fallback={<PageLoader />}>
            <Routes>
              <Route path="/login" element={<LoginGate />} />
              <Route
                element={
                  <RequireAuth>
                    <AppLayout />
                  </RequireAuth>
                }
              >
                <Route index element={<DashboardPage />} />
                <Route path="calendar" element={<CalendarPage />} />
                <Route path="customers" element={<CustomersPage />} />
                <Route path="customers/:id" element={<CustomerDetailPage />} />
                <Route path="catalog" element={<CatalogPage />} />
                <Route path="finance" element={<FinancePage />} />
                <Route path="tasks" element={<TasksPage />} />
                <Route path="reports" element={<ReportsPage />} />
                <Route path="updates" element={<UpdatesPage />} />
                <Route path="settings" element={<SettingsPage />} />
                <Route path="*" element={<NotFoundPage />} />
              </Route>
            </Routes>
          </React.Suspense>
        </BrowserRouter>
        <Toaster
          position="top-center"
          toastOptions={{
            style: {
              background: 'var(--surface)',
              border: '1px solid var(--line)',
              color: 'var(--ink)',
              borderRadius: '14px',
              fontSize: '12px',
              boxShadow: '0 18px 50px rgba(27,25,22,.12)',
            },
          }}
        />
      </AuthProvider>
    </QueryClientProvider>
  );
}
