import assert from 'node:assert/strict';
import test from 'node:test';
import { newestRoom, remainingTurnMs } from './room-time.ts';
import { applyAction, createGame, join, publicGame } from '@workspace/ludi-engine';

function state() {
  const game = createGame('TIME', 'Host', 2, 'host');
  join(game, 'Friend', 'friend');
  applyAction(game, 'host', { type: 'timer', turnSeconds: 60 }, 0);
  applyAction(game, 'host', { type: 'start' }, 1000);
  return publicGame(game, 'host', 1000);
}

test('countdown uses server time, freezes when paused, and cannot go below zero', () => {
  const room = state();
  assert.equal(remainingTurnMs(room, 1000), 60000);
  assert.equal(remainingTurnMs(room, 21000), 40000);
  assert.equal(remainingTurnMs(room, 9999999), 0);
  room.paused = true; room.pausedRemainingMs = 37500; room.turnDeadline = null;
  assert.equal(remainingTurnMs(room, 999999999), 37500);
  room.turnSeconds = 0;
  assert.equal(remainingTurnMs(room, 1000), null);
});

test('late poll and CPU responses cannot undo a newer pause or move', () => {
  const paused = { ...state(), revision: 5, paused: true, serverNow: 10000 };
  const old = { ...paused, revision: 4, paused: false, serverNow: 11000 };
  assert.equal(newestRoom(paused, old), paused);
  const newMove = { ...paused, revision: 6, paused: false, serverNow: 12000 };
  assert.equal(newestRoom(paused, newMove), newMove);
  const oldSample = { ...newMove, serverNow: 11000 };
  assert.equal(newestRoom(newMove, oldSample), newMove);
  assert.equal(newestRoom(undefined, newMove), newMove);
});
