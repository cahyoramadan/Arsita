import { useEffect, useRef, useState, type ComponentType, type MouseEvent } from 'react';
import { Link } from 'react-router-dom';
import { motion, useReducedMotion } from 'motion/react';
import {
  ArrowRight,
  CalendarBlank,
  Check,
  CheckCircle,
  Clock,
  DownloadSimple,
  Eye,
  FolderOpen,
  Warning,
  type IconProps,
} from '@phosphor-icons/react';
import { api } from '@/lib/api';
import { fmtDateRange } from '@/lib/format';
import { useAuth } from '@/context/AuthContext';
import { useWelcomeMotion } from '@/context/WelcomeMotionContext';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  CategoryIcon,
  EmptyState,
  ErrorAlert,
  LoadingState,
  StatusProgressBar,
} from '@/components/common/StatusUI';
import {
  ARSITA_HOVER_SPRING,
  ARSITA_KPI_SPRING,
  ARSITA_SPRING,
  ARSITA_TAP_SPRING,
  CountUpNumber,
  SplitWords,
} from '@/components/common/MotionPrimitives';
import type { Activity, DashboardData } from '@/types/arsita';

const INITIAL_INCOMPLETE_VISIBLE = 6;
const EASE_OUT_EXPO = [0.22, 1, 0.36, 1] as const;

function CompletionDonut({
  percent,
  complete,
  total,
  active,
}: {
  percent: number;
  complete: number;
  total: number;
  active: boolean;
}) {
  const reduced = useReducedMotion();
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, percent));
  const offset = circumference - (clamped / 100) * circumference;
  const ringColor = clamped === 100 && total > 0 ? 'var(--status-green-solid)' : 'var(--primary)';

  return (
    <div className="relative mx-auto grid size-36 place-items-center">
      <svg className="size-36 -rotate-90" viewBox="0 0 132 132" aria-hidden="true">
        <circle cx="66" cy="66" r={radius} fill="none" stroke="var(--muted)" strokeWidth="12" />
        <motion.circle
          cx="66"
          cy="66"
          r={radius}
          fill="none"
          stroke={ringColor}
          strokeWidth="12"
          strokeLinecap="round"
          strokeDasharray={circumference}
          initial={reduced ? { strokeDashoffset: offset } : { strokeDashoffset: circumference }}
          animate={{ strokeDashoffset: active ? offset : circumference }}
          transition={
            reduced
              ? { duration: 0 }
              : { duration: 0.92, delay: 0.2, ease: [0.16, 1, 0.3, 1] }
          }
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="arsita-kpi text-3xl font-bold leading-none text-foreground">
          <CountUpNumber value={clamped} suffix="%" active={active} delay={0.2} duration={0.86} />
        </span>
        <span className="mt-1 text-[13px] font-medium text-muted-foreground">
          {complete}/{total} selesai
        </span>
      </div>
    </div>
  );
}

