import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'wouter';
import { ArrowLeft, RotateCcw, Trophy, Users } from 'lucide-react';
import type { ActionInput, Room } from '@workspace/api-client-react';
import { applyAction, createGame, join, publicGame, type Game } from '@workspace/ludi-engine';
import { SiteHeader } from '@/components/site-header';
import { GameView } from '@/components/room/game-view';
import { errorMessage } from '@/lib/game';
import { isMomentKind } from '@/lib/game-moments';
import { GUIDE, guideAction, guidePosition, guideRoom, type GuideStage } from '@/lib/practice-guide';

const HUMAN = 'demo-human';
const BOT_NAMES = ['Shanice', 'Andre', 'Keisha', 'Devon', 'Talia', 'Marcus', 'Nia', 'Jamal', 'Asha'];
const BOT_CORNERS = ['Trinidad', 'Ghana', 'Brazil', 'Montego Bay', 'Japan', 'Nigeria', 'Canada', 'Haiti', 'Portland'];
const SIZES = [4, 6, 10] as const;
const BOT_DELAY = 950;

function buildGame(players: number, corner: string): Game {
  const game = createGame('PRACTICE', 'You', players, HUMAN, corner);
  for (let i = 0; i < players - 1; i++) join(game, BOT_NAMES[i], `demo-bot-${i + 1}`, BOT_CORNERS[i]);
  game.players.forEach((p, i) => { if (i > 0) p.isCpu = true; });
  applyAction(game, HUMAN, { type: 'start' });
  game.turnIndex = 0;
  game.dice = [];
  game.remainingDice = [];
  game.extraTurn = false;
  game.openingRolls = [];
  // Mid-game practice setup: two pieces already out on the track, two at base.
  game.players.forEach((p) => { p.pieces = [2, 8, -1, -1]; p.homeUnlocked = false; });
  game.events = [];
  game.events.push({ id: `demo-${Date.now()}`, text: 'Practice table set mid-game: everyone has two pieces on the track and two at base. You roll first.' });
  return game;
}

const guestFor = (game: Game) => {
  const id = game.players[game.turnIndex]?.id;
  return id ? game.members[id] : undefined;
};

