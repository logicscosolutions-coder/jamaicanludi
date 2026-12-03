import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'wouter';
import { ArrowLeft, RotateCcw, Users } from 'lucide-react';
import type { ActionInput, Room } from '@workspace/api-client-react';
import { applyAction, createGame, join, publicGame, MAX_PLAYERS, type Game } from '@workspace/ludi-engine';
import { SiteHeader } from '@/components/site-header';
import { GameView } from '@/components/room/game-view';
import { Standings } from '@/components/room/standings';
import { ResultHeader } from '@/components/room/result-header';
import { errorMessage } from '@/lib/game';
import { practiceVisualPreview } from '@/lib/game-moments';
import { GUIDE, GUIDE_LESSONS, guideAction, guidePosition, guideRoom, type GuideStage } from '@/lib/practice-guide';
import { PRACTICE_HUMAN, readPractice, savePractice } from '@/lib/saved-games';
import { reportInvitationEvent } from '@/lib/invitation-analytics';
import { reportPracticeCommit } from '@/lib/analytics';

const HUMAN = PRACTICE_HUMAN;
const BOT_NAMES = ['Shanice', 'Andre', 'Keisha', 'Devon', 'Talia', 'Marcus', 'Nia', 'Jamal', 'Asha'];
const BOT_CORNERS = ['Trinidad', 'Ghana', 'Brazil', 'Montego Bay', 'Japan', 'Nigeria', 'Canada', 'Haiti', 'Portland'];
const SIZES = [2, 3, 4, 5, 6] as const;
const BOT_DELAY = 950;

function LessonChooser({ onChoose }: { onChoose: (stage: GuideStage) => void }) {
  return (
    <details className="min-w-0" data-testid="chooser-practice-lesson">
      <summary className="jm-ghost cursor-pointer" data-testid="button-choose-lesson">Revisit a rule</summary>
      <div className="flex flex-wrap gap-2 mt-2" role="group" aria-label="Choose a practice lesson">
        {GUIDE_LESSONS.map(({ stage, label }) => (
          <button key={stage} type="button" className="jm-ghost" onClick={() => onChoose(stage)} data-testid={`button-lesson-${stage}`}>
            {label}
          </button>
        ))}
      </div>
    </details>
  );
}

function buildGame(players: number, corner: string): { before: Game; game: Game } {
  const game = createGame('PRACTICE', 'You', players, HUMAN, corner);
  for (let i = 0; i < players - 1; i++) join(game, BOT_NAMES[i], `demo-bot-${i + 1}`, BOT_CORNERS[i]);
  game.players.forEach((p, i) => { if (i > 0) p.isCpu = true; });
  const before = structuredClone(game);
  applyAction(game, HUMAN, { type: 'start' });
  game.turnIndex = 0;
  game.dice = [];
  game.remainingDice = [];
  game.extraTurn = false;
  game.openingRolls = [];
  game.events = [];
  game.events.push({ id: `demo-${Date.now()}`, text: 'Practice table ready: everyone stays in base until they roll their own six. You roll first.' });
  return { before, game };
}

const guestFor = (game: Game) => {
  const id = game.players[game.turnIndex]?.id;
  return id ? game.members[id] : undefined;
};

