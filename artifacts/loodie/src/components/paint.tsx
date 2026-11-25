import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';
import { cn } from '@/lib/utils';

type Tone = 'green' | 'gold' | 'red' | 'ink' | 'paper';
const TONES: Record<Tone, string> = {
  green: 'bg-[#0f8a43] text-[#fff6e6]',
  gold: 'bg-[#f6c218] text-[#1a1410]',
  red: 'bg-[#d9342b] text-[#fff6e6]',
  ink: 'bg-[#1a1410] text-[#f6e9c9]',
  paper: 'bg-card text-foreground',
};

export function PaintButton({
  tone = 'green',
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: Tone }) {
  return (
    <button
      {...rest}
      className={cn(
        'sticker btn-press inline-flex items-center justify-center gap-2 rounded-xl px-5 py-3 font-bold text-base disabled:opacity-50 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#f6c218]/60',
        TONES[tone],
        className,
      )}
    >
      {children}
    </button>
  );
}

export function PaintInput({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...rest}
      className={cn(
        'w-full rounded-xl border-2 border-foreground bg-[#fffaf0] px-4 py-3 text-base font-semibold placeholder:text-foreground/35 placeholder:font-normal focus:outline-none focus:ring-4 focus:ring-[#f6c218]/50',
        className,
      )}
    />
  );
}

export function ErrorNote({ children, testId }: { children: ReactNode; testId?: string }) {
  return (
    <div role="alert" data-testid={testId} className="flex items-start gap-2 rounded-xl border-2 border-[#d9342b] bg-[#d9342b]/10 px-3 py-2 text-sm font-semibold text-[#9e1f18]">
      <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
      <span>{children}</span>
    </div>
  );
}

export function Label({ children, htmlFor }: { children: ReactNode; htmlFor?: string }) {
  return (
    <label htmlFor={htmlFor} className="block font-mono text-[11px] uppercase tracking-[0.18em] text-foreground/60 mb-1.5">
      {children}
    </label>
  );
}
