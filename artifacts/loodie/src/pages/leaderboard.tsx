import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, RefreshCw, Trophy } from 'lucide-react';
import {
  useGetLeaderboard, getGetLeaderboardQueryKey,
  useGetMyLeaderboard, getGetMyLeaderboardQueryKey,
  useEnrollLeaderboard, useWithdrawLeaderboard, type LeaderboardEnrollment,
} from '@workspace/api-client-react';
import { SiteHeader } from '@/components/site-header';
import { useAccount } from '@/hooks/use-account';
import { signInHref } from '@/components/auth/clerk-config';
import '@/leaderboard.css';

const PAGE = 20;

function errText(e: unknown): string {
  const s = (e as { status?: number } | null)?.status;
  if (s === 401) return 'Your session ended. Sign in again to continue.';
  if (s === 400 || s === 409 || s === 422) return 'The server did not accept that choice. Refresh your options and try again.';
  return 'We could not confirm whether that change was saved. Your status below is being refreshed; check it before trying again.';
}
function isCertainReject(e: unknown): boolean {
  const s = (e as { status?: number } | null)?.status;
  return typeof s === 'number' && s >= 400 && s < 500;
}

function Rank({ rank }: { rank: number }) {
  return <span className={`lb-rank${rank <= 3 ? ` r${rank}` : ''}`} aria-label={`Rank ${rank}`}>{rank}</span>;
}

function Rankings({ offset, setOffset, myAlias }: { offset: number; setOffset: (n: number) => void; myAlias: string | null }) {
  const q = useGetLeaderboard({ offset }, { query: { queryKey: getGetLeaderboardQueryKey({ offset }), refetchInterval: 30_000, refetchOnWindowFocus: true, retry: 1 } });
  const page = q.data;
  return (
    <section className="lb-card" aria-labelledby="lb-rank-h" data-testid="card-rankings">
      <h2 id="lb-rank-h">All-time first places</h2>
      <p className="lb-note">Verified online wins of adults who chose to appear. Positions can shift while you watch.</p>
      {q.isLoading ? (
        <div className="lb-list mt-3" role="status" aria-label="Loading rankings">{Array.from({ length: 6 }, (_, i) => <div key={i} className="lb-skel" />)}</div>
      ) : q.isError || !page ? (
        <div className="lb-err mt-3" role="alert" data-testid="status-rankings-error">The public ranking could not load. Your enrollment controls below still work.
          <div className="mt-2"><button type="button" className="lb-btn" onClick={() => void q.refetch()} data-testid="button-retry-rankings"><RefreshCw size={15} /> Retry</button></div></div>
      ) : page.entries.length === 0 ? (
        <div className="lb-empty" data-testid="status-rankings-empty"><div className="lb-rings" aria-hidden="true" />
          <p className="font-bold">{page.total === 0 ? 'No one has joined the board yet.' : 'This page is empty now.'}</p>
          <p className="lb-note">{page.total === 0 ? 'Adults with an account can be the first name at the table.' : 'Rankings moved. Head back to the top.'}</p>
          {page.total > 0 && <button type="button" className="lb-btn mt-3" onClick={() => setOffset(0)} data-testid="button-rankings-top">Back to top</button>}
        </div>
      ) : (
        <>
          <ol className="lb-list mt-3" aria-busy={q.isFetching} data-testid="list-rankings">
            {page.entries.map((e, i) => (
              <li key={e.alias} className={`lb-row${e.alias === myAlias ? ' me' : ''}`} style={{ animationDelay: `${i * 25}ms` }} data-testid={`row-rank-${e.alias}`}>
                <Rank rank={e.rank} />
                <span className="lb-alias">{e.alias}{e.alias === myAlias && <span className="lb-note"> (you)</span>}</span>
                <span className="lb-wins">{e.wins}<small>{e.wins === 1 ? 'win' : 'wins'}</small></span>
              </li>
            ))}
          </ol>
          <div className="lb-pager">
            <button type="button" className="lb-btn" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE))} data-testid="button-prev-page"><ChevronLeft size={16} /> Higher</button>
            <span className="lb-note" data-testid="text-page-range">{page.offset + 1}–{page.offset + page.entries.length} of {page.total}</span>
            <button type="button" className="lb-btn" disabled={page.nextOffset === null} onClick={() => page.nextOffset !== null && setOffset(page.nextOffset)} data-testid="button-next-page">Lower <ChevronRight size={16} /></button>
          </div>
        </>
      )}
    </section>
  );
}

