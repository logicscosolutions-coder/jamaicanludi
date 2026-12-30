import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowUpRight, Bot, Eye, HelpCircle, Loader2, Lock, LogOut, Unlock, UserCheck, WifiOff } from 'lucide-react';
import { getGetRoomQueryKey, type ActionInput, type LegalMove, type Room } from '@workspace/api-client-react';
import { useAccount } from '@/hooks/use-account';
import { signInHref } from '@/components/auth/clerk-config';
import { LudiBoard } from '@/components/ludi-board';
import { ErrorNote } from '@/components/paint';
import { MoveControls } from '@/components/room/move-controls';
import { WinnerPanel } from '@/components/room/winner-panel';
import { CornerEditor, CornerTag } from '@/components/corner-name';
import { describeProgress } from '@/lib/board';
import { colorOf, piecesHome } from '@/lib/game';
import { cn } from '@/lib/utils';
import { groupBoardMoves } from '@/lib/board-moves';
import { BoardDice3D } from '@/components/board-dice-3d';
import { MomentBoardEffect, MomentNotice, MomentPreviewTools, MomentFeedbackControls, momentAnnouncement } from '@/components/game-moments';
import { useGameMoments } from '@/hooks/use-game-moments';
import { useTableTaunts } from '@/hooks/use-table-taunts';
import { TauntBar } from '@/components/room/taunt-bar';
import { useTurnClock } from '@/hooks/use-turn-clock';
import { PausedBanner, TableClock } from '@/components/room/table-clock';
import { Standings } from '@/components/room/standings';
import { GameName } from '@/components/game-name';
import { TableScore } from '@/components/room/table-score';
import { ordinal, MAX_PLAYERS } from '@workspace/ludi-engine';
import { useTurnAlert } from '@/hooks/use-turn-alert';
import { PlayerSymbol } from '@/components/player-symbol';
import { usePlayerSymbols } from '@/hooks/use-player-symbols';
import { previewResults } from '@/components/room/result-model';
import { ResultHeader } from '@/components/room/result-header';
import { PlayerHistoryModal } from '@/components/player-history-panel';
import { AccountSavePrompt } from '@/components/auth/account-save-prompt';
import { AdSlot } from '@/components/ads/ad-slot';
import type { MomentKind } from '@/lib/game-moments';

