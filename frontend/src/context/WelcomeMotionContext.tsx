import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { DashboardData } from '@/types/arsita';

export type SplashStage = 'idle' | 'playing' | 'revealing' | 'done';

const STORAGE_KEY = 'arsita:welcome-splash-pending';
const DESKTOP_MIN_WIDTH = 768;

function canRunDesktopMotion(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.innerWidth < DESKTOP_MIN_WIDTH) return false;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  return true;
}

function consumeSsoWelcomeParam(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const searchParams = new URLSearchParams(window.location.search);
    if (searchParams.get('welcome') === '1') {
      searchParams.delete('welcome');
      const nextSearch = searchParams.toString();
      const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
      window.history.replaceState(null, '', nextUrl);
      return true;
    }
    const hash = window.location.hash || '';
    const qIdx = hash.indexOf('?');
    if (qIdx !== -1) {
      const hashPath = hash.slice(0, qIdx);
      const hashParams = new URLSearchParams(hash.slice(qIdx + 1));
      if (hashParams.get('welcome') === '1') {
        hashParams.delete('welcome');
        const nextHashSearch = hashParams.toString();
        const nextHash = `${hashPath}${nextHashSearch ? `?${nextHashSearch}` : ''}`;
        window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}${nextHash}`);
        return true;
      }
    }
  } catch {
    return false;
  }
  return false;
}

interface WelcomeMotionContextValue {
  stage: SplashStage;
  isHoldingReveal: boolean;
  isSplashVisible: boolean;
  shouldChoreographShell: boolean;
  armWelcomeSplash: () => void;
  consumePendingSplashOnBoot: () => void;
  markRevealing: () => void;
  markFinished: () => void;
  resetSplashState: () => void;
  setPrefetchedDashboard: (data: DashboardData | null) => void;
  consumePrefetchedDashboard: () => DashboardData | null;
}

const WelcomeMotionContext = createContext<WelcomeMotionContextValue | null>(null);

export function WelcomeMotionProvider({ children }: { children: ReactNode }) {
  const [stage, setStage] = useState<SplashStage>('idle');
  const prefetchedDashboardRef = useRef<DashboardData | null>(null);

  const armWelcomeSplash = useCallback(() => {
    if (!canRunDesktopMotion()) {
      try {
        sessionStorage.removeItem(STORAGE_KEY);
      } catch {
        // Ignore storage restrictions
      }
      setStage('idle');
      return;
    }
    try {
      sessionStorage.setItem(STORAGE_KEY, '1');
    } catch {
      // Ignore storage restrictions
    }
    setStage('playing');
  }, []);

  const consumePendingSplashOnBoot = useCallback(() => {
    let pending = consumeSsoWelcomeParam();
    try {
      if (sessionStorage.getItem(STORAGE_KEY) === '1') {
        pending = true;
      }
      sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage restrictions
    }

    if (pending && canRunDesktopMotion()) {
      setStage('playing');
    } else {
      setStage('idle');
    }
  }, []);

  const markRevealing = useCallback(() => {
    try {
      sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage restrictions
    }
    setStage((prev) => (prev === 'playing' ? 'revealing' : prev));
  }, []);

  const markFinished = useCallback(() => {
    try {
      sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage restrictions
    }
    setStage('done');
  }, []);

  const resetSplashState = useCallback(() => {
    prefetchedDashboardRef.current = null;
    try {
      sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage restrictions
    }
    setStage('idle');
  }, []);

  const setPrefetchedDashboard = useCallback((data: DashboardData | null) => {
    prefetchedDashboardRef.current = data;
  }, []);

  const consumePrefetchedDashboard = useCallback(() => {
    const cached = prefetchedDashboardRef.current;
    prefetchedDashboardRef.current = null;
    return cached;
  }, []);

  const value = useMemo<WelcomeMotionContextValue>(
    () => ({
      stage,
      isHoldingReveal: stage === 'playing',
      isSplashVisible: stage === 'playing' || stage === 'revealing',
      shouldChoreographShell: stage === 'playing' || stage === 'revealing',
      armWelcomeSplash,
      consumePendingSplashOnBoot,
      markRevealing,
      markFinished,
      resetSplashState,
      setPrefetchedDashboard,
      consumePrefetchedDashboard,
    }),
    [
      stage,
      armWelcomeSplash,
      consumePendingSplashOnBoot,
      markRevealing,
      markFinished,
      resetSplashState,
      setPrefetchedDashboard,
      consumePrefetchedDashboard,
    ],
  );

  return (
    <WelcomeMotionContext.Provider value={value}>
      {children}
    </WelcomeMotionContext.Provider>
  );
}

export function useWelcomeMotion() {
  const ctx = useContext(WelcomeMotionContext);
  if (!ctx) throw new Error('useWelcomeMotion must be used within WelcomeMotionProvider');
  return ctx;
}
