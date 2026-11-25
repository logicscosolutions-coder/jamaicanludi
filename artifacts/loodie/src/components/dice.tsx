import { motion, useReducedMotion } from 'framer-motion';
import { cn } from '@/lib/utils';

const PIPS: Record<number, [number, number][]> = {
  1: [[50, 50]],
  2: [[28, 28], [72, 72]],
  3: [[26, 26], [50, 50], [74, 74]],
  4: [[28, 28], [72, 28], [28, 72], [72, 72]],
  5: [[27, 27], [73, 27], [50, 50], [27, 73], [73, 73]],
  6: [[28, 25], [72, 25], [28, 50], [72, 50], [28, 75], [72, 75]],
};

interface DieProps {
  value: number;
  used?: boolean;
  selected?: boolean;
  rollKey?: string | number;
  size?: number;
  className?: string;
  testId?: string;
  /** Stagger the second die so the pair lands like a real throw. */
  index?: number;
}

/**
 * Shows the final value from the engine/server. The tumble is pure motion:
 * no intermediate faces are invented, the real pips are visible as it lands.
 */
export function Die({ value, used, selected, rollKey, size = 64, className, testId, index = 0 }: DieProps) {
  const reduce = useReducedMotion();
  const delay = index * 0.09;
  const label = `Die showing ${value}${used ? ', used' : ''}${selected ? ', selected for this move' : ''}`;
  return (
    <div className={cn('relative shrink-0', className)} style={{ width: size, height: size }} role="img" aria-label={label} data-testid={testId} data-value={value} data-used={used ? 'true' : 'false'}>
      <motion.span
        key={`shadow-${rollKey}`}
        aria-hidden="true"
        className="absolute left-[12%] right-[12%] -bottom-[9%] h-[14%] rounded-full bg-[#163b30]/30 blur-[3px]"
        initial={reduce ? false : { scaleX: 0.4, opacity: 0 }}
        animate={{ scaleX: 1, opacity: used ? 0.15 : 1 }}
        transition={reduce ? { duration: 0 } : { delay: delay + 0.35, duration: 0.3 }}
      />
      <motion.div
        key={rollKey}
        className="w-full h-full"
        initial={reduce ? false : { rotate: index ? 300 : -320, y: -26, x: index ? 14 : -14, scale: 0.55, opacity: 0 }}
        animate={reduce
          ? { opacity: used ? 0.4 : 1 }
          : { rotate: [null, index ? -18 : 16, 0], y: [null, 6, 0], x: 0, scale: [null, 1.08, 1], opacity: used ? 0.4 : 1 }}
        transition={reduce ? { duration: 0 } : { delay, duration: 0.62, times: [0, 0.72, 1], ease: [0.2, 0.8, 0.3, 1], opacity: { duration: 0.25, delay } }}
      >
        <motion.div
          className="w-full h-full"
          animate={{ y: selected && !reduce ? -4 : 0 }}
          transition={{ type: 'spring', stiffness: 400, damping: 22 }}
        >
          <svg viewBox="0 0 100 100" className="w-full h-full" aria-hidden="true">
            <rect x="5" y="9" width="90" height="88" rx="20" fill="#163b30" />
            <rect x="4" y="4" width="92" height="88" rx="20" fill="#fffaea" stroke={selected ? '#e8b952' : '#163b30'} strokeWidth={selected ? 8 : 4.5} />
            <rect x="12" y="10" width="76" height="20" rx="10" fill="#ffffff" opacity=".45" />
            {(PIPS[value] ?? []).map(([x, y], i) => (
              <circle key={i} cx={x} cy={y - 2} r="8.5" fill={value === 6 ? '#c9462f' : '#163b30'} />
            ))}
          </svg>
        </motion.div>
      </motion.div>
      {used && <span aria-hidden="true" className="absolute inset-x-1 top-1/2 h-[3px] -rotate-45 bg-[#163b30]/70 rounded" />}
    </div>
  );
}

export function EmptyDie({ size = 64 }: { size?: number }) {
  return (
    <div
      className="shrink-0 rounded-[20%] border-[3px] border-dashed border-foreground/25 grid place-items-center font-mono text-xs text-foreground/40"
      style={{ width: size, height: size }}
      role="img"
      aria-label="Die not rolled yet"
    >
      ?
    </div>
  );
}
