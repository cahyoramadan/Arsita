import { useEffect, useRef, useState, type ReactNode } from 'react';
import { animate, motion, useReducedMotion, type Transition } from 'motion/react';

export const ARSITA_SPRING: Transition = {
  type: 'spring',
  stiffness: 255,
  damping: 22,
  mass: 0.9,
};

export const ARSITA_FAST_SPRING: Transition = {
  type: 'spring',
  stiffness: 340,
  damping: 27,
  mass: 0.82,
};

export const ARSITA_KPI_SPRING: Transition = {
  type: 'spring',
  stiffness: 270,
  damping: 20,
  mass: 0.88,
};

export const ARSITA_HOVER_SPRING: Transition = {
  type: 'spring',
  stiffness: 400,
  damping: 23,
  mass: 0.72,
};

export const ARSITA_TAP_SPRING: Transition = {
  type: 'spring',
  stiffness: 540,
  damping: 28,
  mass: 0.65,
};

const EASE_OUT_EXPO = [0.22, 1, 0.36, 1] as const;

interface PageRevealProps {
  delay?: number;
  y?: number;
  className?: string;
  children: ReactNode;
}

/** Fast, productivity-first section entrance for operational & admin pages. */
export function PageReveal({ delay = 0, y = 16, className, children }: PageRevealProps) {
  const reduced = useReducedMotion();

  return (
    <motion.div
      className={className}
      initial={reduced ? false : { opacity: 0, y }}
      animate={{ opacity: 1, y: 0 }}
      transition={
        reduced
          ? { duration: 0 }
          : {
              y: { ...ARSITA_FAST_SPRING, delay },
              opacity: { duration: 0.28, ease: EASE_OUT_EXPO, delay },
            }
      }
    >
      {children}
    </motion.div>
  );
}

interface MotionCardItemProps {
  index?: number;
  baseDelay?: number;
  className?: string;
  children: ReactNode;
}

