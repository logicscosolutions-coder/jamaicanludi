import { useEffect, useMemo, useState } from 'react';
import { Link } from 'wouter';
import { ArrowLeft, Award, Check, Crown, Flame, Lock, RefreshCw, ScrollText } from 'lucide-react';
import { getGetMyAccomplishmentsQueryKey, useGetMyAccomplishments, type Accomplishments, type Milestone } from '@workspace/api-client-react';
import { SiteHeader } from '@/components/site-header';
import { useAccount } from '@/hooks/use-account';
import { signInHref } from '@/components/auth/clerk-config';
import { errorMessage, errorStatus } from '@/lib/game';
import { TableComparison } from '@/components/table-comparison';
import '@/accomplishments.css';

const POINTS_PER_LEVEL = 250;

export default function AccomplishmentsPage() {
  const account = useAccount();
  useEffect(() => {
    const previousTitle = document.title;
    document.title = 'Accomplishments | Jamaican Ludi';
    const description = 'Your private Jamaican Ludi milestones, win streaks, daily goals and earned badges.';
    const tags = [
      ['name', 'description', description], ['property', 'og:title', document.title],
      ['property', 'og:description', description], ['name', 'robots', 'noindex,nofollow'],
    ].map(([attribute, key, content]) => {
      const existing = document.head.querySelector<HTMLMetaElement>(`meta[${attribute}="${key}"]`);
      const node = existing ?? document.createElement('meta');
      const previous = node.getAttribute('content');
      node.setAttribute(attribute, key);
      node.setAttribute('content', content);
      if (!existing) document.head.append(node);
      return { node, previous, existed: !!existing };
    });
    return () => {
      document.title = previousTitle;
      for (const tag of tags) {
        if (!tag.existed) tag.node.remove();
        else if (tag.previous === null) tag.node.removeAttribute('content');
        else tag.node.setAttribute('content', tag.previous);
      }
    };
  }, []);
  return (
    <div className="jm-shell ac-page">
      <SiteHeader compact />
      <main>
        <Link href="/my-record" className="ac-back" data-testid="link-acc-record"><ArrowLeft size={15} aria-hidden="true" /> My Record</Link>
        <header className="ac-head">
          <p className="ac-kicker">Private trophy case</p>
          <h1 className="ac-title">Accomplishments</h1>
          <p className="ac-deck">Milestones, streaks and today's goals from your verified online play. Private by default. You can choose to share a small summary with a table you are seated at.</p>
        </header>
        {account.kind === 'loading' && <Skeleton />}
        {account.kind === 'unavailable' && <Panel testid="state-acc-auth-error" title="Accounts are not reachable right now." body="Your accomplishments are safe. Try again in a moment." retry={() => window.location.reload()} />}
        {account.kind === 'signed-out' && <Guest />}
        {account.kind === 'signed-in' && <SignedInBody key={account.userId} userId={account.userId} />}
      </main>
    </div>
  );
}

function SignedInBody({ userId }: { userId: string }) {
  // Privacy controls must not depend on the separate private progress read.
  return <><Body userId={userId} /><TableComparison userId={userId} /></>;
}

function Body({ userId }: { userId: string }) {
  const q = useGetMyAccomplishments({ query: { queryKey: [...getGetMyAccomplishmentsQueryKey(), userId], enabled: !!userId, retry: 1, refetchInterval: 15000, staleTime: 0 } });
  if (q.isLoading) return <Skeleton />;
  if (q.isError || !q.data) {
    if (errorStatus(q.error) === 401) return <Panel testid="state-acc-expired" title="Your session ended." body="Sign in again to open your trophy case." link={{ href: signInHref(), label: 'Sign in' }} />;
    return <Panel testid="state-acc-error" title="The trophy case would not open." body={errorMessage(q.error)} retry={() => q.refetch()} />;
  }
  return <View a={q.data} />;
}

type Cat = 'all' | Milestone['category'];
type St = 'all' | 'earned' | 'locked';
const cats: { id: Cat; label: string }[] = [{ id: 'all', label: 'All' }, { id: 'victories', label: 'Victories' }, { id: 'board', label: 'On the board' }, { id: 'dedication', label: 'Dedication' }];
const sts: { id: St; label: string }[] = [{ id: 'all', label: 'Any state' }, { id: 'earned', label: 'Earned' }, { id: 'locked', label: 'Locked' }];

