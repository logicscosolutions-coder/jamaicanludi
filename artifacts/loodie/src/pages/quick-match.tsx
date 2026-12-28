import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowUpRight, Clock3, Lock, MessageSquareText, RefreshCw, ShieldCheck, Users, WifiOff, X } from 'lucide-react';
import {
  useGetQuickMatch, getGetQuickMatchQueryKey, useJoinQuickMatch, useHeartbeatQuickMatch, useCancelQuickMatch, useResetQuickSafety,
  type QuickMatchView, type QuickAssignment, type QuickEntryInputAvatarId,
} from '@workspace/api-client-react';
import { SiteHeader } from '@/components/site-header';
import { LudiBoard, type BoardPlayer } from '@/components/ludi-board';
import { QuickAvatar } from '@/components/quick/avatar';
import { useAccount } from '@/hooks/use-account';
import { certainReject, quickError, useAbortRequest, useAccountKey, useAlive, useCountdown, useNow, useOnline, useVisible, STALE_MS } from '@/lib/quick';
import { useLobbyArrivals } from '@/hooks/use-lobby-arrivals';
import { NotifyMe } from '@/components/notify-me';
import { notifyPermission } from '@/lib/table-notify';
import '@/quick.css';

type Outcome = { kind: 'started'; roomCode: string } | { kind: 'released' } | { kind: 'cancelled' } | { kind: 'left' } | null;

export default function QuickMatchPage() {
  const key = useAccountKey();
  const account = useAccount();
  useEffect(() => { document.title = 'Quick Match | Jamaican Ludi'; }, []);
  return (
    <div className="min-h-[100dvh] qm-page">
      <SiteHeader />
      <main className="qm-wrap" data-testid="page-quick-match">
        {key === null ? <QuickSkeleton /> : <QuickMatchInner key={key} accountKey={key} signedIn={account.kind === 'signed-in'} />}
      </main>
    </div>
  );
}

function QuickSkeleton() {
  return <div className="qm-skel-grid" role="status" aria-label="Loading Quick Match" data-testid="state-quick-loading">
    <div className="qm-skel tall" /><div><div className="qm-skel" /><div className="qm-skel mt" /><div className="qm-skel mt short" /></div>
  </div>;
}

