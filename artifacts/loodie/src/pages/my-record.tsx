import { useMemo, useState } from 'react';
import { Link } from 'wouter';
import { ArrowLeft, Award, Bot, Clock, Lock, RefreshCw, Users } from 'lucide-react';
import { type PersonalResult, type PlayerRecord } from '@workspace/api-client-react';
import { useRecordHistory } from '@/hooks/use-record-history';
import { SiteHeader } from '@/components/site-header';
import { UnfinishedRoundActions } from '@/components/unfinished-round-actions';
import { useAccount } from '@/hooks/use-account';
import { signInHref } from '@/components/auth/clerk-config';
import { colorOf, errorMessage, errorStatus } from '@/lib/game';

export default function MyRecordPage() {
  const account = useAccount();
  return (
    <div className="jm-shell ac-page">
      <SiteHeader compact />
      <main>
        <Link href="/" className="ac-back" data-testid="link-record-back"><ArrowLeft size={15} aria-hidden="true" /> Back to the table</Link>
        <header className="ac-head">
          <p className="ac-kicker">Private ledger</p>
          <h1 className="ac-title">My Record</h1>
          <p className="ac-deck">Verified online rounds only. Practice games and guest seats are not counted. Only you can see this page.</p>
          <Link href="/accomplishments" className="ac-rs-btn" style={{ marginTop: 12, display: 'inline-flex', gap: 6 }} data-testid="link-record-accomplishments"><Award size={15} aria-hidden="true" /> Milestones, streaks and daily goals</Link>
        </header>
        {account.kind === 'loading' && <RecordSkeleton />}
        {account.kind === 'unavailable' && <Panel testid="state-record-auth-error" title="Accounts are not reachable right now." body="Your record is safe. Rooms, rules and practice still work as a guest. Try again in a moment." retry={() => window.location.reload()} />}
        {account.kind === 'signed-out' && <Panel testid="state-record-signed-out" title="Sign in to see your record." body="Records belong to an account and follow you across devices. Guest play keeps working without one." link={{ href: signInHref(), label: 'Sign in' }} />}
        {account.kind === 'signed-in' && <RecordBody key={account.userId} userId={account.userId} />}
      </main>
    </div>
  );
}

function RecordBody({ userId }: { userId: string }) {
  const q = useRecordHistory(userId);
  if (q.isLoading) return <RecordSkeleton />;
  if (errorStatus(q.error) === 401 || !q.record) {
    const s = errorStatus(q.error);
    if (s === 401) return <Panel testid="state-record-signed-out" title="Your session ended." body="Sign in again to load your record." link={{ href: signInHref(), label: 'Sign in' }} />;
    return <Panel testid="state-record-error" title="The ledger would not open." body={errorMessage(q.error)} retry={() => q.refetch()} />;
  }
  return <Record record={q.record} history={{
    hasMore: q.hasNextPage, loading: q.isFetchingNextPage, busy: q.isFetching,
    error: q.isError ? errorMessage(q.error) : null,
    load: () => { void q.fetchNextPage({ cancelRefetch: false }); },
    retry: () => { void (q.isFetchNextPageError ? q.fetchNextPage({ cancelRefetch: false }) : q.refetch()); },
  }} />;
}

const tiles: { key: keyof PlayerRecord['summary']; label: string; note: string }[] = [
  { key: 'matchesPlayed', label: 'Rounds played', note: 'Verified online rounds' },
  { key: 'normalWins', label: 'First places', note: 'All four home, first' },
  { key: 'podiumFinishes', label: 'Podium finishes', note: 'All four home in the top three' },
  { key: 'completedFinishes', label: 'All four home', note: 'Any place' },
  { key: 'forfeitWins', label: 'Forfeit wins', note: 'Others left the table' },
  { key: 'unfinishedMatches', label: 'Unfinished', note: 'No personal finish yet' },
];

type HistoryControls = { hasMore: boolean; loading: boolean; busy: boolean; error: string | null; load: () => void; retry: () => void };

function initialRecordTab(): 'human' | 'cpu' | 'unfinished' {
  if (typeof window === 'undefined') return 'human';
  const param = new URLSearchParams(window.location.search).get('tab');
  if (param === 'unfinished' || param === 'cpu' || param === 'human') return param;
  return 'human';
}

