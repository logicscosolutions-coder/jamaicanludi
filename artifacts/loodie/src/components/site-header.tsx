import { Link, useLocation } from 'wouter';
import { BookOpen, Medal, Repeat2 } from 'lucide-react';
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
  const [location] = useLocation();
  const onDraughtsPage = location === '/draft' || location.startsWith('/draft/');
  const boardHref = onDraughtsPage ? '/' : '/draft';
  const boardLabel = onDraughtsPage ? 'Ludi' : 'Draughts';
  const boardTitle = onDraughtsPage ? 'Flip board back to Jamaican Ludi' : 'Flip board to Jamaican Draughts';
  const leaderboardHref = onDraughtsPage ? '/draft/leaderboard' : '/leaderboard';
  const leaderboardTitle = onDraughtsPage ? 'Jamaican Draughts leaderboard' : 'Jamaican Ludi leaderboard';

  return (
    <header className={compact ? 'jm-nav' : 'jm-nav jm-site-nav relative z-10'}>
        <Link href="/" className="jm-brand" data-testid="link-home">
          <span className="jm-mark shrink-0" aria-hidden="true">
            <img src={`${import.meta.env.BASE_URL}logo.svg`} width={38} height={38} alt="" />
          </span>
          <Wordmark small />
        </Link>
        <div className="jm-nav-actions flex items-center gap-2">
          {right}
          <Link
            href={boardHref}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold hover:bg-foreground/5"
            aria-label={boardTitle}
            title={boardTitle}
            data-testid="link-nav-draft"
          >
            <Repeat2 className="w-4 h-4" /><span>{boardLabel}</span>
          </Link>
          <Link
            href={leaderboardHref}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold hover:bg-foreground/5"
            aria-label={leaderboardTitle}
            title={leaderboardTitle}
            data-testid="link-leaderboard"
          >
            <Medal className="w-4 h-4" /><span className="hidden sm:inline">Leaders</span>
          </Link>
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
