import { useState, type MouseEvent } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { useTheme } from '@/context/ThemeContext';

const THUMB_TRAVEL_PX = 40;

const THUMB_SPRING = {
  type: 'spring' as const,
  stiffness: 420,
  damping: 28,
  mass: 0.85,
};

const HALO_SPRING = {
  type: 'spring' as const,
  stiffness: 320,
  damping: 29,
  mass: 1.05,
};

const ICON_SPRING = {
  type: 'spring' as const,
  stiffness: 360,
  damping: 24,
  mass: 0.8,
};

const SUN_RAYS = [0, 45, 90, 135, 180, 225, 270, 315];

const MOON_DOTS = [
  { cx: 8.2, cy: 9.8, r: 1.25, delay: 0.08 },
  { cx: 12.1, cy: 7.7, r: 1.35, delay: 0.14 },
  { cx: 11.2, cy: 12.6, r: 1.4, delay: 0.2 },
];

export function ThemeToggleSwitch() {
  const { theme, toggleTheme } = useTheme();
  const reduced = useReducedMotion();
  const [hovered, setHovered] = useState(false);
  const isDark = theme === 'dark';

  const thumbX = isDark ? THUMB_TRAVEL_PX : 0;

  function handleToggle(e: MouseEvent<HTMLButtonElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    toggleTheme({
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    });
  }

  return (
    <motion.button
      type="button"
      role="switch"
      aria-checked={isDark}
      aria-label={isDark ? 'Ganti ke mode terang' : 'Ganti ke mode gelap'}
      title={isDark ? 'Mode Gelap (klik untuk Mode Terang)' : 'Mode Terang (klik untuk Mode Gelap)'}
      data-slot="theme-switch"
      onClick={handleToggle}
      onHoverStart={() => setHovered(true)}
      onHoverEnd={() => setHovered(false)}
      whileTap={reduced ? undefined : { scale: 0.96 }}
      transition={{ type: 'spring', stiffness: 520, damping: 28 }}
      className="arsita-theme-switch-vt relative inline-flex h-10 w-[80px] shrink-0 cursor-pointer items-center overflow-hidden rounded-full p-1 select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      style={{
        boxShadow: isDark
          ? '0 2px 8px rgba(0, 0, 0, 0.36), 0 0 0 1px rgba(255, 255, 255, 0.10)'
          : '0 2px 8px rgba(11, 92, 173, 0.16), 0 0 0 1px rgba(11, 92, 173, 0.12)',
      }}
    >
      {/* Daylight sky-blue track base */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-full"
        style={{ background: 'linear-gradient(180deg, #86bdfc 0%, #75b0f7 100%)' }}
      />

      {/* Midnight obsidian track overlay */}
      <motion.span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-full"
        style={{ background: 'linear-gradient(180deg, #111317 0%, #050608 100%)' }}
        initial={false}
        animate={{ opacity: isDark ? 1 : 0 }}
        transition={reduced ? { duration: 0 } : { duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
      />

      {/* 3 concentric stepped halo rings following the thumb */}
      <motion.span
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-[20px] block size-0"
        initial={false}
        animate={{ x: thumbX }}
        transition={reduced ? { duration: 0 } : HALO_SPRING}
      >
        <span
          className="absolute top-1/2 left-1/2 size-[84px] -translate-x-1/2 -translate-y-1/2 rounded-full transition-colors duration-300"
          style={{
            backgroundColor: isDark ? 'rgba(255, 255, 255, 0.085)' : 'rgba(255, 255, 255, 0.16)',
          }}
        />
        <span
          className="absolute top-1/2 left-1/2 size-[65px] -translate-x-1/2 -translate-y-1/2 rounded-full transition-colors duration-300"
          style={{
            backgroundColor: isDark ? 'rgba(255, 255, 255, 0.11)' : 'rgba(255, 255, 255, 0.21)',
          }}
        />
        <span
          className="absolute top-1/2 left-1/2 size-[48px] -translate-x-1/2 -translate-y-1/2 rounded-full transition-colors duration-300"
          style={{
            backgroundColor: isDark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(255, 255, 255, 0.28)',
          }}
        />
      </motion.span>

      {/* Subtle inner depth bevel */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-full"
        style={{
          boxShadow: isDark
            ? 'inset 0 1.5px 3.5px rgba(0, 0, 0, 0.55)'
            : 'inset 0 1.5px 3px rgba(15, 58, 120, 0.16)',
        }}
      />

      {/* Crisp white circular thumb with locked absolute-centered icon layers */}
      <motion.span
        aria-hidden="true"
        data-slot="theme-switch-thumb"
        initial={false}
        animate={{
          x: thumbX,
          scale: hovered && !reduced ? 1.04 : 1,
        }}
        whileTap={reduced ? undefined : { scaleX: 1.12, scaleY: 0.94 }}
        transition={reduced ? { duration: 0 } : THUMB_SPRING}
        className="relative z-10 block size-8 overflow-hidden rounded-full bg-white will-change-transform"
        style={{
          boxShadow: isDark
            ? '0 2px 7px rgba(0, 0, 0, 0.48), 0 1px 2px rgba(0, 0, 0, 0.3)'
            : '0 2px 6px rgba(15, 42, 84, 0.24), 0 1px 2px rgba(15, 42, 84, 0.14)',
        }}
      >
        {/* Sun layer (pinned dead-center) */}
        <motion.span
          className="pointer-events-none absolute inset-0 grid place-items-center will-change-transform"
          initial={false}
          animate={{
            opacity: isDark ? 0 : 1,
            scale: isDark ? 0.45 : 1,
            rotate: isDark ? 75 : hovered && !reduced ? 24 : 0,
          }}
          transition={
            reduced
              ? { duration: 0 }
              : {
                  rotate: ICON_SPRING,
                  scale: ICON_SPRING,
                  opacity: { duration: 0.22, ease: [0.22, 1, 0.36, 1] },
                }
          }
        >
          <svg viewBox="0 0 24 24" className="size-[22px] overflow-visible">
            <defs>
              <radialGradient id="arsita-sun-core" cx="38%" cy="35%" r="65%">
                <stop offset="0%" stopColor="#ffea47" />
                <stop offset="68%" stopColor="#ffd000" />
                <stop offset="100%" stopColor="#f59e0b" />
              </radialGradient>
            </defs>
            <g stroke="#f5a60a" strokeWidth="1.9" strokeLinecap="round">
              {SUN_RAYS.map((deg) => (
                <line
                  key={deg}
                  x1="12"
                  y1="2.8"
                  x2="12"
                  y2="5.1"
                  transform={`rotate(${deg} 12 12)`}
                />
              ))}
            </g>
            <circle cx="12" cy="12" r="4.6" fill="url(#arsita-sun-core)" />
          </svg>
        </motion.span>

        {/* Crescent Moon + 3 Stars layer (pinned dead-center) */}
        <motion.span
          className="pointer-events-none absolute inset-0 grid place-items-center will-change-transform"
          initial={false}
          animate={{
            opacity: isDark ? 1 : 0,
            scale: isDark ? 1 : 0.45,
            rotate: isDark ? (hovered && !reduced ? -10 : 0) : -75,
          }}
          transition={
            reduced
              ? { duration: 0 }
              : {
                  rotate: ICON_SPRING,
                  scale: ICON_SPRING,
                  opacity: { duration: 0.22, ease: [0.22, 1, 0.36, 1] },
                }
          }
        >
          <svg viewBox="0 0 24 24" className="size-[22px] overflow-visible">
            <defs>
              <linearGradient id="arsita-moon-fill" x1="20%" y1="10%" x2="90%" y2="95%">
                <stop offset="0%" stopColor="#464b54" />
                <stop offset="100%" stopColor="#262930" />
              </linearGradient>
            </defs>
            <path
              d="M 15.7 5.4 C 18.8 7.5 19.7 11.9 17.5 15.4 C 15.2 19.1 10.3 20.1 6.7 17.7 C 6.3 17.4 6.5 16.8 7.0 16.9 C 10.2 17.4 13.5 15.6 14.9 12.5 C 16.0 10.1 15.8 7.5 14.9 5.8 C 14.7 5.4 15.3 5.1 15.7 5.4 Z"
              fill="url(#arsita-moon-fill)"
              stroke="#1f2228"
              strokeWidth="0.6"
              strokeLinejoin="round"
            />
            {MOON_DOTS.map((dot, idx) => (
              <motion.circle
                key={idx}
                cx={dot.cx}
                cy={dot.cy}
                r={dot.r}
                fill="#23262c"
                style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
                initial={false}
                animate={{
                  scale: isDark ? 1 : 0,
                  opacity: isDark ? 1 : 0,
                }}
                transition={
                  reduced
                    ? { duration: 0 }
                    : {
                        type: 'spring',
                        stiffness: 520,
                        damping: 20,
                        delay: isDark ? dot.delay : 0,
                      }
                }
              />
            ))}
          </svg>
        </motion.span>
      </motion.span>
    </motion.button>
  );
}
