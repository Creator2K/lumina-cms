import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import { api, ApiError } from '@/lib/api';
import type { User } from '@shared/types';

type AuthContextValue = {
  user: User | null;
  loading: boolean;
  login: (username: string, password: string) => Promise<User>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
};

const AuthContext = React.createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const cache = useQueryClient();
  const [user, setUser] = React.useState<User | null>(null);
  const [loading, setLoading] = React.useState(true);

  const refresh = React.useCallback(async () => {
    try {
      const data = await api.get<{ user: User }>('/auth/me');
      setUser(data.user);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void refresh();
    const check = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    document.addEventListener('visibilitychange', check);
    return () => document.removeEventListener('visibilitychange', check);
  }, [refresh]);

  const login = React.useCallback(async (username: string, password: string) => {
    const data = await api.post<{ user: User }>('/auth/login', { username, password });
    setUser(data.user);
    return data.user;
  }, []);

  const logout = React.useCallback(async () => {
    await api.post('/auth/logout').catch(() => undefined);
    cache.clear();
    setUser(null);
  }, [cache]);

  return <AuthContext.Provider value={{ user, loading, login, logout, refresh }}>{children}</AuthContext.Provider>;
}

export function useBrand() {
  const { data } = useQuery<{ shortName: string }>({
    queryKey: ['brand'],
    queryFn: () => api.get('/auth/brand'),
  });
  return data?.shortName || 'LUMINA';
}

export function useAuth() {
  const context = React.useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}

export function RequireAuth({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const location = window.location.pathname;

  React.useEffect(() => {
    if (!loading && !user) navigate('/login', { replace: true, state: { from: location } });
  }, [loading, user, navigate, location]);

  if (loading) {
    return (
      <div className="app-shell" style={{ display: 'grid', placeItems: 'center', minHeight: '100vh' }}>
        <div style={{ display: 'grid', gap: 12, justifyItems: 'center', color: 'var(--muted)' }}>
          <div className="skeleton" style={{ width: 48, height: 48, borderRadius: '50%' }} />
          <span style={{ fontSize: 11, letterSpacing: '0.1em' }}>LUMINA</span>
        </div>
      </div>
    );
  }
  if (!user) return null;
  return <>{children}</>;
}
