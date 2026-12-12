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

const THEME_KEY = 'arsita.theme';
const WAVE_DURATION_MS = 900;
const WAVE_PRIMARY_FREQ = 8; // 2 smooth liquid swells across the visible viewport quadrant
const WAVE_SECONDARY_FREQ = 12;
const WAVE_AMPLITUDE = 46;
const WAVE_STEPS = 96;
const WAVE_KEYFRAMES = 44;

export type ThemeMode = 'light' | 'dark';

export interface ThemeTransitionOrigin {
  x: number;
  y: number;
}

interface ThemeContextValue {
  theme: ThemeMode;
  setTheme: (next: ThemeMode, origin?: ThemeTransitionOrigin) => void;
  toggleTheme: (origin?: ThemeTransitionOrigin) => void;
}

type ViewTransitionLike = {
  ready: Promise<void>;
  finished: Promise<void>;
  skipTransition?: () => void;
};

type DocumentWithViewTransition = Document & {
  startViewTransition?: (updateCallback: () => void) => ViewTransitionLike;
};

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

function persistTheme(next: ThemeMode) {
  try {
    localStorage.setItem(THEME_KEY, next);
  } catch {
    // Ignore storage failures in restricted browser modes.
  }
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function easeInOutQuart(t: number): number {
  return t < 0.5 ? 8 * t * t * t * t : 1 - Math.pow(-2 * t + 2, 4) / 2;
}

function computeLiquidWavePoints(
  ox: number,
  oy: number,
  radius: number,
  progress: number,
  amplitude = WAVE_AMPLITUDE,
): Array<[number, number]> {
  const pts: Array<[number, number]> = [];
  const env = Math.sin(Math.min(1, progress) * Math.PI);

  for (let i = 0; i < WAVE_STEPS; i++) {
    const theta = (i / WAVE_STEPS) * Math.PI * 2;
    const wave =
      amplitude *
      env *
      (0.72 * Math.sin(theta * WAVE_PRIMARY_FREQ + progress * 4.8) +
        0.28 * Math.sin(theta * WAVE_SECONDARY_FREQ - progress * 5.8));
    const r = Math.max(0, radius + wave);
    pts.push([ox + Math.cos(theta) * r, oy + Math.sin(theta) * r]);
  }
  return pts;
}

function toCssPolygon(pts: Array<[number, number]>): string {
  return `polygon(${pts.map(([x, y]) => `${x.toFixed(1)}px ${y.toFixed(1)}px`).join(', ')})`;
}

function toSvgClosedShape(pts: Array<[number, number]>): string {
  if (!pts.length) return '';
  return (
    `M ${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)} ` +
    pts
      .slice(1)
      .map(([x, y]) => `L ${x.toFixed(1)} ${y.toFixed(1)}`)
      .join(' ') +
    ' Z'
  );
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeMode>(readInitialTheme);
  const frameRef = useRef<number | null>(null);
  const activeTransitionRef = useRef<ViewTransitionLike | null>(null);
  const fallbackCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    applyThemeAttributes(theme);
  }, [theme]);

  const cleanupOngoing = useCallback(() => {
    if (frameRef.current !== null) {
      cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    }
    if (fallbackCleanupRef.current) {
      fallbackCleanupRef.current();
      fallbackCleanupRef.current = null;
    }
    if (activeTransitionRef.current?.skipTransition) {
      try {
        activeTransitionRef.current.skipTransition();
      } catch {
        // Ignore already-finished transitions
      }
      activeTransitionRef.current = null;
    }
    document.documentElement.classList.remove('theme-switching', 'theme-wave-active');
  }, []);

  useEffect(() => cleanupOngoing, [cleanupOngoing]);

  const commitInstantTheme = useCallback((next: ThemeMode) => {
    const root = document.documentElement;
    root.classList.add('theme-switching');
    applyThemeAttributes(next);
    void window.getComputedStyle(root).color;

    frameRef.current = requestAnimationFrame(() => {
      root.classList.remove('theme-switching');
      frameRef.current = null;
    });

    persistTheme(next);
    setThemeState(next);
  }, []);

  const runFallbackCurtain = useCallback(
    (next: ThemeMode, origin: ThemeTransitionOrigin) => {
      const svgNS = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(svgNS, 'svg');
      const w = window.innerWidth;
      const h = window.innerHeight;
      svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
      svg.setAttribute('aria-hidden', 'true');
      svg.style.cssText =
        'position:fixed;inset:0;width:100vw;height:100dvh;z-index:9999;pointer-events:none;overflow:visible;';

      const path = document.createElementNS(svgNS, 'path');
      path.setAttribute('fill', next === 'dark' ? '#101318' : '#f1f6fc');
      path.setAttribute('opacity', '0.97');
      svg.appendChild(path);
      document.body.appendChild(svg);

      const maxR =
        Math.hypot(Math.max(origin.x, w - origin.x), Math.max(origin.y, h - origin.y)) + 120;
      const sweepMs = Math.round(WAVE_DURATION_MS * 0.56);
      const fadeMs = Math.round(WAVE_DURATION_MS * 0.44);
      const start = performance.now();
      let swapped = false;
      let rafId = 0;

      const teardown = () => {
        if (rafId) cancelAnimationFrame(rafId);
        if (svg.parentNode) svg.parentNode.removeChild(svg);
      };
      fallbackCleanupRef.current = teardown;

      const step = (now: number) => {
        const elapsed = now - start;
        if (elapsed < sweepMs) {
          const t = Math.min(1, elapsed / sweepMs);
          const r = easeInOutQuart(t) * maxR;
          const pts = computeLiquidWavePoints(origin.x, origin.y, r, t, WAVE_AMPLITUDE);
          path.setAttribute('d', toSvgClosedShape(pts));
          rafId = requestAnimationFrame(step);
          return;
        }

        if (!swapped) {
          swapped = true;
          commitInstantTheme(next);
        }

        const fadeT = Math.min(1, (elapsed - sweepMs) / fadeMs);
        path.setAttribute('opacity', ((1 - easeOutCubic(fadeT)) * 0.97).toFixed(3));
        if (fadeT < 1) {
          rafId = requestAnimationFrame(step);
        } else {
          teardown();
          if (fallbackCleanupRef.current === teardown) {
            fallbackCleanupRef.current = null;
          }
        }
      };

      rafId = requestAnimationFrame(step);
    },
    [commitInstantTheme],
  );

  const setTheme = useCallback(
    (next: ThemeMode, origin?: ThemeTransitionOrigin) => {
      cleanupOngoing();

      const reduced =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      if (!origin || reduced || typeof window === 'undefined') {
        commitInstantTheme(next);
        return;
      }

      const doc = document as DocumentWithViewTransition;
      if (typeof doc.startViewTransition !== 'function') {
        runFallbackCurtain(next, origin);
        return;
      }

      const root = document.documentElement;
      const maxR =
        Math.hypot(
          Math.max(origin.x, window.innerWidth - origin.x),
          Math.max(origin.y, window.innerHeight - origin.y),
        ) + 120;

      root.classList.add('theme-wave-active');

      let vt: ViewTransitionLike;
      try {
        vt = doc.startViewTransition(() => {
          root.classList.add('theme-switching');
          applyThemeAttributes(next);
          persistTheme(next);
          flushSync(() => {
            setThemeState(next);
          });
          void window.getComputedStyle(root).color;
          root.classList.remove('theme-switching');
        });
      } catch {
        root.classList.remove('theme-wave-active', 'theme-switching');
        commitInstantTheme(next);
        return;
      }

      activeTransitionRef.current = vt;

      vt.ready
        .then(() => {
          const clipKeyframes: string[] = [];
          for (let k = 0; k <= WAVE_KEYFRAMES; k++) {
            const t = k / WAVE_KEYFRAMES;
            const r = easeOutCubic(t) * maxR;
            const pts = computeLiquidWavePoints(origin.x, origin.y, r, t, WAVE_AMPLITUDE);
            clipKeyframes.push(toCssPolygon(pts));
          }

          root.animate(
            { clipPath: clipKeyframes },
            {
              duration: WAVE_DURATION_MS,
              easing: 'linear',
              pseudoElement: '::view-transition-new(root)',
              fill: 'forwards',
            },
          );
        })
        .catch(() => {
          root.classList.remove('theme-wave-active');
        });

      vt.finished.finally(() => {
        if (activeTransitionRef.current === vt) {
          activeTransitionRef.current = null;
        }
        root.classList.remove('theme-wave-active', 'theme-switching');
      });
    },
    [cleanupOngoing, commitInstantTheme, runFallbackCurtain],
  );

  const toggleTheme = useCallback(
    (origin?: ThemeTransitionOrigin) => {
      setTheme(theme === 'dark' ? 'light' : 'dark', origin);
    },
    [theme, setTheme],
  );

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
