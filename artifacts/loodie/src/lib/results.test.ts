import assert from 'node:assert/strict';
import test from 'node:test';
import { applyAction, createGame, join, publicGame } from '@workspace/ludi-engine';
import { previewResults, resultModel } from '../components/room/result-model.ts';
import { colorOf } from './game.ts';
import { legacyPlaying } from '../../../../lib/ludi-engine/tests/legacy-fixture.ts';

function room(count = 4) {
  const game = createGame('RESULT', 'You', count, 'host');
  for (let i = 1; i < count; i++) join(game, `Long Player Name ${i}`, `guest-${i}`);
  applyAction(game, 'host', { type: 'start' });
  return publicGame(game, 'host');
}

test('legacy ten-player results retain every earned rank and colour without truncation', () => {
  const game = legacyPlaying(10);
  const H = game.trackLength + 5;
  game.players.forEach(p => { p.pieces = [H, H, H, H]; });
  game.finishOrder = [...game.players].reverse().map(p => p.id);
  game.winnerId = game.finishOrder[0]; game.status = 'finished';
  const state = publicGame(game, 'seat-0');
  const before = structuredClone(state);
  const model = resultModel(state);
  assert.equal(model.ranked.length, 10);
  assert.deepEqual(model.ranked.map(row => row.place), [1,2,3,4,5,6,7,8,9,10]);
  assert.deepEqual(model.ranked.map(row => row.id), game.finishOrder);
  for (const row of model.ranked) assert.equal(row.fill, colorOf(game.players.find(p => p.id === row.id)!.color).fill);
  assert.deepEqual(state, before);
});

test('sample rankings cover 2–4 players without changing live room, save state or completion receipts', () => {
  for (let count = 2; count <= 4; count++) {
    const actual = room();
    actual.completionEvents = [{ name: 'ludi_first_place', player_count: 4, mode: 'practice', has_cpu: true, outcome: 'normal' }];
    const before = structuredClone(actual);
    const sample = previewResults(actual, count);
    const model = resultModel(sample);
    assert.deepEqual(actual, before);
    assert.equal(sample.code, 'PREVIEW');
    assert.equal(model.rows.length, count);
    assert.equal(model.ranked.length, count);
    assert.deepEqual(model.ranked.map(r => r.id), sample.finishOrder);
    assert.equal(model.first!.kind, 'home');
    assert.equal(model.ranked.at(-1)!.kind, 'last');
    assert.ok(model.first!.isMe);
    assert.deepEqual(sample.completionEvents, []);
    assert.deepEqual(sample.events, []);
    assert.deepEqual(sample.legalMoves, []);
    assert.equal(new Set(model.rows.map(r => r.id)).size, count);
    model.rows.forEach(r => {
      assert.equal(r.fill, colorOf(sample.players.find(p => p.id === r.id)!.color).fill);
    });
  }
  assert.throws(() => previewResults(room(), 11));
  for (const count of [5, 6, 7, 8, 9, 10]) assert.throws(() => previewResults(room(), count), /2–4/);
});

test('order never comes from seats or partial progress; duplicate names retain their own ranks and colours', () => {
  const state = previewResults(room(), 4);
  state.players.forEach(p => { p.name = 'Same name'; });
  const first = state.players.find(p => p.id === state.finishOrder![0])!;
  const model = resultModel(state);
  assert.deepEqual(model.rows.map(r => r.id), state.finishOrder);
  assert.notDeepEqual(model.rows.map(r => r.id), state.players.map(p => p.id));
  assert.equal(model.first!.id, first.id);
  assert.equal(model.rows.filter(r => r.isMe).length, 1);
});

test('earned first place survives departure and old structured win evidence; others remain forfeited or unplaced', () => {
  const state = previewResults(room(), 4);
  const first = state.players.find(p => p.id === state.finishOrder![0])!;
  state.events = [{ id: 'earned', text: 'Won', kind: 'win', actorId: first.id }];
  first.pieces = [-1, -1, -1, -1]; // older snapshots cleared a departed finisher's pieces
  state.finishOrder = [first.id];
  state.forfeitedIds = [state.players[2].id];
  const model = resultModel(state);
  assert.equal(model.first!.name, first.name);
  assert.equal(model.first!.kind, 'home');
  assert.equal(model.rows.find(r => r.id === state.players[2].id)!.kind, 'forfeited');
  assert.equal(model.rows.find(r => r.id === state.players[1].id)!.kind, 'unplaced');
  assert.equal(model.rows.find(r => r.id === state.players[1].id)!.place, null);
});

test('forfeit wins, last remaining, no-winner closures and legacy results are not fabricated podium finishes', () => {
  const state = room();
  state.status = 'finished'; state.finishOrder = [state.players[1].id]; state.winnerId = state.players[1].id;
  assert.equal(resultModel(state).first!.kind, 'forfeit-win');
  delete state.finishOrder;
  assert.equal(resultModel(state).first!.id, state.winnerId);
  state.finishOrder = []; state.winnerId = null;
  assert.equal(resultModel(state).ranked.length, 0);
  assert.ok(resultModel(state).rows.every(r => r.place === null));
});
