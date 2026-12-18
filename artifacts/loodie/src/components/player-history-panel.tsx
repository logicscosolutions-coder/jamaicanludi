import { useEffect, useState } from 'react';
import { Link, useLocation } from 'wouter';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, ChevronUp, Crown, History, Loader2, Play, Repeat2, Trophy, Users, X } from 'lucide-react';
import { createRoom } from '@workspace/api-client-react';
import { createDraftRoom } from '@/lib/draft-api';
import { fetchGameplayHistory, type OpponentSummary } from '@/lib/gameplay-history-api';
import { useAccount } from '@/hooks/use-account';
import { signInHref } from '@/components/auth/clerk-config';
import type { DraftSeriesScore } from '@/lib/draft-banter';

const NAME_KEY = 'loodie:name';

function storedPlayerName(): string {
  try {
    return localStorage.getItem(NAME_KEY)?.trim() || 'Player';
  } catch {
    return 'Player';
  }
}

function fmtShortDate(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function usePlayAgain() {
  const [, navigate] = useLocation();
  const [creating, setCreating] = useState<'ludi' | 'draughts' | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function startFresh(game: 'ludi' | 'draughts', onStarted?: () => void) {
    if (creating) return;
    setCreating(game);
    setErr(null);
    const name = storedPlayerName();
    try {
      if (game === 'ludi') {
        const room = await createRoom({ name, capacity: 2 });
        onStarted?.();
        navigate(`/room/${room.code}`);
      } else {
        const room = await createDraftRoom(name, true);
        onStarted?.();
        navigate(`/draft/${room.code}`);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not start a new table right now.');
    } finally {
      setCreating(null);
    }
  }

  return { creating, err, startFresh };
}

function MatchHistoryList({ opponent }: { opponent: OpponentSummary }) {
  return (
    <ol className="mt-2.5 space-y-1.5 text-xs">
      {opponent.recentMatches.map(m => (
        <li
          key={m.id}
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-foreground/10 bg-[#fffdf7] px-3 py-2"
        >
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider ${
                m.game === 'draughts'
                  ? 'bg-[#1a1410] text-[#f6c218]'
                  : 'bg-[#0f8a43] text-[#fff6e6]'
              }`}
            >
              {m.game === 'draughts' ? 'Draughts' : 'Ludi'}
            </span>
            <span className="font-bold text-[#163b30]">
              You: {m.yourOutcome}
            </span>
            <span className="text-foreground/60">· {opponent.name}: {m.theirOutcome}</span>
          </div>
          <span className="font-mono text-[11px] text-foreground/55">
            {fmtShortDate(m.playedAt)} · {m.roomCode}
          </span>
        </li>
      ))}
    </ol>
  );
}

export function ProfileGameplayStats({ userId }: { userId: string }) {
  const [expanded, setExpanded] = useState<string | null>(null);
  const { creating, err, startFresh } = usePlayAgain();

  const q = useQuery({
    queryKey: ['gameplay-history', userId],
    queryFn: () => fetchGameplayHistory(),
    staleTime: 30_000,
    retry: 1,
    refetchOnWindowFocus: false,
  });

  return (
    <section className="ad-card space-y-4" data-testid="card-profile-gameplay-stats">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2">
            <History size={18} aria-hidden="true" /> Gameplay stats &amp; people you&apos;ve played
          </h2>
          <p className="ad-note mt-0.5">
            Your verified online Jamaican Ludi and Jamaican Draughts stats stay separate. Tap any person to see your history and start a rematch.
          </p>
        </div>
        <Link href="/my-record" className="ad-btn" data-testid="link-profile-full-record">
          <Trophy size={14} aria-hidden="true" /> Full Ludi ledger
        </Link>
      </div>

      {q.isLoading ? (
        <div className="ad-skel" style={{ height: 96 }} />
      ) : q.isError ? (
        <div className="ad-err" role="alert">
          Could not load your gameplay stats right now.
          <button type="button" className="ad-btn ml-2" onClick={() => void q.refetch()}>Retry</button>
        </div>
      ) : q.data ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-2xl border border-[#0f8a43]/30 bg-[#f2fbf5] p-3.5" data-testid="stats-profile-ludi">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#0f8a43]">Jamaican Ludi</p>
              <div className="mt-2 grid grid-cols-3 gap-2 text-center">
                <div>
                  <p className="font-display text-2xl text-[#163b30]">{q.data.ludiSummary.roundsPlayed}</p>
                  <p className="text-[11px] text-foreground/65">Rounds</p>
                </div>
                <div>
                  <p className="font-display text-2xl text-[#163b30]">{q.data.ludiSummary.firstPlaces}</p>
                  <p className="text-[11px] text-foreground/65">1st places</p>
                </div>
                <div>
                  <p className="font-display text-2xl text-[#163b30]">{q.data.ludiSummary.podiums}</p>
                  <p className="text-[11px] text-foreground/65">Podiums</p>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-[#d4a017]/50 bg-[#fffaf0] p-3.5" data-testid="stats-profile-draughts">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#7c5600]">Jamaican Draughts</p>
              <div className="mt-2 grid grid-cols-4 gap-2 text-center">
                <div>
                  <p className="font-display text-2xl text-[#163b30]">{q.data.draughtsSummary.gamesPlayed}</p>
                  <p className="text-[11px] text-foreground/65">Games</p>
                </div>
                <div>
                  <p className="font-display text-2xl text-[#0f8a43]">{q.data.draughtsSummary.wins}</p>
                  <p className="text-[11px] text-foreground/65">Wins</p>
                </div>
                <div>
                  <p className="font-display text-2xl text-[#d9342b]">{q.data.draughtsSummary.losses}</p>
                  <p className="text-[11px] text-foreground/65">Losses</p>
                </div>
                <div>
                  <p className="font-display text-2xl text-[#7c5600]">{q.data.draughtsSummary.draws}</p>
                  <p className="text-[11px] text-foreground/65">Draws</p>
                </div>
              </div>
            </div>
          </div>

          {err && <div className="ad-err" role="alert">{err}</div>}

          <div className="space-y-2">
            <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-[#163b30]">
              <Users size={15} aria-hidden="true" /> Head-to-head history ({q.data.opponents.length})
            </h3>
            {q.data.opponents.length === 0 ? (
              <p className="ad-note" data-testid="text-no-opponents">
                No verified online opponents yet. Play an online Ludi or Draughts round while signed in and your head-to-head history will appear here.
              </p>
            ) : (
              <ul className="space-y-2" data-testid="list-profile-opponents">
                {q.data.opponents.map(opp => {
                  const key = opp.name.toLowerCase();
                  const isOpen = expanded === key;
                  return (
                    <li
                      key={key}
                      className="rounded-2xl border border-foreground/15 bg-card p-3 transition-colors"
                      data-testid={`opponent-row-${key}`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setExpanded(isOpen ? null : key)}
                          className="flex flex-1 items-center justify-between gap-3 text-left cursor-pointer"
                          aria-expanded={isOpen}
                        >
                          <div className="min-w-0">
                            <p className="font-bold text-sm text-[#163b30] truncate">{opp.name}</p>
                            <p className="text-xs text-foreground/65">
                              Record: <strong className="text-[#163b30]">You {opp.yourWins} – {opp.theirWins} {opp.name}</strong>
                              {opp.draws > 0 ? ` (${opp.draws} ${opp.draws === 1 ? 'draw' : 'draws'})` : ''}
                              {' · '}{opp.totalGames} completed {opp.totalGames === 1 ? 'game' : 'games'}
                            </p>
                            {(opp.ludiRecord?.games || opp.draughtsRecord?.games) ? (
                              <div className="mt-1 flex flex-wrap gap-1.5 text-[10.5px] font-bold">
                                {opp.ludiRecord && opp.ludiRecord.games > 0 && (
                                  <span className="rounded-full bg-[#eaf7ee] px-2 py-0.5 text-[#0f8a43]">
                                    Ludi {opp.ludiRecord.yourWins}–{opp.ludiRecord.theirWins}
                                  </span>
                                )}
                                {opp.draughtsRecord && opp.draughtsRecord.games > 0 && (
                                  <span className="rounded-full bg-[#fff8df] px-2 py-0.5 text-[#7c5600]">
                                    Draughts {opp.draughtsRecord.yourWins}–{opp.draughtsRecord.theirWins}{opp.draughtsRecord.draws > 0 ? ` (${opp.draughtsRecord.draws}D)` : ''}
                                  </span>
                                )}
                              </div>
                            ) : null}
                          </div>
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-foreground/60">
                            {isOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                          </span>
                        </button>

                        <button
                          type="button"
                          disabled={creating !== null}
                          onClick={() => void startFresh(opp.lastGameKind)}
                          data-testid={`button-play-again-${key}`}
                          className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-[#163b30] px-3 py-1.5 text-xs font-extrabold text-[#fff6e6] hover:bg-[#0f8a43] disabled:opacity-50 cursor-pointer"
                        >
                          {creating === opp.lastGameKind ? <Loader2 size={13} className="animate-spin" /> : <Play size={13} />}
                          Play again
                        </button>
                      </div>

                      {isOpen && (
                        <div className="mt-3 border-t border-foreground/10 pt-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-foreground/65">
                              Recent matches · Last played {fmtShortDate(opp.lastPlayedAt)}
                            </span>
                            <div className="flex flex-wrap gap-1.5">
                              <button
                                type="button"
                                disabled={creating !== null}
                                onClick={() => void startFresh('ludi')}
                                className="inline-flex items-center gap-1 rounded-lg border border-[#0f8a43] bg-[#eaf7ee] px-2.5 py-1 text-[11px] font-bold text-[#0f8a43] hover:bg-[#d8f1e0] cursor-pointer"
                              >
                                <Repeat2 size={12} /> New Ludi room
                              </button>
                              <button
                                type="button"
                                disabled={creating !== null}
                                onClick={() => void startFresh('draughts')}
                                className="inline-flex items-center gap-1 rounded-lg border border-[#163b30] bg-[#fff8df] px-2.5 py-1 text-[11px] font-bold text-[#163b30] hover:bg-[#f6e8b8] cursor-pointer"
                              >
                                <Crown size={12} /> New Draughts room
                              </button>
                            </div>
                          </div>
                          <MatchHistoryList opponent={opp} />
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </>
      ) : null}
    </section>
  );
}

interface ModalProps {
  open: boolean;
  playerName: string;
  isSelf?: boolean;
  currentGame: 'ludi' | 'draughts';
  sessionSeries?: DraftSeriesScore | null;
  sessionSeriesLabels?: { leftName: string; rightName: string; selfSide?: 'left' | 'right' } | null;
  onClose: () => void;
}

export function PlayerHistoryModal({
  open,
  playerName,
  isSelf = false,
  currentGame,
  sessionSeries,
  sessionSeriesLabels,
  onClose,
}: ModalProps) {
  const account = useAccount();
  const { creating, err, startFresh } = usePlayAgain();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const q = useQuery({
    queryKey: ['gameplay-history', account.kind === 'signed-in' ? account.userId : 'guest', isSelf ? 'self' : playerName.toLowerCase()],
    queryFn: () => fetchGameplayHistory(isSelf ? undefined : playerName),
    enabled: open && account.kind === 'signed-in',
    staleTime: 20_000,
    retry: 1,
    refetchOnWindowFocus: false,
  });

  if (!open) return null;

  const opponent = !isSelf ? q.data?.opponents[0] : undefined;
  const seriesTotal = sessionSeries ? sessionSeries.leftWins + sessionSeries.rightWins + sessionSeries.draws : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={`${playerName} gameplay stats and history`}
      data-testid="modal-player-history"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-3xl border-2 border-[#163b30] bg-[#fffdf5] shadow-2xl"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 bg-[#163b30] px-5 py-4 text-[#fffdf5]">
          <div className="min-w-0">
            <p className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#f6c218]">
              {isSelf ? 'Your Player Profile' : 'Head-to-Head Profile'}
            </p>
            <h2 className="font-display text-2xl truncate">{playerName}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close player profile"
            data-testid="button-close-player-history"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-[#fffdf5] hover:bg-white/20 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <div className="max-h-[70vh] space-y-4 overflow-y-auto p-5 text-sm">
          {seriesTotal > 0 && sessionSeries && !isSelf && (() => {
            const selfIsRight = sessionSeriesLabels?.selfSide === 'right';
            const mySeriesWins = selfIsRight ? sessionSeries.rightWins : sessionSeries.leftWins;
            const oppSeriesWins = selfIsRight ? sessionSeries.leftWins : sessionSeries.rightWins;
            const leftLbl = sessionSeriesLabels?.selfSide ? 'You' : (sessionSeriesLabels?.leftName ?? 'Host');
            const rightLbl = sessionSeriesLabels?.selfSide ? playerName : (sessionSeriesLabels?.rightName ?? playerName);
            return (
              <div className="flex items-center justify-between gap-2 rounded-2xl border border-[#d4a017]/50 bg-[#fff8df] px-3.5 py-2.5 text-xs font-bold text-[#163b30]">
                <span className="inline-flex items-center gap-1.5 shrink-0">
                  <Trophy size={14} className="text-[#b8860b]" /> This table series
                </span>
                <span className="font-mono text-right truncate">
                  {leftLbl} {mySeriesWins} – {oppSeriesWins} {rightLbl}
                  {sessionSeries.draws > 0 ? ` (${sessionSeries.draws}D)` : ''}
                </span>
              </div>
            );
          })()}

          {account.kind !== 'signed-in' ? (
            <div className="rounded-2xl border border-foreground/15 bg-card p-4 text-center space-y-2">
              <p className="font-bold text-[#163b30]">Sign in to track full match history</p>
              <p className="text-xs text-foreground/70">
                When you&apos;re signed in, clicking any player shows your verified all-time Ludi and Draughts record against them across rooms.
              </p>
              <Link
                href={signInHref()}
                onClick={onClose}
                className="inline-flex items-center justify-center rounded-xl bg-[#163b30] px-4 py-2 text-xs font-extrabold text-[#fff6e6]"
              >
                Sign in
              </Link>
            </div>
          ) : q.isLoading ? (
            <div className="flex items-center justify-center gap-2 py-6 text-xs text-foreground/65">
              <Loader2 size={16} className="animate-spin" /> Loading gameplay history…
            </div>
          ) : q.isError ? (
            <div className="rounded-xl border border-[#d9342b]/40 bg-[#fff3f2] p-3 text-xs text-[#9e1f18]">
              Could not load gameplay history right now.
            </div>
          ) : isSelf && q.data ? (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-2xl border border-[#0f8a43]/30 bg-[#f2fbf5] p-3 text-center">
                  <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#0f8a43]">Jamaican Ludi</p>
                  <p className="font-display text-2xl text-[#163b30] mt-1">{q.data.ludiSummary.firstPlaces} wins</p>
                  <p className="text-[11px] text-foreground/70">
                    {q.data.ludiSummary.roundsPlayed} completed · {q.data.ludiSummary.podiums} podiums
                  </p>
                </div>
                <div className="rounded-2xl border border-[#d4a017]/50 bg-[#fffaf0] p-3 text-center">
                  <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#7c5600]">Jamaican Draughts</p>
                  <p className="font-display text-2xl text-[#163b30] mt-1">{q.data.draughtsSummary.wins}W – {q.data.draughtsSummary.losses}L</p>
                  <p className="text-[11px] text-foreground/70">
                    {q.data.draughtsSummary.gamesPlayed} completed{q.data.draughtsSummary.draws > 0 ? ` · ${q.data.draughtsSummary.draws} draws` : ''}
                  </p>
                </div>
              </div>
              <Link
                href="/profile"
                onClick={onClose}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#163b30] bg-card px-4 py-2 text-xs font-extrabold text-[#163b30] hover:bg-[#eaf7ee]"
              >
                Open full Profile &amp; Opponents
              </Link>
            </div>
          ) : opponent ? (() => {
            const decided = opponent.yourWins + opponent.theirWins;
            const winPct = decided > 0 ? Math.round((opponent.yourWins / decided) * 100) : null;
            const ludiRec = opponent.ludiRecord;
            const draughtsRec = opponent.draughtsRecord;
            return (
              <div className="space-y-3">
                <div className="rounded-2xl border border-[#163b30]/20 bg-card p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between text-[11px] font-extrabold uppercase tracking-wider text-foreground/60">
                    <span>Verified head-to-head</span>
                    <span>{opponent.totalGames} completed {opponent.totalGames === 1 ? 'game' : 'games'}</span>
                  </div>
                  <div className={`grid ${opponent.draws > 0 ? 'grid-cols-3' : 'grid-cols-2'} gap-2 text-center`}>
                    <div className="rounded-xl bg-[#f2fbf5] border border-[#0f8a43]/25 p-2.5">
                      <p className="font-display text-2xl text-[#0f8a43]">{opponent.yourWins}</p>
                      <p className="text-[11px] font-bold text-[#163b30]">You</p>
                    </div>
                    {opponent.draws > 0 && (
                      <div className="rounded-xl bg-[#fffaf0] border border-[#d4a017]/35 p-2.5">
                        <p className="font-display text-2xl text-[#7c5600]">{opponent.draws}</p>
                        <p className="text-[11px] font-bold text-foreground/65">Draws</p>
                      </div>
                    )}
                    <div className="rounded-xl bg-[#fff5f4] border border-[#d9342b]/25 p-2.5">
                      <p className="font-display text-2xl text-[#d9342b]">{opponent.theirWins}</p>
                      <p className="text-[11px] font-bold text-[#163b30] truncate">{opponent.name}</p>
                    </div>
                  </div>
                  {winPct !== null && (
                    <div className="space-y-1">
                      <div className="flex h-2 w-full overflow-hidden rounded-full bg-[#f0e6cc]">
                        <div className="bg-[#0f8a43]" style={{ width: `${winPct}%` }} />
                        <div className="bg-[#d9342b]" style={{ width: `${100 - winPct}%` }} />
                      </div>
                      <p className="text-[11px] text-center text-foreground/65">
                        You win <strong className="text-[#163b30]">{winPct}%</strong> of decided matches
                      </p>
                    </div>
                  )}
                </div>

                {(ludiRec?.games || draughtsRec?.games) ? (
                  <div className="grid grid-cols-2 gap-2">
                    {ludiRec && ludiRec.games > 0 && (
                      <div className="rounded-xl border border-[#0f8a43]/30 bg-[#f2fbf5] px-3 py-2 text-xs">
                        <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#0f8a43]">Jamaican Ludi</p>
                        <p className="font-bold text-[#163b30] mt-0.5">You {ludiRec.yourWins} – {ludiRec.theirWins} {opponent.name}</p>
                        <p className="text-[11px] text-foreground/60">{ludiRec.games} {ludiRec.games === 1 ? 'round' : 'rounds'}</p>
                      </div>
                    )}
                    {draughtsRec && draughtsRec.games > 0 && (
                      <div className="rounded-xl border border-[#d4a017]/50 bg-[#fffaf0] px-3 py-2 text-xs">
                        <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#7c5600]">Jamaican Draughts</p>
                        <p className="font-bold text-[#163b30] mt-0.5">
                          You {draughtsRec.yourWins} – {draughtsRec.theirWins} {opponent.name}
                          {draughtsRec.draws > 0 ? ` (${draughtsRec.draws}D)` : ''}
                        </p>
                        <p className="text-[11px] text-foreground/60">{draughtsRec.games} {draughtsRec.games === 1 ? 'game' : 'games'}</p>
                      </div>
                    )}
                  </div>
                ) : null}

                <div>
                  <p className="text-xs font-extrabold text-[#163b30]">Recent matches with {opponent.name}</p>
                  <MatchHistoryList opponent={opponent} />
                </div>
              </div>
            );
          })() : (
            <p className="rounded-2xl border border-foreground/15 bg-card p-4 text-center text-xs text-foreground/70">
              No completed verified matches with <strong>{playerName}</strong> recorded yet. Finish this round while signed in to start your head-to-head history!
            </p>
          )}

          {err && (
            <p className="rounded-xl bg-[#fff3f2] px-3 py-2 text-xs font-semibold text-[#9e1f18]" role="alert">
              {err}
            </p>
          )}

          {!isSelf && (
            <div className="space-y-2 border-t border-foreground/10 pt-3">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-foreground/60">
                Play again with {playerName}
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={creating !== null}
                  onClick={() => void startFresh(currentGame, onClose)}
                  data-testid="button-modal-play-again-primary"
                  className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl bg-[#163b30] px-3 py-2 text-xs font-extrabold text-[#fff6e6] hover:bg-[#0f8a43] disabled:opacity-50 cursor-pointer"
                >
                  {creating === currentGame ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
                  New {currentGame === 'draughts' ? 'Draughts' : 'Ludi'} room
                </button>
                <button
                  type="button"
                  disabled={creating !== null}
                  onClick={() => void startFresh(currentGame === 'draughts' ? 'ludi' : 'draughts', onClose)}
                  data-testid="button-modal-play-again-other"
                  className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-[#163b30] bg-card px-3 py-2 text-xs font-extrabold text-[#163b30] hover:bg-[#fff8df] disabled:opacity-50 cursor-pointer"
                >
                  {creating === (currentGame === 'draughts' ? 'ludi' : 'draughts') ? <Loader2 size={14} className="animate-spin" /> : <Repeat2 size={14} />}
                  Try {currentGame === 'draughts' ? 'Ludi' : 'Draughts'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