function QuickMatchInner({ accountKey, signedIn }: { accountKey: string; signedIn: boolean }) {
  const [, navigate] = useLocation();
  const qc = useQueryClient();
  const visible = useVisible();
  const online = useOnline();
  const alive = useAlive();
  const key = useMemo(() => [...getGetQuickMatchQueryKey(), accountKey] as const, [accountKey]);
  const q = useGetQuickMatch({ query: { queryKey: key, refetchInterval: visible ? 3000 : false, refetchOnWindowFocus: true, retry: 1 } });
  const request = useAbortRequest();
  const join = useJoinQuickMatch({ request });
  const heartbeat = useHeartbeatQuickMatch({ request });
  const cancel = useCancelQuickMatch({ request });
  const reset = useResetQuickSafety({ request });
  const [outcome, setOutcome] = useState<Outcome>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [hbShaky, setHbShaky] = useState(false);
  const view = q.data;
  const a = view?.assignment ?? null;
  const pendingSeat = a && (a.status === 'waiting' || a.status === 'countdown') ? a : null;

  useLobbyArrivals(pendingSeat ? {
    code: pendingSeat.roomCode, status: 'lobby', meId: pendingSeat.meId, capacity: 4,
    players: pendingSeat.seats.map(s => ({ id: s.playerId, name: s.alias })),
  } : undefined);

  // Detect a lease that expired while waiting. Never rejoin automatically.
  const lastWaiting = useRef<string | null>(null);
  const userCancelling = useRef(false);
  useEffect(() => {
    if (!view) return;
    if (pendingSeat) { lastWaiting.current = pendingSeat.roomCode; return; }
    if (lastWaiting.current && !a && !userCancelling.current) setOutcome({ kind: 'released' });
    lastWaiting.current = null;
  }, [view, pendingSeat, a]);

  // Committed start: go to the original room.
  // Suppressed while the already-started Rejoin / forfeit choice is showing: the user decides.
  const choosing = outcome?.kind === 'started';
  useEffect(() => { if (!choosing && a?.status === 'playing') navigate(`/room/${a.roomCode}`); }, [choosing, a?.status, a?.roomCode, navigate]);

  // Heartbeat existing assignment while visible (server lease ~12s).
  const hbRef = useRef(heartbeat.mutateAsync); hbRef.current = heartbeat.mutateAsync;
  const hasSeat = !!pendingSeat;
  useEffect(() => {
    // With alerts on, keep the seat while the player waits in another tab.
    if (!hasSeat || (!visible && notifyPermission() !== 'granted')) return;
    let stop = false;
    const beat = () => hbRef.current({ data: {} }).then(v => {
      if (stop || !alive.current) return;
      setHbShaky(false);
      qc.setQueryData(key, v);
    }).catch(() => { if (!stop && alive.current) setHbShaky(true); });
    void beat();
    const t = window.setInterval(beat, 3000);
    return () => { stop = true; window.clearInterval(t); };
  }, [hasSeat, visible, qc, key, alive]);

  async function doCancel(confirmForfeit = false) {
    if (cancel.isPending) return;
    setMsg(null); userCancelling.current = true;
    try {
      const r = await cancel.mutateAsync({ data: confirmForfeit ? { confirmForfeit: true } : {} });
      if (!alive.current) return;
      if (r.outcome === 'already_started' && r.roomCode) setOutcome({ kind: 'started', roomCode: r.roomCode });
      else setOutcome({ kind: r.outcome === 'left' ? 'left' : 'cancelled' });
      await qc.invalidateQueries({ queryKey: key });
    } catch (e) {
      if (alive.current) { setMsg({ ok: false, text: quickError(e, 'We could not confirm the cancel. Your seat status is refreshing; check it before trying again.') }); void q.refetch(); }
    } finally { userCancelling.current = false; }
  }

  async function playAgain() {
    // Release the finished assignment first, then show explicit entry. No automatic queue.
    if (a) { await doCancel(); }
    if (alive.current) setOutcome(null);
  }

  const offline = !online && <div className="qm-banner warn" role="status" data-testid="status-offline"><WifiOff size={16} aria-hidden="true" /> You are offline. Your seat is held briefly by the server; we will reconnect when your network returns. Nothing rejoins automatically.</div>;

  if (q.isLoading) return <QuickSkeleton />;
  if (!view) return (
    <section className="qm-card qm-center rise" role="alert" data-testid="state-quick-error">
      <div className="qm-err-mark" aria-hidden="true"><WifiOff size={26} /></div>
      <h1 className="qm-h1">Quick Match is not answering.</h1>
      <p className="qm-note">{online ? 'The matching service could not be reached. Your private rooms are not affected.' : 'Your device appears to be offline.'}</p>
      <div className="qm-actions center">
        <button type="button" className="qm-btn gold" onClick={() => void q.refetch()} data-testid="button-retry-quick"><RefreshCw size={16} /> Try again</button>
        <Link href="/" className="qm-btn ghost" data-testid="link-quick-home">Back home</Link>
      </div>
    </section>
  );

  if (outcome?.kind === 'started') return <>{offline}<StartedChoice code={outcome.roomCode} busy={cancel.isPending} msg={msg}
    onRejoin={() => navigate(`/room/${outcome.roomCode}`)} onForfeit={() => void doCancel(true)} /></>;

  if (pendingSeat) return <>{offline}
    {(q.isError || hbShaky) && online && <div className="qm-banner warn" role="status" data-testid="status-quick-stale"><RefreshCw size={15} aria-hidden="true" /> Connection is shaky. Still trying to hold your seat.</div>}
    <Waiting assignment={pendingSeat} serverNow={view.serverNow} confirmedAt={q.dataUpdatedAt} live={online && visible} busy={cancel.isPending} onCancel={() => void doCancel()} msg={msg} /></>;

  if (a?.status === 'finished') return <>{offline}
    <section className="qm-card qm-center rise" data-testid="state-quick-finished">
      <p className="qm-kicker">Last public table</p>
      <h1 className="qm-h1">That game is done.</h1>
      <p className="qm-note">Full placings stay on the table page. Play again releases this table first, then lets you choose a fresh seat.</p>
      <div className="qm-actions center">
        <Link href={`/room/${a.roomCode}`} className="qm-btn ghost" data-testid="link-quick-results">See results</Link>
        <button type="button" className="qm-btn sea" disabled={cancel.isPending} onClick={() => void playAgain()} data-testid="button-quick-play-again">{cancel.isPending ? 'Releasing…' : 'Play again'}</button>
      </div>
      {msg && <p className="qm-msg err" role="alert">{msg.text}</p>}
    </section></>;

  return <>{offline}
    {outcome && <div className={`qm-banner ${outcome.kind === 'released' ? 'warn' : 'ok'}`} role="status" data-testid={`status-outcome-${outcome.kind}`}>
      {outcome.kind === 'released' ? 'Your waiting seat was released because this device stopped checking in. Nothing rejoins automatically; choose again when you are ready.'
        : outcome.kind === 'left' ? 'You left that game. Your seat is forfeited and earned placings stay.'
        : 'Search cancelled. You are not in a queue.'}
      <button type="button" className="qm-x" aria-label="Dismiss" onClick={() => setOutcome(null)} data-testid="button-dismiss-outcome"><X size={15} /></button>
    </div>}
    <Entry view={view} signedIn={signedIn} busy={join.isPending} resetBusy={reset.isPending}
      onJoin={async (alias, avatarId, useAcct) => {
        setMsg(null);
        try {
          const v = await join.mutateAsync({ data: { alias, avatarId: avatarId as QuickEntryInputAvatarId, useAccount: useAcct, ...(useAcct ? { adultConfirmed: true } : {}) } });
          if (!alive.current) return;
          setOutcome(null);
          qc.setQueryData(key, v);
        } catch (e) {
          if (!alive.current) return;
          setMsg({ ok: false, text: quickError(e, 'We could not confirm whether you joined. Checking your seat now; we will not join again for you.') });
          if (!certainReject(e)) void q.refetch();
        }
      }}
      onReset={async () => {
        if (!window.confirm('Clear all your saved Quick Match mutes and blocks? Players you blocked could be seated with you again.')) return;
        setMsg(null);
        try {
          await reset.mutateAsync();
          if (!alive.current) return;
          setMsg({ ok: true, text: 'Saved mutes and blocks cleared.' });
          void q.refetch();
        } catch (e) { if (alive.current) { setMsg({ ok: false, text: quickError(e) }); void q.refetch(); } }
      }}
      msg={msg} />
  </>;
}

