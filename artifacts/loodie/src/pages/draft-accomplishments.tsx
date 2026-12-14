import { useEffect, useMemo, useState } from 'react';
import { Link } from 'wouter';
import { ArrowLeft, Award, Check, Crown, Flame, Lock } from 'lucide-react';
import {
  getGetMyDraftAccomplishmentsQueryKey,
  useGetMyDraftAccomplishments,
  type DraftAccomplishments,
  type DraftMilestone,
} from '@workspace/api-client-react';
import { SiteHeader } from '@/components/site-header';
import { useAccount } from '@/hooks/use-account';
import { signInHref } from '@/components/auth/clerk-config';
import { errorMessage, errorStatus } from '@/lib/game';
import '@/accomplishments.css';

const POINTS_PER_LEVEL = 250;
type Category = 'all' | DraftMilestone['category'];

export default function DraftAccomplishmentsPage() {
  const account = useAccount();
  useEffect(() => {
    const previousTitle = document.title;
    document.title = 'Draughts Milestones | Jamaican Ludi';
    const meta = document.head.querySelector<HTMLMetaElement>('meta[name="robots"]') ?? document.createElement('meta');
    const existed = !!meta.parentNode;
    const previous = meta.getAttribute('content');
    meta.name = 'robots';
    meta.content = 'noindex,nofollow';
    if (!existed) document.head.append(meta);
    return () => {
      document.title = previousTitle;
      if (existed && previous !== null) meta.content = previous;
      else meta.remove();
    };
  }, []);
  return (
    <div className="jm-shell ac-page">
      <SiteHeader compact />
      <main>
        <Link href="/draft" className="ac-back"><ArrowLeft size={15} aria-hidden="true" /> Jamaican Draughts</Link>
        <header className="ac-head">
          <p className="ac-kicker">Private Draughts trophy case</p>
          <h1 className="ac-title">Draughts milestones</h1>
          <p className="ac-deck">Your verified online Draughts wins, board milestones and Jamaica-day goals. These records are separate from Jamaican Ludi.</p>
        </header>
        {account.kind === 'loading' && <div className="ac-skel" role="status" aria-label="Checking account" />}
        {account.kind === 'unavailable' && <Panel title="Accounts are not reachable right now." body="Your Draughts progress is safe. Try again in a moment." />}
        {account.kind === 'signed-out' && <div className="ax-guest"><section className="ax-hero"><div className="ax-ring"><div className="ax-ring-c"><Award size={40} /></div></div><div><h2>Your Draughts trophy case is waiting</h2><p>Sign in and link your seat before a room starts. Guest play and solo practice continue to work, but do not update account milestones.</p><Link href={signInHref()} className="ac-rs-btn mt-3 inline-flex">Sign in</Link></div></section></div>}
        {account.kind === 'signed-in' && <Progress key={account.userId} userId={account.userId} />}
      </main>
    </div>
  );
}

function Progress({ userId }: { userId: string }) {
  const query = useGetMyDraftAccomplishments({
    query: { queryKey: [...getGetMyDraftAccomplishmentsQueryKey(), userId], enabled: !!userId, retry: 1, refetchInterval: 15000, staleTime: 0 },
  });
  if (query.isLoading) return <div className="ac-skel" role="status" aria-label="Loading Draughts milestones" />;
  if (query.isError || !query.data) {
    if (errorStatus(query.error) === 401) return <Panel title="Your session ended." body="Sign in again to open your Draughts milestones." link={signInHref()} />;
    return <Panel title="Your milestones could not load." body={errorMessage(query.error)} retry={() => void query.refetch()} />;
  }
  return <ProgressView value={query.data} />;
}