/** Staggered entrance + tactile spring hover/press for clickable grid cards. */
export function MotionCardItem({
  index = 0,
  baseDelay = 0.06,
  className,
  children,
}: MotionCardItemProps) {
  const reduced = useReducedMotion();
  const delay = baseDelay + Math.min(index, 8) * 0.045;

  return (
    <motion.div
      className={className}
      initial={reduced ? false : { opacity: 0, y: 18, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={
        reduced
          ? { duration: 0 }
          : {
              y: { ...ARSITA_FAST_SPRING, delay },
              scale: { ...ARSITA_FAST_SPRING, delay },
              opacity: { duration: 0.28, ease: EASE_OUT_EXPO, delay },
            }
      }
      whileHover={reduced ? undefined : { y: -4, scale: 1.012, transition: ARSITA_HOVER_SPRING }}
      whileTap={reduced ? undefined : { y: -1, scale: 0.988, transition: ARSITA_TAP_SPRING }}
    >
      {children}
    </motion.div>
  );
}

interface MotionActionWrapProps {
  className?: string;
  children: ReactNode;
}

/** Subtle tactile spring hover & press wrapper for primary action and PDF buttons. */
export function MotionActionWrap({ className, children }: MotionActionWrapProps) {
  const reduced = useReducedMotion();

  return (
    <motion.div
      className={className}
      whileHover={reduced ? undefined : { y: -1.5, scale: 1.025, transition: ARSITA_HOVER_SPRING }}
      whileTap={reduced ? undefined : { scale: 0.965, transition: ARSITA_TAP_SPRING }}
    >
      {children}
    </motion.div>
  );
}

interface MotionPillButtonProps {
  layoutGroup: string;
  active: boolean;
  label: string;
  count?: number;
  onClick: () => void;
  className?: string;
}

/** Filter/tab pill with shared-layout sliding indicator (Motion layoutId). */
export function MotionPillButton({
  layoutGroup,
  active,
  label,
  count,
  onClick,
  className = '',
}: MotionPillButtonProps) {
  const reduced = useReducedMotion();

  return (
    <motion.button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      whileTap={reduced ? undefined : { scale: 0.96, transition: ARSITA_TAP_SPRING }}
      className={`relative inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-semibold transition-colors ${
        active
          ? 'border-transparent text-primary-foreground'
          : 'border-border/80 bg-background text-muted-foreground hover:bg-muted hover:text-foreground'
      } ${className}`}
    >
      {active && (
        <motion.span
          layoutId={layoutGroup}
          transition={
            reduced
              ? { duration: 0 }
              : { type: 'spring', stiffness: 460, damping: 34, mass: 0.8 }
          }
          className="absolute inset-0 rounded-full bg-primary shadow-xs"
          aria-hidden="true"
        />
      )}
      <span className="relative z-10">{label}</span>
      {count !== undefined && (
        <span
          className={`relative z-10 rounded-full px-1.5 py-0.5 text-xs tabular-nums transition-colors ${
            active ? 'bg-white/20 text-primary-foreground' : 'bg-muted text-foreground/80'
          }`}
        >
          {count}
        </span>
      )}
    </motion.button>
  );
}

interface SplitWordsProps {
  text: string;
  active?: boolean;
  inView?: boolean;
  delay?: number;
  stagger?: number;
  className?: string;
}

export function SplitWords({
  text,
  active = true,
  inView = false,
  delay = 0,
  stagger = 0.068,
  className,
}: SplitWordsProps) {
  const reduced = useReducedMotion();
  const words = text.trim().split(/\s+/);

  if (reduced) {
    return <span className={className}>{text}</span>;
  }

  return (
    <span className={className}>
      {words.map((word, index) => (
        <span
          key={`${word}-${index}`}
          className="inline-block overflow-hidden align-bottom pb-[0.08em] -mb-[0.08em]"
        >
          {inView ? (
            <motion.span
              className="inline-block will-change-transform"
              initial={{ y: 30, opacity: 0, filter: 'blur(5px)' }}
              whileInView={active ? { y: 0, opacity: 1, filter: 'blur(0px)' } : undefined}
              viewport={{ once: true, amount: 0.25 }}
              transition={{
                y: { type: 'spring', stiffness: 290, damping: 23, mass: 0.85, delay: delay + index * stagger },
                opacity: { duration: 0.34, ease: EASE_OUT_EXPO, delay: delay + index * stagger },
                filter: { duration: 0.36, ease: EASE_OUT_EXPO, delay: delay + index * stagger },
              }}
            >
              {word}
            </motion.span>
          ) : (
            <motion.span
              className="inline-block will-change-transform"
              initial={{ y: 30, opacity: 0, filter: 'blur(5px)' }}
              animate={
                active
                  ? { y: 0, opacity: 1, filter: 'blur(0px)' }
                  : { y: 30, opacity: 0, filter: 'blur(5px)' }
              }
              transition={{
                y: { type: 'spring', stiffness: 290, damping: 23, mass: 0.85, delay: delay + index * stagger },
                opacity: { duration: 0.34, ease: EASE_OUT_EXPO, delay: delay + index * stagger },
                filter: { duration: 0.36, ease: EASE_OUT_EXPO, delay: delay + index * stagger },
              }}
            >
              {word}
            </motion.span>
          )}
          {index < words.length - 1 ? '\u00A0' : null}
        </span>
      ))}
    </span>
  );
}

interface CountUpNumberProps {
  value: number;
  suffix?: string;
  active?: boolean;
  delay?: number;
  duration?: number;
  className?: string;
}

export function CountUpNumber({
  value,
  suffix = '',
  active = true,
  delay = 0,
  duration = 0.72,
  className,
}: CountUpNumberProps) {
  const reduced = useReducedMotion();
  const [display, setDisplay] = useState<number>(reduced ? value : 0);
  const lastValueRef = useRef<number>(0);

  useEffect(() => {
    if (reduced) {
      setDisplay(value);
      lastValueRef.current = value;
      return;
    }
    if (!active) {
      setDisplay(0);
      lastValueRef.current = 0;
      return;
    }
    const startFrom = lastValueRef.current;
    const controls = animate(startFrom, value, {
      duration,
      delay,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (latest) => {
        setDisplay(Math.round(latest));
      },
      onComplete: () => {
        setDisplay(value);
        lastValueRef.current = value;
      },
    });
    return () => {
      controls.stop();
    };
  }, [value, active, delay, duration, reduced]);

  return (
    <span className={className}>
      {display}
      {suffix}
    </span>
  );
}
