import { useState } from 'react';
import { Link } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import { useClerk } from '@clerk/react';
import { Trash2 } from 'lucide-react';
import { useDeleteMyAccount } from '@workspace/api-client-react';
import { ReleaseShell } from '@/components/release-shell';
import { SupportContact } from '@/pages/support';
import { useAccount } from '@/hooks/use-account';
import { basePath, signInHref } from '@/components/auth/clerk-config';

const PHRASE = 'DELETE MY ACCOUNT';
type Outcome = null | 'reauth' | 'incomplete' | 'error' | 'deleted';

function statusOf(e: unknown): number | null {
  return typeof e === 'object' && e !== null && 'status' in e && typeof (e as { status: unknown }).status === 'number' ? (e as { status: number }).status : null;
}

function Consequences() {
  return (
    <section className="rl-card" aria-labelledby="dc-h">
      <h2 id="dc-h">What deletion does</h2>
      <ul className="rl-list">
        <li>Permanently deletes your sign-in account. This cannot be undone.</li>
        <li>Unlinks or anonymises your personal records, including your private game record.</li>
        <li>Forfeits any seats linked to your account in tables still in progress.</li>
        <li>Clears earlier activity messages at affected tables to remove personal nicknames.</li>
        <li>Keeps anonymous results so other players' games stay correct.</li>
      </ul>
      <p>Practice games saved in this browser are separate and are not touched. Clear them through your browser data if you wish.</p>
    </section>
  );
}

function SignedInDelete() {
  const { signOut } = useClerk();
  const qc = useQueryClient();
  const del = useDeleteMyAccount();
  const [typed, setTyped] = useState('');
  const [ack, setAck] = useState(false);
  const [outcome, setOutcome] = useState<Outcome>(null);
  const ready = typed.trim() === PHRASE && ack && !del.isPending;

  async function run() {
    setOutcome(null);
    try {
      const res = await del.mutateAsync({ data: { confirm: PHRASE } });
      if (res?.deleted !== true) { setOutcome('incomplete'); return; }
      setOutcome('deleted');
      qc.clear();
      // Server deletion is already confirmed. A sign-out network error must
      // never turn that confirmation into a false "not deleted" response.
      await signOut({ redirectUrl: basePath || '/' }).catch(() => {});
    } catch (e) {
      const s = statusOf(e);
      setOutcome(s === 403 ? 'reauth' : s === 503 ? 'incomplete' : 'error');
    }
  }

  if (outcome === 'deleted') return <div className="rl-card"><div className="rl-ok" role="status" data-testid="status-deleted">Your account has been deleted. Signing you out.</div></div>;

  return (
    <section className="rl-card" aria-labelledby="dd-h">
      <h2 id="dd-h">Delete your account</h2>
      <label className="rl-check"><input type="checkbox" checked={ack} onChange={e => setAck(e.target.checked)} data-testid="checkbox-ack-delete" />I understand this is permanent and the consequences above.</label>
      <label htmlFor="confirm-phrase" style={{ display: 'block', margin: '16px 0 6px', fontWeight: 800, fontSize: 14 }}>Type <code>{PHRASE}</code> to confirm</label>
      <input id="confirm-phrase" className="rl-input" value={typed} onChange={e => setTyped(e.target.value)} autoComplete="off" autoCapitalize="characters" spellCheck={false} data-testid="input-confirm-delete" />
      <div aria-live="polite" style={{ marginTop: 12 }}>
        {outcome === 'reauth' && <div className="rl-err" role="alert">For your security, please sign out, sign in again, then return here to delete.
          <div className="rl-row" style={{ marginTop: 10 }}><button type="button" className="rl-btn rl-btn-ghost" onClick={() => signOut({ redirectUrl: `${basePath}${signInHref()}`.replace(/\/\//g, '/') })} data-testid="button-reauth">Sign out and sign in again</button></div></div>}
        {outcome === 'incomplete' && <div className="rl-err" role="alert" data-testid="status-delete-incomplete">Deletion did not finish. Your account has not been confirmed deleted. Please try again.</div>}
        {outcome === 'error' && <div className="rl-err" role="alert">Something went wrong and nothing has been confirmed deleted. Please try again.</div>}
      </div>
      <div className="rl-row" style={{ marginTop: 14 }}>
        <button type="button" className="rl-btn rl-btn-danger" disabled={!ready} onClick={run} data-testid="button-delete-account">
          <Trash2 size={16} aria-hidden="true" />{del.isPending ? 'Deleting...' : outcome === 'incomplete' || outcome === 'error' ? 'Retry deletion' : 'Permanently delete account'}
        </button>
        <Link href="/user-portal" className="rl-btn rl-btn-ghost" data-testid="link-cancel-delete">Cancel</Link>
      </div>
    </section>
  );
}

export default function DeleteAccountPage() {
  const account = useAccount();
  return (
    <ReleaseShell eyebrow="Account deletion" title={<>Leave the table <span>for good.</span></>}
      deck="You can delete your Jamaican Ludi account at any time. Guest play never needs an account.">
      <Consequences />
      {account.kind === 'signed-in' ? <SignedInDelete /> : account.kind === 'loading' ? (
        <div className="rl-skel" style={{ height: 160 }} aria-label="Checking account" />
      ) : (
        <section className="rl-card" aria-labelledby="so-h">
          <h2 id="so-h">How to delete</h2>
          <ol className="rl-list" style={{ paddingLeft: 20 }}>
            <li>Sign in with the account you want to delete.</li>
            <li>Return to this page.</li>
            <li>Confirm by typing the phrase shown, then delete.</li>
          </ol>
          {account.kind === 'unavailable' && <p className="rl-note">Accounts are unreachable right now. Try again shortly.</p>}
          <div className="rl-row" style={{ marginBottom: 14 }}><Link href={signInHref()} className="rl-btn" data-testid="link-signin-delete">Sign in</Link></div>
          <p>Cannot sign in? Contact support from the email linked to the account.</p>
          <SupportContact />
        </section>
      )}
    </ReleaseShell>
  );
}