function Enrollment({ userId, onChanged, onAlias }: { userId: string; onChanged: () => void; onAlias: (a: string | null) => void }) {
  const qc = useQueryClient();
  const key = [...getGetMyLeaderboardQueryKey(), userId] as const;
  const me = useGetMyLeaderboard({ query: { queryKey: key, enabled: !!userId, refetchInterval: 30_000, refetchOnWindowFocus: true, retry: 1 } });
  const ctl = useRef(new AbortController());
  useLayoutEffect(() => {
    if (ctl.current.signal.aborted) ctl.current = new AbortController();
    const c = ctl.current;
    return () => c.abort();
  }, []);
  const request = { get signal() { return ctl.current.signal; } } as RequestInit;
  const enroll = useEnrollLeaderboard({ request });
  const withdraw = useWithdrawLeaderboard({ request });
  const [alias, setAlias] = useState('');
  const [adult, setAdult] = useState(false);
  const [consent, setConsent] = useState(false);
  const [editing, setEditing] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const d = me.data;
  const onAliasRef = useRef(onAlias); onAliasRef.current = onAlias;
  useEffect(() => { onAliasRef.current(d?.enrolled ? d.alias : null); }, [d?.enrolled, d?.alias]);
  useEffect(() => () => onAliasRef.current(null), []);

  const refresh = async () => {
    await qc.invalidateQueries({ queryKey: getGetLeaderboardQueryKey() });
    await qc.invalidateQueries({ queryKey: key });
  };
  const busy = enroll.isPending || withdraw.isPending;

  async function submit() {
    if (!alias || !adult || !consent || busy) return;
    setMsg(null);
    try {
      const saved = await enroll.mutateAsync({ data: { alias, adultConfirmed: true, publicSharingConsent: true } });
      if (!alive.current) return;
      qc.setQueryData(key, saved);
      setAdult(false); setConsent(false); setEditing(false); setAlias('');
      onChanged(); void refresh();
      setMsg({ ok: true, text: `Published as ${saved.alias ?? alias}. You can change or withdraw any time.` });
    } catch (e) { if (alive.current) { setMsg({ ok: false, text: errText(e) }); if (!isCertainReject(e)) void refresh(); } }
  }
  async function leave() {
    if (busy || !window.confirm('Remove your alias from the public leaderboard? Your games, records and badges stay.')) return;
    setMsg(null);
    try {
      await withdraw.mutateAsync();
      if (!alive.current) return;
      await qc.cancelQueries({ queryKey: key });
      qc.setQueryData<LeaderboardEnrollment>(key, (old) => old ? { ...old, enrolled: false, alias: null, position: null } : old);
      onAliasRef.current(null);
      setEditing(false); setAdult(false); setConsent(false);
      onChanged(); void refresh();
      setMsg({ ok: true, text: 'Withdrawn. Your alias is no longer public. Records and badges are untouched.' });
    } catch (e) { if (alive.current) { setMsg({ ok: false, text: errText(e) }); if (!isCertainReject(e)) void refresh(); } }
  }

  const withdrawBtn = <button type="button" className="lb-btn danger" onClick={() => void leave()} disabled={busy} data-testid="button-withdraw">{withdraw.isPending ? 'Withdrawing' : 'Withdraw from leaderboard'}</button>;

  if (me.isLoading) return <section className="lb-card" role="status" aria-label="Loading your enrollment"><div className="lb-skel" /><div className="lb-skel mt-2" /></section>;
  if (me.isError || !d) return (
    <section className="lb-card" data-testid="card-enroll-error">
      <h2>Your place on the board</h2>
      <div className="lb-err" role="alert">Your enrollment could not load.
        <div className="mt-2 flex flex-wrap gap-2"><button type="button" className="lb-btn" onClick={() => void me.refetch()} data-testid="button-retry-enroll"><RefreshCw size={15} /> Retry</button>{withdrawBtn}</div></div>
      <p className="lb-note mt-2">Withdrawing works even when your status cannot load.</p>
      {msg && <div className={`${msg.ok ? 'lb-ok' : 'lb-err'} mt-3`} role={msg.ok ? 'status' : 'alert'}>{msg.text}</div>}
    </section>
  );

  const showForm = !d.enrolled || editing;
  return (
    <section className="lb-card" aria-labelledby="lb-me-h" data-testid="card-enrollment">
      <h2 id="lb-me-h">Your place on the board</h2>
      {d.enrolled && (
        <div className="lb-me mb-3" data-testid="card-my-position">
          {d.position ? <Rank rank={d.position.rank} /> : <span className="lb-rank" aria-hidden="true">–</span>}
          <div><div className="lb-alias" data-testid="text-my-alias">{d.alias}</div>
            <div className="lb-note" data-testid="text-my-position">{d.position ? `Rank ${d.position.rank} with ${d.position.wins} ${d.position.wins === 1 ? 'win' : 'wins'}` : 'Position updating'}</div></div>
        </div>
      )}
      {!d.enrolled && <p className="lb-note mb-3">You are not on the public board. You can keep playing privately; nothing is published unless you choose it below.</p>}
      {showForm ? (
        <form onSubmit={(e) => { e.preventDefault(); void submit(); }} data-testid="form-enroll">
          <p className="font-bold">{d.enrolled ? 'Choose a new alias' : 'Pick a public alias'}</p>
          {d.aliasChoices.length === 0 ? <p className="lb-note">No aliases are available right now. Refresh to try again.</p> : (
            <div className="lb-chips" role="radiogroup" aria-label="Alias choices">
              {d.aliasChoices.map((a) => <button key={a} type="button" role="radio" aria-checked={alias === a} className="lb-chip" onClick={() => setAlias(a)} data-testid={`chip-alias-${a}`}>{a}</button>)}
            </div>
          )}
          <label className="lb-check"><input type="checkbox" checked={adult} onChange={(e) => setAdult(e.target.checked)} data-testid="checkbox-adult" />
            <span><b>I am 18 or older.</b> This is my own statement; it is not age verification. Players under 18 stay off the board and keep playing privately.</span></label>
          <label className="lb-check"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} data-testid="checkbox-public-consent" />
            <span><b>I consent to publish my alias and lifetime verified win total</b> to anyone who opens this leaderboard.</span></label>
          <div className="lb-preview" aria-live="polite" data-testid="card-publish-preview">
            <div className="lb-kicker" style={{ color: 'hsl(146 74% 24%)' }}>Will be published</div>
            {alias ? <div className="mt-1"><b data-testid="text-preview-alias">{alias}</b> with <b data-testid="text-preview-wins">{d.eligibleWins}</b> {d.eligibleWins === 1 ? 'win' : 'wins'}</div> : <div className="lb-note mt-1">Choose an alias to preview.</div>}
            <p className="lb-note mt-2">Counts your existing verified first places in normal online games, including tables with computer players. Practice, guest games and forfeit wins never count. Nothing else (profile answers, usage stats, table sharing) is published.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="submit" className="lb-btn solid" disabled={!alias || !adult || !consent || busy} data-testid="button-enroll">{enroll.isPending ? 'Publishing' : d.enrolled ? 'Publish new alias' : 'Join the leaderboard'}</button>
            {d.enrolled && <button type="button" className="lb-btn" onClick={() => { setEditing(false); setAdult(false); setConsent(false); }} data-testid="button-cancel-alias">Cancel</button>}
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2"><button type="button" className="lb-btn gold" onClick={() => { setEditing(true); setAlias(''); }} data-testid="button-change-alias">Change alias</button></div>
      )}
      {d.enrolled && <div className="mt-3">{withdrawBtn}<p className="lb-note mt-2">Withdrawing only removes your public entry. Records and badges stay.</p></div>}
      {msg && <div className={`${msg.ok ? 'lb-ok' : 'lb-err'} mt-3`} role={msg.ok ? 'status' : 'alert'} data-testid="status-enroll-message">{msg.text}</div>}
    </section>
  );
}