function WelcomeBanner({ fullName, active }: { fullName: string; active: boolean }) {
  const reduced = useReducedMotion();
  const [motionState, setMotionState] = useState({ rx: 0, ry: 0, px: 0, py: 0, active: false });

  function handleMouseMove(e: MouseEvent<HTMLElement>) {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    setMotionState({
      rx: Number((-ny * 8).toFixed(2)),
      ry: Number((nx * 12).toFixed(2)),
      px: Number((nx * 24).toFixed(1)),
      py: Number((ny * 14).toFixed(1)),
      active: true,
    });
  }

  function handleMouseLeave() {
    setMotionState({ rx: 0, ry: 0, px: 0, py: 0, active: false });
  }

  return (
    <motion.section
      aria-label="Ringkasan sambutan"
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      initial={reduced ? false : { opacity: 0, y: 34, scale: 0.95, filter: 'blur(8px)' }}
      animate={
        active
          ? { opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }
          : { opacity: 0, y: 34, scale: 0.95, filter: 'blur(8px)' }
      }
      transition={{
        y: { ...ARSITA_SPRING, delay: 0.1 },
        scale: { ...ARSITA_SPRING, delay: 0.1 },
        opacity: { duration: 0.42, ease: EASE_OUT_EXPO, delay: 0.1 },
        filter: { duration: 0.44, ease: EASE_OUT_EXPO, delay: 0.1 },
      }}
      className="arsita-card arsita-welcome-banner relative overflow-visible rounded-2xl border border-border/80 px-6 py-6 text-white sm:px-7 sm:py-6"
    >
      {/* Interactive GPU background layers on the blue side (pointer-reactive, zero infinite loop) */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl" aria-hidden="true">
        {/* One-shot entrance light sheen triggered right after banner lands */}
        {!reduced && (
          <motion.div
            className="absolute inset-y-0 left-0 w-1/2"
            style={{
              background:
                'linear-gradient(105deg, transparent 0%, rgba(255,255,255,0.24) 50%, transparent 100%)',
            }}
            initial={{ opacity: 0, x: '-40%' }}
            animate={
              active
                ? { opacity: [0, 0.72, 0], x: ['-40%', '200%'] }
                : { opacity: 0, x: '-40%' }
            }
            transition={{ duration: 0.96, delay: 0.42, ease: [0.16, 1, 0.3, 1] }}
          />
        )}

        {/* Pointer-reactive radial highlight on the blue region */}
        <div
          className="absolute -top-16 left-8 size-64 rounded-full transition-transform duration-300 ease-out will-change-transform"
          style={{
            background: 'radial-gradient(circle, rgba(92,168,246,0.32) 0%, rgba(92,168,246,0) 70%)',
            transform: `translate3d(${motionState.px * 1.15}px, ${motionState.py * 1.15}px, 0)`,
          }}
        />

        {/* Pointer-reactive geometric BPS statistical ribbons */}
        <svg
          viewBox="0 0 720 180"
          preserveAspectRatio="none"
          className="absolute inset-0 h-full w-full transition-transform duration-300 ease-out will-change-transform"
          style={{
            transform: `translate3d(${-motionState.px * 0.55}px, ${-motionState.py * 0.45}px, 0)`,
          }}
        >
          <path
            d="M-40 155 C 90 110, 195 170, 325 112 C 425 68, 500 102, 595 52"
            fill="none"
            stroke="rgba(255,255,255,0.18)"
            strokeWidth="2"
          />
          <path
            d="M-30 122 C 110 74, 215 138, 355 82 C 445 46, 515 68, 610 22"
            fill="none"
            stroke="rgba(124,192,255,0.22)"
            strokeWidth="1.5"
          />
          <circle cx="148" cy="128" r="3.5" fill="rgba(255,255,255,0.35)" />
          <circle cx="325" cy="112" r="4" fill="rgba(124,192,255,0.45)" />
          <circle cx="465" cy="84" r="3" fill="rgba(255,255,255,0.32)" />
        </svg>

        {/* Secondary parallax depth rings */}
        <div
          className="absolute -bottom-20 left-1/3 size-56 rounded-full border border-white/12 transition-transform duration-300 ease-out will-change-transform"
          style={{
            transform: `translate3d(${motionState.px * 0.7}px, ${motionState.py * 0.6}px, 0)`,
          }}
        />
      </div>

      <div className="relative z-10 flex flex-col justify-between gap-4 sm:pr-48">
        <h1 className="max-w-[28ch] font-display text-[clamp(1.5rem,2.1vw,1.875rem)] font-bold leading-tight text-white drop-shadow-[0_1px_2px_rgba(6,39,82,0.35)]">
          <SplitWords text={`Selamat datang, ${fullName}`} active={active} delay={0.18} stagger={0.075} />
        </h1>
        <motion.div
          className="w-fit"
          initial={reduced ? false : { opacity: 0, y: 14, scale: 0.92 }}
          animate={active ? { opacity: 1, y: 0, scale: 1 } : { opacity: 0, y: 14, scale: 0.92 }}
          transition={{
            y: { type: 'spring', stiffness: 320, damping: 20, delay: 0.36 },
            scale: { type: 'spring', stiffness: 320, damping: 20, delay: 0.36 },
            opacity: { duration: 0.32, ease: EASE_OUT_EXPO, delay: 0.36 },
          }}
          whileHover={reduced ? undefined : { y: -2, scale: 1.03, transition: ARSITA_HOVER_SPRING }}
          whileTap={reduced ? undefined : { scale: 0.96, transition: ARSITA_TAP_SPRING }}
        >
          <Button
            asChild
            className="group min-h-11 rounded-full bg-white px-5 text-sm font-semibold text-[#08336a] shadow-xs hover:bg-sky-50"
          >
            <Link to="/kegiatan">
              <span>Seluruh Kegiatan</span>
              <ArrowRight
                className="size-4 transition-transform duration-200 group-hover:translate-x-1"
                weight="bold"
                aria-hidden="true"
              />
            </Link>
          </Button>
        </motion.div>
      </div>

      {/* Live 3D BPS logo lowered to -top-3 so it breaks out cleanly above the banner */}
      <motion.div
        className="pointer-events-none hidden select-none sm:block sm:absolute sm:right-5 sm:-top-3 sm:z-10"
        style={{ perspective: '700px' }}
        initial={reduced ? false : { opacity: 0, y: 18, scale: 0.9 }}
        animate={active ? { opacity: 1, y: 0, scale: 1 } : { opacity: 0, y: 18, scale: 0.9 }}
        transition={{
          y: { type: 'spring', stiffness: 250, damping: 21, delay: 0.28 },
          scale: { type: 'spring', stiffness: 250, damping: 21, delay: 0.28 },
          opacity: { duration: 0.42, ease: EASE_OUT_EXPO, delay: 0.28 },
        }}
      >
        <img
          src="/asset/logo-bps-3d.png"
          alt="Logo 3D Badan Pusat Statistik"
          width={155}
          height={136}
          fetchPriority="high"
          className="h-[136px] w-auto object-contain transition-transform duration-200 ease-out will-change-transform"
          style={{
            transform: `rotateX(${motionState.rx}deg) rotateY(${motionState.ry}deg) translateY(${motionState.active ? -2 : 0}px)`,
            filter: 'drop-shadow(0 12px 16px rgba(8, 51, 106, 0.28))',
          }}
        />
      </motion.div>
    </motion.section>
  );
}

interface StatCardItem {
  label: string;
  value: number;
  share: number;
  hint: string;
  icon: ComponentType<IconProps>;
  iconTone: string;
  barColor: string;
  valueTone: string;
}

function KpiStatCard({
  item,
  index,
  active,
}: {
  item: StatCardItem;
  index: number;
  active: boolean;
}) {
  const reduced = useReducedMotion();
  const [hovered, setHovered] = useState(false);
  const hasHoveredRef = useRef(false);
  const Icon = item.icon;
  const delay = 0.18 + index * 0.075;

  return (
    <motion.div
      initial={reduced ? false : { opacity: 0, y: 34, scale: 0.93, filter: 'blur(7px)' }}
      animate={
        active
          ? { opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }
          : { opacity: 0, y: 34, scale: 0.93, filter: 'blur(7px)' }
      }
      transition={{
        y: { ...ARSITA_KPI_SPRING, delay },
        scale: { ...ARSITA_KPI_SPRING, delay },
        opacity: { duration: 0.4, ease: EASE_OUT_EXPO, delay },
        filter: { duration: 0.42, ease: EASE_OUT_EXPO, delay },
      }}
      whileHover={reduced ? undefined : { y: -5, scale: 1.018, transition: ARSITA_HOVER_SPRING }}
      whileTap={reduced ? undefined : { y: -2, scale: 0.985, transition: ARSITA_TAP_SPRING }}
      onHoverStart={() => {
        hasHoveredRef.current = true;
        setHovered(true);
      }}
      onHoverEnd={() => setHovered(false)}
      className="h-full will-change-transform"
    >
      <Card className="arsita-hover-card h-full justify-between gap-4 p-4 sm:p-5">
        <div className="flex items-start justify-between gap-2">
          <span className="text-[15px] font-semibold leading-snug text-foreground/85">{item.label}</span>
          <motion.span
            className={`grid size-10 shrink-0 place-items-center rounded-xl ${item.iconTone}`}
            initial={reduced ? false : { opacity: 0, scale: 0.55, rotate: -14 }}
            animate={
              active
                ? hovered && !reduced
                  ? { opacity: 1, scale: 1.14, rotate: -7 }
                  : { opacity: 1, scale: 1, rotate: 0 }
                : { opacity: 0, scale: 0.55, rotate: -14 }
            }
            transition={
              hasHoveredRef.current
                ? { type: 'spring', stiffness: hovered ? 460 : 340, damping: hovered ? 18 : 22, delay: 0 }
                : { type: 'spring', stiffness: 360, damping: 19, delay: delay + 0.1 }
            }
          >
            <Icon className="size-5" weight="duotone" aria-hidden="true" />
          </motion.span>
        </div>

        <div className="space-y-2.5">
          <div className={`arsita-kpi text-3xl font-bold leading-none sm:text-[2.125rem] ${item.valueTone}`}>
            <CountUpNumber value={item.value} active={active} delay={delay + 0.11} duration={0.62} />
          </div>
          <div className="space-y-1.5">
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
              <motion.div
                className="h-full origin-left rounded-full"
                style={{ width: `${item.share}%`, backgroundColor: item.barColor }}
                initial={reduced ? false : { scaleX: 0 }}
                animate={{ scaleX: active ? 1 : 0 }}
                transition={
                  reduced
                    ? { duration: 0 }
                    : { duration: 0.72, delay: delay + 0.15, ease: [0.16, 1, 0.3, 1] }
                }
              />
            </div>
            <p className="truncate text-[13px] font-medium tabular-nums text-muted-foreground">
              {item.hint}
            </p>
          </div>
        </div>
      </Card>
    </motion.div>
  );
}

function IncompleteActivityCard({
  activity,
  index,
  active,
}: {
  activity: Activity;
  index: number;
  active: boolean;
}) {
  const reduced = useReducedMotion();
  const [hovered, setHovered] = useState(false);
  const missing = activity.progress.required_missing;
  const missingText = missing > 0 ? `Kurang ${missing} dokumen wajib` : 'Belum ada dokumen';
  const delay =
    index < INITIAL_INCOMPLETE_VISIBLE
      ? 0.46 + index * 0.075
      : Math.min(index - INITIAL_INCOMPLETE_VISIBLE, 5) * 0.05;

  return (
    <motion.article
      initial={reduced ? false : { opacity: 0, y: 26, scale: 0.95, filter: 'blur(5px)' }}
      animate={
        active
          ? { opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }
          : { opacity: 0, y: 26, scale: 0.95, filter: 'blur(5px)' }
      }
      transition={{
        y: { type: 'spring', stiffness: 270, damping: 21, delay },
        scale: { type: 'spring', stiffness: 270, damping: 21, delay },
        opacity: { duration: 0.38, ease: EASE_OUT_EXPO, delay },
        filter: { duration: 0.4, ease: EASE_OUT_EXPO, delay },
      }}
      whileHover={reduced ? undefined : { y: -4, scale: 1.014, transition: ARSITA_HOVER_SPRING }}
      whileTap={reduced ? undefined : { y: -1, scale: 0.986, transition: ARSITA_TAP_SPRING }}
      onHoverStart={() => setHovered(true)}
      onHoverEnd={() => setHovered(false)}
      className="arsita-hover-card group flex flex-col justify-between gap-3.5 rounded-2xl border border-border/80 bg-background/60 p-4 hover:bg-card will-change-transform"
    >
      <div className="space-y-3">
        <div className="flex items-start gap-3">
          <motion.div
            className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"
            animate={hovered && !reduced ? { scale: 1.1, rotate: 6 } : { scale: 1, rotate: 0 }}
            transition={{ type: 'spring', stiffness: 420, damping: 19 }}
          >
            <CategoryIcon code={activity.category_code} className="size-5" weight="duotone" />
          </motion.div>
          <div className="min-w-0 flex-1">
            <Link
              to={`/kegiatan/${activity.id}`}
              className="line-clamp-2 text-base font-semibold leading-snug text-foreground group-hover:text-primary hover:underline"
            >
              {activity.name}
            </Link>
            <p className="mt-0.5 truncate text-sm text-muted-foreground">{activity.subcategory_name}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Badge
            variant="secondary"
            className="rounded-md bg-muted px-2.5 py-0.5 text-[13px] font-medium text-muted-foreground hover:bg-muted"
          >
            {activity.category_name}
          </Badge>
          <Badge className="rounded-md bg-[var(--status-orange-bg)] px-2.5 py-0.5 text-[13px] font-medium text-[var(--status-orange)] hover:bg-[var(--status-orange-bg)]">
            {missingText}
          </Badge>
        </div>
      </div>

      <div className="space-y-2 border-t border-border/60 pt-3">
        <div className="flex items-center gap-2.5">
          <StatusProgressBar progress={activity.progress} className="flex-1" />
          <span className="text-[13px] font-semibold tabular-nums text-foreground">
            {activity.progress.percent}%
          </span>
        </div>
        <div className="flex items-center justify-between gap-2 text-[13px] text-muted-foreground">
          <span className="inline-flex min-w-0 items-center gap-1.5 tabular-nums">
            <CalendarBlank className="size-4 shrink-0" weight="duotone" aria-hidden="true" />
            <span className="truncate">{fmtDateRange(activity.activity_date, activity.activity_end_date)}</span>
          </span>
          <span className="shrink-0 font-medium tabular-nums">
            {activity.progress.required_done}/{activity.progress.required_total} wajib
          </span>
        </div>
      </div>
    </motion.article>
  );
}

function CompleteActivityRow({
  activity,
  index,
  active,
}: {
  activity: Activity;
  index: number;
  active: boolean;
}) {
  const reduced = useReducedMotion();
  const delay = 0.14 + Math.min(index, 5) * 0.06;

  return (
    <motion.li
      initial={reduced ? false : { opacity: 0, y: 18, scale: 0.98 }}
      whileInView={active ? { opacity: 1, y: 0, scale: 1 } : undefined}
      viewport={{ once: true, amount: 0.15 }}
      transition={{
        y: { type: 'spring', stiffness: 280, damping: 23, delay },
        scale: { type: 'spring', stiffness: 280, damping: 23, delay },
        opacity: { duration: 0.34, ease: EASE_OUT_EXPO, delay },
      }}
      whileHover={reduced ? undefined : { x: 4, transition: ARSITA_HOVER_SPRING }}
      className="flex flex-col gap-2.5 border-b border-border/70 px-5 py-4 transition-colors duration-150 last:border-b-0 hover:bg-muted/40 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[var(--status-green-bg)] text-[var(--status-green)]">
          <CheckCircle className="size-5" weight="duotone" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <Link
            to={`/kegiatan/${activity.id}`}
            className="block truncate text-base font-semibold text-foreground hover:text-primary hover:underline"
          >
            {activity.name}
          </Link>
          <p className="truncate text-[13px] tabular-nums text-muted-foreground">
            {fmtDateRange(activity.activity_date, activity.activity_end_date)} · {activity.subcategory_name}
          </p>
        </div>
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-2 pl-13 sm:pl-0">
        {activity.merged_available ? (
          <>
            <motion.div
              whileHover={reduced ? undefined : { y: -1.5, scale: 1.03, transition: ARSITA_HOVER_SPRING }}
              whileTap={reduced ? undefined : { scale: 0.96, transition: ARSITA_TAP_SPRING }}
            >
              <Button
                asChild
                size="sm"
                variant="outline"
                className="min-h-10 rounded-full px-3.5 text-sm font-semibold"
              >
                <a
                  href={`/api/activities/${activity.id}/merged?inline=1`}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Lihat PDF gabungan"
                >
                  <Eye className="size-4" weight="duotone" aria-hidden="true" />
                  <span>Lihat</span>
                </a>
              </Button>
            </motion.div>
            <motion.div
              whileHover={reduced ? undefined : { y: -1.5, scale: 1.03, transition: ARSITA_HOVER_SPRING }}
              whileTap={reduced ? undefined : { scale: 0.96, transition: ARSITA_TAP_SPRING }}
            >
              <Button
                asChild
                size="sm"
                className="min-h-10 rounded-full bg-[var(--status-green-solid)] px-4 text-sm font-semibold text-white hover:bg-[var(--status-green-solid)]/90"
              >
                <a href={`/api/activities/${activity.id}/merged`} title="Unduh PDF gabungan">
                  <DownloadSimple className="size-4" weight="bold" aria-hidden="true" />
                  <span>Unduh PDF</span>
                </a>
              </Button>
            </motion.div>
          </>
        ) : (
          <Badge className="rounded-full bg-[var(--status-green-bg)] px-3 py-1 text-[13px] font-semibold tabular-nums text-[var(--status-green)] hover:bg-[var(--status-green-bg)]">
            <Check className="mr-1 size-3.5" weight="bold" aria-hidden="true" />
            100%
          </Badge>
        )}
      </div>
    </motion.li>
  );
}

export function HomePage() {
  const { user, nav, setCrumbs } = useAuth();
  const { isHoldingReveal, consumePrefetchedDashboard } = useWelcomeMotion();
  const reduced = useReducedMotion();

  const [initialCache] = useState<DashboardData | null>(() => consumePrefetchedDashboard());
  const [data, setData] = useState<DashboardData | null>(initialCache);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(initialCache === null);
  const [showAllIncomplete, setShowAllIncomplete] = useState(false);

  const readyToReveal = !isHoldingReveal;

  useEffect(() => {
    setCrumbs([{ text: 'Home' }]);
    if (initialCache) return;

    let active = true;
    (async () => {
      try {
        const res = await api.get<DashboardData>('/api/dashboard');
        if (active) setData(res);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Gagal memuat ringkasan.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [initialCache, setCrumbs]);

  if (loading) return <LoadingState label="Memuat ringkasan kegiatan..." />;
  if (error || !data) return <ErrorAlert message={error || 'Gagal memuat data dashboard.'} />;

  const s = data.stats;
  const completionPercent = s.total > 0 ? Math.round((s.complete / s.total) * 100) : 0;
  const visibleIncomplete = showAllIncomplete
    ? data.incomplete
    : data.incomplete.slice(0, INITIAL_INCOMPLETE_VISIBLE);

  const statCards: StatCardItem[] = [
    {
      label: 'Total kegiatan',
      value: s.total,
      share: s.total > 0 ? 100 : 0,
      hint: 'Terdaftar di sistem',
      icon: FolderOpen,
      iconTone: 'bg-primary/12 text-primary',
      barColor: 'var(--primary)',
      valueTone: 'text-foreground',
    },
    {
      label: 'Sedang berjalan',
      value: s.running,
      share: s.total > 0 ? Math.round((s.running / s.total) * 100) : 0,
      hint: s.total > 0 ? `${Math.round((s.running / s.total) * 100)}% dari total` : '0% dari total',
      icon: Clock,
      iconTone: 'bg-sky-500/12 text-sky-700 dark:text-sky-300',
      barColor: 'var(--bps-blue-600)',
      valueTone: 'text-foreground',
    },
    {
      label: 'Belum lengkap',
      value: s.incomplete,
      share: s.total > 0 ? Math.round((s.incomplete / s.total) * 100) : 0,
      hint: s.total > 0 ? `${Math.round((s.incomplete / s.total) * 100)}% perlu dokumen` : '0% perlu dokumen',
      icon: Warning,
      iconTone: 'bg-[var(--status-orange-bg)] text-[var(--status-orange)]',
      barColor: 'var(--status-orange-solid)',
      valueTone: 'text-[var(--status-orange)]',
    },
    {
      label: 'Sudah lengkap',
      value: s.complete,
      share: s.total > 0 ? Math.round((s.complete / s.total) * 100) : 0,
      hint: `${completionPercent}% siap arsip`,
      icon: CheckCircle,
      iconTone: 'bg-[var(--status-green-bg)] text-[var(--status-green)]',
      barColor: 'var(--status-green-solid)',
      valueTone: 'text-[var(--status-green)]',
    },
  ];

  const categorySummary = nav.map((cat) => {
    const count = cat.subcategories.reduce((sum, sub) => sum + (sub.activity_count || 0), 0);
    const singleDefault = cat.subcategories.length === 1 && Boolean(cat.subcategories[0].is_default);
    const href = singleDefault ? `/sub/${cat.subcategories[0].id}` : `/kategori/${cat.id}`;
    return {
      id: cat.id,
      name: cat.name,
      code: cat.code,
      iconKey: cat.icon_key,
      subCount: cat.subcategories.length,
      count,
      share: s.total > 0 ? Math.round((count / s.total) * 100) : 0,
      href,
    };
  });

  return (
    <div className="flex w-full flex-1 flex-col gap-5 sm:gap-6">
      {/* Row 1: Workload Analytics Hero (Welcome + KPI first on mobile/DOM, Donut left on desktop) */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-stretch">
        <div className="flex flex-col justify-between gap-4 lg:col-span-8">
          <WelcomeBanner fullName={user?.full_name || 'Pengguna'} active={readyToReveal} />

          {/* 4 KPI Cards with Motion springs, hover elevation, and number tickers */}
          <section
            aria-label="Ringkasan statistik kegiatan"
            className="grid flex-1 grid-cols-2 gap-4 xl:grid-cols-4"
          >
            {statCards.map((item, idx) => (
              <KpiStatCard key={item.label} item={item} index={idx} active={readyToReveal} />
            ))}
          </section>
        </div>

        <motion.div
          initial={reduced ? false : { opacity: 0, y: 36, scale: 0.94, filter: 'blur(8px)' }}
          animate={
            readyToReveal
              ? { opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }
              : { opacity: 0, y: 36, scale: 0.94, filter: 'blur(8px)' }
          }
          transition={{
            y: { ...ARSITA_SPRING, delay: 0.05 },
            scale: { ...ARSITA_SPRING, delay: 0.05 },
            opacity: { duration: 0.42, ease: EASE_OUT_EXPO, delay: 0.05 },
            filter: { duration: 0.44, ease: EASE_OUT_EXPO, delay: 0.05 },
          }}
          whileHover={reduced ? undefined : { y: -4, scale: 1.008, transition: ARSITA_HOVER_SPRING }}
          className="h-full lg:order-first lg:col-span-4 will-change-transform"
        >
          <Card className="arsita-hover-card h-full justify-between gap-4 p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-lg font-bold text-foreground">Progres Kelengkapan</h2>
                <p className="text-sm text-muted-foreground">Seluruh kegiatan tercatat</p>
              </div>
              <Badge className="rounded-full bg-primary/12 px-3 py-1 text-[13px] font-semibold tabular-nums text-primary hover:bg-primary/12">
                {s.total} total
              </Badge>
            </div>

            <CompletionDonut
              percent={completionPercent}
              complete={s.complete}
              total={s.total}
              active={readyToReveal}
            />

            <div className="grid grid-cols-2 gap-3 border-t border-border/70 pt-3.5">
              <div className="rounded-xl bg-muted/60 px-3.5 py-2.5">
                <div className="text-[13px] font-medium text-muted-foreground">Menunggu dokumen</div>
                <div className="arsita-kpi mt-0.5 text-xl font-bold text-[var(--status-orange)]">
                  {s.incomplete}
                </div>
              </div>
              <div className="rounded-xl bg-muted/60 px-3.5 py-2.5">
                <div className="text-[13px] font-medium text-muted-foreground">Siap arsip</div>
                <div className="arsita-kpi mt-0.5 text-xl font-bold text-[var(--status-green)]">
                  {s.complete}
                </div>
              </div>
            </div>
          </Card>
        </motion.div>
      </div>

      {/* Row 2: Priority Incomplete Activities */}
      <motion.div
        initial={reduced ? false : { opacity: 0, y: 32, scale: 0.97, filter: 'blur(6px)' }}
        animate={
          readyToReveal
            ? { opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }
            : { opacity: 0, y: 32, scale: 0.97, filter: 'blur(6px)' }
        }
        transition={{
          y: { ...ARSITA_SPRING, delay: 0.34 },
          scale: { ...ARSITA_SPRING, delay: 0.34 },
          opacity: { duration: 0.42, ease: EASE_OUT_EXPO, delay: 0.34 },
          filter: { duration: 0.44, ease: EASE_OUT_EXPO, delay: 0.34 },
        }}
      >
        <Card className="gap-5 p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2.5">
                <h2 className="font-display text-lg font-bold text-foreground">
                  <SplitWords
                    text="Kegiatan yang Belum Lengkap"
                    active={readyToReveal}
                    delay={0.41}
                    stagger={0.058}
                  />
                </h2>
                <Badge className="rounded-full bg-[var(--status-orange-bg)] px-2.5 py-0.5 text-[13px] font-semibold tabular-nums text-[var(--status-orange)] hover:bg-[var(--status-orange-bg)]">
                  {s.incomplete}
                </Badge>
              </div>
              <p className="mt-0.5 text-sm text-muted-foreground">
                Klik kegiatan untuk mengunggah dokumen wajib yang masih kurang.
              </p>
            </div>

            <div className="flex items-center gap-2">
              {data.incomplete.length > INITIAL_INCOMPLETE_VISIBLE && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowAllIncomplete((prev) => !prev)}
                  className="min-h-10 rounded-full px-4 text-sm"
                >
                  {showAllIncomplete
                    ? 'Tampilkan ringkas'
                    : `Tampilkan semua (${data.incomplete.length})`}
                </Button>
              )}
              <Link
                to="/kegiatan"
                className="inline-flex min-h-10 items-center rounded-full px-3.5 text-sm font-semibold text-primary transition-colors hover:bg-primary/10"
              >
                Lihat semua
              </Link>
            </div>
          </div>

          {visibleIncomplete.length > 0 ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {visibleIncomplete.map((activity, idx) => (
                <IncompleteActivityCard
                  key={activity.id}
                  activity={activity}
                  index={idx}
                  active={readyToReveal}
                />
              ))}
            </div>
          ) : (
            <EmptyState
              title="Semua kegiatan sudah lengkap"
              hint="Tidak ada kegiatan yang menunggu kelengkapan dokumen."
              icon={<CheckCircle className="size-6 text-[var(--status-green)]" weight="duotone" />}
            />
          )}
        </Card>
      </motion.div>

      {/* Row 3: Scroll-Triggered Asymmetric Bottom Split */}
      <div
        key={readyToReveal ? 'row3-live' : 'row3-hold'}
        className="grid grid-cols-1 gap-5 lg:grid-cols-12"
      >
        <motion.div
          className="lg:col-span-5"
          initial={reduced ? false : { opacity: 0, y: 34, scale: 0.96, filter: 'blur(6px)' }}
          whileInView={
            readyToReveal ? { opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' } : undefined
          }
          viewport={{ once: true, amount: 0.12 }}
          transition={{
            y: ARSITA_SPRING,
            scale: ARSITA_SPRING,
            opacity: { duration: 0.42, ease: EASE_OUT_EXPO },
            filter: { duration: 0.44, ease: EASE_OUT_EXPO },
          }}
        >
          <Card className="h-full gap-4 p-5 sm:p-6">
            <div>
              <h2 className="font-display text-lg font-bold text-foreground">
                <SplitWords text="Kategori Belanja" inView active={readyToReveal} delay={0.08} stagger={0.065} />
              </h2>
              <p className="mt-0.5 text-sm text-muted-foreground">
                Distribusi kegiatan berdasarkan kategori belanja aktif.
              </p>
            </div>

            {categorySummary.length > 0 ? (
              <ul className="space-y-3.5">
                {categorySummary.map((cat, idx) => (
                  <motion.li
                    key={cat.id}
                    initial={reduced ? false : { opacity: 0, y: 18, scale: 0.98 }}
                    whileInView={readyToReveal ? { opacity: 1, y: 0, scale: 1 } : undefined}
                    viewport={{ once: true, amount: 0.15 }}
                    transition={{
                      y: { type: 'spring', stiffness: 280, damping: 23, delay: 0.12 + idx * 0.065 },
                      scale: { type: 'spring', stiffness: 280, damping: 23, delay: 0.12 + idx * 0.065 },
                      opacity: { duration: 0.34, ease: EASE_OUT_EXPO, delay: 0.12 + idx * 0.065 },
                    }}
                    whileHover={reduced ? undefined : { x: 4, transition: ARSITA_HOVER_SPRING }}
                  >
                    <Link
                      to={cat.href}
                      className="group -mx-2 block rounded-xl p-2.5 transition-colors hover:bg-muted/60"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-3">
                          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary transition-transform duration-200 group-hover:scale-105">
                            <CategoryIcon iconKey={cat.iconKey} code={cat.code} className="size-5" weight="duotone" />
                          </span>
                          <div className="min-w-0">
                            <div className="truncate text-[15px] font-semibold text-foreground group-hover:text-primary">
                              {cat.name}
                            </div>
                            <div className="text-[13px] text-muted-foreground">
                              {cat.subCount} subkategori
                            </div>
                          </div>
                        </div>
                        <div className="shrink-0 text-right tabular-nums">
                          <div className="text-base font-bold text-foreground">{cat.count}</div>
                          <div className="text-[13px] text-muted-foreground">{cat.share}%</div>
                        </div>
                      </div>
                      <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                        <motion.div
                          className="h-full origin-left rounded-full bg-primary"
                          style={{ width: `${cat.share}%` }}
                          initial={reduced ? false : { scaleX: 0 }}
                          whileInView={readyToReveal ? { scaleX: 1 } : undefined}
                          viewport={{ once: true, amount: 0.2 }}
                          transition={
                            reduced
                              ? { duration: 0 }
                              : { duration: 0.72, delay: 0.22 + idx * 0.08, ease: [0.16, 1, 0.3, 1] }
                          }
                        />
                      </div>
                    </Link>
                  </motion.li>
                ))}
              </ul>
            ) : (
              <EmptyState
                title="Belum ada kategori belanja"
                hint="Admin dapat menambahkan kategori melalui menu Kategori & Checklist."
              />
            )}
          </Card>
        </motion.div>

        <motion.div
          className="lg:col-span-7"
          initial={reduced ? false : { opacity: 0, y: 34, scale: 0.96, filter: 'blur(6px)' }}
          whileInView={
            readyToReveal ? { opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' } : undefined
          }
          viewport={{ once: true, amount: 0.12 }}
          transition={{
            y: { ...ARSITA_SPRING, delay: 0.08 },
            scale: { ...ARSITA_SPRING, delay: 0.08 },
            opacity: { duration: 0.42, ease: EASE_OUT_EXPO, delay: 0.08 },
            filter: { duration: 0.44, ease: EASE_OUT_EXPO, delay: 0.08 },
          }}
        >
          <Card className="flex h-full flex-col gap-0 overflow-hidden py-0">
            <CardHeader className="flex shrink-0 flex-row items-center justify-between gap-2 border-b border-border/70 px-5 py-4 sm:px-6">
              <div className="flex min-w-0 items-center gap-2.5">
                <CardTitle className="font-display text-lg font-bold">
                  <SplitWords
                    text="Kegiatan yang Sudah Selesai"
                    inView
                    active={readyToReveal}
                    delay={0.14}
                    stagger={0.058}
                  />
                </CardTitle>
                <Badge className="rounded-full bg-[var(--status-green-bg)] px-2.5 py-0.5 text-[13px] font-semibold tabular-nums text-[var(--status-green)] hover:bg-[var(--status-green-bg)]">
                  {s.complete}
                </Badge>
              </div>
              <Link
                to="/kegiatan"
                className="shrink-0 rounded-full px-3.5 py-1.5 text-sm font-semibold text-primary transition-colors hover:bg-primary/10"
              >
                Lihat semua
              </Link>
            </CardHeader>
            <CardContent className="flex flex-1 flex-col p-0">
              {data.complete.length > 0 ? (
                <ul className="arsita-scroll max-h-[380px] overflow-y-auto overflow-x-hidden">
                  {data.complete.map((activity, idx) => (
                    <CompleteActivityRow
                      key={activity.id}
                      activity={activity}
                      index={idx}
                      active={readyToReveal}
                    />
                  ))}
                </ul>
              ) : (
                <div className="flex flex-1 items-center justify-center py-6">
                  <EmptyState
                    title="Belum ada kegiatan yang selesai"
                    hint="Kegiatan dengan seluruh dokumen wajib lengkap akan muncul di sini."
                    icon={<CheckCircle className="size-6 text-muted-foreground" weight="duotone" />}
                  />
                </div>
              )}
            </CardContent>
          </Card>
        </motion.div>
      </div>
    </div>
  );
}