export default function DemoPage() {
  const [, navigate] = useLocation();
  const [initialEffect] = useState(() => { const v = new URLSearchParams(window.location.search).get('effect'); return isMomentKind(v) ? v : undefined; });
  const [size, setSize] = useState<number>(4);
  const [game, setGame] = useState<Game>(() => buildGame(4, ''));
  const [error, setError] = useState<string | null>(null);
  const [guide, setGuide] = useState<GuideStage | null>(null);
  const guideRef = useRef(guide);
  guideRef.current = guide;
  const gameRef = useRef(game);
  gameRef.current = game;

  useEffect(() => {
    document.title = 'Practice table | Jamaican Ludi';
    return () => { document.title = 'Jamaican Ludi — Play with friends'; };
  }, []);

  // Clone first (engine mutates), apply outside any state updater, then commit.
  const step = useCallback((guest: string, action: ActionInput): Game | null => {
    try {
      const next = applyAction(structuredClone(gameRef.current), guest, action);
      gameRef.current = next;
      setGame(next);
      return next;
    } catch (err) {
      setError(errorMessage(err));
      return null;
    }
  }, []);

  const room: Room = useMemo(() => guide ? guideRoom(game, HUMAN, guide) : publicGame(game, HUMAN), [game, guide]);

  const act = useCallback(async (d: ActionInput): Promise<Room | null> => {
    setError(null);
    if (guideRef.current) {
      try {
        const result = guideAction(gameRef.current, HUMAN, guideRef.current, d);
        gameRef.current = result.game;
        guideRef.current = result.stage;
        setGuide(result.stage);
        setGame(result.game);
        return guideRoom(result.game, HUMAN, result.stage);
      } catch (err) {
        setError(errorMessage(err));
        return null;
      }
    }
    const next = step(HUMAN, d);
    return next ? publicGame(next, HUMAN) : null;
  }, [step]);

  // Computer turns: one roll or one move per tick, timer always cleaned up.
  useEffect(() => {
    if (guide || game.status !== 'playing' || game.paused) return;
    const guest = guestFor(game);
    if (!guest || guest === HUMAN) return;
    const t = window.setTimeout(() => {
      const current = gameRef.current;
      if (guestFor(current) !== guest || current.status !== 'playing' || current.paused || document.hidden) return;
      if (current.remainingDice.length === 0) { step(guest, { type: 'roll' }); return; }
      const moves = publicGame(current, guest).legalMoves;
      if (!moves.length) return;
      const best = [...moves].sort((a, b) => b.destination - a.destination || b.dice.length - a.dice.length)[0];
      step(guest, { type: 'move', piece: best.piece, dice: best.dice });
    }, BOT_DELAY);
    return () => window.clearTimeout(t);
  }, [game, step, guide]);

  // Solo only: hiding the tab pauses practice; it stays paused until the user taps Resume.
  useEffect(() => {
    const onVis = () => {
      const g = gameRef.current;
      if (document.hidden && g.status === 'playing' && !g.paused) step(HUMAN, { type: 'pause' });
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [step]);

  const restart = (players = size) => {
    const corner = gameRef.current.players.find((p) => gameRef.current.members[p.id] === HUMAN)?.cornerName ?? '';
    const next = buildGame(players, corner);
    gameRef.current = next;
    guideRef.current = null;
    setGuide(null);
    setSize(players);
    setError(null);
    setGame(next);
  };

  const startGuide = () => {
    const next = guidePosition(buildGame(4, ''), 'roll');
    gameRef.current = next;
    guideRef.current = 'roll';
    setSize(4);
    setGuide('roll');
    setGame(next);
    setError(null);
  };
  const lesson = guide ? GUIDE[guide] : null;
  const nextLesson = () => {
    if (!lesson?.next) return;
    const next = guidePosition(gameRef.current, lesson.next);
    gameRef.current = next;
    guideRef.current = lesson.next;
    setGame(next);
    setGuide(lesson.next);
    setError(null);
  };

  const winner = room.players.find((p) => p.id === room.winnerId);
  const youWon = !!winner && winner.id === room.meId;

  const finishedPanel = (
    <div className="w-full max-w-sm rounded-2xl bg-card sticker p-6 text-center" data-testid="panel-demo-finished">
      <span className="mx-auto grid place-items-center w-12 h-12 rounded-2xl bg-[#f2bd54] text-[#163b30]"><Trophy className="w-6 h-6" aria-hidden="true" /></span>
      <h2 className="font-display text-3xl mt-3">{youWon ? 'You took the table.' : `${winner?.name ?? 'Someone'} won this one.`}</h2>
      <p className="mt-2 text-sm text-foreground/65">That was a practice game. Nothing was saved.</p>
      <div className="mt-5 grid gap-2">
        <button type="button" onClick={() => restart()} className="jm-submit" data-testid="button-demo-again"><RotateCcw size={16} aria-hidden="true" /> Reset practice table</button>
        <Link href="/" className="jm-ghost justify-center py-3" data-testid="link-demo-real">
          <Users size={15} aria-hidden="true" /> Play a real room with friends
        </Link>
      </div>
    </div>
  );

  return (
    <div className="min-h-[100dvh]">
      <SiteHeader right={<Link href="/" className="jm-ghost" aria-label="Back to real rooms" data-testid="link-back-rooms"><ArrowLeft size={14} aria-hidden="true" /><span className="hidden sm:inline">Real rooms</span></Link>} />
      <main className="mx-auto max-w-6xl px-3 sm:px-6 pb-16">
        <div className="jm-demo-banner" data-testid="banner-demo">
          <p>
            <strong>{guide ? 'Guided practice.' : 'Solo practice.'}</strong> {guide ? 'Fixed dice and example positions. Only this browser is affected; no online room.' : 'Two pieces start on the track; two stay in base. Play against computers with real game rules and random dice. No online room; reload to start fresh.'} Leaving the tab pauses practice until you tap Resume.
          </p>
          {!guide && <button type="button" className="jm-ghost" onClick={startGuide} data-testid="button-start-guide">New to Ludi? Learn to play</button>}
          <div className="jm-seg" role="group" aria-label="Practice board size">
            {SIZES.map((n) => (
              <button key={n} type="button" aria-pressed={size === n} onClick={() => restart(n)} data-testid={`button-demo-size-${n}`}>
                {n === 4 ? 'Classic 4' : `Expanded ${n}`}
              </button>
            ))}
          </div>
          <button type="button" className="jm-ghost" onClick={() => restart()} aria-label="Reset practice table" data-testid="button-demo-reset"><RotateCcw size={14} aria-hidden="true" /><span className="hidden sm:inline">Reset</span></button>
        </div>
        <GameView
          key={`${size}-${guide ?? 'practice'}`}
          room={room}
          act={act}
          busy={false}
          error={error}
          onLeave={() => navigate('/')}
          stale={false}
          finishedPanel={finishedPanel}
          leaveLabel="Leave practice"
          allowMomentPreview
          initialMomentPreview={initialEffect}
          rollNote="Practice table: computer players take one roll or move at a time."
          controlsDisabled={!!guide && (!!lesson?.next || guide === 'complete')}
          guidance={guide && lesson ? (
            <div className="mb-3 border-b border-foreground/20 pb-3" data-testid="panel-practice-guide">
              <div aria-live="polite" aria-atomic="true">
                <p className="font-mono text-[11px] uppercase" data-testid="text-guide-progress">Learn to play · {lesson.step} / 6</p>
                <h2 className="font-bold text-base mt-1" data-testid="text-guide-title">{lesson.title}</h2>
                <p className="text-sm mt-1" data-testid="text-guide-prompt">{lesson.text}</p>
              </div>
              <div className="flex flex-wrap gap-3 mt-2">
                {lesson.next && <button type="button" className="jm-ghost" onClick={nextLesson} data-testid="button-guide-next">Next lesson</button>}
                <button type="button" className="jm-ghost" onClick={() => restart()} data-testid="button-skip-guide">{guide === 'complete' ? 'Start ordinary practice' : 'Skip to ordinary practice'}</button>
                <button type="button" className="jm-ghost" onClick={startGuide} data-testid="button-restart-guide">Restart guide</button>
              </div>
            </div>
          ) : undefined}
        />
      </main>
    </div>
  );
}
