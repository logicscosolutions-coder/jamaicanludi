import { motion } from 'framer-motion';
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
}

export function Die({ value, used, selected, rollKey, size = 64, className, testId }: DieProps) {
  return (
    <motion.div
      key={rollKey}
      initial={{ rotate: -200, scale: 0.4, opacity: 0 }}
      animate={{ rotate: 0, scale: 1, opacity: used ? 0.35 : 1 }}
      transition={{ type: 'spring', stiffness: 220, damping: 14 }}
      className={cn('relative shrink-0', className)}
      style={{ width: size, height: size }}
      data-testid={testId}
    >
      <svg viewBox="0 0 100 100" className="w-full h-full drop-shadow-[0_4px_0_#1a1410]">
        <rect x="4" y="4" width="92" height="92" rx="20" fill="#f7efdc" stroke={selected ? '#f6c218' : '#1a1410'} strokeWidth={selected ? 8 : 5} />
        {(PIPS[value] ?? []).map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r="8.5" fill={value === 6 ? '#d9342b' : '#1a1410'} />
        ))}
      </svg>
      {used && <span className="absolute inset-x-0 top-1/2 h-[3px] -rotate-45 bg-foreground/70 rounded" />}
    </motion.div>
  );
}

export function EmptyDie({ size = 64 }: { size?: number }) {
  return (
    <div
      className="shrink-0 rounded-[20%] border-[3px] border-dashed border-foreground/25 grid place-items-center font-mono text-xs text-foreground/40"
      style={{ width: size, height: size }}
    >
      ?
    </div>
  );
}
