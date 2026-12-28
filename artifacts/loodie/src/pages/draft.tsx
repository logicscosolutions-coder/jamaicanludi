import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useParams } from 'wouter';
import { ArrowLeft, Bot, Check, Clock, Copy, Crown, Flame, RefreshCw, Repeat2, Share2, ShieldAlert, Sparkles, Trophy, Users, Volume2, VolumeX } from 'lucide-react';
import {
  applyDraftAction,
  chooseDraftCpuMove,
  countPieces,
  createDraftGame,
  DRAFT_DIFFICULTIES,
  executeDraftMove,
  expireDraftTurnIfNeeded,
  legalDraftMoves,
  publicDraftRoom,
  type DraftCoord,
  type DraftDifficulty,
  type DraftGame,
  type DraftMove,
  type PublicDraftRoom,
} from '@workspace/ludi-engine/draft';
import { SiteHeader } from '@/components/site-header';
import { useAccount } from '@/hooks/use-account';
import { useLobbyArrivals } from '@/hooks/use-lobby-arrivals';
import { NotifyMe } from '@/components/notify-me';
import { DraftBoardPreview, DraftBoardView, playDraftSound, sideLabel, type ActiveDraftAnimation } from '@/components/draft/draft-board';
import { DraftMomentBanner, type DraftMoment } from '@/components/draft/draft-moments';
import { DraftBanterBubble, DraftCapturedTray, DraftSeriesPill } from '@/components/draft/draft-table-trays';
import { DraftVictoryCard } from '@/components/draft/draft-victory-card';
import { PlayerHistoryModal } from '@/components/player-history-panel';
import { readDraftSoundEnabled, writeDraftSoundEnabled } from '@/lib/draft-audio';
import { cpuPersonaName, pickCpuBanter, readDraftSeries, recordDraftSeriesResult, type BanterTrigger, type DraftSeriesScore } from '@/lib/draft-banter';
import { TauntBar } from '@/components/room/taunt-bar';
import { installTauntAudioUnlock, playTauntVoice, readVoicePreference, stopTauntVoice, unlockTauntAudio, writeVoicePreference } from '@/lib/taunt-voice';
import { createDraftRoom, getDraftRoom, joinDraftRoom, linkDraftAccount, sendDraftAction, type DraftRoomData } from '@/lib/draft-api';
import { ContinueDraftGames } from '@/components/draft/continue-draft-games';
import { rememberDraftRoom } from '@/lib/saved-games';

const NAME_KEY = 'loodie:name';

