import { Link } from 'wouter';
import { BookOpen } from 'lucide-react';
import type { ReactNode } from 'react';
import { AccountNav } from '@/components/auth/account-nav';

export function Wordmark({ small }: { small?: boolean }) {
  return (
    <span className={small ? 'text-[19px] font-bold leading-none tracking-tight whitespace-nowrap' : 'text-2xl font-bold leading-none tracking-tight whitespace-nowrap'}>
      Jamaican Ludi
    </span>
  );
}

export function SiteHeader({ right, compact = false }: { right?: ReactNode; compact?: boolean }) {
  return (
    <header className={compact ? 'jm-nav' : 'jm-nav jm-site-nav relative z-10'}>
        <Link href="/" className="jm-brand" data-testid="link-home">
          <span className="jm-mark shrink-0" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none"><path d="M4 12h16M12 4v16" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /><circle cx="12" cy="12" r="7.6" stroke="currentColor" strokeWidth="1.5" /><circle cx="12" cy="12" r="2.1" fill="#e9bb58" /></svg>
          </span>
          <Wordmark small />
        </Link>
        <div className="jm-nav-actions flex items-center gap-2">
          {right}
          <Link
            href="/rules"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold hover:bg-foreground/5"
            aria-label="Game rules"
            title="Game rules"
            data-testid="link-rules"
          >
            <BookOpen className="w-4 h-4" /><span className="hidden sm:inline">Rules</span>
          </Link>
          <AccountNav />
        </div>
    </header>
  );
}
