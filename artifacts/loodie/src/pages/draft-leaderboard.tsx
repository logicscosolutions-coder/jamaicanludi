import { useCallback, useEffect, useState } from 'react';
import { Link } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Medal, Trophy } from 'lucide-react';
import {
  getGetDraftLeaderboardQueryKey,
  getGetMyDraftLeaderboardQueryKey,
  useEnrollDraftLeaderboard,
  useGetDraftLeaderboard,
  useGetMyDraftLeaderboard,
  useWithdrawDraftLeaderboard,
  type DraftLeaderboardEnrollment,
} from '@workspace/api-client-react';
import { SiteHeader } from '@/components/site-header';
import { useAccount } from '@/hooks/use-account';
import { signInHref } from '@/components/auth/clerk-config';
import '@/leaderboard.css';

const PAGE_SIZE = 20;

export default function DraftLeaderboardPage() {
  const account = useAccount();
  const [offset, setOffset] = useState(0);
  const [myAlias, setMyAlias] = useState<{ userId: string; alias: string | null } | null>(null);
  const userId = account.kind === 'signed-in' ? account.userId : null;
  const alias = userId && myAlias?.userId === userId ? myAlias.alias : null;
  const updateAlias = useCallback((value: string | null) => {
    if (userId) setMyAlias({ userId, alias: value });
  }, [userId]);
  return (
    <div className="min-h-[100dvh]">
      <SiteHeader />
      <main className="lb-wrap" data-testid="page-draft-leaderboard">
        <Link href="/draft" className="lb-note inline-flex items-center gap-1 underline">← Jamaican Draughts</Link>
        <header className="lb-hero rise">
          <div className="lb-kicker">Jamaican Draughts</div>
          <h1>Who rules the Draughts board?</h1>
          <p>Verified online wins from adults who separately chose to publish a pseudonymous alias. Ludi results and public-sharing choices are not included.</p>
          <span className="lb-live"><span className="lb-dot" aria-hidden="true" /> Live rankings</span>
        </header>
        <Rankings offset={offset} setOffset={setOffset} myAlias={alias} />
        {account.kind === 'signed-in'
          ? <Enrollment key={account.userId} userId={account.userId} onAlias={updateAlias} />
          : account.kind === 'signed-out'
            ? <section className="lb-card"><h2><Trophy size={18} className="inline mr-1" aria-hidden="true" />Want your alias up here?</h2><p className="lb-note">Sign in to see your private Draughts progress. Adults may separately opt into this public board.</p><p className="mt-3"><Link href={signInHref()} className="lb-btn solid">Sign in</Link></p></section>
            : account.kind === 'loading' ? <div className="lb-skel" role="status" aria-label="Checking account" /> : <div className="lb-err" role="alert">Accounts are not reachable. Public rankings are still available.</div>}
        <p className="lb-note">Only your approved alias and eligible win total appear publicly. You can withdraw at any time. <Link href="/privacy" className="underline">Privacy details</Link>.</p>
      </main>
    </div>
  );
}

function Rankings({ offset, setOffset, myAlias }: { offset: number; setOffset: (value: number) => void; myAlias: string | null }) {
  const query = useGetDraftLeaderboard({ offset }, { query: { queryKey: getGetDraftLeaderboardQueryKey({ offset }), refetchInterval: 30000, refetchOnWindowFocus: true, retry: 1 } });
  const page = query.data;
  return (
    <section className="lb-card" aria-labelledby="draft-lb-title" data-testid="card-draft-rankings">
      <h2 id="draft-lb-title">All-time Draughts wins</h2>
      <p className="lb-note">Only normal verified online wins count. Draws and forfeits do not add leaderboard wins.</p>
      {query.isLoading ? <div className="lb-list mt-3" role="status" aria-label="Loading rankings">{Array.from({ length: 5 }, (_, i) => <div key={i} className="lb-skel" />)}</div>
        : query.isError || !page ? <div className="lb-err mt-3" role="alert">The Draughts ranking could not load. Retry in a moment.<button type="button" className="lb-btn mt-2" onClick={() => void query.refetch()}>Retry</button></div>
          : page.entries.length === 0 ? <div className="lb-empty"><div className="lb-rings" aria-hidden="true" /><p className="font-bold">No one has joined the Draughts board yet.</p><p className="lb-note">The board will show only opted-in adult aliases.</p></div>
            : <>
              <ol className="lb-list mt-3" aria-busy={query.isFetching}>
                {page.entries.map((entry, i) => <li key={entry.alias} className={`lb-row${entry.alias === myAlias ? ' me' : ''}`} style={{ animationDelay: `${i * 25}ms` }}>
                  <span className={`lb-rank${entry.rank <= 3 ? ` r${entry.rank}` : ''}`} aria-label={`Rank ${entry.rank}`}>{entry.rank}</span>
                  <span className="lb-alias">{entry.alias}{entry.alias === myAlias && <span className="lb-note"> (you)</span>}</span>
                  <span className="lb-wins">{entry.wins}<small>{entry.wins === 1 ? 'win' : 'wins'}</small></span>
                </li>)}
              </ol>
              <div className="lb-pager">
                <button type="button" className="lb-btn" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}><ChevronLeft size={16} /> Higher</button>
                <span className="lb-note">{page.offset + 1}–{page.offset + page.entries.length} of {page.total}</span>
                <button type="button" className="lb-btn" disabled={page.nextOffset === null} onClick={() => page.nextOffset !== null && setOffset(page.nextOffset)}>Lower <ChevronRight size={16} /></button>
              </div>
            </>}
    </section>
  );
}

