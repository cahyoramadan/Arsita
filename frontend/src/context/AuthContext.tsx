import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { flushSync } from 'react-dom';
import { api, fetchNav, fetchSession, setCsrf, setUnauthorizedHandler } from '@/lib/api';
import { useToast } from '@/context/ToastContext';
import type { NavCategory, User } from '@/types/arsita';

const THEME_KEY = 'arsita.theme';
export type ThemeMode = 'light' | 'dark';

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
  theme: ThemeMode;
  crumbs: BreadcrumbItem[];
  activeCatId: number | null;
  activeSubId: number | null;
  isAdmin: boolean;
  isPic: boolean;
  isOperator: boolean;
  canManage: boolean;
  setTheme: (next: ThemeMode) => void;
  toggleTheme: () => void;
  setUser: (user: User | null) => void;
  setCrumbs: (items: BreadcrumbItem[], active?: { catId?: number | null; subId?: number | null }) => void;
  refreshNav: () => Promise<NavCategory[]>;
  completeLogin: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function readInitialTheme(): ThemeMode {
  try {
    return localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const { toast } = useToast();
  const [booting, setBooting] = useState(true);
  const [bootError, setBootError] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [nav, setNav] = useState<NavCategory[]>([]);
  const [maxMb, setMaxMb] = useState(10);
  const [theme, setThemeState] = useState<ThemeMode>(readInitialTheme);
  const [crumbs, setCrumbsState] = useState<BreadcrumbItem[]>([{ text: 'Home' }]);
  const [activeCatId, setActiveCatId] = useState<number | null>(null);
  const [activeSubId, setActiveSubId] = useState<number | null>(null);
  const themeTimerRef = useRef<number | null>(null);

  const commitTheme = useCallback((next: ThemeMode) => {
    const root = document.documentElement;
    root.classList.toggle('dark', next === 'dark');
    root.dataset.theme = next;
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      // Ignore storage failures in restricted browser modes.
    }
    setThemeState(next);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    root.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    return () => {
      if (themeTimerRef.current !== null) window.clearTimeout(themeTimerRef.current);
    };
  }, []);

  const transitionTheme = useCallback(
    (next: ThemeMode) => {
      const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      if (reduceMotion) {
        commitTheme(next);
        return;
      }
      // Prefer View Transitions API for a single GPU crossfade without per-node repaints.
      const doc = document as Document & {
        startViewTransition?: (callback: () => void) => { finished: Promise<void> };
      };
      if (typeof doc.startViewTransition === 'function') {
        doc.startViewTransition(() => {
          flushSync(() => {
            commitTheme(next);
          });
        });
        return;
      }
      const root = document.documentElement;
      if (themeTimerRef.current !== null) window.clearTimeout(themeTimerRef.current);
      root.classList.add('theme-transitioning');
      commitTheme(next);
      themeTimerRef.current = window.setTimeout(() => {
        root.classList.remove('theme-transitioning');
        themeTimerRef.current = null;
      }, 240);
    },
    [commitTheme],
  );

  const setTheme = useCallback(
    (next: ThemeMode) => {
      transitionTheme(next);
    },
    [transitionTheme],
  );

  const toggleTheme = useCallback(() => {
    transitionTheme(theme === 'dark' ? 'light' : 'dark');
  }, [theme, transitionTheme]);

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
    setUser(session.user);
    setMaxMb(session.max_upload_mb || 10);
    if (session.user) {
      await refreshNav();
    }
  }, [refreshNav]);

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
    setUser(null);
    setNav([]);
    window.location.hash = '';
  }, [toast]);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setUser((prev) => {
        if (!prev) return prev;
        void fetchSession().catch(() => undefined);
        toast('Sesi berakhir. Silakan login kembali.', 'err');
        return null;
      });
    });
  }, [toast]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const session = await fetchSession();
        if (!active) return;
        setMaxMb(session.max_upload_mb || 10);
        if (session.user) {
          setUser(session.user);
          const categories = await fetchNav();
          if (active) setNav(categories);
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
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      booting,
      bootError,
      user,
      nav,
      maxMb,
      theme,
      crumbs,
      activeCatId,
      activeSubId,
      isAdmin: user?.role === 'admin',
      isPic: user?.role === 'pic',
      isOperator: user?.role === 'operator',
      canManage: user?.role === 'admin' || user?.role === 'pic',
      setTheme,
      toggleTheme,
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
      theme,
      crumbs,
      activeCatId,
      activeSubId,
      setTheme,
      toggleTheme,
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