function ProgressView({ value }: { value: DraftAccomplishments }) {
  const [category, setCategory] = useState<Category>('all');
  const [earnedOnly, setEarnedOnly] = useState(false);
  const milestones = useMemo(() => value.milestones.filter(m =>
    (category === 'all' || category === m.category) && (!earnedOnly || !!m.earnedAt)), [value.milestones, category, earnedOnly]);
  const into = value.summary.points % POINTS_PER_LEVEL;
  const maximumLevel = Math.floor(value.milestones.reduce((sum, m) => sum + m.points, 0) / POINTS_PER_LEVEL) + 1;
  const maxed = value.summary.level >= maximumLevel;
  const ringLength = 2 * Math.PI * 48;
  return (
    <div className="rise" data-testid="draft-accomplishments-ready">
      <section className="ax-hero" aria-label="Draughts badge level">
        <div className="ax-ring" role="img" aria-label={`Level ${value.summary.level}`}>
          <svg viewBox="0 0 112 112" width="112" height="112"><circle className="trk" cx="56" cy="56" r="48" /><circle className="val" cx="56" cy="56" r="48" strokeDasharray={ringLength} strokeDashoffset={ringLength * (1 - (maxed ? 1 : into / POINTS_PER_LEVEL))} /></svg>
          <div className="ax-ring-c"><span>Level</span><b>{value.summary.level}</b></div>
        </div>
        <div style={{ position: 'relative', zIndex: 1 }}>
          <h2>{value.summary.earned} of {value.summary.total} milestones</h2>
          <p>{maxed ? 'Top Draughts badge level reached.' : `${POINTS_PER_LEVEL - into} points to level ${value.summary.level + 1}.`} Points are cosmetic.</p>
          <div className="ax-hero-stats"><span className="ax-pill"><b>{value.summary.points}</b> points</span><span className="ax-pill"><b>{value.streaks.currentWins}</b> win streak</span><span className="ax-pill"><b>{value.streaks.currentDays}</b> day streak</span></div>
        </div>
      </section>

      <div className="ax-grid">
        <section className="ax-card" aria-label="Today's Draughts goals">
          <h3>Today {value.daily.playedToday ? '· played' : ''}</h3>
          <p className="ax-sub">Jamaica day {value.daily.day}; daily goals reset at midnight Jamaica time.</p>
          <div className="ax-week">{value.daily.week.map(d => <div key={d.day} className={`ax-day${d.active ? ' on' : ''}${d.day === value.daily.day ? ' today' : ''}`}><i aria-hidden="true" /><span>{weekday(d.day)}</span></div>)}</div>
          {value.daily.goals.map(goal => {
            const done = goal.progress >= goal.target;
            return <div key={goal.id} className={`ax-goal${done ? ' done' : ''}`}><span className="ax-check" aria-hidden="true">{done && <Check size={16} />}</span><div><strong>{goal.title}</strong><div className="ax-bar"><span style={{ transform: `scaleX(${Math.min(1, goal.progress / goal.target)})` }} /></div></div><span className="ac-mono">{done ? 'Done' : `${goal.progress}/${goal.target}`}</span></div>;
          })}
        </section>
        <section className="ax-card" aria-label="Draughts totals and streaks">
          <h3>Streaks and totals</h3>
          <p className="ax-sub">Draws count as completed games, not wins. Forfeits never count as wins.</p>
          <div className="ax-streaks">
            <div className="ax-streak"><Crown size={16} /><b>{value.streaks.currentWins}</b><span>wins in a row</span><em>Best {value.streaks.bestWins}</em></div>
            <div className="ax-streak"><Flame size={16} /><b>{value.streaks.currentDays}</b><span>days played</span><em>Best {value.streaks.bestDays}</em></div>
          </div>
          <div className="ax-totals">
            {([['moves', 'Moves'], ['captures', 'Captures'], ['kings', 'Kings crowned'], ['wins', 'Wins'], ['finishes', 'Games finished'], ['activeDays', 'Active days']] as const).map(([key, label]) =>
              <div key={key} className="ax-total"><b>{value.totals[key]}</b><span>{label}</span></div>)}
          </div>
        </section>
      </div>

      <section className="ac-section">
        <div className="ac-section-head"><h2>Draughts milestones</h2><span className="ac-mono">{value.summary.earned} of {value.summary.total} earned</span></div>
        <div className="ax-filters" role="group" aria-label="Filter Draughts milestones">
          {(['all', 'victories', 'board', 'dedication'] as const).map(item => <button key={item} type="button" className="ax-chip" aria-pressed={category === item} onClick={() => setCategory(item)}>{item === 'all' ? 'All' : item === 'board' ? 'On the board' : item[0]!.toUpperCase() + item.slice(1)}</button>)}
          <button type="button" className="ax-chip" aria-pressed={earnedOnly} onClick={() => setEarnedOnly(!earnedOnly)}>{earnedOnly ? 'Earned only' : 'Show earned only'}</button>
        </div>
        {milestones.length === 0 ? <div className="ac-empty-card"><strong>No milestones in this view yet.</strong><span>Keep playing verified online Draughts games to make progress.</span></div> : (
          <div className="ax-ms">{milestones.map(m => {
            const earned = !!m.earnedAt;
            return <article key={m.id} className={`ax-m${earned ? ' ax-earned' : ''}`} data-testid={`draft-milestone-${m.id}`}>
              <div className="ax-medal" aria-hidden="true">{earned ? <Award size={22} /> : <Lock size={18} />}</div>
              <div><h4>{m.title}</h4><p>{m.description}</p><div className="ax-bar"><span style={{ transform: `scaleX(${earned ? 1 : Math.min(1, m.progress / m.target)})` }} /></div><div className="ax-m-meta"><span>{earned ? `Earned ${fmtDate(m.earnedAt!)}` : `${m.progress} / ${m.target}`}</span><span>{m.points} pts</span></div></div>
            </article>;
          })}</div>
        )}
      </section>
      <details className="ax-note"><summary>What counts?</summary><ul>
        <li>Link your signed-in account to your Draughts seat before the host starts the round.</li>
        <li>Solo practice, guest games, unfinished games and forfeit wins do not count.</li>
        <li>Wins, draws and losses count as completed games; only normal wins count as wins.</li>
        <li>Move and daily progress use Jamaica calendar days (UTC−5).</li>
      </ul></details>
      <p className="ax-note"><Link href="/draft/leaderboard" className="ax-link">View the separate Draughts leaderboard</Link></p>
    </div>
  );
}

function Panel({ title, body, link, retry }: { title: string; body: string; link?: string; retry?: () => void }) {
  return <div className="ac-empty-card ac-panel" role={retry ? 'alert' : undefined}><strong>{title}</strong><span>{body}</span><div className="ac-panel-actions">{retry && <button className="ac-rs-btn" onClick={retry}>Try again</button>}{link && <Link className="ac-rs-btn" href={link}>Sign in</Link>}<Link className="ac-ghost" href="/draft">Back to Draughts</Link></div></div>;
}

function weekday(day: string) {
  const date = new Date(`${day}T12:00:00Z`);
  return Number.isNaN(date.getTime()) ? day.slice(-2) : date.toLocaleDateString(undefined, { weekday: 'narrow', timeZone: 'UTC' });
}
function fmtDate(iso: string) {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}