function DraftTimerPill({ secondsLeft }: { secondsLeft: number }) {
  const urgent = secondsLeft <= 10;
  const warn = secondsLeft <= 20;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-xs font-extrabold ${
        urgent
          ? 'border-[#d9342b] bg-[#fff0ef] text-[#b51f18] animate-pulse'
          : warn
            ? 'border-[#d4a017] bg-[#fff8df] text-[#7c5600]'
            : 'border-[#163b30]/25 bg-[#f2fbf5] text-[#163b30]'
      }`}
      role="timer"
      aria-label={`${secondsLeft} seconds left in turn`}
      data-testid="draft-turn-timer"
    >
      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
      {secondsLeft}s
    </span>
  );
}

function countKings(board: PublicDraftRoom['board']): { dark: number; light: number } {
  let dark = 0;
  let light = 0;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (p?.king) {
        if (p.side === 'dark') dark++;
        else light++;
      }
    }
  }
  return { dark, light };
}

function drawResultLabel(reason?: PublicDraftRoom['drawReason']): string {
  switch (reason) {
    case 'expired': return 'No one played for a week. No winner.';
    case 'agreement': return 'Draw agreed by both players.';
    case 'threefold_repetition': return 'Draw by threefold repetition.';
    case 'three_kings_limit': return 'Draw: the lone king survived the 13-move limit.';
    case 'king_only_limit': return 'Draw after 15 king-only moves without a capture.';
    case 'bare_kings': return 'Draw: one king remains on each side.';
    default: return 'Game drawn.';
  }
}

function DraftRulesCard() {
  return (
    <details className="rounded-2xl bg-card sticker p-4 text-sm" data-testid="panel-draft-rules">
      <summary className="cursor-pointer font-bold text-[#163b30] select-none">Jamaican Draughts rules (quick guide)</summary>
      <ul className="mt-3 space-y-1.5 text-xs text-foreground/80 list-disc pl-4">
        <li><strong>8×8 black squares:</strong> 12 pieces each, set on the first three rows. Black moves first; from Black’s side, the bottom-right square is playable and the bottom-left is light.</li>
        <li><strong>Men:</strong> Move 1 square diagonally forward. Capture diagonally <strong>forward or backward</strong>.</li>
        <li><strong>Captures &amp; Opportune Take:</strong> Captures are required. You may pick any legal capture path; you do not have to take the longest. Once started, a piece must continue capturing while another capture is available from its landing square. This applies to flying kings too.</li>
        <li><strong>Mandatory capture (on by default):</strong> If a player skips an available capture, the opponent may remove one piece that could have captured—including a king—before moving. If several pieces could capture, the opponent chooses among those pieces; unrelated pieces cannot be removed. Turn it off to have the game block non-capturing moves directly.</li>
        <li><strong>Flying Kings:</strong> Crowned only when finishing a move on the opponent’s back row (passing through mid-jump does not crown). Kings slide and capture diagonally across multiple open squares.</li>
        <li><strong>Draws:</strong> Bare king against bare king; the same position with the same player to move occurring three times; 13 moves by three or more kings against one lone king (with no men on the board); or 15 consecutive king-only moves without a capture. Players in private rooms may also agree to a draw.</li>
        <li><strong>No legal move means a loss.</strong> Other material-only endings, such as two kings against one, are not automatically declared draws.</li>
      </ul>
      <p className="mt-3 border-t border-foreground/10 pt-2 text-[11px] text-foreground/65">
        Rule references: <a className="underline" href="https://www.fmjd.org/downloads/variants/Checkers_families_and_rules_28-9-2018.pdf" target="_blank" rel="noreferrer">FMJD variant guide</a>
        {' · '}<a className="underline" href="https://jamaicadraughtsassociation.web.app/" target="_blank" rel="noreferrer">Jamaica Draughts Association</a>
      </p>
    </details>
  );
}

export function DraftHubPage() {
  const [, nav] = useLocation();
  const [name, setName] = useState(() => {
    try { return localStorage.getItem(NAME_KEY) || ''; } catch { return ''; }
  });
  const [code, setCode] = useState('');
  const [mode, setMode] = useState<'create' | 'join'>('create');
  const [huffRule, setHuffRule] = useState(true);
  const [difficulty, setDifficulty] = useState<DraftDifficulty>('standard');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submitRoom(e: FormEvent) {
    e.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    setError('');
    try {
      try { localStorage.setItem(NAME_KEY, name.trim()); } catch { /* ignore */ }
      const room = mode === 'create'
        ? await createDraftRoom(name.trim(), huffRule)
        : await joinDraftRoom(code.trim().toUpperCase(), name.trim());
      try { rememberDraftRoom(room.code); } catch { /* ignore storage errors */ }
      nav(`/draft/${room.code}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open Draughts table.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="jm-shell">
      <SiteHeader />
      <main className="mx-auto max-w-4xl px-4 py-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[#0f8a43]">Flip side of the board</p>
            <h1 className="font-display text-3xl sm:text-4xl text-[#163b30]">Jamaican Draughts</h1>
            <p className="mt-1 text-sm text-foreground/75">8×8 black squares · forward &amp; backward captures · flying kings.</p>
          </div>
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-full border-2 border-[#163b30] bg-card px-4 py-2 text-sm font-bold text-[#163b30] hover:bg-[#eaf7ee]"
            data-testid="link-flip-to-ludi"
          >
            <Repeat2 className="w-4 h-4" /> Flip back to Ludi
          </Link>
        </div>

        <ContinueDraftGames heading="Your Draughts games in progress" />

        <section
          className="rounded-3xl border-2 border-[#163b30]/15 bg-card p-4 sm:p-5"
          aria-label="Jamaican Draughts board preview"
          data-testid="draft-hub-board-preview"
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-[#0f8a43]">Starting position</p>
              <h2 className="font-display text-xl text-[#163b30]">Jamaican Draughts board</h2>
            </div>
            <span className="rounded-full bg-[#163b30] px-3 py-1 text-xs font-bold text-[#fff6e6]">8 × 8 · 12 men each</span>
          </div>
          <DraftBoardPreview className="mx-auto w-full max-w-[460px]" />
          <p className="mt-3 text-center text-xs text-foreground/70">Black moves first. Pieces start on the dark squares.</p>
        </section>

        <div className="grid gap-5 md:grid-cols-2">
          <section className="rounded-2xl bg-card sticker p-5 space-y-4" data-testid="card-draft-solo">
            <div className="flex items-center gap-2 text-[#163b30]">
              <Bot className="w-5 h-5 text-[#0f8a43]" />
              <h2 className="font-display text-2xl">Play Solo vs Computer</h2>
            </div>
            <p className="text-sm text-foreground/75">Jump straight in as Dark against the computer. No room needed.</p>
            <div className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-wide text-foreground/65">Choose computer level</p>
              <div className="grid grid-cols-2 gap-2" data-testid="group-draft-levels">
                {DRAFT_DIFFICULTIES.map(level => {
                  const active = difficulty === level.id;
                  const isChampion = level.id === 'champion';
                  return (
                    <button
                      key={level.id}
                      type="button"
                      onClick={() => setDifficulty(level.id)}
                      data-testid={`button-draft-level-${level.id}`}
                      className={`relative flex min-w-0 flex-col items-start rounded-xl border-2 px-3 py-2.5 text-left transition-all cursor-pointer ${
                        isChampion
                          ? active
                            ? 'border-[#f6c218] bg-gradient-to-br from-[#1f1a12] to-[#11100d] text-[#fff6e6] shadow-[0_6px_16px_rgba(246,194,24,0.28)]'
                            : 'border-[#d4a017]/60 bg-gradient-to-br from-[#fff9e6] to-[#f8ecc2] text-[#1a1410] hover:border-[#b8860b]'
                          : active
                            ? 'border-[#163b30] bg-[#163b30] text-[#fff6e6] shadow-sm'
                            : 'border-foreground/15 bg-[#fffaf0] text-[#163b30] hover:border-[#163b30]/45'
                      }`}
                    >
                      <div className="flex w-full min-w-0 flex-wrap items-center justify-between gap-1">
                        <span className="inline-flex items-center gap-1.5 text-xs font-extrabold">
                          {level.id === 'champion' ? (
                            <Trophy className={`h-3.5 w-3.5 ${active ? 'text-[#f6c218]' : 'text-[#b8860b]'}`} />
                          ) : level.id === 'hard' ? (
                            <Flame className={`h-3.5 w-3.5 ${active ? 'text-[#ff8a65]' : 'text-[#c94a29]'}`} />
                          ) : level.id === 'standard' ? (
                            <Sparkles className={`h-3.5 w-3.5 ${active ? 'text-[#f6c218]' : 'text-[#0f8a43]'}`} />
                          ) : (
                            <Bot className="h-3.5 w-3.5 opacity-75" />
                          )}
                          {level.label}
                        </span>
                        {level.badge && (
                          <span className={`rounded-full px-1.5 py-0.5 text-[9px] font-black tracking-wider ${
                            active ? 'bg-[#f6c218] text-[#1a1410]' : 'bg-[#1a1410] text-[#f6c218]'
                          }`}>
                            {level.badge}
                          </span>
                        )}
                      </div>
                      <span className={`mt-0.5 text-[11px] font-medium ${active ? 'opacity-85' : 'opacity-70'}`}>
                        {level.tagline}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs font-semibold text-[#163b30]">
              <input
                type="checkbox"
                className="h-4 w-4 accent-[#0f8a43]"
                checked={huffRule}
                onChange={e => setHuffRule(e.target.checked)}
              />
              Mandatory capture (on by default)
            </label>
            <p className="ml-6 text-[11px] text-foreground/65">
              On: your opponent may remove one piece that had a capture. Off: the game blocks non-capturing moves.
            </p>
            <button
              type="button"
              onClick={() => nav(`/draft/solo?difficulty=${difficulty}&huff=${huffRule ? '1' : '0'}`)}
              data-testid="button-start-draft-solo"
              className="w-full rounded-xl bg-[#163b30] px-4 py-3 text-sm font-extrabold text-[#fff6e6] hover:bg-[#1f5041] transition-colors"
            >
              Play Draughts Solo
            </button>
          </section>

          <section className="rounded-2xl bg-card sticker p-5 space-y-4" data-testid="card-draft-private">
            <div className="flex items-center gap-2 text-[#163b30]">
              <Users className="w-5 h-5 text-[#0f8a43]" />
              <h2 className="font-display text-2xl">Private 2-Player Table</h2>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => { setMode('create'); setError(''); }}
                className={`flex-1 rounded-xl border-2 px-3 py-2 text-xs font-bold ${
                  mode === 'create' ? 'border-[#163b30] bg-[#163b30] text-[#fff6e6]' : 'border-foreground/15 bg-[#fffaf0] text-[#163b30]'
                }`}
              >
                Create table
              </button>
              <button
                type="button"
                onClick={() => { setMode('join'); setError(''); }}
                className={`flex-1 rounded-xl border-2 px-3 py-2 text-xs font-bold ${
                  mode === 'join' ? 'border-[#163b30] bg-[#163b30] text-[#fff6e6]' : 'border-foreground/15 bg-[#fffaf0] text-[#163b30]'
                }`}
              >
                Join by code
              </button>
            </div>
            <form onSubmit={submitRoom} className="space-y-3">
              <label className="block">
                <span className="text-xs font-bold text-[#163b30]">Your name</span>
                <input
                  className="jm-control mt-1 w-full"
                  value={name}
                  onChange={e => setName(e.target.value)}
                  placeholder="What should we call you?"
                  maxLength={24}
                  required
                  data-testid="input-draft-name"
                />
              </label>
              {mode === 'join' ? (
                <label className="block">
                  <span className="text-xs font-bold text-[#163b30]">Room code</span>
                  <input
                    className="jm-control mt-1 w-full font-mono uppercase tracking-widest"
                    value={code}
                    onChange={e => setCode(e.target.value.toUpperCase())}
                    placeholder="ABC123"
                    maxLength={6}
                    required
                    data-testid="input-draft-code"
                  />
                </label>
              ) : (
                <>
                  <label className="flex items-center gap-2 text-xs font-semibold text-[#163b30]">
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-[#0f8a43]"
                      checked={huffRule}
                      onChange={e => setHuffRule(e.target.checked)}
                      data-testid="input-draft-huff"
                    />
                    Mandatory capture (on by default)
                  </label>
                  <p className="ml-6 text-[11px] text-foreground/65">
                    On: your opponent may remove one piece that had a capture. Off: the game blocks non-capturing moves.
                  </p>
                </>
              )}
              {error && <p role="alert" className="text-xs font-bold text-[#9e1f18]">{error}</p>}
              <button
                type="submit"
                disabled={busy || !name.trim() || (mode === 'join' && code.trim().length < 6)}
                data-testid="button-submit-draft-room"
                className="w-full rounded-xl bg-[#f6c218] border-2 border-[#163b30] px-4 py-3 text-sm font-extrabold text-[#1a1410] hover:bg-[#ffd043] disabled:opacity-50"
              >
                {busy ? 'Opening table…' : mode === 'create' ? 'Create Draughts room' : 'Join Draughts room'}
              </button>
            </form>
          </section>
        </div>

        <DraftRulesCard />
      </main>
    </div>
  );
}

export function DraftSoloPage() {
  const params = useMemo(() => new URLSearchParams(window.location.search), []);
  const initDiff = (['easy', 'standard', 'hard', 'champion'].includes(params.get('difficulty') || '')
    ? params.get('difficulty') : 'standard') as DraftDifficulty;
  const initHuff = params.get('huff') !== '0';

  const [difficulty, setDifficulty] = useState<DraftDifficulty>(initDiff);
  const [huffRule, setHuffRule] = useState<boolean>(initHuff);
  const [turnSeconds, setTurnSeconds] = useState<0 | 60>(0);
  const [soloClockNow, setSoloClockNow] = useState(() => Date.now());
  const [game, setGame] = useState<DraftGame>(() =>
    createDraftGame('SOLO', 'You', 'solo-human', { solo: true, huffRule: initHuff, turnSeconds: 0, cpuDifficulty: initDiff }),
  );
  const [selected, setSelected] = useState<DraftCoord | null>(null);
  const [activeAnimation, setActiveAnimation] = useState<ActiveDraftAnimation | null>(null);
  const [justLandedAt, setJustLandedAt] = useState<DraftCoord | null>(null);
  const [showLastMoveHint, setShowLastMoveHint] = useState(false);
  const [lastMoveSeq, setLastMoveSeq] = useState(0);
  const [moment, setMoment] = useState<DraftMoment | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(() => readDraftSoundEnabled());
  const [series, setSeries] = useState<DraftSeriesScore>(() => readDraftSeries(`solo:${initDiff}`));
  const [banter, setBanter] = useState<{ speaker: string; text: string } | null>(null);
  const [lastCpuMove, setLastCpuMove] = useState<{ move: DraftMove; piece: { side: 'dark' | 'light'; king: boolean } } | null>(null);
  const [blockedHint, setBlockedHint] = useState(false);
  const chainCountRef = useRef(0);
  const momentTimerRef = useRef<number | null>(null);
  const banterTimerRef = useRef<number | null>(null);
  const banterSeedRef = useRef(0);
  const recordedFinishRef = useRef(false);

  const personaName = cpuPersonaName(difficulty);

  function triggerMoment(next: DraftMoment, durationMs: number) {
    if (momentTimerRef.current !== null) window.clearTimeout(momentTimerRef.current);
    setMoment(next);
    momentTimerRef.current = window.setTimeout(() => {
      setMoment(null);
      momentTimerRef.current = null;
    }, durationMs);
  }

  function triggerBanter(trigger: BanterTrigger) {
    if (banterTimerRef.current !== null) window.clearTimeout(banterTimerRef.current);
    banterSeedRef.current += 1;
    setBanter(pickCpuBanter(difficulty, trigger, banterSeedRef.current));
    banterTimerRef.current = window.setTimeout(() => {
      setBanter(null);
      banterTimerRef.current = null;
    }, 4200);
  }

  function toggleSound() {
    setSoundEnabled(prev => {
      const next = !prev;
      writeDraftSoundEnabled(next);
      return next;
    });
  }

  useEffect(() => {
    return () => {
      if (momentTimerRef.current !== null) window.clearTimeout(momentTimerRef.current);
      if (banterTimerRef.current !== null) window.clearTimeout(banterTimerRef.current);
    };
  }, []);

  const room = useMemo(() => publicDraftRoom(game, 'solo-human'), [game]);
  const counts = useMemo(() => countPieces(room.board), [room.board]);
  const kings = useMemo(() => countKings(room.board), [room.board]);
  const myTurn = room.status === 'playing' && room.turn === 'dark';
  const hasCapture = myTurn && room.legalMoves.some(m => Boolean(m.captured));
  const soloSecondsLeft = room.status === 'playing' && room.turnSeconds === 60 && room.turnDeadline
    ? Math.max(0, Math.ceil((room.turnDeadline - soloClockNow) / 1000))
    : null;

  useEffect(() => {
    if (room.status !== 'playing' || room.turnSeconds !== 60 || !room.turnDeadline) return;
    setSoloClockNow(Date.now());
    const id = window.setInterval(() => {
      const now = Date.now();
      setSoloClockNow(now);
      if (room.turnDeadline && now >= room.turnDeadline) {
        setGame(prev => {
          const next = structuredClone(prev);
          return expireDraftTurnIfNeeded(next, now) ? next : prev;
        });
      }
    }, 500);
    return () => window.clearInterval(id);
  }, [room.status, room.turnSeconds, room.turnDeadline]);

  useEffect(() => {
    if (room.status !== 'finished') {
      recordedFinishRef.current = false;
      return;
    }
    if (recordedFinishRef.current) return;
    recordedFinishRef.current = true;
    const outcome = room.winner === 'dark' ? 'left' : room.winner === 'light' ? 'right' : 'draw';
    setSeries(recordDraftSeriesResult(`solo:${difficulty}`, outcome));
  }, [room.status, room.winner, difficulty]);

  // Auto-select ONLY during an active mid-turn multi-jump (never tell the player which piece to pick on a normal turn)
  useEffect(() => {
    if (!myTurn) {
      setSelected(null);
      setBlockedHint(false);
      return;
    }
    if (room.mustContinueAt) {
      setSelected(room.mustContinueAt);
    }
  }, [myTurn, room.mustContinueAt]);

  // Fade the temporary last-move arrow after 3.4s so the board stays clean
  useEffect(() => {
    if (!showLastMoveHint) return;
    const t = window.setTimeout(() => setShowLastMoveHint(false), 3400);
    return () => window.clearTimeout(t);
  }, [showLastMoveHint, lastMoveSeq]);

  // Dramatic, clutter-free CPU turn: pause -> lift spotlight (560ms) -> smooth glide (460ms) -> commit + landing ripple
  useEffect(() => {
    if (game.status !== 'playing' || game.turn !== 'light') {
      setActiveAnimation(null);
      return;
    }
    let cancelled = false;
    const timers: number[] = [];

    const startTimer = window.setTimeout(() => {
      if (cancelled) return;
      const missedCaptureTarget = game.pendingHuff?.bySide === game.turn
        ? game.pendingHuff.squares[0]
        : undefined;
      if (missedCaptureTarget) {
        const removeTimer = window.setTimeout(() => {
          if (cancelled) return;
          const takenPiece = game.board[missedCaptureTarget.r][missedCaptureTarget.c];
          setGame(prev => {
            if (prev.status !== 'playing' || prev.turn !== 'light' || !prev.pendingHuff) return prev;
            const next = structuredClone(prev);
            const cpu = next.players.find(p => p.side === 'light');
            if (!cpu) return prev;
            try {
              return applyDraftAction(next, next.members[cpu.id] ?? cpu.id, { type: 'huff', target: missedCaptureTarget });
            } catch {
              next.pendingHuff = null;
              return next;
            }
          });
          playDraftSound('huff', soundEnabled);
          triggerBanter('cpu_huff');
          triggerMoment({
            id: `solo-huff-${Date.now()}`,
            kind: 'huff',
            title: 'MISSED CAPTURE!',
            text: `${personaName} took your piece for skipping a capture.`,
            side: 'light',
            at: missedCaptureTarget,
            removedPiece: takenPiece ? { ...takenPiece } : undefined,
          }, 2100);
        }, 520);
        timers.push(removeTimer);
        return;
      }
      const move = chooseDraftCpuMove(game, difficulty);
      if (!move) return;
      const piece = game.board[move.from.r][move.from.c];
      if (!piece) return;

      setActiveAnimation({ move, piece, phase: 'telegraph', isCpu: true });

      const glideTimer = window.setTimeout(() => {
        if (cancelled) return;
        setActiveAnimation({ move, piece, phase: 'glide', isCpu: true });

        const commitTimer = window.setTimeout(() => {
          if (cancelled) return;
          setActiveAnimation(null);
          setLastCpuMove({ move, piece: { ...piece } });
          setLastMoveSeq(s => s + 1);
          setShowLastMoveHint(true);
          setJustLandedAt(move.to);
          const clearLand = window.setTimeout(() => setJustLandedAt(null), 900);
          timers.push(clearLand);

          const beforeKing = game.board[move.from.r][move.from.c]?.king ?? false;
          const capturedPiece = move.captured ? game.board[move.captured.r][move.captured.c] : null;
          const next = structuredClone(game);
          const cpu = next.players.find(p => p.side === 'light')!;
          const updated = executeDraftMove(next, cpu, move.from, move.to);
          const afterKing = updated.board[move.to.r][move.to.c]?.king ?? false;
          const promoted = !beforeKing && afterKing;
          const won = updated.status === 'finished' && updated.winner !== null;
          setGame(updated);

          if (move.captured) chainCountRef.current += 1;
          const streak = chainCountRef.current;
          if (!updated.mustContinueAt) chainCountRef.current = 0;

          if (won) {
            playDraftSound('win', soundEnabled);
            triggerBanter(updated.winner === 'dark' ? 'player_win' : 'cpu_win');
            triggerMoment({
              id: `solo-win-${Date.now()}`,
              kind: 'win',
              title: updated.winner === 'dark' ? 'VICTORY!' : `${personaName.toUpperCase()} WINS!`,
              text: updated.winner === 'dark' ? 'You won Jamaican Draughts!' : `${personaName} took the table.`,
              side: updated.winner!,
              at: move.to,
            }, 3000);
          } else if (promoted) {
            playDraftSound('king', soundEnabled);
            triggerBanter('cpu_king');
            triggerMoment({
              id: `solo-king-${Date.now()}`,
              kind: 'king',
              title: 'FLYING KING!',
              text: `${personaName} crowned a Flying King!`,
              side: 'light',
              at: move.to,
            }, 2400);
          } else if (move.captured) {
            playDraftSound('capture', soundEnabled);
            triggerBanter('cpu_capture');
            triggerMoment({
              id: `solo-cap-${Date.now()}`,
              kind: 'capture',
              title: streak >= 3 ? 'MULTI-TAKE!' : streak === 2 ? 'DOUBLE TAKE!' : 'CAPTURED!',
              text: streak >= 2 ? `${personaName} chained ${streak} captures!` : `${personaName} captured your piece!`,
              side: 'light',
              at: move.captured,
              removedPiece: capturedPiece ? { ...capturedPiece } : undefined,
            }, 1800);
          } else {
            playDraftSound('move', soundEnabled);
          }
        }, 460);
        timers.push(commitTimer);
      }, 560);
      timers.push(glideTimer);
    }, 320);
    timers.push(startTimer);

    return () => {
      cancelled = true;
      timers.forEach(t => window.clearTimeout(t));
    };
  }, [game, difficulty]);

  function replayLastCpuMove() {
    if (!lastCpuMove || activeAnimation) return;
    setSelected(null);
    setActiveAnimation({ move: lastCpuMove.move, piece: lastCpuMove.piece, phase: 'telegraph', isCpu: true });
    window.setTimeout(() => {
      setActiveAnimation({ move: lastCpuMove.move, piece: lastCpuMove.piece, phase: 'glide', isCpu: true });
      window.setTimeout(() => {
        setActiveAnimation(null);
        setLastMoveSeq(s => s + 1);
        setShowLastMoveHint(true);
        setJustLandedAt(lastCpuMove.move.to);
        window.setTimeout(() => setJustLandedAt(null), 700);
      }, 460);
    }, 320);
  }

  function handleMove(move: DraftMove) {
    if (!myTurn) return;
    setSelected(null);
    setBlockedHint(false);
    setLastMoveSeq(s => s + 1);
    setShowLastMoveHint(true);
    setJustLandedAt(move.to);
    window.setTimeout(() => setJustLandedAt(null), 700);

    const beforeKing = game.board[move.from.r][move.from.c]?.king ?? false;
    const capturedPiece = move.captured ? game.board[move.captured.r][move.captured.c] : null;
    let updated: DraftGame;
    try {
      updated = applyDraftAction(structuredClone(game), 'solo-human', { type: 'move', from: move.from, to: move.to });
    } catch {
      return;
    }
    const afterKing = updated.board[move.to.r][move.to.c]?.king ?? false;
    const promoted = !beforeKing && afterKing;
    const won = updated.status === 'finished' && updated.winner !== null;
    setGame(updated);

    if (move.captured) chainCountRef.current += 1;
    const streak = chainCountRef.current;
    if (!updated.mustContinueAt) chainCountRef.current = 0;

    if (won) {
      playDraftSound('win', soundEnabled);
      triggerBanter('player_win');
      triggerMoment({
        id: `solo-win-${Date.now()}`,
        kind: 'win',
        title: difficulty === 'champion' ? 'GRAND MASTER BEATEN!' : 'VICTORY!',
        text: 'You cleared the board and won!',
        side: 'dark',
        at: move.to,
      }, 3000);
    } else if (promoted) {
      playDraftSound('king', soundEnabled);
      triggerBanter('player_king');
      triggerMoment({
        id: `solo-king-${Date.now()}`,
        kind: 'king',
        title: 'FLYING KING!',
        text: 'You crowned a Flying King!',
        side: 'dark',
        at: move.to,
      }, 2400);
    } else if (move.captured) {
      playDraftSound('capture', soundEnabled);
      triggerBanter('player_capture');
      triggerMoment({
        id: `solo-cap-${Date.now()}`,
        kind: 'capture',
        title: streak >= 3 ? 'MULTI-TAKE!' : streak === 2 ? 'DOUBLE TAKE!' : 'CAPTURED!',
        text: streak >= 2 ? `Wicked! ${streak} pieces taken in one turn!` : 'Nice take! Piece off the board.',
        side: 'dark',
        at: move.captured,
        removedPiece: capturedPiece ? { ...capturedPiece } : undefined,
      }, 1800);
    } else {
      playDraftSound('move', soundEnabled);
    }
  }

  function reset(newDiff = difficulty, newHuff = huffRule, newTurnSeconds = turnSeconds) {
    setSelected(null);
    setActiveAnimation(null);
    setJustLandedAt(null);
    setShowLastMoveHint(false);
    setLastMoveSeq(0);
    setMoment(null);
    setBanter(null);
    chainCountRef.current = 0;
    recordedFinishRef.current = false;
    setSeries(readDraftSeries(`solo:${newDiff}`));
    setLastCpuMove(null);
    setBlockedHint(false);
    setGame(createDraftGame('SOLO', 'You', 'solo-human', {
      solo: true,
      huffRule: newHuff,
      turnSeconds: newTurnSeconds,
      cpuDifficulty: newDiff,
    }));
  }

  const soloHint = room.status === 'finished'
    ? room.winner
      ? `${room.winner === 'dark' ? 'You win!' : 'Computer wins!'}`
      : drawResultLabel(room.drawReason)
    : room.canHuff && !myTurn
      ? 'Computer removes a missed-capture piece…'
    : activeAnimation?.isCpu
      ? (activeAnimation.move.captured ? 'Computer jumping…' : 'Computer moving…')
      : !myTurn
        ? 'Computer thinking…'
        : room.mustContinueAt
          ? 'Multi-jump — continue capturing.'
          : blockedHint && hasCapture
            ? 'Capture required — jump with a piece that can take.'
            : 'Your turn (Dark)';

  return (
    <div className="jm-shell">
      <SiteHeader />
      <main className="mx-auto max-w-5xl px-4 py-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link href="/draft" className="inline-flex items-center gap-1.5 text-sm font-bold text-[#163b30] hover:underline">
            <ArrowLeft className="w-4 h-4" /> Draughts Hub
          </Link>
          <div className="flex flex-wrap items-center gap-1.5">
            {DRAFT_DIFFICULTIES.map(level => {
              const active = difficulty === level.id;
              const isChampion = level.id === 'champion';
              return (
                <button
                  key={level.id}
                  type="button"
                  onClick={() => { setDifficulty(level.id); reset(level.id, huffRule); }}
                  title={level.tagline}
                  className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold border transition-colors cursor-pointer ${
                    isChampion
                      ? active
                        ? 'bg-[#1a1410] text-[#f6c218] border-[#f6c218] shadow-sm'
                        : 'bg-[#fff7dc] text-[#7c5600] border-[#d4a017]'
                      : active
                        ? 'bg-[#163b30] text-[#fff6e6] border-[#163b30]'
                        : 'bg-card text-[#163b30] border-foreground/20'
                  }`}
                >
                  {isChampion && <Trophy className="w-3 h-3" />}
                  {level.label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={toggleSound}
              aria-pressed={soundEnabled}
              aria-label={soundEnabled ? 'Mute Draughts table sounds' : 'Enable Draughts table sounds'}
              data-testid="button-draft-sound-toggle"
              className="inline-flex items-center gap-1 rounded-full border border-foreground/20 bg-card px-3 py-1 text-xs font-bold text-[#163b30] cursor-pointer"
            >
              {soundEnabled ? <Volume2 className="w-3.5 h-3.5 text-[#0f8a43]" /> : <VolumeX className="w-3.5 h-3.5 text-foreground/50" />}
              {soundEnabled ? 'Sound on' : 'Muted'}
            </button>
            <button
              type="button"
              onClick={() => reset()}
              className="inline-flex items-center gap-1 rounded-full border border-foreground/20 bg-card px-3 py-1 text-xs font-bold text-[#163b30] cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" /> New game
            </button>
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px] items-start">
          <div className="space-y-3">
            <div className="dm-slot">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-card sticker px-4 py-3">
                <div className="flex items-center gap-2">
                  <span className={`h-3.5 w-3.5 rounded-full border border-[#163b30] ${room.turn === 'dark' ? 'bg-[#1a1410]' : 'bg-[#d9342b]'}`} />
                  <span className="font-bold text-sm text-[#163b30]">
                    {soloHint}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {soloSecondsLeft !== null && <DraftTimerPill secondsLeft={soloSecondsLeft} />}
                  {lastCpuMove && myTurn && !activeAnimation && (
                    <button
                      type="button"
                      onClick={replayLastCpuMove}
                      className="rounded-full border border-foreground/20 bg-[#fffaf0] px-2.5 py-0.5 text-[11px] font-bold text-[#163b30] hover:bg-[#eaf7ee] cursor-pointer"
                    >
                      Replay move
                    </button>
                  )}
                  <span className="font-mono text-xs text-foreground/70">Dark {counts.dark} · Light {counts.light}</span>
                </div>
              </div>
              {moment && <DraftMomentBanner moment={moment} />}
            </div>

            <DraftSeriesPill leftName="You" rightName={personaName} series={series} />

            {banter && <DraftBanterBubble speaker={banter.speaker} text={banter.text} />}

            <DraftCapturedTray
              side="light"
              label={personaName}
              capturedCount={room.captures.light}
              kingsCount={kings.light}
              activeTurn={room.status === 'playing' && room.turn === 'light'}
              seriesWins={series.rightWins}
            />

            <DraftBoardView
              board={room.board}
              legalMoves={myTurn ? room.legalMoves : []}
              selected={selected}
              mustContinueAt={room.mustContinueAt}
              lastMove={room.lastMove}
              lastMoveKey={lastMoveSeq}
              showLastMoveHint={showLastMoveHint}
              activeAnimation={activeAnimation}
              justLandedAt={justLandedAt}
              moment={moment}
              huffSquares={room.pendingHuff ? room.pendingHuff.squares : []}
              selectedHuffTarget={room.pendingHuff && !myTurn ? room.pendingHuff.squares[0] ?? null : null}
              squareLayout={room.squareLayout ?? 'legacy'}
              disabled={!myTurn}
              onSelect={coord => {
                setBlockedHint(false);
                if (coord) setShowLastMoveHint(false);
                setSelected(coord);
              }}
              onMove={handleMove}
              onBlockedSelect={() => setBlockedHint(true)}
            />

            <DraftCapturedTray
              side="dark"
              label="You"
              capturedCount={room.captures.dark}
              kingsCount={kings.dark}
              activeTurn={room.status === 'playing' && room.turn === 'dark'}
              seriesWins={series.leftWins}
            />

            {room.status === 'finished' && (
              <DraftVictoryCard
                headline={
                  room.winner === 'dark'
                    ? (difficulty === 'champion' ? 'GRAND MASTER DEFEATED!' : 'YOU WON THE TABLE!')
                    : room.winner === 'light'
                      ? `${personaName.toUpperCase()} WINS`
                      : room.drawReason === 'expired' ? 'NO WINNER' : 'DRAWN TABLE'
                }
                subtitle={
                  room.winner === 'dark'
                    ? `You defeated ${personaName} at Jamaican Draughts.`
                    : room.winner === 'light'
                      ? `${personaName} took this round — hit New game to run it back.`
                      : drawResultLabel(room.drawReason)
                }
                leftName="You"
                rightName={personaName}
                leftCaptures={room.captures.dark}
                rightCaptures={room.captures.light}
                series={series}
                shareUrl={`${window.location.origin}${import.meta.env.BASE_URL}draft`}
                isChampionWin={room.winner === 'dark' && difficulty === 'champion'}
              />
            )}
          </div>

          <aside className="space-y-4">
            <div className="rounded-2xl bg-card sticker p-4 space-y-2 text-sm">
              <div className="flex items-center justify-between">
                <span className="font-bold text-[#163b30]">Captures</span>
                <span className="font-mono text-xs">You {room.captures.dark} · CPU {room.captures.light}</span>
              </div>
              <label className="flex items-center gap-2 text-xs text-foreground/80">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-[#0f8a43]"
                  checked={huffRule}
                  onChange={e => { setHuffRule(e.target.checked); reset(difficulty, e.target.checked); }}
                />
                Mandatory capture (on by default)
              </label>
              <p className="text-[11px] text-foreground/65">
                {huffRule
                  ? 'If a player skips an available capture, the opponent may remove one piece that could have captured.'
                  : 'Strict mode: the game blocks non-capturing moves whenever a capture is available.'}
              </p>
              <label className="flex items-center gap-2 border-t border-foreground/10 pt-2 text-xs text-foreground/80">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-[#0f8a43]"
                  checked={turnSeconds === 60}
                  data-testid="toggle-solo-draft-timer"
                  onChange={e => {
                    const nextSecs: 0 | 60 = e.target.checked ? 60 : 0;
                    setTurnSeconds(nextSecs);
                    reset(difficulty, huffRule, nextSecs);
                  }}
                />
                60-second turn timer (off by default)
              </label>
              <p className="text-[11px] text-foreground/65">
                {turnSeconds === 60
                  ? 'Each turn has 60 seconds before passing to the other player.'
                  : 'Untimed: take as long as you need — turns never skip automatically.'}
              </p>
            </div>

            <div className="rounded-2xl bg-[#1a1410] text-[#f6e9c9] p-4 sticker">
              <h2 className="font-display text-lg">Table talk</h2>
              <ol className="mt-2 space-y-1 max-h-48 overflow-y-auto text-xs">
                {[...room.events].reverse().slice(0, 15).map(e => (
                  <li key={e.id} className="opacity-85">{e.text}</li>
                ))}
              </ol>
            </div>

            <DraftRulesCard />
          </aside>
        </div>
      </main>
    </div>
  );
}

export function DraftRoomPage() {
  const { code = '' } = useParams<{ code: string }>();
  const [room, setRoom] = useState<DraftRoomData | null>(null);
  const account = useAccount();
  const [error, setError] = useState('');
  const [milestoneNotices, setMilestoneNotices] = useState<{ id: string; title: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<DraftCoord | null>(null);
  const [selectedHuffTarget, setSelectedHuffTarget] = useState<DraftCoord | null>(null);
  const [showLastMoveHint, setShowLastMoveHint] = useState(false);
  const [lastMoveSeq, setLastMoveSeq] = useState(0);
  const [justLandedAt, setJustLandedAt] = useState<DraftCoord | null>(null);
  const [moment, setMoment] = useState<DraftMoment | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(() => readDraftSoundEnabled());
  const [roomSeries, setRoomSeries] = useState<DraftSeriesScore>(() => readDraftSeries(`room:${code.toUpperCase()}`));
  const [roomBanter, setRoomBanter] = useState<{ speaker: string; text: string } | null>(null);
  const [profileTarget, setProfileTarget] = useState<{ name: string; isSelf: boolean } | null>(null);
  const [joinName, setJoinName] = useState(() => {
    try { return localStorage.getItem(NAME_KEY) || ''; } catch { return ''; }
  });
  const [copied, setCopied] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(() => readVoicePreference());
  const [cooldownUntil, setCooldownUntil] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [roomClockNow, setRoomClockNow] = useState(() => Date.now());
  const tickSentDeadlineRef = useRef<number | null>(null);
  const seenEvents = useRef<Set<string> | null>(null);
  const prevRoomRef = useRef<DraftRoomData | null>(null);
  const chainCountRef = useRef(0);
  const momentTimerRef = useRef<number | null>(null);
  const banterTimerRef = useRef<number | null>(null);

  function triggerRoomMoment(next: DraftMoment, durationMs: number) {
    if (momentTimerRef.current !== null) window.clearTimeout(momentTimerRef.current);
    setMoment(next);
    momentTimerRef.current = window.setTimeout(() => {
      setMoment(null);
      momentTimerRef.current = null;
    }, durationMs);
  }

  function showRoomBanter(speaker: string, text: string) {
    if (banterTimerRef.current !== null) window.clearTimeout(banterTimerRef.current);
    setRoomBanter({ speaker, text });
    banterTimerRef.current = window.setTimeout(() => {
      setRoomBanter(null);
      banterTimerRef.current = null;
    }, 3800);
  }

  function toggleRoomSound() {
    setSoundEnabled(prev => {
      const next = !prev;
      writeDraftSoundEnabled(next);
      return next;
    });
  }

  useEffect(() => {
    const cleanup = installTauntAudioUnlock();
    return () => {
      cleanup();
      stopTauntVoice();
      if (momentTimerRef.current !== null) window.clearTimeout(momentTimerRef.current);
      if (banterTimerRef.current !== null) window.clearTimeout(banterTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!showLastMoveHint) return;
    const t = window.setTimeout(() => setShowLastMoveHint(false), 3400);
    return () => window.clearTimeout(t);
  }, [showLastMoveHint, lastMoveSeq]);

  useEffect(() => {
    if (!justLandedAt) return;
    const t = window.setTimeout(() => setJustLandedAt(null), 850);
    return () => window.clearTimeout(t);
  }, [justLandedAt]);

  useEffect(() => {
    if (cooldownUntil <= Date.now()) return;
    const t = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(t);
  }, [cooldownUntil]);

  useEffect(() => {
    if (!milestoneNotices.length) return;
    const timer = window.setTimeout(() => setMilestoneNotices([]), 6500);
    return () => window.clearTimeout(timer);
  }, [milestoneNotices]);

  useEffect(() => {
    let alive = true;
    let inFlight = false;
    let timer: number | undefined;
    let lastStatus: string | undefined;

    const schedule = () => {
      if (!alive) return;
      if (timer !== undefined) window.clearTimeout(timer);
      const hidden = document.visibilityState !== 'visible';
      if (hidden && lastStatus !== 'lobby') return;
      const delay = hidden || lastStatus === 'finished' ? 5000 : 1400;
      timer = window.setTimeout(() => { void poll(); }, delay);
    };

    const poll = async () => {
      if (!alive || inFlight) return;
      inFlight = true;
      try {
        const next = await getDraftRoom(code);
        if (!alive) return;
        lastStatus = next.status;
        setRoom(next);
        setError('');
      } catch (err) {
        if (!alive) return;
        setError(err instanceof Error ? err.message : 'Could not load Draughts room.');
      } finally {
        inFlight = false;
        schedule();
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void poll();
      } else {
        schedule();
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    void poll();
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', onVisibility);
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [code]);

  useEffect(() => {
    if (!room?.meId) return;
    try { rememberDraftRoom(room.code); } catch { /* ignore storage errors */ }
  }, [room?.code, room?.meId]);

  useEffect(() => {
    if (!room?.canHuff) setSelectedHuffTarget(null);
  }, [room?.canHuff]);

  // React to new committed moves, captures, kingings, missed-capture takes, taunts, and wins
  useEffect(() => {
    if (!room) return;
    const ids = new Set(room.events.map(e => e.id));
    if (seenEvents.current === null || prevRoomRef.current === null) {
      seenEvents.current = ids;
      prevRoomRef.current = room;
      return;
    }

    const prev = prevRoomRef.current;
    const incoming = room.events.filter(e => !seenEvents.current!.has(e.id));
    seenEvents.current = ids;
    prevRoomRef.current = room;

    for (const ev of incoming) {
      if (ev.kind === 'taunt' && ev.tauntId) {
        playTauntVoice(ev.tauntId, voiceEnabled);
        const speaker = room.players.find(p => p.id === ev.actorId)?.name ?? 'Table';
        const colonIdx = ev.text.indexOf(': ');
        showRoomBanter(speaker, colonIdx >= 0 ? ev.text.slice(colonIdx + 2) : ev.text);
      } else if (ev.kind === 'king') {
        playTauntVoice('wicked', voiceEnabled);
      }
    }

    if (prev.status !== 'finished' && room.status === 'finished') {
      const hostPlayer = room.players.find(p => p.id === room.hostId) ?? room.players[0];
      const hostWon = Boolean(room.winner && hostPlayer && hostPlayer.side === room.winner);
      if (room.drawReason === 'expired') return;
      const outcome = !room.winner ? 'draw' : hostWon ? 'left' : 'right';
      setRoomSeries(recordDraftSeriesResult(`room:${code.toUpperCase()}`, outcome));
    }

    if (room.revision === prev.revision) return;

    const moveChanged = Boolean(
      room.lastMove && (
        !prev.lastMove
        || prev.lastMove.from.r !== room.lastMove.from.r
        || prev.lastMove.from.c !== room.lastMove.from.c
        || prev.lastMove.to.r !== room.lastMove.to.r
        || prev.lastMove.to.c !== room.lastMove.to.c
        || room.revision !== prev.revision && room.lastMove.to.r === prev.lastMove.to.r && room.lastMove.to.c === prev.lastMove.to.c && incoming.some(e => e.kind === 'capture' || e.kind === 'king')
      ),
    );

    const huffEvent = incoming.find(e => e.kind === 'huff');
    const winEvent = incoming.find(e => e.kind === 'win');
    const kingEvent = incoming.find(e => e.kind === 'king');
    const captureEvent = incoming.find(e => e.kind === 'capture');

    if (moveChanged && room.lastMove && !huffEvent) {
      setLastMoveSeq(s => s + 1);
      setShowLastMoveHint(true);
      setJustLandedAt(room.lastMove.to);
    }

    const actorSide = (actorId?: string): 'dark' | 'light' => {
      const p = room.players.find(pl => pl.id === actorId);
      return p?.side ?? (room.turn === 'dark' ? 'light' : 'dark');
    };

    if (captureEvent) chainCountRef.current += 1;
    const streak = chainCountRef.current;
    if (!room.mustContinueAt) chainCountRef.current = 0;

    if (winEvent && room.winner) {
      const winnerName = room.players.find(p => p.side === room.winner)?.name ?? 'Winner';
      playDraftSound('win', soundEnabled);
      triggerRoomMoment({
        id: `room-win-${room.revision}`,
        kind: 'win',
        title: 'VICTORY!',
        text: `${winnerName} takes the table!`,
        side: room.winner,
        at: room.lastMove?.to,
      }, 3000);
    } else if (kingEvent) {
      playDraftSound('king', soundEnabled);
      triggerRoomMoment({
        id: `room-king-${room.revision}`,
        kind: 'king',
        title: 'FLYING KING!',
        text: kingEvent.text,
        side: actorSide(kingEvent.actorId),
        at: room.lastMove?.to,
      }, 2400);
    } else if (huffEvent) {
      const removedCoord = prev.pendingHuff?.squares.find(sq => prev.board[sq.r][sq.c] && !room.board[sq.r][sq.c]);
      const removedPiece = removedCoord ? prev.board[removedCoord.r][removedCoord.c] : null;
      playDraftSound('huff', soundEnabled);
      triggerRoomMoment({
        id: `room-huff-${room.revision}`,
        kind: 'huff',
        title: 'MISSED CAPTURE!',
        text: huffEvent.text,
        side: actorSide(huffEvent.actorId),
        at: removedCoord,
        removedPiece: removedPiece ? { ...removedPiece } : undefined,
      }, 2100);
    } else if (captureEvent && room.lastMove?.captured) {
      const cap = room.lastMove.captured;
      const takenPiece = prev.board[cap.r][cap.c];
      playDraftSound('capture', soundEnabled);
      triggerRoomMoment({
        id: `room-cap-${room.revision}`,
        kind: 'capture',
        title: streak >= 3 ? 'MULTI-TAKE!' : streak === 2 ? 'DOUBLE TAKE!' : 'CAPTURED!',
        text: streak >= 2 ? `${captureEvent.text} (${streak}× chain!)` : captureEvent.text,
        side: actorSide(captureEvent.actorId),
        at: cap,
        removedPiece: takenPiece ? { ...takenPiece } : undefined,
      }, 1800);
    } else if (moveChanged && room.lastMove && !huffEvent) {
      playDraftSound('move', soundEnabled);
    }
  }, [room, voiceEnabled, soundEnabled, code]);

  const me = room?.players.find(p => p.id === room.meId) ?? null;
  const arrivals = useLobbyArrivals(room && me ? { ...room, capacity: 2 } : undefined, soundEnabled);
  const isHost = Boolean(me && room && me.id === room.hostId);
  const myTurn = Boolean(room && me && room.status === 'playing' && room.turn === me.side);
  const [roomBlockedHint, setRoomBlockedHint] = useState(false);
  const roomSecondsLeft = room && room.status === 'playing' && room.turnSeconds === 60 && room.turnDeadline
    ? Math.max(0, Math.ceil((room.turnDeadline - roomClockNow) / 1000))
    : null;

  useEffect(() => {
    if (!room || room.status !== 'playing' || room.turnSeconds !== 60 || !room.turnDeadline) return;
    setRoomClockNow(Date.now());
    const id = window.setInterval(() => {
      const currentNow = Date.now();
      setRoomClockNow(currentNow);
      if (me && room.turnDeadline && currentNow >= room.turnDeadline && tickSentDeadlineRef.current !== room.turnDeadline) {
        tickSentDeadlineRef.current = room.turnDeadline;
        void sendDraftAction(room.code, { type: 'tick' })
          .then(updated => setRoom(updated))
          .catch(() => { tickSentDeadlineRef.current = null; });
      }
    }, 500);
    return () => window.clearInterval(id);
  }, [room?.code, room?.status, room?.turnSeconds, room?.turnDeadline, me]);

  useEffect(() => {
    if (!myTurn || !room) {
      setSelected(null);
      setRoomBlockedHint(false);
      return;
    }
    if (room.mustContinueAt) {
      setSelected(room.mustContinueAt);
    }
  }, [myTurn, room?.mustContinueAt]);

  async function act(action: Parameters<typeof sendDraftAction>[1]) {
    if (!room || busy) return;
    setBusy(true);
    setError('');
    try {
      const updated = await sendDraftAction(room.code, action);
      setRoom(updated);
      if (updated.milestoneAnnouncements?.length) {
        setMilestoneNotices(updated.milestoneAnnouncements.map(({ id, title }) => ({ id, title })));
      }
      if (action.type === 'move') setSelected(null);
      if (action.type === 'move' || action.type === 'huff') setSelectedHuffTarget(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not complete action.');
    } finally {
      setBusy(false);
    }
  }

  async function linkAccount() {
    if (!room || account.kind !== 'signed-in' || busy) return;
    setBusy(true);
    setError('');
    try {
      await linkDraftAccount(room.code, { confirm: true });
      setRoom({ ...room, recordingStatus: 'linked' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not link your account to this seat.');
    } finally {
      setBusy(false);
    }
  }

  async function submitJoin(e: FormEvent) {
    e.preventDefault();
    if (!joinName.trim() || busy) return;
    setBusy(true);
    setError('');
    try {
      try { localStorage.setItem(NAME_KEY, joinName.trim()); } catch { /* ignore */ }
      const updated = await joinDraftRoom(code, joinName.trim());
      setRoom(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not join Draughts table.');
    } finally {
      setBusy(false);
    }
  }

  async function copyInvite() {
    const link = `${window.location.origin}${import.meta.env.BASE_URL}draft/${room?.code ?? code}`;
    const msg = `Come play Jamaican Draughts! Join room ${room?.code ?? code}: ${link}`;
    if (navigator.share) {
      try { await navigator.share({ title: 'Jamaican Draughts', text: msg, url: link }); return; } catch { /* fallback */ }
    }
    try {
      await navigator.clipboard.writeText(msg);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* ignore */ }
  }

  if (!room) {
    return (
      <div className="jm-shell">
        <SiteHeader />
        <main className="mx-auto max-w-xl px-4 py-12 text-center space-y-4">
          {error ? <p className="font-bold text-[#9e1f18]">{error}</p> : <p className="text-sm text-foreground/70">Opening Draughts table…</p>}
          <Link href="/draft" className="inline-flex items-center gap-1.5 text-sm font-bold text-[#163b30] underline">Back to Draughts Hub</Link>
        </main>
      </div>
    );
  }

  const counts = countPieces(room.board);
  const kings = countKings(room.board);
  const coolingDown = cooldownUntil > now;
  const cooldownSec = coolingDown ? Math.ceil((cooldownUntil - now) / 1000) : 0;
  const hostPlayer = room.players.find(p => p.id === room.hostId) ?? room.players[0];
  const guestPlayer = room.players.find(p => p.id !== hostPlayer?.id);
  const flipped = me?.side === 'light';
  const topSide: 'dark' | 'light' = flipped ? 'dark' : 'light';
  const bottomSide: 'dark' | 'light' = flipped ? 'light' : 'dark';
  const topPlayer = room.players.find(p => p.side === topSide);
  const bottomPlayer = room.players.find(p => p.side === bottomSide);
  const seriesWinsFor = (playerId?: string) => {
    if (!playerId) return 0;
    return playerId === hostPlayer?.id ? roomSeries.leftWins : roomSeries.rightWins;
  };

  return (
    <div className="jm-shell">
      <SiteHeader />
      <main className="mx-auto max-w-5xl px-4 py-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <Link href="/draft" className="inline-flex items-center gap-1 text-sm font-bold text-[#163b30] hover:underline">
              <ArrowLeft className="w-4 h-4" /> Draughts
            </Link>
            <span className="rounded-full bg-[#163b30] px-3 py-1 font-mono text-xs font-bold tracking-widest text-[#f6c218]">
              {room.code}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleRoomSound}
              aria-pressed={soundEnabled}
              aria-label={soundEnabled ? 'Mute Draughts table sounds' : 'Enable Draughts table sounds'}
              data-testid="button-draft-sound-toggle"
              className="inline-flex items-center gap-1 rounded-full border border-foreground/20 bg-card px-3 py-1.5 text-xs font-bold text-[#163b30] cursor-pointer"
            >
              {soundEnabled ? <Volume2 className="w-3.5 h-3.5 text-[#0f8a43]" /> : <VolumeX className="w-3.5 h-3.5 text-foreground/50" />}
              {soundEnabled ? 'Sound' : 'Muted'}
            </button>
            <button
              type="button"
              onClick={() => void copyInvite()}
              className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#163b30] bg-card px-3.5 py-1.5 text-xs font-bold text-[#163b30]"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-[#0f8a43]" /> : <Share2 className="w-3.5 h-3.5" />}
              {copied ? 'Invite copied!' : 'Share invite link'}
            </button>
          </div>
        </div>

        {error && <p role="alert" className="rounded-xl border-2 border-[#d9342b] bg-[#fff3f2] px-4 py-2 text-xs font-bold text-[#9e1f18]">{error}</p>}

        {milestoneNotices.length > 0 && (
          <div className="rounded-2xl border-2 border-[#d4a017] bg-gradient-to-r from-[#fff8df] to-[#fff1bb] px-4 py-3 text-sm text-[#163b30] shadow-md" role="status" aria-live="polite" data-testid="draft-milestone-notice">
            <strong className="block">Draughts milestone earned!</strong>
            {milestoneNotices.map(item => <span key={item.id} className="mr-2">{item.title}</span>)}
          </div>
        )}

        {room.recordingStatus === 'different_account' && (
          <p role="alert" className="rounded-xl border-2 border-[#d9342b] bg-[#fff3f2] px-4 py-2 text-xs font-bold text-[#9e1f18]">
            This seat belongs to another account. Sign in to that account to play here.
          </p>
        )}

        {!me && room.status === 'lobby' && room.players.length < 2 && room.recordingStatus !== 'different_account' && (
          <form onSubmit={submitJoin} className="rounded-2xl bg-card sticker p-5 max-w-md mx-auto space-y-3">
            <h2 className="font-display text-2xl text-[#163b30]">Join this Draughts table</h2>
            <p className="text-xs text-foreground/70">{room.players[0]?.name} is waiting to play Jamaican Draughts.</p>
            <input
              className="jm-control w-full"
              value={joinName}
              onChange={e => setJoinName(e.target.value)}
              placeholder="Your name"
              maxLength={24}
              required
            />
            <button type="submit" disabled={busy || !joinName.trim()} className="w-full rounded-xl bg-[#163b30] px-4 py-2.5 text-sm font-bold text-[#fff6e6]">
              Pull up a chair
            </button>
          </form>
        )}

        {!me && room.status === 'lobby' && room.players.length >= 2 && (
          <section className="rounded-2xl border border-[#d4a017]/50 bg-[#fff8df] p-5 max-w-md mx-auto space-y-3" role="status">
            <h2 className="font-display text-2xl text-[#163b30]">This Draughts table is full</h2>
            <p className="text-sm text-foreground/75">
              Both seats are taken. If you already joined this table, open the invite in the same browser where you joined. Otherwise, ask the host for a new invite.
            </p>
            <Link href="/draft" className="inline-flex min-h-11 items-center rounded-xl bg-[#163b30] px-4 py-2 text-sm font-bold text-[#fff6e6]">
              Back to Draughts
            </Link>
          </section>
        )}

        {room.status === 'lobby' ? (
          <div className="rounded-2xl bg-card sticker p-5 max-w-lg mx-auto space-y-4">
            <h2 className="font-display text-2xl text-[#163b30]">Waiting for players ({room.players.length}/2)</h2>
            {arrivals.banner && <p role="status" className="rounded-xl border-2 border-[#0f8a43] bg-[#eaf7ee] px-3 py-2 text-sm font-bold text-[#113d27]">{arrivals.banner.headline}. The table is ready.</p>}
            {me && <NotifyMe />}
            <ul className="space-y-2">
              {room.players.map(p => (
                <li key={p.id} className="flex items-center justify-between rounded-xl border border-foreground/15 px-3.5 py-2.5 text-sm font-bold">
                  <span>{p.name}{p.id === room.meId ? ' (You)' : ''}</span>
                  <span className="text-xs font-semibold text-foreground/65">{sideLabel(p.side)}</span>
                </li>
              ))}
            </ul>
            {me && account.kind === 'signed-in' && (
              room.recordingStatus === 'linked'
                ? <p className="rounded-lg bg-[#eaf7ee] px-3 py-2 text-xs font-semibold text-[#163b30]" role="status">This seat is linked. This round will count toward your private Draughts milestones.</p>
                : room.recordingStatus === 'guest'
                  ? <div className="rounded-xl border border-[#d4a017]/50 bg-[#fff8df] p-3 text-xs text-[#163b30]">
                    <p className="font-bold">Want this round to count?</p>
                    <p className="mt-1">Link your current seat before the host starts. Draughts records stay separate from Ludi.</p>
                    <button type="button" onClick={() => void linkAccount()} disabled={busy} className="mt-2 rounded-lg bg-[#163b30] px-3 py-2 font-bold text-white disabled:opacity-50" data-testid="button-link-draft-account">
                      {busy ? 'Linking…' : 'Link this seat'}
                    </button>
                  </div>
                  : null
            )}
            {me && room.recordingStatus === 'signed_out' && (
              <p className="text-xs text-foreground/70">Sign in and link your seat before the host starts if you want this round to count.</p>
            )}
            <label className="flex items-center gap-2 text-xs font-semibold text-[#163b30]">
              <input
                type="checkbox"
                className="h-4 w-4 accent-[#0f8a43]"
                checked={room.huffRule}
                disabled={!isHost || busy}
                onChange={e => void act({ type: 'set_huff', huffRule: e.target.checked })}
              />
              Mandatory capture (host setting; on by default)
            </label>
            <p className="text-[11px] text-foreground/65">
              {room.huffRule
                ? 'If a player skips an available capture, the opponent may remove one piece that could have captured before moving.'
                : 'Strict mode: the game blocks non-capturing moves whenever a capture is available.'}
            </p>
            <label className="flex items-center gap-2 text-xs font-semibold text-[#163b30]">
              <input
                type="checkbox"
                className="h-4 w-4 accent-[#0f8a43]"
                checked={room.turnSeconds === 60}
                disabled={!isHost || busy}
                data-testid="toggle-room-draft-timer"
                onChange={e => void act({ type: 'set_timer', turnSeconds: e.target.checked ? 60 : 0 })}
              />
              60-second turn timer (host setting; off by default)
            </label>
            <p className="text-[11px] text-foreground/65">
              {room.turnSeconds === 60
                ? 'Each player has 60 seconds per turn before the turn passes automatically.'
                : 'Untimed: no turn clock — turns never skip automatically.'}
            </p>
            {isHost ? (
              <button
                type="button"
                disabled={busy || room.players.length < 2}
                onClick={() => void act({ type: 'start' })}
                className="w-full rounded-xl bg-[#163b30] px-4 py-3 text-sm font-extrabold text-[#fff6e6] disabled:opacity-45"
              >
                {room.players.length < 2 ? 'Share invite link for player 2…' : 'Start Jamaican Draughts'}
              </button>
            ) : (
              <p className="text-xs text-foreground/70">Waiting for {room.players[0]?.name} to start the game…</p>
            )}
          </div>
        ) : (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px] items-start">
            <div className="space-y-3">
              <div className="dm-slot">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-card sticker px-4 py-3">
                  <div className="flex items-center gap-2">
                    <span className={`h-3.5 w-3.5 rounded-full border border-[#163b30] ${room.turn === 'dark' ? 'bg-[#1a1410]' : 'bg-[#d9342b]'}`} />
                    <span className="font-bold text-sm text-[#163b30]">
                      {room.status === 'finished'
                        ? room.winner
                          ? `${room.players.find(p => p.side === room.winner)?.name ?? 'Winner'} wins!`
                          : drawResultLabel(room.drawReason)
                        : room.mustContinueAt && myTurn
                          ? 'Multi-jump — continue capturing.'
                          : myTurn
                            ? (roomBlockedHint ? 'Capture required — jump with a piece that can take.' : 'Your turn')
                            : `${room.players.find(p => p.side === room.turn)?.name ?? 'Opponent'}’s turn`}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    {roomSecondsLeft !== null && <DraftTimerPill secondsLeft={roomSecondsLeft} />}
                    <span className="font-mono text-xs text-foreground/70">Dark {counts.dark} · Light {counts.light}</span>
                  </div>
                </div>
                {moment && <DraftMomentBanner moment={moment} />}
              </div>
              {room.recordingStatus === 'recording' && <p className="text-xs font-semibold text-[#0f8a43]" role="status">This Draughts round is linked to your account.</p>}
              {room.recordingStatus === 'next_round' && account.kind === 'signed-in' && <p className="rounded-lg bg-[#fff8df] px-3 py-2 text-xs text-[#163b30]">This round started before your account was linked. Sign in and link your seat in the next lobby to start earning Draughts milestones.</p>}

              {room.status === 'playing' && room.drawOfferBy && room.drawOfferBy !== me?.side && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-[#d4a017] bg-[#fff8df] px-4 py-3" role="status">
                  <p className="text-sm font-bold text-[#163b30]">Your opponent offered a draw.</p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void act({ type: 'accept_draw' })}
                      className="rounded-xl bg-[#163b30] px-3 py-2 text-xs font-extrabold text-[#fff6e6] disabled:opacity-50"
                    >
                      Accept draw
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void act({ type: 'decline_draw' })}
                      className="rounded-xl border border-[#163b30]/25 bg-card px-3 py-2 text-xs font-bold text-[#163b30] disabled:opacity-50"
                    >
                      Decline
                    </button>
                  </div>
                </div>
              )}
              {room.status === 'playing' && room.drawOfferBy === me?.side && (
                <p className="rounded-xl bg-[#fff8df] px-4 py-2 text-xs font-semibold text-[#6e5200]" role="status">
                  Draw offer sent. Your opponent can accept or decline.
                </p>
              )}
              {room.status === 'playing' && me && myTurn && !room.drawOfferBy && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void act({ type: 'offer_draw' })}
                  className="w-fit rounded-full border border-foreground/20 bg-card px-3 py-1.5 text-xs font-bold text-[#163b30] hover:bg-[#fff8df] disabled:opacity-50"
                >
                  Offer a draw
                </button>
              )}

              {room.canHuff && (() => {
                const eligible = room.pendingHuff?.squares ?? [];
                const singleTarget = eligible.length === 1 ? eligible[0] : null;
                const activeTarget = singleTarget ?? selectedHuffTarget;
                return (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-[#d9342b] bg-[#fff3d6] px-4 py-3">
                    <p className="text-xs font-bold text-[#9e1f18] flex items-center gap-1.5">
                      <ShieldAlert className="w-4 h-4 shrink-0" />
                      {singleTarget
                        ? 'Opponent skipped a capture! Tap the marked piece on the board to take it.'
                        : 'Opponent skipped a capture! Tap a marked piece to pick it, then tap again to take.'}
                    </p>
                    <button
                      type="button"
                      disabled={busy || !activeTarget}
                      onClick={() => {
                        if (!activeTarget) return;
                        void act({ type: 'huff', target: activeTarget });
                      }}
                      className="rounded-xl bg-[#d9342b] px-3 py-1.5 text-xs font-extrabold text-[#fff6e6] shadow-sm hover:bg-[#b51f18] disabled:opacity-45 cursor-pointer"
                    >
                      {singleTarget ? 'Take piece' : 'Take selected piece'}
                    </button>
                  </div>
                );
              })()}

              {hostPlayer && guestPlayer && (
                <DraftSeriesPill
                  leftName={hostPlayer.name}
                  rightName={guestPlayer.name}
                  series={roomSeries}
                />
              )}

              {roomBanter && <DraftBanterBubble speaker={roomBanter.speaker} text={roomBanter.text} />}

              <DraftCapturedTray
                side={topSide}
                label={topPlayer ? `${topPlayer.name}${topPlayer.id === room.meId ? ' (You)' : ''}` : sideLabel(topSide)}
                capturedCount={room.captures[topSide]}
                kingsCount={kings[topSide]}
                activeTurn={room.status === 'playing' && room.turn === topSide}
                seriesWins={seriesWinsFor(topPlayer?.id)}
                onProfileClick={topPlayer ? () => setProfileTarget({ name: topPlayer.name, isSelf: topPlayer.id === room.meId }) : undefined}
              />

              <DraftBoardView
                board={room.board}
                legalMoves={myTurn ? room.legalMoves : []}
                selected={selected}
                mustContinueAt={room.mustContinueAt}
                lastMove={room.lastMove}
                lastMoveKey={lastMoveSeq}
                showLastMoveHint={showLastMoveHint}
                justLandedAt={justLandedAt}
                moment={moment}
                huffSquares={room.canHuff ? room.pendingHuff?.squares : []}
                selectedHuffTarget={selectedHuffTarget}
                flipped={flipped}
                squareLayout={room.squareLayout ?? 'legacy'}
                disabled={!myTurn || busy}
                onHuffTarget={room.canHuff ? setSelectedHuffTarget : undefined}
                onHuffCapture={room.canHuff ? coord => void act({ type: 'huff', target: coord }) : undefined}
                onSelect={coord => {
                  setRoomBlockedHint(false);
                  if (coord) setShowLastMoveHint(false);
                  setSelected(coord);
                }}
                onBlockedSelect={() => setRoomBlockedHint(true)}
                onMove={m => {
                  void act({ type: 'move', from: m.from, to: m.to });
                }}
              />

              <DraftCapturedTray
                side={bottomSide}
                label={bottomPlayer ? `${bottomPlayer.name}${bottomPlayer.id === room.meId ? ' (You)' : ''}` : sideLabel(bottomSide)}
                capturedCount={room.captures[bottomSide]}
                kingsCount={kings[bottomSide]}
                activeTurn={room.status === 'playing' && room.turn === bottomSide}
                seriesWins={seriesWinsFor(bottomPlayer?.id)}
                onProfileClick={bottomPlayer ? () => setProfileTarget({ name: bottomPlayer.name, isSelf: bottomPlayer.id === room.meId }) : undefined}
              />

              <PlayerHistoryModal
                open={profileTarget !== null}
                playerName={profileTarget?.name ?? ''}
                isSelf={profileTarget?.isSelf}
                currentGame="draughts"
                sessionSeries={roomSeries}
                sessionSeriesLabels={
                  hostPlayer && guestPlayer
                    ? {
                        leftName: hostPlayer.name,
                        rightName: guestPlayer.name,
                        selfSide: room.meId === hostPlayer.id ? 'left' : room.meId === guestPlayer.id ? 'right' : undefined,
                      }
                    : null
                }
                onClose={() => setProfileTarget(null)}
              />

              {room.status === 'finished' && me && (
                <div className="flex items-center justify-between gap-3 rounded-2xl bg-[#f6c218]/30 border-2 border-[#163b30] p-4">
                  <p className="font-bold text-sm text-[#163b30] flex items-center gap-1.5">
                    <Crown className="w-4 h-4 text-[#0f8a43]" />
                    {room.winner
                      ? `${room.players.find(p => p.side === room.winner)?.name ?? 'Winner'} takes the game!`
                      : drawResultLabel(room.drawReason)}
                  </p>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void act({ type: 'rematch' })}
                    className="rounded-xl bg-[#163b30] px-4 py-2 text-xs font-extrabold text-[#fff6e6] cursor-pointer"
                  >
                    Rematch (swap sides)
                  </button>
                </div>
              )}

              {room.status === 'finished' && hostPlayer && guestPlayer && (
                <DraftVictoryCard
                  headline={
                    room.winner
                      ? `${room.players.find(p => p.side === room.winner)?.name ?? 'Winner'} WINS!`
                      : room.drawReason === 'expired' ? 'NO WINNER' : 'DRAWN TABLE'
                  }
                  subtitle={
                    room.winner
                      ? `${hostPlayer.name} vs ${guestPlayer.name} · Jamaican Draughts`
                      : drawResultLabel(room.drawReason)
                  }
                  leftName={hostPlayer.name}
                  rightName={guestPlayer.name}
                  leftCaptures={room.captures[hostPlayer.side]}
                  rightCaptures={room.captures[guestPlayer.side]}
                  series={roomSeries}
                  shareUrl={`${window.location.origin}${import.meta.env.BASE_URL}draft/${room.code}`}
                />
              )}
            </div>

            <aside className="space-y-4">
              {me && (
                <TauntBar
                  suggested={null}
                  coolingDown={coolingDown}
                  cooldownSec={cooldownSec}
                  busy={busy}
                  voiceEnabled={voiceEnabled}
                  onToggleVoice={() => {
                    setVoiceEnabled(prev => {
                      const next = !prev;
                      writeVoicePreference(next);
                      if (next) unlockTauntAudio();
                      else stopTauntVoice();
                      return next;
                    });
                  }}
                  onDismissSuggestion={() => {}}
                  onSend={tauntId => {
                    setCooldownUntil(Date.now() + 3000);
                    setNow(Date.now());
                    void act({ type: 'taunt', tauntId });
                  }}
                />
              )}

              <div className="rounded-2xl bg-[#1a1410] text-[#f6e9c9] p-4 sticker">
                <h2 className="font-display text-lg flex items-center gap-1.5">
                  <Flame className="w-4 h-4 text-[#f6c218]" /> Table talk
                </h2>
                <ol className="mt-2 space-y-1 max-h-56 overflow-y-auto text-xs">
                  {[...room.events].reverse().slice(0, 20).map(e => (
                    <li key={e.id} className="opacity-85">{e.text}</li>
                  ))}
                </ol>
              </div>

              <DraftRulesCard />
            </aside>
          </div>
        )}
      </main>
    </div>
  );
}
