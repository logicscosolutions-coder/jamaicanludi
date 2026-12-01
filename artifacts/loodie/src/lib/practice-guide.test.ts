import assert from 'node:assert/strict';
import test from 'node:test';
import { createGame, join, legalMoves } from '@workspace/ludi-engine';
import { GUIDE, guideAction, guidePosition, guideRoom, type GuideStage } from './practice-guide.ts';

function fixture() {
  const game = createGame('PRACTICE', 'You', 4, 'human');
  for (let i = 1; i < 4; i++) join(game, `Bot ${i}`, `bot-${i}`);
  return game;
}

test('guide completes using legal engine moves and leaves its source untouched', () => {
  const source = fixture();
  const original = structuredClone(source);
  let game = guidePosition(source, 'roll');
  let stage: GuideStage = 'roll';
  ({ game, stage } = guideAction(game, 'human', stage, { type: 'roll' }));
  assert.deepEqual(game.dice, [6, 3]);
  const visited: GuideStage[] = [];
  while (stage !== 'complete') {
    visited.push(stage);
    const next = GUIDE[stage].next;
    if (next) {
      game = guidePosition(game, next);
      stage = next;
      continue;
    }
    const moves = guideRoom(game, 'human', stage).legalMoves;
    assert.equal(moves.length, 1, `${stage} has exactly one guided move`);
    const move = moves[0];
    assert.ok(legalMoves(game).some(m => m.piece === move.piece && JSON.stringify(m.dice) === JSON.stringify(move.dice)));
    ({ game, stage } = guideAction(game, 'human', stage, { type: 'move', ...move }));
    if (stage === 'second') {
      assert.equal(game.players[0].pieces[0], 0);
      assert.deepEqual(game.remainingDice, [1]);
    }
    if (stage === 'capture-done') assert.equal(game.players[1].pieces[0], -1);
    if (stage === 'block-done') assert.deepEqual(game.players[0].pieces.slice(0, 2), [11, 11]);
    if (stage === 'unlock-done') assert.equal(game.players[0].homeUnlocked, true);
  }
  assert.equal(game.players[0].pieces[0], game.trackLength + 5);
  assert.ok(visited.includes('second') && visited.includes('capture') && visited.includes('block') && visited.includes('unlock') && visited.includes('home'));
  assert.deepEqual(source, original);
});

test('guided moves reject shortcuts, and opposing blocks really stop passage', () => {
  const base = fixture();
  const game = guidePosition(base, 'block');
  const before = structuredClone(game);
  assert.ok(!legalMoves(game).some(m => m.piece === 0 && m.dice.includes(1)));
  assert.throws(() => guideAction(game, 'human', 'block', { type: 'move', piece: 1, dice: [0] }), /highlighted/);
  assert.throws(() => guideAction(game, 'human', 'block-done', { type: 'roll' }), /highlighted/);
  assert.deepEqual(game, before);
  assert.equal(guideRoom(game, 'human', 'block-done').legalMoves.length, 0);
});

test('restarting the guide clears dice, pieces, and unlocked gates', () => {
  const game = guidePosition(fixture(), 'unlock');
  game.players[0].homeUnlocked = true;
  const reset = guidePosition(game, 'roll');
  assert.deepEqual(reset.dice, []);
  assert.deepEqual(reset.remainingDice, []);
  assert.ok(reset.players.every(p => !p.homeUnlocked && p.pieces.every(v => v === -1)));
});

test('pause and resume preserve the lesson and remaining dice', () => {
  let game = guidePosition(fixture(), 'roll');
  let stage: GuideStage = 'roll';
  ({ game, stage } = guideAction(game, 'human', stage, { type: 'pause' }));
  assert.equal(game.paused, true);
  assert.equal(stage, 'roll');
  assert.throws(() => guideAction(game, 'human', stage, { type: 'roll' }), /Resume/);
  ({ game, stage } = guideAction(game, 'human', stage, { type: 'resume' }));
  ({ game, stage } = guideAction(game, 'human', stage, { type: 'roll' }));
  ({ game, stage } = guideAction(game, 'human', stage, { type: 'pause' }));
  assert.equal(guideRoom(game, 'human', stage).legalMoves.length, 0);
  ({ game, stage } = guideAction(game, 'human', stage, { type: 'resume' }));
  assert.equal(stage, 'enter');
  assert.deepEqual(game.remainingDice, [0, 1]);
  assert.equal(guideRoom(game, 'human', stage).legalMoves.length, 1);
});