function Enrollment({ userId, onAlias }: { userId: string; onAlias: (alias: string | null) => void }) {
  const queryClient = useQueryClient();
  const key = [...getGetMyDraftLeaderboardQueryKey(), userId] as const;
  const query = useGetMyDraftLeaderboard({ query: { queryKey: key, enabled: !!userId, refetchInterval: 30000, retry: 1 } });
  const enroll = useEnrollDraftLeaderboard();
  const withdraw = useWithdrawDraftLeaderboard();
  const [alias, setAlias] = useState('');
  const [adult, setAdult] = useState(false);
  const [consent, setConsent] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => onAlias(query.data?.enrolled ? query.data.alias : null), [query.data?.enrolled, query.data?.alias, onAlias]);
  const value = query.data;
  const busy = enroll.isPending || withdraw.isPending;

  async function refresh() {
    await queryClient.invalidateQueries({ queryKey: getGetDraftLeaderboardQueryKey() });
    await queryClient.invalidateQueries({ queryKey: key });
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!alias || !adult || !consent || busy) return;
    try {
      const saved = await enroll.mutateAsync({ data: { alias, adultConfirmed: true, publicSharingConsent: true } });
      queryClient.setQueryData<DraftLeaderboardEnrollment>(key, saved);
      setAlias(''); setAdult(false); setConsent(false);
      setMessage({ ok: true, text: `Published as ${saved.alias}. You can change your alias or withdraw at any time.` });
      void refresh();
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : 'Could not save your choice. Refresh the page to check your status.' });
      void refresh();
    }
  }
  async function leave() {
    if (busy || !window.confirm('Withdraw your alias from the public Draughts leaderboard? Private progress stays.')) return;
    try {
      await withdraw.mutateAsync();
      queryClient.setQueryData<DraftLeaderboardEnrollment>(key, old => old ? { ...old, enrolled: false, alias: null, position: null } : old);
      setMessage({ ok: true, text: 'Withdrawn. Your private Draughts results and milestones stay.' });
      void refresh();
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : 'Could not confirm withdrawal. Refresh to check your status.' });
      void refresh();
    }
  }
  if (query.isLoading) return <section className="lb-card" role="status" aria-label="Loading your Draughts enrollment"><div className="lb-skel" /></section>;
  if (!value || query.isError) return <section className="lb-card"><h2>Your Draughts leaderboard choice</h2><p className="lb-err">Your enrollment could not load. <button className="lb-btn" type="button" onClick={() => void query.refetch()}>Retry</button></p><p className="lb-note">You can still withdraw while your status is unavailable.</p><button type="button" className="lb-btn danger" onClick={() => void leave()} disabled={busy}>Withdraw</button></section>;

  return (
    <section className="lb-card" aria-labelledby="draft-lb-enrollment" data-testid="card-draft-enrollment">
      <h2 id="draft-lb-enrollment"><Medal size={18} className="inline mr-1" aria-hidden="true" />Your public Draughts choice</h2>
      {value.enrolled && <div className="lb-me mb-3"><span className="lb-rank">{value.position?.rank ?? '–'}</span><div><div className="lb-alias">{value.alias}</div><div className="lb-note">{value.position ? `Rank ${value.position.rank} · ${value.position.wins} wins` : 'Position updating'}</div></div></div>}
      {!value.enrolled && <p className="lb-note mb-3">You are not listed. Private progress never requires public enrollment.</p>}
      <form onSubmit={submit}>
        <p className="font-bold">{value.enrolled ? 'Change alias' : 'Choose a public alias'}</p>
        <div className="lb-chips" role="radiogroup" aria-label="Draughts alias choices">
          {value.aliasChoices.map(option => <button key={option} type="button" role="radio" aria-checked={alias === option} className="lb-chip" onClick={() => setAlias(option)}>{option}</button>)}
        </div>
        <label className="lb-check"><input type="checkbox" checked={adult} onChange={e => setAdult(e.target.checked)} /><span><b>I am 18 or older.</b> This is my own statement, not age verification. Younger players stay off the public board.</span></label>
        <label className="lb-check"><input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} /><span><b>I consent to publish my alias and verified Draughts wins</b> on this public page.</span></label>
        <div className="lb-preview"><div className="lb-kicker">Will be published</div>{alias ? <p><b>{alias}</b> · {value.eligibleWins} {value.eligibleWins === 1 ? 'win' : 'wins'}</p> : <p className="lb-note">Choose an alias to preview.</p>}<p className="lb-note">No Ludi results, real name, profile answers, game contents or other account activity appear here.</p></div>
        <div className="flex flex-wrap gap-2"><button type="submit" className="lb-btn solid" disabled={!alias || !adult || !consent || busy}>{busy ? 'Saving…' : value.enrolled ? 'Publish new alias' : 'Join the Draughts board'}</button>{value.enrolled && <button type="button" className="lb-btn danger" onClick={() => void leave()} disabled={busy}>Withdraw</button>}</div>
      </form>
      {message && <p className={`${message.ok ? 'lb-ok' : 'lb-err'} mt-3`} role={message.ok ? 'status' : 'alert'}>{message.text}</p>}
      <p className="lb-note mt-3">Draughts public sharing is separate from your Jamaican Ludi leaderboard choice.</p>
    </section>
  );
}
