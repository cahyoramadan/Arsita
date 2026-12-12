import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { api, fetchNav, fetchSession, setCsrf, setUnauthorizedHandler } from '@/lib/api';
import { useToast } from '@/context/ToastContext';
import { useWelcomeMotion } from '@/context/WelcomeMotionContext';
import type { DashboardData, NavCategory, User } from '@/types/arsita';

export interface BreadcrumbItem {
  text: string;
  href?: string;
}

interface AuthContextValue {
  booting: boolean;
  bootError: string | null;
  user: User | null;
  nav: NavCategory[];
  maxMb: number;
  crumbs: BreadcrumbItem[];
  activeCatId: number | null;
  activeSubId: number | null;
  isAdmin: boolean;
  isOperator: boolean;
  canManage: boolean;
  setUser: (user: User | null) => void;
  setCrumbs: (items: BreadcrumbItem[], active?: { catId?: number | null; subId?: number | null }) => void;
  refreshNav: () => Promise<NavCategory[]>;
  completeLogin: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const { toast } = useToast();
  const {
    armWelcomeSplash,
    consumePendingSplashOnBoot,
    resetSplashState,
    setPrefetchedDashboard,
  } = useWelcomeMotion();
  const [booting, setBooting] = useState(true);
  const [bootError, setBootError] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [nav, setNav] = useState<NavCategory[]>([]);
  const [maxMb, setMaxMb] = useState(10);
  const [crumbs, setCrumbsState] = useState<BreadcrumbItem[]>([{ text: 'Home' }]);
  const [activeCatId, setActiveCatId] = useState<number | null>(null);
  const [activeSubId, setActiveSubId] = useState<number | null>(null);

  const setCrumbs = useCallback(
    (items: BreadcrumbItem[], active?: { catId?: number | null; subId?: number | null }) => {
      setCrumbsState(items);
      setActiveCatId(active?.catId ?? null);
      setActiveSubId(active?.subId ?? null);
      const last = items[items.length - 1]?.text;
      document.title = last ? `${last} — ARSITA` : 'ARSITA — BPS Kota Bontang';
    },
    [],
  );

  const refreshNav = useCallback(async () => {
    const categories = await fetchNav();
    setNav(categories);
    return categories;
  }, []);

  const completeLogin = useCallback(async () => {
    const session = await fetchSession();
    setMaxMb(session.max_upload_mb || 10);
    if (session.user) {
      const [categories, prefetchedDash] = await Promise.all([
        fetchNav(),
        api.get<DashboardData>('/api/dashboard').catch(() => null),
        import('@/components/layout/AppShell').catch(() => null),
        import('@/pages/HomePage').catch(() => null),
      ]);
      setNav(categories);
      setPrefetchedDashboard(prefetchedDash);
      armWelcomeSplash();
      setUser(session.user);
    } else {
      setUser(null);
    }
  }, [armWelcomeSplash, setPrefetchedDashboard]);

  const logout = useCallback(async () => {
    try {
      const res = await api.post<{ csrf: string }>('/api/logout');
      setCsrf(res.csrf);
    } catch {
      try {
        const session = await fetchSession();
        if (session.user) {
          const res = await api.post<{ csrf: string }>('/api/logout');
          setCsrf(res.csrf);
        }
      } catch (err) {
        toast(err instanceof Error ? err.message : 'Tidak dapat mengakhiri sesi di server.', 'err');
      }
    }
    resetSplashState();
    setUser(null);
    setNav([]);
    window.location.hash = '';
  }, [resetSplashState, toast]);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setUser((prev) => {
        if (!prev) return prev;
        resetSplashState();
        void fetchSession().catch(() => undefined);
        toast('Sesi berakhir. Silakan login kembali.', 'err');
        return null;
      });
    });
  }, [resetSplashState, toast]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const session = await fetchSession();
        if (!active) return;
        setMaxMb(session.max_upload_mb || 10);
        if (session.user) {
          const categories = await fetchNav();
          if (!active) return;
          setNav(categories);
          consumePendingSplashOnBoot();
          setUser(session.user);
        }
      } catch (err) {
        if (active) {
          setBootError(err instanceof Error ? err.message : 'Tidak dapat memuat aplikasi.');
        }
      } finally {
        if (active) setBooting(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [consumePendingSplashOnBoot]);

  const value = useMemo<AuthContextValue>(
    () => ({
      booting,
      bootError,
      user,
      nav,
      maxMb,
      crumbs,
      activeCatId,
      activeSubId,
      isAdmin: user?.role === 'admin',
      isOperator: user?.role === 'operator',
      canManage: user?.role === 'admin',
      setUser,
      setCrumbs,
      refreshNav,
      completeLogin,
      logout,
    }),
    [
      booting,
      bootError,
      user,
      nav,
      maxMb,
      crumbs,
      activeCatId,
      activeSubId,
      setCrumbs,
      refreshNav,
      completeLogin,
      logout,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
