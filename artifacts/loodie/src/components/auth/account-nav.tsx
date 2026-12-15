import { useClerk, useUser } from '@clerk/react';
import { Link, useLocation } from 'wouter';
import { Award, LogOut, Trophy, Settings, BarChart3, ShieldAlert, UserRound } from 'lucide-react';
import { getGetAdminAnalyticsAccessQueryKey, getGetQuickModerationAccessQueryKey, useGetAdminAnalyticsAccess, useGetQuickModerationAccess } from '@workspace/api-client-react';
import { AccountSettings } from './account-settings';
import { useAccount } from '@/hooks/use-account';
import { basePath, signInHref } from './clerk-config';

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0]?.toUpperCase()).join('') || 'P';
}

export function AccountNav({ mobile = false, onNavigate }: { mobile?: boolean; onNavigate?: () => void }) {
  const [location] = useLocation();
  const onDraughtsPage = location === '/draft' || location.startsWith('/draft/');
  const account = useAccount();
  if (account.kind === 'loading') return <span className="ac-nav-skel" data-testid="status-auth-loading" aria-label="Checking account" />;
  if (account.kind === 'unavailable') {
    return mobile
      ? <p className="ac-mobile-status" data-testid="status-auth-unavailable" role="status">Accounts are temporarily unavailable. Guest play still works.</p>
      : <span className="ac-nav-note" data-testid="status-auth-unavailable" title="Guest play, rules and practice still work.">Accounts offline</span>;
  }
  if (account.kind === 'signed-out') {
    return <Link href={signInHref()} className={mobile ? 'jm-mobile-link ac-mobile-signin' : 'ac-nav-signin'} onClick={onNavigate} data-testid={mobile ? 'mobile-link-sign-in' : 'link-sign-in'}>
      {mobile ? <><UserRound size={17} aria-hidden="true" /><span>Sign in</span></> : 'Sign in'}
    </Link>;
  }
  return <SignedInNav onDraughtsPage={onDraughtsPage} mobile={mobile} onNavigate={onNavigate} />;
}

function SignedInNav({ onDraughtsPage, mobile = false, onNavigate }: { onDraughtsPage: boolean; mobile?: boolean; onNavigate?: () => void }) {
  const { user } = useUser();
  const { signOut } = useClerk();
  const name = user?.firstName || user?.username || user?.primaryEmailAddress?.emailAddress?.split('@')[0] || 'Player';
  const access = useGetAdminAnalyticsAccess({ query: { queryKey: [...getGetAdminAnalyticsAccessQueryKey(), user?.id ?? 'none'], enabled: !!user, staleTime: 5 * 60 * 1000, retry: false, refetchOnWindowFocus: false } });
  const modAccess = useGetQuickModerationAccess({ query: { queryKey: [...getGetQuickModerationAccessQueryKey(), user?.id ?? 'none'], enabled: !!user, staleTime: 5 * 60 * 1000, retry: false, refetchOnWindowFocus: false } });
  if (mobile) {
    return (
      <div className="ac-mobile-account">
        <p className="ac-mobile-heading">Signed in as <strong>{name}</strong></p>
        {modAccess.data?.canRead === true && <Link href="/admin/quick-match" className="jm-mobile-link" onClick={onNavigate} data-testid="mobile-link-admin-quick-match"><ShieldAlert size={17} aria-hidden="true" /><span>Quick Match reports</span></Link>}
        {access.data?.canRead === true && <Link href="/admin/analytics" className="jm-mobile-link" onClick={onNavigate} data-testid="mobile-link-admin-analytics"><BarChart3 size={17} aria-hidden="true" /><span>Owner dashboard</span></Link>}
        <Link href="/profile" className="jm-mobile-link" onClick={onNavigate} data-testid="mobile-link-profile"><UserRound size={17} aria-hidden="true" /><span>Profile</span></Link>
        <Link href="/my-record" className="jm-mobile-link" onClick={onNavigate} data-testid="mobile-link-my-record"><Trophy size={17} aria-hidden="true" /><span>{onDraughtsPage ? 'Ludi record' : 'My record'}</span></Link>
        <Link href={onDraughtsPage ? '/draft/accomplishments' : '/accomplishments'} className="jm-mobile-link" onClick={onNavigate} data-testid="mobile-link-accomplishments"><Award size={17} aria-hidden="true" /><span>{onDraughtsPage ? 'Draughts milestones' : 'Trophies'}</span></Link>
        <details className="ac-mobile-settings">
          <summary className="jm-mobile-link"><Settings size={17} aria-hidden="true" /><span>Account settings</span></summary>
          <div className="ac-mobile-settings-content">
            {user && <AccountSettings key={user.id} userId={user.id} />}
          </div>
        </details>
        <button type="button" className="jm-mobile-link ac-mobile-signout" onClick={() => { onNavigate?.(); void signOut({ redirectUrl: basePath || '/' }); }} aria-label="Sign out" data-testid="mobile-button-sign-out">
          <LogOut size={17} aria-hidden="true" /><span>Sign out</span>
        </button>
      </div>
    );
  }
  return (
    <div className="ac-nav-in">
      {modAccess.data?.canRead === true && <Link href="/admin/quick-match" className="ac-nav-record" aria-label="Quick Match reports" title="Quick Match reports" data-testid="link-admin-quick-match"><ShieldAlert size={15} aria-hidden="true" /><span className="hidden lg:inline">Reports</span></Link>}
      {access.data?.canRead === true && <Link href="/admin/analytics" className="ac-nav-record" aria-label="Owner dashboard" title="Owner dashboard" data-testid="link-admin-analytics"><BarChart3 size={15} aria-hidden="true" /><span className="hidden lg:inline">Dashboard</span></Link>}
      <Link href="/profile" className="ac-nav-record" aria-label="Profile" title="Optional profile" data-testid="link-profile"><UserRound size={15} aria-hidden="true" /><span className="hidden lg:inline">Profile</span></Link>
      <Link href="/my-record" className="ac-nav-record" aria-label={onDraughtsPage ? 'Jamaican Ludi record' : 'My Record'} title={onDraughtsPage ? 'Jamaican Ludi record' : 'My Record'} data-testid="link-my-record"><Trophy size={15} aria-hidden="true" /><span className="hidden sm:inline">{onDraughtsPage ? 'Ludi record' : 'My Record'}</span></Link>
       <Link href={onDraughtsPage ? '/draft/accomplishments' : '/accomplishments'} className="ac-nav-record" aria-label={onDraughtsPage ? 'Draughts milestones' : 'Accomplishments'} title={onDraughtsPage ? 'Draughts milestones' : 'Accomplishments'} data-testid="link-accomplishments"><Award size={15} aria-hidden="true" /><span className="hidden md:inline">Trophies</span></Link>
      <Link href="/profile" className="ac-avatar" title={`${name} — Gameplay stats & profile`} aria-label={`${name} profile and gameplay stats`} data-testid="text-account-initials">{initials(name)}</Link>
      <details className="relative">
        <summary className="ac-nav-record cursor-pointer list-none" aria-label="Account settings" title="Account settings" data-testid="open-account-settings"><Settings size={16} aria-hidden="true" /></summary>
        <div className="absolute right-0 top-full z-50 mt-3 w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-border bg-card p-4 text-card-foreground shadow-xl">
          {user && <AccountSettings key={user.id} userId={user.id} />}
        </div>
      </details>
      <button type="button" className="ac-nav-out" onClick={() => signOut({ redirectUrl: basePath || '/' })} aria-label="Sign out" title="Sign out" data-testid="button-sign-out"><LogOut size={15} aria-hidden="true" /></button>
    </div>
  );
}
