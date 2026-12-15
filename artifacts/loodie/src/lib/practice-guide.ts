import { applyAction, event, publicGame, type Game } from '@workspace/ludi-engine';

export type GuideStage = 'roll' | 'enter' | 'second' | 'entry-done' | 'capture' | 'capture-done' | 'block' | 'block-done' | 'unlock' | 'unlock-done' | 'home' | 'complete';
type Action = { type: string; piece?: number; dice?: number[]; cornerName?: string };

// Only self-contained positions belong here; "home" needs the preceding move.
export const GUIDE_LESSONS = [
  { stage: 'capture', label: 'Captures' },
  { stage: 'block', label: 'Blocks' },
  { stage: 'unlock', label: 'Home lane & Heaven' },
] as const satisfies ReadonlyArray<{ stage: GuideStage; label: string }>;

export const GUIDE: Record<GuideStage, { step: number; title: string; text: string; next?: GuideStage }> = {
  roll: { step: 1, title: 'Roll a six to leave base', text: 'Tap Roll. This guided game uses fixed dice so you can learn each rule. Ordinary practice uses random dice.' },
  enter: { step: 1, title: 'Bring a piece onto the board', text: 'A six brings a piece out onto your dotted birth square, one square along the track from the corner, and earns another turn. Tap glowing piece 1, then its gold destination marked 6.' },
  second: { step: 2, title: 'Use the other die', text: 'The six is used; the three is still available. Tap piece 1 again, then the gold 3 destination. In normal play you can split dice between pieces or combine both on one piece, in either legal order.' },
  'entry-done': { step: 2, title: 'Both dice used', text: 'You brought a piece out and moved it with the other die. Normally your six now gives you another roll. Next, try a capture in a new position.', next: 'capture' },
  capture: { step: 3, title: 'Capture a single opponent', text: 'New position: an opponent is three squares ahead. Tap piece 1, then the gold 3 destination to land on it and send it back to base.' },
  'capture-done': { step: 3, title: 'Captured!', text: 'The opponent is back in base and needs a six to come out again. Next, try making a block in a new position.', next: 'block' },
  block: { step: 4, title: 'Two pieces make a block', text: 'Tap piece 1, then the gold 3 destination to stack with your piece 2. Opponents cannot land on or pass a block. The opponent pair ahead also stops your larger moves.' },
  'block-done': { step: 4, title: 'Your block is protecting this square', text: 'Two of your pieces share a square. You may move one away later to break the block. A block is NOT needed to enter Heaven. Next, follow your home arrow.', next: 'unlock' },
  unlock: { step: 5, title: 'Follow your arrow toward Heaven', text: 'New position: piece 1 is nearing the end of its lap, with no partner. Tap it, then the gold 3 destination. Keep counting through your outlined arrow into the home lane—do not stop at the arrow.' },
  'unlock-done': { step: 5, title: 'Straight through the arrow', text: 'Your piece continued into the lane with the same die. No partner or compulsory stop was needed. Use the remaining four to finish.', next: 'home' },
  home: { step: 6, title: 'Bring a piece home', text: 'Tap piece 1, then the gold 4 destination in the centre. You need an exact count to finish a piece. Bring all four home to win.' },
  complete: { step: 6, title: 'Ready to play', text: 'You have tried entry, both dice, a capture, a block, and following your arrow straight into Heaven. Start ordinary practice with random dice whenever you are ready.' },
};

/** Demo-only positions. Never sent to an online room or persisted. */
export function guidePosition(base: Game, stage: GuideStage): Game {
  const game = structuredClone(base);
  if (stage === 'home') return game;
  game.turnIndex = 0;
  game.status = 'playing';
  game.winnerId = null;
  game.finishOrder = [];
  game.extraTurn = false;
  game.paused = false;
  game.pausedBy = null;
  game.pausedRemainingMs = null;
  game.turnSeconds = 0;
  game.homeEntranceBlock = false;
  game.firstPlaceWins = false;
  game.turnDeadline = null;
  game.openingRolls = [];
  game.events = [];
  delete game.cpuNextActionAt;
  delete game.cpuPausedRemainingMs;
  game.players.forEach(p => { p.pieces = [-1, -1, -1, -1]; p.homeUnlocked = false; });
  game.dice = stage === 'roll' ? [] : [3, 6];
  game.remainingDice = stage === 'roll' ? [] : [0, 1];
  if (stage === 'capture') {
    game.players[0].pieces = [8, -1, -1, -1];
    game.players[1].pieces = [50, -1, -1, -1]; // Global square 11 on the classic board.
    game.dice = [3, 2];
  }
  if (stage === 'block') {
    game.players[0].pieces = [8, 11, -1, -1];
    game.players[1].pieces = [1, 1, -1, -1]; // Opposing block on global square 14.
  }
  if (stage === 'unlock') {
    game.players[0].pieces = [game.trackLength - 2, -1, -1, -1];
    game.dice = [3, 4];
  }
  event(game, `Guided practice: ${GUIDE[stage].title}.`);
  return game;
}

const expectedDie = (stage: GuideStage) => stage === 'second' || stage === 'home' ? 1 : 0;

export function guideRoom(game: Game, guest: string, stage: GuideStage) {
  const room = publicGame(game, guest);
  // Narrow to a real engine move, keeping the board's usual piece/destination interaction.
  room.legalMoves = ['enter', 'second', 'capture', 'block', 'unlock', 'home'].includes(stage)
    ? room.legalMoves.filter(m => m.piece === 0 && m.dice.length === 1 && m.dice[0] === expectedDie(stage))
    : [];
  return room;
}

export function guideAction(game: Game, guest: string, stage: GuideStage, action: Action): { game: Game; stage: GuideStage } {
  if (['corner', 'pause', 'resume'].includes(action.type)) return { game: applyAction(structuredClone(game), guest, action), stage };
  if (game.paused) throw new Error('Resume the table before continuing the lesson.');
  if (stage === 'roll' && action.type === 'roll') {
    const next = structuredClone(game);
    next.dice = [6, 3];
    next.remainingDice = [0, 1];
    next.extraTurn = true;
    event(next, 'You rolled 6 and 3.');
    return { game: next, stage: 'enter' };
  }
  const move = guideRoom(game, guest, stage).legalMoves.find(m =>
    m.piece === action.piece && JSON.stringify(m.dice) === JSON.stringify(action.dice));
  if (action.type !== 'move' || !move) throw new Error('Follow the highlighted move, or skip to ordinary practice.');
  const nextStage: Partial<Record<GuideStage, GuideStage>> = {
    enter: 'second', second: 'entry-done', capture: 'capture-done',
    block: 'block-done', unlock: 'unlock-done', home: 'complete',
  };
  return { game: applyAction(structuredClone(game), guest, action), stage: nextStage[stage]! };
}
