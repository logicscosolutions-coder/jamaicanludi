import assert from 'node:assert/strict';
import test from 'node:test';
import { advanceMomentHistory, collectNewMoments, createMomentHistory, isMomentKind, practiceVisualPreview, previewMoment, queueMoments } from './game-moments.ts';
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
  state.status = 'playing';
  state.winnerId = state.players[1].id;
  state.finishOrder = [state.players[1].id];
  state.players[1].pieces = Array(4).fill(state.trackLength + 5);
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

test('real first place announces immediately while three players continue, then does not replay on polls or reload', () => {
  let game = createGame('FIRST', 'Long Winner Name', 4, 'host');
  for (let i = 1; i < 4; i++) join(game, `Player ${i}`, `guest-${i}`);
  applyAction(game, 'host', { type: 'start' });
  let state = publicGame(game, 'host');
  const seeded = createMomentHistory(state);
  game.turnIndex = 0;
  game.players[0].pieces = [56, 57, 57, 57];
  game.dice = [1, 6]; game.remainingDice = [0, 1]; game.extraTurn = true;
  game = applyAction(game, 'host', { type: 'move', piece: 0, dice: [0] });
  state = publicGame(game, 'host');
  const next = advanceMomentHistory(state, seeded);
  assert.equal(state.status, 'playing');
  assert.equal(next.reset, false);
  assert.deepEqual(next.moments.map(m => m.kind), ['win']);
  assert.equal(next.moments[0].actorName, 'Long Winner Name');
  assert.equal(next.moments[0].color, game.players[0].color);
  assert.equal(next.moments[0].preview, false);
  assert.deepEqual(advanceMomentHistory(structuredClone(state), next.history).moments, []);
  assert.deepEqual(advanceMomentHistory(state, createMomentHistory(state)).moments, [], 'reload and late join seed historical wins');
});

test('non-first finishers and last-survivor awards never become normal first-place celebrations', () => {
  const state = room();
  state.status = 'playing'; state.winnerId = state.players[0].id;
  state.finishOrder = state.players.map(p => p.id);
  state.players.forEach(p => { p.pieces = Array(4).fill(state.trackLength + 5); });
  state.events = [{ id: 'second', text: 'Second place', kind: 'win', actorId: state.players[1].id }];
  assert.deepEqual(collectNewMoments(state, new Set()), []);
  state.status = 'finished'; state.finishOrder = [state.players[0].id];
  state.players[0].pieces = [-1, -1, -1, -1];
  state.events = [{ id: 'forfeit', text: 'Won by forfeit', kind: 'win', actorId: state.players[0].id }];
  assert.deepEqual(collectNewMoments(state, new Set()), []);
});

test('round boundaries clear celebrations even with the same room code and retained events', () => {
  const state = room();
  state.status = 'finished'; state.winnerId = state.players[0].id;
  state.finishOrder = [state.players[0].id];
  state.events.push({ id: 'old-win', kind: 'win', actorId: state.players[0].id, text: 'Old round' });
  const history = createMomentHistory(state);
  const rematch = structuredClone(state);
  rematch.status = 'lobby'; rematch.winnerId = null; rematch.finishOrder = [];
  assert.equal(advanceMomentHistory(rematch, history).reset, true);
  rematch.status = 'playing';
  const skippedLobby = advanceMomentHistory(rematch, history);
  assert.equal(skippedLobby.reset, true);
  assert.deepEqual(skippedLobby.moments, []);
  const resetPractice = structuredClone(rematch);
  resetPractice.players[0].id = 'new-practice-player';
  assert.equal(advanceMomentHistory(resetPractice, skippedLobby.history).reset, true);
  const otherRoom = structuredClone(rematch); otherRoom.code = 'OTHER';
  assert.equal(advanceMomentHistory(otherRoom, skippedLobby.history).reset, true);
});

test('a quick subsequent Heaven cannot erase the first-place announcement, but real moments replace previews', () => {
  const state = room();
  const win = { ...previewMoment(state, 'win', 'first')!, preview: false };
  const heaven = { ...previewMoment(state, 'heaven', 'next')!, preview: false };
  assert.deepEqual(queueMoments([win], [heaven]), [win, heaven]);
  assert.deepEqual(queueMoments([previewMoment(state, 'win', 'preview')!], [heaven]), [heaven]);
});

test('explicit visual preview URLs isolate both effects and sample rankings; ordinary practice stays ordinary', () => {
  assert.deepEqual(practiceVisualPreview('?effect=win'), { effect: 'win', resultsCount: undefined, isolated: true });
  assert.deepEqual(practiceVisualPreview('?results=preview&players=10'), { effect: undefined, resultsCount: 10, isolated: true });
  assert.equal(practiceVisualPreview('?results=preview').resultsCount, 4);
  assert.equal(practiceVisualPreview('?continue=1').isolated, false);
  assert.equal(practiceVisualPreview('?effect=unknown&results=preview&players=11').isolated, false);
});
