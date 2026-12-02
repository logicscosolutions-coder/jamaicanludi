import { useClerk, useUser } from '@clerk/react';
import { Link } from 'wouter';
import { Award, LogOut, Trophy } from 'lucide-react';
import { useAccount } from '@/hooks/use-account';
import { basePath, signInHref } from './clerk-config';

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0]?.toUpperCase()).join('') || 'P';
}

export function AccountNav() {
  const account = useAccount();
  if (account.kind === 'loading') return <span className="ac-nav-skel" data-testid="status-auth-loading" aria-label="Checking account" />;
  if (account.kind === 'unavailable') return <span className="ac-nav-note" data-testid="status-auth-unavailable" title="Guest play, rules and practice still work.">Accounts offline</span>;
  if (account.kind === 'signed-out') return <Link href={signInHref()} className="ac-nav-signin" data-testid="link-sign-in">Sign in</Link>;
  return <SignedInNav />;
}

function SignedInNav() {
  const { user } = useUser();
  const { signOut } = useClerk();
  const name = user?.firstName || user?.username || user?.primaryEmailAddress?.emailAddress?.split('@')[0] || 'Player';
  return (
    <div className="ac-nav-in">
      <Link href="/my-record" className="ac-nav-record" aria-label="My Record" title="My Record" data-testid="link-my-record"><Trophy size={15} aria-hidden="true" /><span className="hidden sm:inline">My Record</span></Link>
      <Link href="/accomplishments" className="ac-nav-record" aria-label="Accomplishments" title="Accomplishments" data-testid="link-accomplishments"><Award size={15} aria-hidden="true" /><span className="hidden md:inline">Trophies</span></Link>
      <span className="ac-avatar" title={name} data-testid="text-account-initials">{initials(name)}</span>
      <button type="button" className="ac-nav-out" onClick={() => signOut({ redirectUrl: basePath || '/' })} aria-label="Sign out" title="Sign out" data-testid="button-sign-out"><LogOut size={15} aria-hidden="true" /></button>
    </div>
  );
}
