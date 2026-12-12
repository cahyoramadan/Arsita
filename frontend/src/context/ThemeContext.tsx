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

const THEME_KEY = 'arsita.theme';
export type ThemeMode = 'light' | 'dark';

interface ThemeContextValue {
  theme: ThemeMode;
  setTheme: (next: ThemeMode) => void;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function readInitialTheme(): ThemeMode {
  try {
    return localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

function applyThemeAttributes(next: ThemeMode) {
  const root = document.documentElement;
  root.classList.toggle('dark', next === 'dark');
  root.dataset.theme = next;
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeMode>(readInitialTheme);
  const frameRef = useRef<number | null>(null);

  useEffect(() => {
    applyThemeAttributes(theme);
  }, [theme]);

  useEffect(() => {
    return () => {
      if (frameRef.current !== null) {
        cancelAnimationFrame(frameRef.current);
      }
      document.documentElement.classList.remove('theme-switching');
    };
  }, []);

  const setTheme = useCallback((next: ThemeMode) => {
    const root = document.documentElement;
    if (frameRef.current !== null) {
      cancelAnimationFrame(frameRef.current);
    }

    // Suspend transitions on content nodes for a single paint frame so every
    // surface switches in lockstep without staggered tearing or snapshot stutter.
    root.classList.add('theme-switching');
    applyThemeAttributes(next);
    void window.getComputedStyle(root).color;

    frameRef.current = requestAnimationFrame(() => {
      root.classList.remove('theme-switching');
      frameRef.current = null;
    });

    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      // Ignore storage failures in restricted browser modes.
    }

    setThemeState(next);
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme(theme === 'dark' ? 'light' : 'dark');
  }, [theme, setTheme]);

  const value = useMemo<ThemeContextValue>(
    () => ({ theme, setTheme, toggleTheme }),
    [theme, setTheme, toggleTheme],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider');
  return ctx;
}
