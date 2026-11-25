import { Link } from 'wouter';
import { BookOpen } from 'lucide-react';
import type { ReactNode } from 'react';

export function Wordmark({ small }: { small?: boolean }) {
  return (
    <span className={small ? 'font-display text-2xl leading-none' : 'font-display text-3xl leading-none'}>
      L<span className="text-primary">o</span>
      <span className="text-[#d9a400]">o</span>die
    </span>
  );
}

export function SiteHeader({ right }: { right?: ReactNode }) {
  return (
    <header className="relative z-10">
      <div className="paint-stripe h-2 w-full" />
      <div className="mx-auto max-w-6xl px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
        <Link href="/" className="flex items-center gap-2" data-testid="link-home">
          <span className="grid grid-cols-2 gap-[2px] w-7 h-7 p-[2px] rounded-md bg-foreground">
            <span className="bg-[#0f8a43] rounded-[2px]" />
            <span className="bg-[#f6c218] rounded-[2px]" />
            <span className="bg-[#1f6fd1] rounded-[2px]" />
            <span className="bg-[#d9342b] rounded-[2px]" />
          </span>
          <Wordmark small />
        </Link>
        <div className="flex items-center gap-2">
          {right}
          <Link
            href="/rules"
            className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold hover:bg-foreground/5"
            data-testid="link-rules"
          >
            <BookOpen className="w-4 h-4" /> Rules
          </Link>
        </div>
      </div>
    </header>
  );
}