export default function LeaderboardPage() {
  const account = useAccount();
  const [offset, setOffset] = useState(0);
  const [mine, setMine] = useState<{ userId: string; alias: string | null } | null>(null);
  const uid = account.kind === 'signed-in' ? account.userId : null;
  const myAlias = uid && mine?.userId === uid ? mine.alias : null;
  return (
    <div className="min-h-[100dvh]">
      <SiteHeader />
      <main className="lb-wrap" data-testid="page-leaderboard">
        <header className="lb-hero rise">
          <div className="lb-kicker">Jamaican Ludi leaderboard</div>
          <h1>Who rules the table</h1>
          <p>Lifetime first places from real online games. Anyone can look; only adults who opt in appear.</p>
          <span className="lb-live"><span className="lb-dot" aria-hidden="true" /> Live, refreshes every 30 seconds</span>
        </header>
        <Rankings offset={offset} setOffset={setOffset} myAlias={myAlias} />
        {account.kind === 'signed-in' ? <Enrollment key={account.userId} userId={account.userId} onChanged={() => setOffset(0)} onAlias={(a) => setMine({ userId: account.userId, alias: a })} />
          : account.kind === 'signed-out' ? <section className="lb-card"><h2><Trophy size={18} className="inline mr-1" aria-hidden="true" />Want your name up here?</h2><p className="lb-note">Adults with an optional account can choose to appear. Viewing never needs an account.</p><p className="mt-3"><Link href={signInHref()} className="lb-btn solid" data-testid="link-leaderboard-sign-in">Sign in</Link></p></section>
          : account.kind === 'loading' ? <div className="lb-skel" role="status" aria-label="Checking account" />
          : <div className="lb-err" role="alert">Accounts are not reachable right now. The public ranking still shows above.</div>}
        <p className="lb-note">Read how this works on the <Link href="/privacy" className="underline" data-testid="link-leaderboard-privacy">privacy page</Link>.</p>
      </main>
    </div>
  );
}