function Entry({ view, signedIn, busy, resetBusy, onJoin, onReset, msg }: {
  view: QuickMatchView; signedIn: boolean; busy: boolean; resetBusy: boolean; msg: { ok: boolean; text: string } | null;
  onJoin: (alias: string, avatarId: string, useAccount: boolean) => void; onReset: () => void;
}) {
  const [alias, setAlias] = useState('');
  const [avatar, setAvatar] = useState('');
  const [useAcct, setUseAcct] = useState(false);
  const [adult, setAdult] = useState(false);
  const aliasOk = alias.trim().length >= 2;
  const avatarOk = view.avatars.some(v => v.id === avatar);
  const ready = view.enabled && aliasOk && avatarOk && (!useAcct || adult) && !busy;
  const chosen = view.avatars.find(v => v.id === avatar);
  return (
    <div className="qm-entry">
      <section className="qm-hero rise">
        <p className="qm-kicker"><span className="qm-live-dot" aria-hidden="true" /> Quick Match · public table</p>
        <h1 className="qm-display">Four strangers.<span>One good table.</span></h1>
        <p className="qm-deck">Sit with three other people who also pressed play. You choose the name they see and a painted avatar. Your photo and account stay private.</p>
        <ul className="qm-rules" data-testid="list-quick-rules">
          <li><Users size={18} aria-hidden="true" /><span><b>4 human players.</b> No computers, no invites, no codes.</span></li>
          <li><MessageSquareText size={18} aria-hidden="true" /><span><b>Preset chat only.</b> Six friendly phrases. No typing, links, or voice.</span></li>
          <li><Clock3 size={18} aria-hidden="true" /><span><b>Fixed 60-second turns.</b> If you drop, your seat waits and the clock keeps going.</span></li>
          <li><ShieldCheck size={18} aria-hidden="true" /><span><b>Mute, block, report</b> any player from the table. Reports reach the owner privately.</span></li>
        </ul>
        <div className="qm-preview-chip" aria-live="polite" data-testid="card-identity-preview">
          {chosen ? <QuickAvatar id={chosen.id} label={chosen.label} me size={48} /> : <span className="qm-avatar ghost" style={{ width: 48, height: 48 }} aria-hidden="true" />}
          <span><small>The table will see</small><b data-testid="text-preview-alias">{alias.trim() || 'Type your name'}</b></span>
        </div>
      </section>

      <section className="qm-card rise" style={{ animationDelay: '80ms' }} aria-labelledby="qm-entry-h">
        <h2 id="qm-entry-h" className="qm-h2">Take a seat</h2>
        {!view.enabled && <div className="qm-banner warn inline" role="status" data-testid="status-quick-disabled"><Lock size={15} aria-hidden="true" /> Quick Match is not open yet. It is waiting on a release review. Private rooms and practice work as usual.</div>}

        <fieldset className="qm-field">
          <legend>Your table name</legend>
          <input className="qm-input" value={alias} onChange={e => setAlias(e.target.value)} maxLength={20} disabled={busy} autoComplete="off" aria-label="Your table name" placeholder="Any name you like" data-testid="input-quick-name" />
          <p className="qm-note small">Strangers see this. Do not use your full name or contact details.</p>
        </fieldset>

        <fieldset className="qm-field">
          <legend>Your avatar</legend>
          <div className="qm-avatars" role="radiogroup" aria-label="Avatar choices">
            {view.avatars.map(v => <button key={v.id} type="button" role="radio" aria-checked={avatar === v.id} className="qm-av-opt" onClick={() => setAvatar(v.id)} disabled={busy} data-testid={`radio-quick-avatar-${v.id}`}>
              <QuickAvatar id={v.id} label="" size={52} /><span>{v.label}</span>
            </button>)}
          </div>
          <p className="qm-note small" data-testid="text-photos-disabled">Profile photos are switched off for public tables. Only these illustrations are shown.</p>
        </fieldset>

        {signedIn && <fieldset className="qm-field">
          <legend>Records</legend>
          <div className="qm-seg" role="radiogroup" aria-label="Play as">
            <button type="button" role="radio" aria-checked={!useAcct} onClick={() => { setUseAcct(false); setAdult(false); }} disabled={busy} data-testid="radio-quick-guest">Play as guest</button>
            <button type="button" role="radio" aria-checked={useAcct} onClick={() => setUseAcct(true)} disabled={busy} data-testid="radio-quick-account">Count for my record</button>
          </div>
          {useAcct && <label className="qm-check"><input type="checkbox" checked={adult} onChange={e => setAdult(e.target.checked)} disabled={busy} data-testid="checkbox-quick-adult" />
            <span><b>I am 18 or older.</b> This is my own statement, not age verification. It links this game to my normal records only; it does not publish anything or join the leaderboard.</span></label>}
        </fieldset>}
        {!signedIn && <p className="qm-note small">Playing as a guest. No account, age or personal details needed.</p>}

        <button type="button" className="qm-btn sea big" disabled={!ready} onClick={() => onJoin(alias, avatar, useAcct)} data-testid="button-quick-join">
          {busy ? 'Finding your seat…' : 'Join Quick Match'} <ArrowUpRight size={18} aria-hidden="true" />
        </button>
        {msg && <p className={`qm-msg ${msg.ok ? 'ok' : 'err'}`} role={msg.ok ? 'status' : 'alert'} data-testid="status-quick-message">{msg.text}</p>}

        <div className="qm-safety-foot">
          <p className="qm-note small"><b>{view.savedSafetyCount}</b> saved {view.savedSafetyCount === 1 ? 'mute or block' : 'mutes and blocks'} on this {signedIn && useAcct ? 'account' : 'device'}. Guest blocks live in this browser; clearing site data removes them.</p>
          <button type="button" className="qm-link" disabled={resetBusy || view.savedSafetyCount === 0} onClick={onReset} data-testid="button-quick-reset-safety">{resetBusy ? 'Clearing…' : 'Reset saved mutes & blocks'}</button>
        </div>
        <p className="qm-note small">Chat is kept up to 24 hours (100 messages), reports 30 days, saved mutes and blocks 180 days. <Link href="/privacy" className="underline" data-testid="link-quick-privacy">Privacy</Link></p>
        <p className="qm-note small">Prefer people you know? <Link href="/" className="underline" data-testid="link-quick-private">Open a private room</Link>.</p>
      </section>
    </div>
  );
}