export default function DemoPage() {
  const [, navigate] = useLocation();
  const [visual] = useState(() => practiceVisualPreview(window.location.search));
  const { effect: initialEffect, resultsCount: initialResultsPreview, isolated: visualPreview } = visual;
  const [boot] = useState(() => {
    if (visualPreview) return { saved: { kind: 'none' } as const, auto: false };
    const saved = readPractice();
    return { saved, auto: saved.kind === 'saved' && new URLSearchParams(window.location.search).get('continue') === '1' };
  });
  const [size, setSize] = useState<number>(boot.auto && boot.saved.kind === 'saved' ? boot.saved.game.players.length : 4);
  const [initial] = useState(() => buildGame(4, ''));
  const [game, setGame] = useState<Game>(() => boot.auto && boot.saved.kind === 'saved' ? boot.saved.game : initial.game);
  const [choice, setChoice] = useState(!boot.auto && boot.saved.kind !== 'none');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState(boot.saved.kind === 'saved');
  const [error, setError] = useState<string | null>(null);
  const [guide, setGuide] = useState<GuideStage | null>(null);
  const guideRef = useRef(guide);
  guideRef.current = guide;
  const gameRef = useRef(game);
  gameRef.current = game;
  const restoreReported = useRef(false);
  useEffect(() => {
    if (visualPreview || restoreReported.current || new URLSearchParams(window.location.search).get('continue') !== '1') return;
    restoreReported.current = true;
    reportInvitationEvent('ludi_practice_restore', boot.auto ? 'success' : boot.saved.kind === 'error' ? 'storage_failure' : boot.saved.kind === 'invalid' ? 'invalid' : 'missing');
  }, [boot, visualPreview]);
  const persist = useCallback((next: Game): Game | null => {
    // Direct visual preview links never read, replace or create an ordinary save.
    if (visualPreview) return next;
    try {
      const paused = savePractice(next);
      setSaved(true); setSaveError(null);
      return paused;
    } catch {
      setSaveError('Practice could not be saved. Browser storage may be full or blocked. Your last successful save was not replaced; keep this page open to avoid losing newer moves.');
      return null;
    }
  }, [visualPreview]);

  // Only a genuinely new ordinary table owns an initial start. A restored save,
  // restore chooser, guide or visual sandbox must never manufacture a start.
  // Replayed effects share the same synthetic ID and atomic claim.
  useEffect(() => {
    if (boot.saved.kind !== 'none' || visualPreview) return;
    if (persist(initial.game)) void reportPracticeCommit(initial.before, initial.game);
  }, [boot, initial, persist, visualPreview]);

  useEffect(() => {
    document.title = 'Practice table | Jamaican Ludi';
    return () => { document.title = 'Jamaican Ludi — Play with friends'; };
  }, []);

  // Clone first (engine mutates), apply outside any state updater, then commit.
  const step = useCallback((guest: string, action: ActionInput): Game | null => {
    try {
      const before = gameRef.current;
      const next = applyAction(structuredClone(before), guest, action);
      const saved = !guideRef.current ? persist(next) : null;
      gameRef.current = next;
      setGame(next);
      if (saved && !visualPreview) void reportPracticeCommit(before, next);
      return next;
    } catch (err) {
      setError(errorMessage(err));
      return null;
    }
  }, [persist, visualPreview]);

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
    if (choice || guide || game.status !== 'playing' || game.paused) return;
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
    }, game.cpuNextActionAt == null ? BOT_DELAY : Math.max(0, game.cpuNextActionAt - Date.now()));
    return () => window.clearTimeout(t);
  }, [game, step, guide, choice]);

  // Solo only: hiding the tab pauses practice; it stays paused until the user taps Resume.
  useEffect(() => {
    const onVis = () => {
      const g = gameRef.current;
      if (!choice && document.hidden && g.status === 'playing' && !g.paused) step(HUMAN, { type: 'pause' });
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [step, choice]);

  const restart = (players = Math.min(size, MAX_PLAYERS)) => {
    if (!visualPreview && !window.confirm(`Start a new ${players}-player table and replace the ordinary practice save on this browser? Current positions and remaining dice will be lost.`)) return;
    const corner = gameRef.current.players.find((p) => gameRef.current.members[p.id] === HUMAN)?.cornerName ?? '';
    const { before, game: next } = buildGame(players, corner);
    if (!persist(next)) return;
    if (!visualPreview) void reportPracticeCommit(before, next);
    gameRef.current = next;
    guideRef.current = null;
    setGuide(null);
    setSize(players);
    setError(null);
    setGame(next);
    setChoice(false);
  };

  const continuePractice = () => {
    const result = readPractice();
    reportInvitationEvent('ludi_practice_restore', result.kind === 'saved' ? 'success' : result.kind === 'error' ? 'storage_failure' : result.kind === 'invalid' ? 'invalid' : 'missing');
    if (result.kind !== 'saved') { setSaveError(result.kind === 'none' ? 'No saved practice was found.' : result.message); guideRef.current = null; setGuide(null); setChoice(true); return; }
    gameRef.current = result.game; guideRef.current = null;
    setGame(result.game); setSize(result.game.players.length); setGuide(null); setChoice(false); setError(null);
  };
  const saveReturn = () => {
    if (visualPreview) { navigate('/'); return; }
    if (guideRef.current) { navigate('/'); return; }
    const paused = persist(gameRef.current);
    reportInvitationEvent('ludi_save_return', paused ? 'success' : 'storage_failure');
    if (!paused) {
      if (gameRef.current.status === 'playing' && !gameRef.current.paused) {
        const held = applyAction(structuredClone(gameRef.current), HUMAN, { type: 'pause' });
        gameRef.current = held; setGame(held);
      }
      return;
    }
    gameRef.current = paused; setGame(paused); navigate('/');
  };

  const startGuide = (stage: GuideStage = 'roll') => {
    if (!guideRef.current && !choice && !persist(gameRef.current)) return;
    const next = guidePosition(buildGame(4, '').game, stage);
    gameRef.current = next;
    guideRef.current = stage;
    setSize(4);
    setGuide(stage);
    setGame(next);
    setError(null);
    setChoice(false);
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

  const finishedPanel = (
    <div className="wp" data-testid="panel-demo-finished">
      <ResultHeader room={room} />
      <p className="px-4 pt-4 text-sm text-foreground/65">{visualPreview ? 'Visual sandbox only. Nothing is saved or counted.' : <>That was a practice game. {saveError ? 'The latest result could not be saved.' : saved ? 'Your result is saved on this browser.' : 'Use Save & return to keep the result.'}</>}</p>
      <Standings room={room} />
      <div className="wp-actions">
        <button type="button" onClick={() => restart()} className="jm-submit" data-testid="button-demo-again"><RotateCcw size={16} aria-hidden="true" /> Reset practice table</button>
        <Link href="/" className="jm-ghost justify-center py-3" data-testid="link-demo-real">
          <Users size={15} aria-hidden="true" /> Play a real room with friends
        </Link>
      </div>
    </div>
  );

  return (
    <div className="min-h-[100dvh]">
      <SiteHeader right={<button className="jm-ghost" onClick={choice ? () => navigate('/') : saveReturn} data-testid="button-save-practice"><ArrowLeft size={14} aria-hidden="true" />{choice || visualPreview ? 'Home' : guide ? 'Return home' : 'Save & return'}</button>} />
      <main className="mx-auto max-w-6xl px-3 sm:px-6 pb-16">
        {saveError && <p className="my-3 rounded-xl bg-red-50 p-3 text-sm text-red-900" role="alert" data-testid="text-save-error">{saveError}</p>}
        {choice ? <section className="jm-demo-banner mt-4" data-testid="panel-restore-practice">
          <h1 className="font-display text-2xl">Return to practice</h1>
          <p>{boot.saved.kind === 'saved' ? 'Your saved positions, remaining dice and turn are waiting on this browser. Continue paused, then tap Resume when ready.' : boot.saved.kind === 'invalid' || boot.saved.kind === 'error' ? boot.saved.message : 'Choose how to continue. Existing saves are never replaced without your choice.'}</p>
          <div className="flex flex-wrap gap-2">
            {readPractice().kind === 'saved' && <button className="jm-ghost" onClick={continuePractice} data-testid="button-continue-practice">Continue saved practice</button>}
            <button className="jm-ghost" onClick={() => restart(4)} data-testid="button-new-practice">Start over / replace save</button>
            <button className="jm-ghost" onClick={() => startGuide()}>Learn without changing saved practice</button>
            <LessonChooser onChoose={startGuide} />
            {boot.saved.kind === 'error' && <button className="jm-ghost" onClick={() => {
              const temporary = buildGame(4, '').game; gameRef.current = temporary; guideRef.current = null;
              setGame(temporary); setGuide(null); setSize(4); setChoice(false);
              setSaveError('Playing without reliable storage. Keep this page open; moves may not be saved.');
            }}>Play without saving</button>}
          </div>
        </section> : <>
        {visualPreview ? <div className="jm-demo-banner" data-testid="banner-visual-preview">
          <p><strong>Visual preview only.</strong> Your saved practice is untouched. Nothing here is saved, counted as a win or reported as a completed game.</p>
          <a className="jm-ghost" href={`${import.meta.env.BASE_URL}demo`}>Back to ordinary practice</a>
        </div> : <div className="jm-demo-banner" data-testid="banner-demo">
          <p>
            <strong>{guide ? 'Guided practice.' : 'Solo practice.'}</strong> {guide ? 'Fixed dice and example positions. Your ordinary save stays separate; lessons are not saved.' : 'Random dice and computers. Moves are saved only on this browser, not in the cloud. Returning waits paused for Resume.'} Leaving the tab pauses practice until you tap Resume.
          </p>
          {!guide && <>
            <button type="button" className="jm-ghost" onClick={() => startGuide()} data-testid="button-start-guide">New to Ludi? Learn to play</button>
            <LessonChooser onChoose={startGuide} />
          </>}
          <div className="jm-seg" role="group" aria-label="Practice board size">
            {SIZES.map((n) => (
              <button key={n} type="button" disabled={!!guide} aria-pressed={size === n} onClick={() => { if (n !== size) restart(n); }} data-testid={`button-demo-size-${n}`}>
                {n <= 4 ? `Classic ${n}` : `Expanded ${n}`}
              </button>
            ))}
          </div>
          {size > MAX_PLAYERS && <p role="status" data-testid="text-legacy-practice">Your older {size}-player save is preserved and can finish normally. New practice tables are limited to six players; resetting will ask before replacing this save.</p>}
          {!guide && <button type="button" className="jm-ghost" onClick={() => restart()} aria-label="Reset practice table" data-testid="button-demo-reset"><RotateCcw size={14} aria-hidden="true" /><span className="hidden sm:inline">Reset</span></button>}
        </div>}
        <GameView
          key={`${size}-${guide ?? 'practice'}`}
          room={room}
          act={act}
          busy={false}
          error={error}
          onLeave={saveReturn}
          stale={false}
          finishedPanel={finishedPanel}
          leaveLabel={visualPreview ? 'Leave visual preview' : guide ? 'Return home (guide not saved)' : 'Save & return'}
          allowMomentPreview
          initialMomentPreview={initialEffect}
          initialResultsPreview={initialResultsPreview}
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
                <button type="button" className="jm-ghost" onClick={continuePractice} data-testid="button-skip-guide">Return to saved practice</button>
                <button type="button" className="jm-ghost" onClick={() => startGuide()} data-testid="button-restart-guide">Restart guide</button>
                <LessonChooser key={guide} onChoose={startGuide} />
              </div>
            </div>
          ) : undefined}
        />
        </>}
      </main>
    </div>
  );
}
