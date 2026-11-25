import assert from 'node:assert/strict';
import test from 'node:test';
import { collectNewMoments, isMomentKind, previewMoment, queueMoments } from './game-moments.ts';
import { applyAction, createGame, join, publicGame } from '@workspace/ludi-engine';

function room() {
  const game = createGame('EFFECTS', 'Andre', 4, 'host');
  join(game, 'Shanice', 'friend');
  return publicGame(game, 'host');
}

test('historical events, repeated polls and old text-only snapshots never replay', () => {
  const state = room();
  state.events.push({ id: 'old', text: 'Old kill', kind: 'kill', actorId: state.meId! });
  const seen = new Set(state.events.map(e => e.id));
  assert.deepEqual(collectNewMoments(state, seen), []);
  state.events.push({ id: 'rename', text: 'Andre renamed their corner.' });
  assert.deepEqual(collectNewMoments(state, seen), []);
  state.events.push({ id: 'new', text: 'Andre killed a piece.', kind: 'kill', actorId: state.meId! });
  assert.equal(collectNewMoments(state, seen).length, 1);
  assert.deepEqual(collectNewMoments(structuredClone(state), seen), []);
});

test('real engine moments retain names and IDs and are never labelled previews', () => {
  let game = createGame('MOMENT', 'Andre', 4, 'host');
  join(game, 'Shanice', 'friend');
  applyAction(game, 'host', { type: 'start' });
  game.turnIndex = 0; game.players[0].pieces = [10, -1, -1, -1];
  game.players[1].pieces = [39, -1, -1, -1]; // two-player start offset 26: global 13
  game.dice = [3, 2]; game.remainingDice = [0, 1];
  const seen = new Set(game.events.map(e => e.id));
  game = applyAction(game, 'host', { type: 'move', piece: 0, dice: [0] });
  const [kill] = collectNewMoments(publicGame(game, 'host'), seen);
  assert.equal(kill.kind, 'kill');
  assert.equal(kill.targetName, 'Shanice');
  assert.equal(kill.actorId, game.players[0].id);
  assert.equal(kill.preview, false);
});

test('the final Heaven celebration becomes one win, matching IDs rather than duplicate names', () => {
  const state = room();
  state.players[1].name = state.players[0].name;
  state.events = [
    { id: 'a', text: 'First player Heaven', kind: 'heaven', actorId: state.players[0].id },
    { id: 'b', text: 'Second player Heaven', kind: 'heaven', actorId: state.players[1].id },
    { id: 'c', text: 'Second player wins', kind: 'win', actorId: state.players[1].id },
  ];
  const moments = collectNewMoments(state, new Set());
  assert.deepEqual(moments.map(m => m.id), ['a', 'c']);
});

test('visual previews do not change the room, pieces, dice or game events', () => {
  const state = room();
  const before = structuredClone(state);
  for (const kind of ['kill', 'block', 'heaven', 'win'] as const) {
    const preview = previewMoment(state, kind, `preview-${kind}`)!;
    assert.equal(preview.preview, true);
    assert.equal(preview.kind, kind);
  }
  assert.deepEqual(state, before);
  assert.equal(isMomentKind('heaven'), true);
  assert.equal(isMomentKind('anything-else'), false);
});

test('Heaven and winning take priority over older small celebrations', () => {
  const state = room();
  const kill = previewMoment(state, 'kill', 'kill')!;
  const heaven = previewMoment(state, 'heaven', 'heaven')!;
  const win = previewMoment(state, 'win', 'win')!;
  assert.deepEqual(queueMoments([kill], [heaven]), [heaven]);
  assert.deepEqual(queueMoments([kill], [heaven, win]), [win]);
});