const CORNERS = ['tl', 'tr', 'br', 'bl'] as const;

function Waiting({ assignment, serverNow, confirmedAt, live, busy, onCancel, msg }: { assignment: QuickAssignment; confirmedAt: number; live: boolean; serverNow: string; busy: boolean; onCancel: () => void; msg: { ok: boolean; text: string } | null }) {
  const seconds = useCountdown(assignment.status === 'countdown' ? assignment.startsAt : null, serverNow);
  const seats = assignment.seats;
  const now = useNow();
  const age = Math.max(0, Math.round((now - confirmedAt) / 1000));
  const fresh = live && now - confirmedAt <= STALE_MS;
  const connected = seats.filter(s => s.connected).length;
  const players: BoardPlayer[] = seats.map(s => ({ id: s.playerId, name: s.alias, color: s.color, pieces: [-1, -1, -1, -1] }));
  const countdown = assignment.status === 'countdown';
  return (
    <section className="qm-wait rise" aria-labelledby="qm-wait-h" data-testid="state-quick-waiting">
      <header className="qm-wait-head">
        <p className="qm-kicker"><span className="qm-live-dot" aria-hidden="true" /> Public table · seat held</p>
        <h1 id="qm-wait-h" className="qm-h1" aria-live="polite" data-testid="text-quick-status">
          {countdown ? <>Table full. <span className="qm-count-num">Starting in {seconds ?? '…'}</span></> : 'Filling the table…'}
        </h1>
        <p className="qm-note" data-testid="text-quick-counts">{seats.length}/4 seated · {fresh ? `${connected}/4 connected` : `connections unknown (last confirmed ${age}s ago)`}</p>
      </header>
      <div className="qm-actions center">
        <button type="button" className="qm-btn danger big" disabled={busy} onClick={onCancel} data-testid="button-quick-cancel">{busy ? 'Cancelling…' : 'Cancel'}</button>
      </div>
      <NotifyMe />
      <div className="qm-table">
        {CORNERS.map((pos, i) => {
          const s = seats[i];
          return <div key={pos} className={`qm-seat ${pos}${s ? ' filled' : ''}`} data-testid={`seat-quick-${i}`}>
            {s ? <>
              <QuickAvatar id={s.avatarId} label={`${s.alias} avatar`} color={s.color} me={s.playerId === assignment.meId} size={72} connected={fresh ? s.connected : undefined} />
              <b>{s.alias}{s.playerId === assignment.meId ? ' (you)' : ''}</b>
              <small>{!fresh ? 'Status unknown' : s.connected ? 'Connected' : 'Reconnecting'}</small>
            </> : <>
              <span className="qm-avatar ghost" style={{ width: 72, height: 72 }} aria-hidden="true" />
              <b className="muted">Open seat</b><small>Waiting for a player</small>
            </>}
          </div>;
        })}
        <div className="qm-mini-board" aria-hidden="true">
          <LudiBoard players={players.length ? players : [{ id: 'x', name: '', color: '#22965d', pieces: [-1, -1, -1, -1] }]} currentSeat={-1} />
          {countdown && seconds !== null && <span key={seconds} className="qm-count-badge">{seconds}</span>}
        </div>
      </div>
      <p className="qm-note small center">Keep this page open. Your seat stays yours while this device checks in. The game starts on the server, not here.</p>
      {msg && <p className="qm-msg err" role="alert">{msg.text}</p>}
    </section>
  );
}