function SpectatorReclaimCard({ room }: { room: Room }) {
  const account = useAccount();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const canReclaim = room.mode !== 'quick' && room.code !== 'PRACTICE';
  const humanSeats = room.players.filter(p => !p.isCpu);

  const reclaim = async (playerId: string) => {
    if (claimingId) return;
    setClaimingId(playerId);
    setErr(null);
    try {
      const base = import.meta.env.BASE_URL.replace(/\/$/, '');
      const res = await fetch(`${base}/api/rooms/${encodeURIComponent(room.code)}/reclaim`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ playerId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErr(typeof data?.error === 'string' ? data.error : 'Could not reconnect to that seat.');
        return;
      }
      qc.setQueryData<Room>(getGetRoomQueryKey(room.code), data as Room);
      setOpen(false);
    } catch {
      setErr('Could not reach the server. Try again in a moment.');
    } finally {
      setClaimingId(null);
    }
  };

  return (
    <div className="rounded-2xl border border-[#d2dbce] bg-[#fffdf5] px-3.5 py-3 text-xs sm:text-sm space-y-2.5" data-testid="text-spectator">
      <div className="flex items-center justify-between gap-2 font-bold text-[#163b30]">
        <div className="flex items-center gap-2">
          <Eye className="w-4 h-4 shrink-0 text-[#0f8a43]" />
          <span>Watching from the verandah</span>
        </div>
        {(room.spectatorCount ?? 0) > 0 && (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#eef9f1] border border-[#0f8a43]/25 px-2 py-0.5 font-mono text-[10px] font-bold text-[#0f8a43]">
            {room.spectatorCount} watching
          </span>
        )}
      </div>
      <p className="text-xs text-[#4a625b]">
        Enjoy the match! You can grab a seat when the host opens the next lobby.
      </p>

      {canReclaim && humanSeats.length > 0 && (
        <div className="border-t border-foreground/15 pt-2.5 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => { setOpen(v => !v); setErr(null); }}
              data-testid="button-open-reclaim"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#156a4b] px-3.5 py-2 text-xs font-extrabold text-[#fffdf5] shadow-[0_3px_0_#0e5038] hover:bg-[#125a3f] transition-colors cursor-pointer"
            >
              <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
              {open ? 'Hide seat list' : 'Already playing? Reclaim my seat'}
            </button>
            {account.kind === 'signed-out' && (
              <Link
                href={signInHref()}
                className="inline-flex items-center gap-1 rounded-xl border border-foreground/30 bg-[#fffdf5] px-3 py-2 text-xs font-extrabold text-[#142622] hover:bg-[#fff8df]"
                data-testid="link-reclaim-sign-in"
              >
                Sign in to auto-rejoin
              </Link>
            )}
          </div>

          {open && (
            <div className="space-y-2 rounded-xl border border-foreground/15 bg-[#fffdf5] p-3" data-testid="panel-reclaim-seats">
              <p className="text-xs text-[#4a625b]">
                Tap your name below to reconnect this browser to your seat:
              </p>
              <div className="flex flex-wrap gap-2">
                {humanSeats.map(p => (
                  <button
                    key={p.id}
                    type="button"
                    disabled={claimingId !== null}
                    onClick={() => void reclaim(p.id)}
                    data-testid={`button-reclaim-seat-${p.id}`}
                    className="inline-flex items-center gap-2 rounded-xl border-2 border-[#163b30]/25 bg-card px-3 py-2 text-xs font-extrabold text-[#142622] hover:border-[#156a4b] hover:bg-[#eef9f1] disabled:opacity-50 cursor-pointer"
                  >
                    <span
                      className="h-3 w-3 rounded-full ring-1 ring-black/20"
                      style={{ background: colorOf(p.color).fill }}
                      aria-hidden="true"
                    />
                    {p.name}
                    {claimingId === p.id && <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />}
                  </button>
                ))}
              </div>
              {err && (
                <div className="rounded-lg bg-[#fff3f2] px-2.5 py-2 text-xs font-semibold text-[#9e1f18] space-y-1.5" role="alert" data-testid="status-reclaim-error">
                  <p>{err}</p>
                  {account.kind === 'signed-out' && err.toLowerCase().includes('sign in') && (
                    <Link href={signInHref()} className="inline-block font-extrabold underline text-[#156a4b]">
                      Sign in now →
                    </Link>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

interface Props {
  room: Room;
  act: (d: ActionInput) => Promise<Room | null>;
  busy: boolean;
  error: string | null;
  onLeave: () => void;
  stale: boolean;
  onRetry?: () => void;
  /** Replaces the online winner panel (used by the solo practice table). */
  finishedPanel?: ReactNode;
  leaveLabel?: string;
  rollNote?: string;
  enable3DPreview?: boolean;
  allowMomentPreview?: boolean;
  guidance?: ReactNode;
  milestoneNotice?: ReactNode;
  controlsDisabled?: boolean;
  initialMomentPreview?: MomentKind;
  initialResultsPreview?: number;
}

export function GameView({ room, act, busy, error, onLeave, stale, onRetry, finishedPanel, leaveLabel = 'Leave game', rollNote = 'Online rolls always land on the board, so every roll is valid.', enable3DPreview = false, allowMomentPreview = false, initialMomentPreview, initialResultsPreview, guidance, milestoneNotice, controlsDisabled = false, sidePanel }: Props & { sidePanel?: import('react').ReactNode }) {
  const { moment, preview, dismiss, feedback } = useGameMoments(room, allowMomentPreview ? initialMomentPreview : undefined);
  const taunts = useTableTaunts(room);
  const secondsLeft = useTurnClock(room);
  const paused = !!room.paused;
  const L = room.trackLength;
  const n = room.players.length;
  const mySeat = room.players.findIndex((p) => p.id === room.meId);
  const current = room.players[room.turnIndex];
  const playing = room.status === 'playing';
  const myTurn = playing && mySeat >= 0 && mySeat === room.turnIndex;
  const moves = useMemo(() => (myTurn ? room.legalMoves : []), [myTurn, room.legalMoves]);
  const [selPiece, setSelPiece] = useState<number | null>(null);
  const [hover, setHover] = useState<LegalMove | null>(null);
  const [chosenDestination, setChosenDestination] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [show3D, setShow3D] = useState(true);
  const [replay3D, setReplay3D] = useState(0);
  const [profileTarget, setProfileTarget] = useState<{ name: string; isSelf: boolean } | null>(null);
  const [showStripLegend, setShowStripLegend] = useState(false);
  const [resultsPreview, setResultsPreview] = useState<number | null>(allowMomentPreview && initialResultsPreview !== undefined ? Math.min(initialResultsPreview, MAX_PLAYERS) : null);
  const actionLock = useRef(false);
  // Equal consecutive rolls still animate, without re-rolling on a move or rename.
  const lastRollId = [...room.events].reverse().find(e => / rolled [1-6] and [1-6]\.$/.test(e.text))?.id;
  const turnKey = `${room.meId}-${room.turnIndex}-${lastRollId}-${room.remainingDice.join('')}-${room.players.map(p => p.pieces.join(',')).join(';')}-${paused}`;
  const locked = busy || submitting || stale || paused || secondsLeft === 0 || controlsDisabled;

  useEffect(() => {
    setSelPiece(null);
    setHover(null);
    setChosenDestination(null);
  }, [turnKey]);

  const clickable = useMemo(() => new Set(locked ? [] : moves.map((m) => `${mySeat}:${m.piece}`)), [moves, mySeat, locked]);
  const shownMoves = selPiece === null ? moves : moves.filter((m) => m.piece === selPiece);
  const groups = groupBoardMoves(selPiece === null ? [] : shownMoves, room.dice);
  const highlights = (hover ? [hover] : []).map((m) => ({ seat: mySeat, progress: m.destination }));

  const submitAction = async (action: ActionInput) => {
    if (locked || actionLock.current || !myTurn) return;
    actionLock.current = true;
    setSubmitting(true);
    try { await act(action); }
    finally { actionLock.current = false; setSubmitting(false); }
  };
  const turnAlert = useTurnAlert(myTurn && !paused, feedback.muted);
  const { enabled: letters } = usePlayerSymbols();
  // Bring the result and its Run it back button on screen when a game ends.
  const resultsRef = useRef<HTMLDivElement>(null);
  const finished = room.status === 'finished';
  useEffect(() => {
    if (!finished) return;
    const timer = setTimeout(() => resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 1200);
    return () => clearTimeout(timer);
  }, [finished]);
  const doMove = (m: LegalMove) => submitAction({ type: 'move', piece: m.piece, dice: m.dice });

  const onPieceClick = (_seat: number, piece: number) => {
    if (locked || !moves.some(m => m.piece === piece)) return;
    setChosenDestination(null);
    setHover(null);
    setSelPiece((s) => (s === piece ? null : piece));
  };
  const onDestinationClick = (progress: number) => {
    if (locked) return;
    const group = groups.find(g => g.destination === progress);
    if (!group) return;
    if (group.moves.length === 1) void doMove(group.moves[0]);
    else { setChosenDestination(progress); setHover(group.moves[0]); }
  };

  const diceLabel = (m: LegalMove) => m.dice.map((i) => room.dice[i]).join(' + ');
  const winner = room.players.find((p) => p.id === room.winnerId);
  const cc = current ? colorOf(current.color) : null;

  if (allowMomentPreview && resultsPreview !== null) {
    const sample = previewResults(room, resultsPreview);
    return <section className="mx-auto mt-4 max-w-[680px]" data-testid="panel-results-preview">
      <div className="rounded-xl border-2 border-[#163b30] bg-[#fff3cf] p-4">
        <h2 className="font-display text-xl">Rankings preview — sample only</h2>
        <p className="mt-1 text-sm">These are sample placings, not your game result. Previewing does not save a result, earn achievements or report a completed game.</p>
        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Sample player count">
          {[2, 3, 4].map(n => <button key={n} className="jm-ghost" style={resultsPreview === n ? { background: '#f2bd54' } : undefined} aria-pressed={resultsPreview === n} onClick={() => setResultsPreview(n)} data-testid={`button-sample-count-${n}`}>{n} players</button>)}
        </div>
        <button className="jm-ghost mt-3" onClick={() => setResultsPreview(null)} data-testid="button-close-results-preview">Back to practice table</button>
      </div>
      <div className="wp mt-4">
        <ResultHeader room={sample} />
        <Standings room={sample} />
      </div>
      <button className="jm-ghost mt-4" onClick={() => setResultsPreview(null)}>Back to practice table</button>
    </section>;
  }

  return (
    <div className="grid lg:grid-cols-[minmax(0,1fr)_400px] gap-6 lg:gap-8 pt-3 items-start">
      <div className={playing ? 'lg:sticky lg:top-4' : undefined}>
        <p className="sr-only" role="status" aria-live="polite" data-testid="status-moment">{momentAnnouncement(moment)}</p>
        {moment?.kind === 'win' && <MomentNotice moment={moment} inFlow onDismiss={dismiss} />}
        <TableScore room={room} />
        {room.status === 'finished' && <div ref={resultsRef} className="mb-4 scroll-mt-3" data-testid="panel-table-results">
          {finishedPanel ?? <WinnerPanel room={room} winner={winner} act={act} busy={busy} onLeave={onLeave} />}
        </div>}
        <div className="gm-slot mx-auto max-w-[680px]">
          {moment && moment.kind !== 'win' && <MomentNotice moment={moment} inFlow={!(playing && current)} />}
          {playing && current && cc && (
            <div className="mb-2 overflow-hidden rounded-2xl border border-[#d2dbce] bg-card shadow-xs">
              <AnimatePresence mode="wait">
                <motion.div
                  key={current.id}
                  initial={{ opacity: 0.7 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0.7 }}
                  transition={{ duration: 0.16 }}
                  className="flex items-center gap-2 px-3 py-2"
                  style={{ background: cc.fill, color: cc.ink }}
                  data-testid="banner-turn"
                >
                  <span className="font-display text-base sm:text-xl leading-none flex-1 truncate">
                    {myTurn ? 'Your turn.' : current.isCpu ? `${current.name} (CPU)` : `${current.name}'s turn`}
                  </span>
                  {room.extraTurn && (
                    <span className="rounded-full bg-[#1a1410] text-[#f6c218] font-mono text-[10px] uppercase tracking-wider px-2 py-0.5 shrink-0" data-testid="badge-extra-turn">
                      Six! Bonus
                    </span>
                  )}
                  <TableClock
                    room={room}
                    secondsLeft={secondsLeft}
                    isHost={room.meId === room.hostId}
                    disabled={busy || stale}
                    act={act}
                    inline
                  />
                </motion.div>
              </AnimatePresence>
              <PausedBanner room={room} isHost={room.meId === room.hostId} />
              <MoveControls
                room={room}
                myTurn={myTurn}
                disabled={locked}
                pending={busy || submitting}
                paused={paused}
                timeUp={secondsLeft === 0}
                guidance={guidance}
                pauseMessage={controlsDisabled ? 'Use the guide buttons above to continue.' : undefined}
                selectedPiece={selPiece}
                choices={groups.find(g => g.destination === chosenDestination)?.moves ?? []}
                rollKey={lastRollId ?? `${room.turnIndex}-${room.dice.join('')}`}
                hoveredDice={hover?.dice}
                onRoll={() => void submitAction({ type: 'roll' })}
                onMove={move => void doMove(move)}
                onClear={() => { setSelPiece(null); setChosenDestination(null); setHover(null); }}
                embedded
              />
            </div>
          )}
        </div>

        {playing && (
          <Standings
            room={room}
            compact
            canEndEarly={room.meId === room.hostId && !busy && !controlsDisabled}
            onEndEarly={() => void submitAction({ type: 'end_after_first' })}
          />
        )}
        {enable3DPreview && playing && <div className="jm-3d-options">
          <label><input type="checkbox" checked={show3D} onChange={e => setShow3D(e.target.checked)} data-testid="toggle-dice-3d" /> 3D dice preview</label>
          <button type="button" onClick={() => { setShow3D(true); setSelPiece(null); setChosenDestination(null); setHover(null); setReplay3D(v => v + 1); }} title="Replay the animation only; this does not roll or use dice." data-testid="button-replay-3d">Replay throw</button>
        </div>}
        {stale && <p role="status" className="mb-2 text-sm font-semibold text-red-700">Connection shaky. Moves are paused until the board reconnects.</p>}
        {error && <div className="mb-2"><ErrorNote testId="text-game-error">{error}</ErrorNote></div>}
        {playing && (
          <div
            className="mx-auto mb-2 max-w-[680px] rounded-2xl border border-[#d2dbce] bg-card/95 px-2 py-1.5 shadow-xs"
            aria-label="Live table status and Race to Heaven progress"
            data-testid="ludi-heaven-strip"
          >
            <div className="flex items-start gap-1">
              <div className="grid flex-1 grid-cols-2 gap-1.5">
                {room.players.map((p, idx) => {
                  const homeCount = piecesHome(p.pieces, L);
                  const onTrackCount = p.pieces.filter(pos => pos >= 0 && pos < L + 5).length;
                  const baseCount = p.pieces.length - homeCount - onTrackCount;
                  const col = colorOf(p.color);
                  const active = idx === room.turnIndex;
                  const isMe = p.id === room.meId;
                  const isOnlineRoom = room.code !== 'PRACTICE';
                  const isAway = isOnlineRoom && !p.isCpu && p.online === false;
                  const showHomeLock = room.homeEntranceBlock !== false;
                  const placeIdx = room.finishOrder?.indexOf(p.id) ?? -1;
                  const pips: Array<'heaven' | 'track' | 'base'> = [
                    ...Array<'heaven'>(homeCount).fill('heaven'),
                    ...Array<'track'>(onTrackCount).fill('track'),
                    ...Array<'base'>(Math.max(0, baseCount)).fill('base'),
                  ].slice(0, 4);

                  const pillContent = (
                    <>
                      <div className="flex min-w-0 flex-1 items-center gap-1">
                        {p.isCpu ? (
                          <Bot className="h-3 w-3 shrink-0 opacity-60" aria-hidden="true" />
                        ) : isOnlineRoom ? (
                          <span
                            className={cn(
                              'inline-block h-2 w-2 shrink-0 rounded-full',
                              isAway
                                ? 'border-[1.5px] border-[#b45309] bg-[#fef3c7]'
                                : 'bg-[#16a34a] shadow-[0_0_0_2px_rgba(22,163,74,0.2)]',
                            )}
                            title={isAway ? `${p.name} appears away or disconnected` : `${p.name} is online`}
                            aria-label={isAway ? 'Away' : 'Online'}
                            data-testid={`presence-${p.id}`}
                          />
                        ) : null}
                        {letters && <PlayerSymbol color={p.color} size={14} />}
                        <span className="truncate">{isMe ? 'You' : p.name}</span>
                        {isAway && (
                          <span
                            className="shrink-0 rounded-full bg-[#fef3c7] px-1 text-[8px] font-extrabold uppercase tracking-wide text-[#9a5b00]"
                            data-testid={`badge-away-${p.id}`}
                          >
                            Away
                          </span>
                        )}
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        <span
                          className="flex items-center gap-0.5"
                          aria-label={`${homeCount} in Heaven, ${onTrackCount} on track, ${baseCount} in base`}
                          title={`${homeCount} in Heaven · ${onTrackCount} on track · ${baseCount} in base`}
                        >
                          {pips.map((state, pipIdx) => (
                            <span
                              key={pipIdx}
                              className="inline-flex h-2 w-2 items-center justify-center rounded-full border"
                              style={{
                                borderColor: col.fill,
                                background: state === 'heaven' ? col.fill : state === 'track' ? `${col.fill}22` : 'transparent',
                                opacity: state === 'base' ? 0.38 : 1,
                              }}
                            >
                              {state === 'track' && (
                                <span
                                  className="inline-block h-1 w-1 rounded-full"
                                  style={{ background: col.fill }}
                                />
                              )}
                            </span>
                          ))}
                        </span>

                        {showHomeLock && (
                          p.homeUnlocked ? (
                            <span
                              className="inline-flex items-center rounded-full bg-[#e6f7ec] p-0.5 text-[#0f8a43]"
                              title="Home lane unlocked — cleared for Heaven"
                              aria-label="Home lane unlocked"
                              data-testid={`badge-home-unlocked-${p.id}`}
                            >
                              <Unlock className="h-2.5 w-2.5" aria-hidden="true" />
                            </span>
                          ) : (
                            <span
                              className="inline-flex items-center text-foreground/35"
                              title="Home lane locked — stack 2 pieces on entrance to unlock"
                              aria-label="Home lane locked"
                              data-testid={`badge-home-locked-${p.id}`}
                            >
                              <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                            </span>
                          )
                        )}

                        {placeIdx >= 0 ? (
                          <span className="rounded-full bg-[#163b30] px-1 font-mono text-[9px] font-black text-[#f6c218]">
                            {ordinal(placeIdx + 1)}
                          </span>
                        ) : (
                          <span className="font-mono text-[10px] opacity-75">{homeCount}/4</span>
                        )}
                      </div>
                    </>
                  );

                  const pillClass = cn(
                    'flex min-w-0 items-center justify-between gap-1 rounded-xl border px-2 py-1 text-[11px] sm:text-xs font-bold transition-all',
                    active
                      ? 'border-[#e8b952] bg-[#fff8df] text-[#163b30] shadow-xs ring-1 ring-[#e8b952]/40'
                      : isAway
                        ? 'border-[#e5c98b]/60 bg-[#fffaf0]/80 text-foreground/70'
                        : 'border-transparent bg-background/65 text-foreground/85',
                    !p.isCpu && 'cursor-pointer hover:border-[#156a4b]/50 hover:bg-[#eef9f1]',
                  );

                  if (p.isCpu) {
                    return (
                      <div key={p.id} className={pillClass} data-testid={`strip-player-${p.id}`}>
                        {pillContent}
                      </div>
                    );
                  }

                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setProfileTarget({ name: p.name, isSelf: isMe })}
                      className={pillClass}
                      title={`View ${isMe ? 'your' : `${p.name}'s`} stats & head-to-head history`}
                      data-testid={`strip-player-${p.id}`}
                    >
                      {pillContent}
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => setShowStripLegend(v => !v)}
                aria-expanded={showStripLegend}
                aria-label={showStripLegend ? 'Hide icon legend' : 'Show icon legend'}
                title="What do these icons mean?"
                data-testid="button-toggle-strip-legend"
                className={cn(
                  'mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-foreground/50 hover:bg-foreground/10 hover:text-foreground transition-colors cursor-pointer',
                  showStripLegend && 'bg-foreground/10 text-foreground',
                )}
              >
                <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
            {(room.spectatorCount ?? 0) > 0 && (
              <div className="mt-1.5 flex items-center justify-center">
                <span
                  className="inline-flex items-center gap-1 rounded-full bg-[#eef9f1] border border-[#0f8a43]/25 px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#0f8a43]"
                  data-testid="badge-spectator-count"
                >
                  <Eye className="h-3 w-3" aria-hidden="true" />
                  {room.spectatorCount} {room.spectatorCount === 1 ? 'spectator' : 'spectators'} watching from the verandah
                </span>
              </div>
            )}
            {showStripLegend && (
              <div
                className="mt-1.5 flex flex-wrap items-center justify-center gap-x-3 gap-y-0.5 border-t border-foreground/10 pt-1.5 text-[10px] font-medium text-foreground/65"
                data-testid="panel-strip-legend"
              >
                <span className="inline-flex items-center gap-1">
                  <span className="inline-block h-2 w-2 rounded-full border border-foreground/45" aria-hidden="true" /> Base
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="inline-flex h-2 w-2 items-center justify-center rounded-full border border-foreground/70" aria-hidden="true">
                    <span className="h-1 w-1 rounded-full bg-foreground/70" />
                  </span> On track
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="inline-block h-2 w-2 rounded-full bg-foreground/75" aria-hidden="true" /> Heaven
                </span>
                {room.homeEntranceBlock !== false && (
                  <span className="inline-flex items-center gap-1">
                    <Unlock className="h-2.5 w-2.5 text-[#0f8a43]" aria-hidden="true" /> Home unlocked
                  </span>
                )}
                {room.code !== 'PRACTICE' && (
                  <span className="inline-flex items-center gap-1">
                    <span className="inline-block h-1.5 w-1.5 rounded-full bg-[#16a34a]" aria-hidden="true" /> Online
                  </span>
                )}
              </div>
            )}
          </div>
        )}
        <div className="relative max-w-[680px] mx-auto">
          <LudiBoard
            players={room.players}
            clickable={clickable}
            selected={selPiece !== null ? { seat: mySeat, piece: selPiece } : null}
            onPieceClick={onPieceClick}
            highlights={highlights}
            destinations={locked ? [] : groups.map(group => ({
              progress: group.destination,
              label: group.label,
              description: `Move piece ${(selPiece ?? 0) + 1} to ${describeProgress(group.destination, L).toLowerCase()}, using ${group.label}${group.moves.length > 1 ? ', choose dice order' : ''}`,
            }))}
            onDestinationClick={onDestinationClick}
            onDestinationHover={progress => setHover(groups.find(g => g.destination === progress)?.moves[0] ?? null)}
            currentSeat={playing ? room.turnIndex : null}
            homeGuideSeat={mySeat >= 0 ? mySeat : undefined}
            reaction={taunts.reaction}
            className="w-full drop-shadow-[0_20px_26px_rgba(60,30,10,.35)]"
          />
          {enable3DPreview && show3D && playing && <div className="absolute inset-0 pointer-events-none" aria-hidden={selPiece !== null} style={{ visibility: selPiece === null ? 'visible' : 'hidden' }}>
            <BoardDice3D
              dice={room.dice.length === 2 ? [room.dice[0], room.dice[1]] : [3, 5]}
              rollKey={`${lastRollId ?? 'sample'}-${replay3D}`}
              sample={room.dice.length !== 2}
            />
          </div>}
          {moment && <MomentBoardEffect moment={moment} />}
        </div>
        <p className="mt-2 text-center font-mono text-[11px] text-foreground/55" data-testid="text-board-label">
          Traditional board &middot; {L} track squares &middot; play runs clockwise
        </p>
        {room.status === 'finished' && <div className="mt-4">
          {room.mode !== 'quick' && !allowMomentPreview && <AccountSavePrompt variant="post-game" />}
          {!allowMomentPreview && <AdSlot placement="post-game" format="rectangle" />}
        </div>}
        {milestoneNotice}
        <MomentFeedbackControls feedback={feedback} turnAlert={turnAlert} />
        {allowMomentPreview && <MomentPreviewTools onPreview={preview} onResultsPreview={() => setResultsPreview(Math.min(n, MAX_PLAYERS))} />}
      </div>

      <aside className="space-y-3">
        {sidePanel}
        {mySeat >= 0 && room.mode !== 'quick' && !allowMomentPreview && (
          <TauntBar
            suggested={taunts.suggested}
            coolingDown={taunts.coolingDown}
            cooldownSec={taunts.cooldownSec}
            busy={busy}
            voiceEnabled={taunts.voiceEnabled}
            onToggleVoice={taunts.toggleVoice}
            onDismissSuggestion={taunts.dismissSuggestion}
            onSend={tauntId => {
              taunts.markSent();
              void act({ type: 'taunt', tauntId });
            }}
          />
        )}
        {mySeat < 0 && (
          <SpectatorReclaimCard room={room} />
        )}
        {stale && (
          <div className="rounded-xl border-2 border-[#d9342b] bg-[#fff5f5] px-4 py-2.5 text-sm font-semibold flex flex-wrap items-center justify-between gap-2 text-[#9e1f18]" role="status" data-testid="text-stale">
            <span className="inline-flex items-center gap-2">
              <WifiOff className="w-4 h-4 shrink-0" aria-hidden="true" />
              Reconnecting… Showing the last board we saw.
            </span>
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                data-testid="button-retry-connection"
                className="rounded-lg bg-[#9e1f18] px-3 py-1 text-xs font-extrabold text-[#fffdf5] hover:bg-[#7d1711] cursor-pointer"
              >
                Retry now
              </button>
            )}
          </div>
        )}

        <section className="rounded-2xl bg-[#1a1410] text-[#f6e9c9] p-4 sticker" data-testid="panel-table-talk">
          <h2 className="font-display text-lg sm:text-xl">Table talk</h2>
          {room.events.length === 0 ? (
            <p className="mt-1.5 text-sm text-[#f6e9c9]/60">Quiet so far.</p>
          ) : (
            <ol className="mt-2.5 space-y-1.5 max-h-52 overflow-y-auto pr-1 text-sm" data-testid="list-events">
              {[...room.events].reverse().slice(0, 40).map((e, i) => (
                <motion.li key={e.id} initial={{ opacity: 0, x: -8 }} animate={{ opacity: i === 0 ? 1 : 0.7, x: 0 }} className="flex gap-2">
                  <span className="text-[#f6c218] font-mono">/</span>
                  <span>{e.text}</span>
                </motion.li>
              ))}
            </ol>
          )}
        </section>

        {playing && (
          <details className="rounded-2xl bg-card sticker px-4 py-3" data-testid="panel-move-list">
            <summary className="font-bold text-sm cursor-pointer">Move list (optional)</summary>
            {myTurn && moves.length > 0 ? (
              <div className="mt-3">
                <div className="flex items-center justify-between mb-2">
                  <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-foreground/60">
                    {selPiece === null ? 'All your moves' : `Piece ${selPiece + 1}`}
                  </p>
                  {selPiece !== null && (
                    <button onClick={() => { setSelPiece(null); setChosenDestination(null); setHover(null); }} className="text-xs font-bold underline">
                      Show all
                    </button>
                  )}
                </div>
                <div className="grid gap-1.5 max-h-64 overflow-y-auto pr-1">
                  {shownMoves.map((m, i) => (
                    <button
                      key={`${m.piece}-${m.dice.join('')}-${i}`}
                      disabled={locked}
                      onClick={() => doMove(m)}
                      onMouseEnter={() => setHover(m)}
                      onMouseLeave={() => setHover(null)}
                      onFocus={() => setHover(m)}
                      onBlur={() => setHover(null)}
                      className="btn-press flex items-center gap-3 rounded-xl border-2 border-foreground bg-[#fffaf0] hover:bg-[#f6c218]/40 px-3 py-2 text-left disabled:opacity-50"
                      data-testid={`button-move-${m.piece}-${m.dice.join('-')}`}
                    >
                      <span className="w-7 h-7 rounded-full border-2 border-foreground grid place-items-center font-mono text-xs font-bold shrink-0" style={{ background: colorOf(room.players[mySeat].color).fill, color: colorOf(room.players[mySeat].color).ink }}>
                        {m.piece + 1}
                      </span>
                      <span className="font-mono font-bold text-sm w-14 shrink-0">{diceLabel(m)}</span>
                      <span className="text-sm flex-1 truncate">
                        {room.players[mySeat].pieces[m.piece] < 0 ? 'Out of base to ' : 'To '}
                        {describeProgress(m.destination, L).toLowerCase()}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ) : <p className="mt-2.5 text-sm text-foreground/60">{myTurn ? 'Roll the dice to see your legal moves.' : 'Moves appear here on your turn.'}</p>}
            <p className="mt-2.5 text-[11px] text-foreground/50">{rollNote}</p>
          </details>
        )}

        <details className="rounded-2xl bg-card sticker px-4 py-3" data-testid="panel-players-rules">
          <summary className="font-bold text-sm cursor-pointer">
            Players &amp; table rules <span className="font-normal text-foreground/55">({room.players.length} seated)</span>
          </summary>
          <ul className="mt-3 space-y-2">
            {room.players.map((p, i) => {
              const c = colorOf(p.color);
              const home = piecesHome(p.pieces, L);
              const inBase = p.pieces.filter((x) => x < 0).length;
              const turn = playing && i === room.turnIndex;
              return (
                <li key={p.id} className={cn('rounded-xl border-2 px-3 py-2 flex items-center gap-3 transition-colors', turn ? 'border-foreground bg-[#f6c218]/25' : 'border-foreground/15')} data-testid={`row-game-player-${p.id}`}>
                  <span className="w-6 h-6 rounded-full border-2 border-foreground shrink-0" style={{ background: c.fill }} />
                  <div className="flex-1 min-w-0">
                    <p className="font-bold truncate text-sm">
                      {!p.isCpu ? (
                        <button
                          type="button"
                          onClick={() => setProfileTarget({ name: p.name, isSelf: p.id === room.meId })}
                          data-testid={`button-ludi-profile-${p.id}`}
                          title={`View gameplay stats & history with ${p.name}`}
                          className="truncate text-left underline decoration-foreground/30 underline-offset-2 hover:text-[#0f8a43] hover:decoration-[#0f8a43] cursor-pointer"
                        >
                          {p.name}
                        </button>
                      ) : (
                        p.name
                      )}
                      {room.finishOrder?.includes(p.id) && <span className="ml-1.5 rounded-full bg-[#f6c218]/40 px-1.5 py-0.5 text-[10px]" data-testid={`badge-place-${p.id}`}>{ordinal(room.finishOrder.indexOf(p.id) + 1)}</span>}
                      {p.id === room.meId && <span className="ml-1.5 text-[10px] rounded-full bg-[#0f8a43] text-[#fff6e6] px-1.5 py-0.5 align-middle">YOU</span>}
                      {p.isCpu && <span className="jm-cpu-badge ml-1.5" aria-label="Computer player" data-testid={`badge-game-cpu-${p.id}`}><Bot size={11} aria-hidden="true" /> CPU</span>}
                    </p>
                    <CornerTag player={p} />
                    <p className="font-mono text-[11px] text-foreground/60">
                      {home}/4 in Heaven &middot; {inBase} in base
                    </p>
                  </div>
                  <div className="flex gap-1" aria-label={`${home} of 4 pieces in Heaven`}>
                    {[0, 1, 2, 3].map((k) => (
                      <span
                        key={k}
                        className="w-2.5 h-2.5 rounded-full border"
                        style={{
                          borderColor: c.fill,
                          background: k < home ? c.fill : 'transparent',
                          opacity: k < home ? 1 : 0.4,
                        }}
                      />
                    ))}
                  </div>
                  <span title="Follow your own arrow into Heaven after a lap. No partner needed." data-testid={`status-home-${p.id}`}>
                    <ArrowUpRight className="w-4 h-4 text-[#0f8a43]" />
                  </span>
                </li>
              );
            })}
          </ul>
          <p className="mt-2.5 text-[11px] text-foreground/55">
            {room.homeEntranceBlock
              ? 'Home Entrance Block is on: stack two pieces on your entrance square to unlock your home lane. The final count into Heaven must be exact.'
              : 'After a lap, follow your own arrow straight up the lane. No entrance block required; the final count into Heaven must be exact.'}
          </p>
          <p className="mt-1.5 text-[11px] text-foreground/65">
            {room.firstPlaceWins
              ? 'First-place-only is on: the first player to bring all four pieces home wins, and remaining players are ranked by board progress.'
              : 'First home wins 1st place. Keep playing for the next places, or the host can end the game anytime after 1st place and rank everyone else by board progress.'}
          </p>
        </details>

        {mySeat >= 0 && room.status !== 'finished' && room.mode !== 'quick' && (
          <details className="rounded-2xl bg-card sticker px-4 py-3" data-testid="panel-corner">
            <summary className="font-bold text-sm cursor-pointer">
              Your corner name{' '}
              <span className="font-normal text-foreground/55">
                · {room.players[mySeat]?.cornerName?.trim() || room.players[mySeat]?.name}
              </span>
            </summary>
            <div className="mt-3">
              <CornerEditor room={room} act={act} busy={busy} compact />
            </div>
          </details>
        )}

        {room.openingRolls.length > 0 && (
          <section className="rounded-2xl bg-card sticker p-4" data-testid="panel-opening">
            <h2 className="font-display text-xl">Opening rolls</h2>
            <div className="mt-3 flex flex-wrap gap-2">
              {room.openingRolls.map((v, i) => {
                const p = room.openingRolls.length === n ? room.players[i] : undefined;
                return (
                  <span key={i} className="inline-flex items-center gap-1.5 rounded-full border-2 border-foreground/20 pl-1 pr-2.5 py-0.5 text-sm">
                    <span className="w-5 h-5 rounded-full grid place-items-center font-mono text-[11px] font-bold border border-foreground" style={{ background: p ? colorOf(p.color).fill : '#f7efdc', color: p ? colorOf(p.color).ink : '#1a1410' }}>
                      {v}
                    </span>
                    {p ? p.name : `Roll ${i + 1}`}
                  </span>
                );
              })}
            </div>
          </section>
        )}

        {mySeat >= 0 && room.mode !== 'quick' && room.code !== 'PRACTICE' && !allowMomentPreview && (
          <section className="rounded-2xl bg-card sticker px-4 py-2" data-testid="panel-game-name">
            <GameName code={room.code} />
          </section>
        )}

        {mySeat >= 0 && room.status !== 'finished' && (
          <button onClick={onLeave} disabled={busy} className="w-full inline-flex items-center justify-center gap-2 text-sm font-semibold text-foreground/60 hover:text-[#d9342b] py-2" data-testid="button-leave-game">
            <LogOut className="w-4 h-4" /> {leaveLabel}
          </button>
        )}
      </aside>
      <PlayerHistoryModal
        open={profileTarget !== null}
        playerName={profileTarget?.name ?? ''}
        isSelf={profileTarget?.isSelf}
        currentGame="ludi"
        onClose={() => setProfileTarget(null)}
      />
    </div>
  );
}
