import { SignIn, SignUp } from '@clerk/react';
import { Link } from 'wouter';
import { useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import type { ReactNode } from 'react';
import { basePath } from '@/components/auth/clerk-config';
import { useAccount } from '@/hooks/use-account';

function AuthFrame({ children, kicker, line }: { children: ReactNode; kicker: string; line: string }) {
  const account = useAccount();
  return (
    <div className="ac-auth" data-testid="page-auth">
      <aside className="ac-auth-side">
        <Link href="/" className="ac-auth-back" data-testid="link-auth-home"><ArrowLeft size={16} aria-hidden="true" /> Jamaican Ludi</Link>
        <div>
          <p className="ac-kicker">{kicker}</p>
          <h1 className="ac-auth-title">{line}</h1>
          <ul className="ac-auth-notes">
            <li>Your verified online results follow you to any device.</li>
            <li>Guest play still works without an account.</li>
            <li>Your colour preference stays on this browser only.</li>
          </ul>
        </div>
        <div className="ac-auth-board" aria-hidden="true"><span /><span /><span /><span /></div>
      </aside>
      <main className="ac-auth-main">
        {account.kind === 'loading' && <p role="status">Loading secure sign-in…</p>}
        {account.kind === 'unavailable'
          ? <div role="alert"><h2>Accounts are not reachable right now.</h2><p>Your guest games and invitations still work.</p><button type="button" onClick={() => window.location.reload()}>Try again</button><p><Link href="/">Play as a guest</Link></p></div>
          : children}
      </main>
    </div>
  );
}

export function SignInPage() {
  return (
    <AuthFrame kicker="Pull up a chair" line="Your corner remembers you.">
      {/* path must be the full browser path — Clerk reads window.location.pathname directly */}
      <SignIn routing="path" path={`${basePath}/sign-in`} signUpUrl={`${basePath}/sign-up`} />
    </AuthFrame>
  );
}

export function SignUpPage() {
  // Answer lives only in memory for this visit; never stored or sent.
  const [age, setAge] = useState<'ask' | 'adult' | 'minor'>('ask');
  const gate = age !== 'adult';
  return (
    <AuthFrame kicker="New at the table" line="Keep every win on the books.">
      {gate ? (age === 'minor' ? (
        <div className="ac-age" role="status" data-testid="status-signup-minor">
          <h2 className="text-xl font-extrabold">Play as a guest</h2>
          <p className="mt-2">Accounts are for adults for now. You can still play every game as a guest. Nothing about your age was saved.</p>
          <p className="mt-4 flex flex-wrap gap-2"><Link href="/" className="ad-btn solid" data-testid="link-signup-guest-continue">Play as a guest</Link>
            <button type="button" className="ad-btn" onClick={() => setAge('ask')} data-testid="button-signup-back">Back</button></p>
        </div>
      ) : (
        <div className="ac-age" data-testid="gate-signup-age">
          <h2 className="text-xl font-extrabold">Before you create an account</h2>
          <p className="mt-2">How old are you? This is a self-declaration for this screen only. It is not an age check or parental control.</p>
          <div className="pf-gate">
            <button type="button" onClick={() => setAge('adult')} data-testid="button-signup-adult-continue">18 or older</button>
            <button type="button" onClick={() => setAge('minor')} data-testid="button-signup-minor">Under 18</button>
          </div>
          <p className="ad-note">This answer is not saved. Already have an account? <Link href="/sign-in" className="underline">Sign in</Link></p>
        </div>
      )) : (
        <SignUp routing="path" path={`${basePath}/sign-up`} signInUrl={`${basePath}/sign-in`} fallbackRedirectUrl={`${basePath}/profile`} />
      )}
    </AuthFrame>
  );
}