function StartedChoice({ code, busy, msg, onRejoin, onForfeit }: { code: string; busy: boolean; msg: { ok: boolean; text: string } | null; onRejoin: () => void; onForfeit: () => void }) {
  const [confirm, setConfirm] = useState(false);
  return (
    <section className="qm-card qm-center rise" role="alert" data-testid="state-quick-started">
      <p className="qm-kicker">Too late to cancel</p>
      <h1 className="qm-h1">Your game already started.</h1>
      <p className="qm-note">Your seat is still yours and the 60-second clock is running. Go back to the table, or leave for good.</p>
      {!confirm ? <div className="qm-actions center">
        <button type="button" className="qm-btn sea big" onClick={onRejoin} data-testid="button-quick-rejoin">Rejoin my table</button>
        <button type="button" className="qm-btn ghost" onClick={() => setConfirm(true)} data-testid="button-quick-leave">Leave game</button>
      </div> : <div className="qm-confirm">
        <p><b>Leave and forfeit?</b> Your pieces are removed and you cannot come back to this table. Placings already earned stay.</p>
        <div className="qm-actions center">
          <button type="button" className="qm-btn ghost" onClick={() => setConfirm(false)} data-testid="button-quick-keep-seat">Keep my seat</button>
          <button type="button" className="qm-btn danger" disabled={busy} onClick={onForfeit} data-testid="button-quick-confirm-forfeit">{busy ? 'Leaving…' : 'Forfeit and leave'}</button>
        </div>
      </div>}
      {msg && <p className="qm-msg err">{msg.text}</p>}
    </section>
  );
}