function View({ a }: { a: Accomplishments }) {
  const [cat, setCat] = useState<Cat>('all');
  const [st, setSt] = useState<St>('all');
  const list = useMemo(() => a.milestones.filter(m => (cat === 'all' || m.category === cat) && (st === 'all' || (st === 'earned' ? !!m.earnedAt : !m.earnedAt))), [a.milestones, cat, st]);
  const into = a.summary.points % POINTS_PER_LEVEL;
  const maximumLevel = Math.floor(a.milestones.reduce((sum, m) => sum + m.points, 0) / POINTS_PER_LEVEL) + 1;
  const atTopLevel = a.summary.level >= maximumLevel;
  const pct = atTopLevel ? 1 : into / POINTS_PER_LEVEL;
  const C = 2 * Math.PI * 48;
  const resetTime = new Date(a.daily.resetAt);
  return (
    <div className="rise" data-testid="state-acc-ready">
      <section className="ax-hero" aria-label="Level">
        <div className="ax-ring" role="img" aria-label={atTopLevel ? `Top badge level ${a.summary.level}` : `Level ${a.summary.level}, ${into} of ${POINTS_PER_LEVEL} points to next level`}>
          <svg viewBox="0 0 112 112" width="112" height="112"><circle className="trk" cx="56" cy="56" r="48" /><circle className="val" cx="56" cy="56" r="48" strokeDasharray={C} strokeDashoffset={C * (1 - pct)} /></svg>
          <div className="ax-ring-c"><span>Level</span><b data-testid="text-acc-level">{a.summary.level}</b></div>
        </div>
        <div style={{ position: 'relative', zIndex: 1 }}>
          <h2>{a.summary.earned} of {a.summary.total} milestones</h2>
          <p>{atTopLevel ? 'Highest badge level reached. Keep building your best streaks.' : `${POINTS_PER_LEVEL - into} badge points to level ${a.summary.level + 1}.`} Points are cosmetic only.</p>
          <div className="ax-hero-stats">
            <span className="ax-pill" data-testid="text-acc-points"><b>{a.summary.points}</b> points</span>
            <span className="ax-pill"><b>{a.streaks.currentWins}</b> win streak</span>
            <span className="ax-pill"><b>{a.streaks.currentDays}</b> day streak</span>
          </div>
        </div>
      </section>

      <div className="ax-grid">
        <section className="ax-card" aria-label="Today">
          <h3>Today {a.daily.playedToday ? '· played' : ''}</h3>
          <p className="ax-sub">Jamaica day {a.daily.day}. Resets at midnight Jamaica time{Number.isNaN(resetTime.getTime()) ? '' : ` (${resetTime.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })} your time)`}.</p>
          <div className="ax-week">
            {a.daily.week.map(d => (
              <div key={d.day} className={`ax-day${d.active ? ' on' : ''}${d.day === a.daily.day ? ' today' : ''}`} data-testid={`day-${d.day}`}>
                <i aria-hidden="true" /><span>{weekday(d.day)}</span><span className="sr-only">{d.active ? 'played' : 'not played'}</span>
              </div>
            ))}
          </div>
          {a.daily.goals.map(g => {
            const done = g.progress >= g.target;
            return (
              <div key={g.id} className={`ax-goal${done ? ' done' : ''}`} data-testid={`goal-${g.id}`}>
                <span className="ax-check" aria-hidden="true">{done && <Check size={16} strokeWidth={3} />}</span>
                <div><strong>{g.title}</strong><div className="ax-bar"><span style={{ transform: `scaleX(${Math.min(1, g.progress / (g.target || 1))})` }} /></div></div>
                <span className="ac-mono" data-testid={`text-goal-${g.id}`}>{done ? 'Done' : `${g.progress}/${g.target}`}</span>
              </div>
            );
          })}
          <Link href="/" className="ac-rs-btn" data-testid="link-acc-play">Play a round</Link>
        </section>

        <section className="ax-card" aria-label="Streaks">
          <h3>Streaks</h3>
          <p className="ax-sub">Best runs stay even when a streak ends.</p>
          <div className="ax-streaks">
            <div className="ax-streak" data-testid="stat-win-streak"><Crown size={16} aria-hidden="true" /><b>{a.streaks.currentWins}</b><span>wins in a row</span><em>Best {a.streaks.bestWins}</em></div>
            <div className="ax-streak" data-testid="stat-day-streak"><Flame size={16} aria-hidden="true" /><b>{a.streaks.currentDays}</b><span>days played</span><em>Best {a.streaks.bestDays}</em></div>
          </div>
          <div className="ax-totals">
            {([['moves', 'Moves'], ['kills', 'Kills'], ['blocks', 'Blocks'], ['heaven', 'To Heaven'], ['wins', 'Wins'], ['finishes', 'Finishes'], ['activeDays', 'Active days']] as const).map(([k, l]) => (
              <div key={k} className="ax-total" data-testid={`stat-total-${k}`}><b>{a.totals[k]}</b><span>{l}</span></div>
            ))}
          </div>
        </section>
      </div>

      <section className="ac-section">
        <div className="ac-section-head"><h2>Milestones</h2><span className="ac-mono">{a.summary.earned} of {a.summary.total} earned</span></div>
        <div className="ax-filters" role="group" aria-label="Category">
          {cats.map(c => <button key={c.id} type="button" className="ax-chip" aria-pressed={cat === c.id} onClick={() => setCat(c.id)} data-testid={`filter-cat-${c.id}`}>{c.label}</button>)}
          <span style={{ width: 8 }} />
          {sts.map(s => <button key={s.id} type="button" className="ax-chip" aria-pressed={st === s.id} onClick={() => setSt(s.id)} data-testid={`filter-state-${s.id}`}>{s.label}</button>)}
        </div>
        {list.length === 0 ? (
          <div className="ac-empty-card" data-testid="state-acc-empty">
            <strong>{st === 'earned' ? 'Nothing earned here yet.' : st === 'locked' ? 'Everything here is earned. Big respect.' : 'No milestones in this view.'}</strong>
            <span>{st === 'earned' ? 'Play a signed-in online round and your first badges land here.' : 'Try another filter.'}</span>
            <button type="button" className="ac-rs-btn" onClick={() => { setCat('all'); setSt('all'); }} data-testid="button-acc-clear">Show all</button>
          </div>
        ) : (
          <div className="ax-ms">
            {list.map((m, i) => {
              const done = !!m.earnedAt;
              return (
                <article key={m.id} className={`ax-m${done ? ' ax-earned' : ''}`} style={{ animationDelay: `${Math.min(i, 12) * 30}ms` }} data-testid={`milestone-${m.id}`}>
                  <div className="ax-medal" aria-hidden="true">{done ? <Award size={22} /> : <Lock size={18} />}</div>
                  <div>
                    <h4>{m.title}</h4>
                    <p>{m.description}</p>
                    <div className="ax-bar"><span style={{ transform: `scaleX(${done ? 1 : Math.min(1, m.progress / (m.target || 1))})` }} /></div>
                    <div className="ax-m-meta"><span data-testid={`status-milestone-${m.id}`}>{done ? `Earned ${fmtDate(m.earnedAt!)}` : `${m.progress} / ${m.target}`}</span><span>{m.points} pts</span></div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <Rules />
      <p className="ax-note"><Link href="/my-record" className="ax-link" data-testid="link-acc-history"><ScrollText size={15} aria-hidden="true" /> See round history in My Record</Link></p>
    </div>
  );
}

function Rules() {
  return (
    <details className="ax-note" data-testid="details-acc-rules">
      <summary>What counts?</summary>
      <ul>
        <li>Signed-in online tables count, with friends or computer players. Practice, guest seats and previews do not.</li>
        <li>Link your account to your seat before the round starts.</li>
        <li>A day counts once you commit one legal online move. Opening the app does not.</li>
        <li>Days reset at midnight Jamaica time (UTC-5), wherever you are.</li>
        <li>Win streaks count resolved rounds. Losses, last place, forfeits and forfeit wins end it; unfinished rounds do not.</li>
        <li>Move and daily tracking began with this feature, so older moves are not included. Earned badges and best streaks are kept.</li>
      </ul>
    </details>
  );
}

function Guest() {
  return (
    <div className="ax-guest" data-testid="state-acc-signed-out">
      <div className="ax-hero"><div className="ax-ring"><div className="ax-ring-c"><Award size={44} aria-hidden="true" /></div></div>
        <div style={{ position: 'relative', zIndex: 1 }}><h2>Your trophy case is waiting</h2><p>Sign in to collect 24 milestones, keep win and day streaks, and tick off daily goals: 5 legal moves, 1 kill and 1 piece to Heaven. Guest play keeps working without an account.</p>
          <div className="ac-panel-actions" style={{ marginTop: 14 }}><Link href={signInHref()} className="ac-rs-btn" data-testid="link-acc-sign-in">Sign in</Link><Link href="/demo" className="ac-ghost" data-testid="link-acc-practice">Practice instead</Link></div></div>
      </div>
      <Rules />
    </div>
  );
}

function weekday(day: string) {
  const d = new Date(`${day}T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? day.slice(-2) : d.toLocaleDateString(undefined, { weekday: 'narrow', timeZone: 'UTC' });
}
function fmtDate(iso: string) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

function Panel({ title, body, retry, link, testid }: { title: string; body: string; retry?: () => void; link?: { href: string; label: string }; testid: string }) {
  return (
    <div className="ac-empty-card ac-panel" data-testid={testid} role={retry ? 'alert' : undefined}>
      <strong>{title}</strong><span>{body}</span>
      <div className="ac-panel-actions">
        {retry && <button type="button" className="ac-rs-btn" onClick={retry} data-testid="button-acc-retry"><RefreshCw size={15} aria-hidden="true" /> Try again</button>}
        {link && <Link href={link.href} className="ac-rs-btn" data-testid="link-acc-signin-again">{link.label}</Link>}
        <Link href="/demo" className="ac-ghost" data-testid="link-acc-practice-alt">Practice instead</Link>
      </div>
    </div>
  );
}

function Skeleton() {
  return (
    <div data-testid="state-acc-loading" aria-busy="true">
      <div className="ac-skel" style={{ height: 160, borderRadius: 24 }} />
      <div className="ax-grid"><div className="ac-skel" style={{ height: 260, borderRadius: 20 }} /><div className="ac-skel" style={{ height: 260, borderRadius: 20 }} /></div>
      <div className="ac-skel" style={{ height: 300, borderRadius: 18, marginTop: 20 }} />
    </div>
  );
}