function Record({ record, history }: { record: PlayerRecord; history: HistoryControls }) {
  const [tab, setTab] = useState<'human' | 'cpu' | 'unfinished'>(initialRecordTab);
  const split = useMemo(() => ({
    human: record.recentResults.filter(r => !r.hasCpu),
    cpu: record.recentResults.filter(r => r.hasCpu),
    unfinished: record.recentResults.filter(r => r.finishKind === 'unfinished' && !r.tableFinished),
  }), [record.recentResults]);
  const list = split[tab];
  const earned = record.achievements.filter(a => a.earnedAt).length;
  return (
    <div className="ac-record rise" data-testid="state-record-ready">
      <section className="ac-tiles" aria-label="Totals">
        {tiles.map((t, i) => {
          const isUnfinishedTile = t.key === 'unfinishedMatches' && record.summary[t.key] > 0;
          if (isUnfinishedTile) {
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => {
                  setTab('unfinished');
                  document.getElementById('round-history-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }}
                className="ac-tile ac-tile-clickable"
                data-testid={`stat-${t.key}`}
              >
                <span className="ac-tile-n">{record.summary[t.key]}</span>
                <span className="ac-tile-l">{t.label}</span>
                <span className="ac-tile-s">Tap to resume or invite players</span>
              </button>
            );
          }
          return (
            <div key={t.key} className={`ac-tile${i === 0 ? ' ac-tile-lead' : ''}`} data-testid={`stat-${t.key}`}>
              <span className="ac-tile-n">{record.summary[t.key]}</span>
              <span className="ac-tile-l">{t.label}</span>
              <span className="ac-tile-s">{t.note}</span>
            </div>
          );
        })}
      </section>

      <section className="ac-section">
        <div className="ac-section-head"><h2>Badges</h2><span className="ac-mono" data-testid="text-badges-earned">{earned} of {record.achievements.length} earned</span></div>
        {record.achievements.length === 0 ? <p className="ac-empty">No badges defined yet.</p> : (
          <div className="ac-badges">
            {record.achievements.map(a => {
              const done = !!a.earnedAt;
              const pct = Math.min(100, a.target ? (a.progress / a.target) * 100 : 0);
              return (
                <article key={a.id} className={`ac-badge${done ? ' is-earned' : ''}`} data-testid={`badge-${a.id}`}>
                  <div className="ac-badge-seal" aria-hidden="true">{done ? <svg viewBox="0 0 24 24" width="22" height="22"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg> : <Lock size={18} />}</div>
                  <div className="ac-badge-body">
                    <span className="ac-badge-state" data-testid={`status-badge-${a.id}`}>{done ? 'Earned' : 'Locked'}</span>
                    <h3>{a.title}</h3>
                    <p>{a.description}</p>
                    <div className="ac-bar"><span style={{ transform: `scaleX(${pct / 100})` }} /></div>
                    <span className="ac-mono ac-badge-prog" data-testid={`text-badge-progress-${a.id}`}>
                      {done ? `Earned ${fmtDate(a.earnedAt!)}` : `${a.progress} of ${a.target} so far`}
                    </span>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section className="ac-section" id="round-history-section">
        <div className="ac-section-head">
          <h2>Round history</h2>
          <span className="ac-mono">{record.recentResults.length} results loaded · totals and badges include all rounds</span>
        </div>
        <div className="ac-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={tab === 'human'} onClick={() => setTab('human')} data-testid="tab-results-human"><Users size={15} aria-hidden="true" /> Friends only <em>{split.human.length}</em></button>
          <button type="button" role="tab" aria-selected={tab === 'cpu'} onClick={() => setTab('cpu')} data-testid="tab-results-cpu"><Bot size={15} aria-hidden="true" /> With computer players <em>{split.cpu.length}</em></button>
          <button type="button" role="tab" aria-selected={tab === 'unfinished'} onClick={() => setTab('unfinished')} data-testid="tab-results-unfinished"><Clock size={15} aria-hidden="true" /> Unfinished <em>{split.unfinished.length}</em></button>
        </div>
        {list.length === 0 ? (
          <div className="ac-empty-card" data-testid="state-results-empty">
            <strong>{record.recentResults.length === 0 ? 'No verified rounds yet.' : tab === 'unfinished' ? 'No unfinished games waiting.' : tab === 'human' ? 'No friends-only rounds in this list.' : 'No rounds with computer players in this list.'}</strong>
            <span>{tab === 'unfinished' ? 'Any active online table you leave mid-game will appear here so you can rejoin and invite everyone back.' : 'Create or join an online room while signed in and the result lands here once it is secured.'}</span>
            <Link href="/" className="ac-rs-btn" data-testid="link-results-play">Set up a room</Link>
          </div>
        ) : (
          <ol className="ac-results">
            {list.map(r => <ResultRow key={r.roundId} r={r} />)}
          </ol>
        )}
        {history.error && <div className="ac-empty-card" role="alert" data-testid="state-results-error">
          <strong>Results could not be updated.</strong>
          <span>{history.error} Your loaded results are still here.</span>
          <button type="button" className="ac-rs-btn" disabled={history.busy} onClick={history.retry} data-testid="button-results-retry">Try again</button>
        </div>}
        {history.hasMore ? <div className="ac-panel-actions" style={{ marginTop: 16 }}>
          <button type="button" className="ac-rs-btn" disabled={history.busy} aria-busy={history.loading} onClick={history.load} data-testid="button-load-older-results">
            {history.loading ? 'Loading older results…' : 'Load older results'}
          </button>
          <span className="ac-mono" role="status">Loads older rounds for both table types.</span>
        </div> : <p className="ac-mono" role="status" data-testid="state-results-end">{record.recentResults.length ? 'You’ve reached your oldest result.' : 'No older results yet.'}</p>}
      </section>
    </div>
  );
}

function ordinal(n: number) {
  const s = ['th', 'st', 'nd', 'rd'], v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}
function fmtDate(iso: string) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

function outcome(r: PersonalResult): { label: string; detail: string; tone: string } {
  switch (r.finishKind) {
    case 'home':
      return {
        label: r.place ? `${ordinal(r.place)} place` : 'All four home',
        detail: r.tableFinished ? 'All four pieces home' : 'All four home · table still playing',
        tone: r.place === 1 ? 'gold' : r.place && r.place <= 3 ? 'green' : 'plain',
      };
    case 'forfeit-win': return { label: 'Won by forfeit', detail: 'Others left before finishing', tone: 'green' };
    case 'last': return { label: r.place ? `${ordinal(r.place)} · last remaining` : 'Last remaining', detail: 'Placed when everyone else finished', tone: 'plain' };
    case 'forfeited': return { label: 'Forfeited', detail: 'Left the table mid-game', tone: 'red' };
    default: return { label: 'Unfinished', detail: r.tableFinished ? 'Round ended before a result' : 'Round still playing', tone: 'muted' };
  }
}

function ResultRow({ r }: { r: PersonalResult }) {
  const o = outcome(r);
  const canResume = r.finishKind === 'unfinished' && !r.tableFinished;
  return (
    <li className="ac-result" data-testid={`row-result-${r.roundId}`}>
      <span className="ac-result-chip" style={{ background: colorOf(r.color).fill }} aria-hidden="true" />
      <div className="ac-result-main">
        <strong className={`ac-out ac-out-${o.tone}`} data-testid={`text-result-outcome-${r.roundId}`}>{o.label}</strong>
        <span>{o.detail}</span>
      </div>
      <div className="ac-result-meta">
        <span>as {r.displayName}</span>
        <span>{r.playerCount} players{r.hasCpu ? ' · incl. computer' : ''}</span>
      </div>
      <div className="ac-result-when ac-mono">
        <span>{fmtDate(r.startedAt)}</span>
        <span>Room {r.roomCode}</span>
        {!r.securedAt && <span className="ac-pending">Not yet secured</span>}
      </div>
      {canResume && <UnfinishedRoundActions roomCode={r.roomCode} />}
    </li>
  );
}

function Panel({ title, body, retry, link, testid }: { title: string; body: string; retry?: () => void; link?: { href: string; label: string }; testid: string }) {
  return (
    <div className="ac-empty-card ac-panel" data-testid={testid} role={retry ? 'alert' : undefined}>
      <strong>{title}</strong>
      <span>{body}</span>
      <div className="ac-panel-actions">
        {retry && <button type="button" className="ac-rs-btn" onClick={retry} data-testid="button-record-retry"><RefreshCw size={15} aria-hidden="true" /> Try again</button>}
        {link && <Link href={link.href} className="ac-rs-btn" data-testid="link-record-sign-in">{link.label}</Link>}
        <Link href="/demo" className="ac-ghost" data-testid="link-record-practice">Practice instead</Link>
      </div>
    </div>
  );
}

function RecordSkeleton() {
  return (
    <div data-testid="state-record-loading" aria-busy="true">
      <div className="ac-tiles">{Array.from({ length: 6 }, (_, i) => <div key={i} className="ac-tile ac-skel" />)}</div>
      <div className="ac-skel" style={{ height: 160, borderRadius: 18, marginTop: 28 }} />
      <div className="ac-skel" style={{ height: 240, borderRadius: 18, marginTop: 20 }} />
    </div>
  );
}
