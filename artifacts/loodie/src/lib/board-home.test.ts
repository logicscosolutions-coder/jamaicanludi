import assert from 'node:assert/strict';
import test from 'node:test';
import { getLayout, piecePoint, seatStart } from './board.ts';
import { homeEntryHelp } from './home-entry-help.ts';
import { applyAction, createGame, join, publicGame } from '@workspace/ludi-engine';

test('every entrance lines up directly with its home lane, for all supported player counts', () => {
  for (let count = 2; count <= 10; count++) {
    const layout = getLayout(count);
    for (let seat = 0; seat < count; seat++) {
      const gate = piecePoint(layout, seat, count, 0, layout.trackLength - 1);
      const first = piecePoint(layout, seat, count, 0, layout.trackLength);
      const second = piecePoint(layout, seat, count, 0, layout.trackLength + 1);
      const a = { x: first.x - gate.x, y: first.y - gate.y };
      const b = { x: second.x - first.x, y: second.y - first.y };
      assert.ok(Math.abs(a.x - b.x) < 1e-7 && Math.abs(a.y - b.y) < 1e-7, `${count} players, seat ${seat}: entrance must not jump sideways`);
    }
  }
});

test('classic white entrances are the ends of a full circuit, not the square beside them', () => {
  const layout = getLayout(4);
  const expected = [{ x: 20, y: 300 }, { x: 300, y: 20 }, { x: 580, y: 300 }, { x: 300, y: 580 }];
  expected.forEach((point, seat) => assert.deepEqual(piecePoint(layout, seat, 4, 0, 51), point));
  assert.equal(new Set(layout.track.map(p => `${p.x},${p.y}`)).size, 52);
});

test('pieces sharing an engine global square still share a rendered square', () => {
  for (const count of [2, 3, 4, 6, 10]) {
    const layout = getLayout(count);
    for (let global = 0; global < layout.trackLength; global++) {
      const points = Array.from({ length: count }, (_, seat) =>
        piecePoint(layout, seat, count, 0, (global - seatStart(seat, count) + layout.trackLength) % layout.trackLength));
      points.forEach(p => assert.deepEqual(p, points[0]));
    }
  }
});

test('forming the entrance block then entering home works with the real engine', () => {
  for (const count of [2, 3, 4, 6, 10]) {
    let game = createGame('GATE', 'You', count, 'host');
    for (let i = 1; i < count; i++) join(game, `Friend ${i}`, `friend-${i}`);
    applyAction(game, 'host', { type: 'start' });
    game.turnIndex = 0;
    const L = game.trackLength;
    game.players[0].pieces = [L - 1, L - 2, -1, -1];
    game.dice = [1, 1]; game.remainingDice = [0, 1]; game.extraTurn = false;
    game = applyAction(game, 'host', { type: 'move', piece: 1, dice: [0] });
    assert.equal(game.players[0].homeUnlocked, true);
    game = applyAction(game, 'host', { type: 'move', piece: 0, dice: [1] });
    assert.equal(game.players[0].pieces[0], L);
    assert.deepEqual(piecePoint(getLayout(count), 0, count, 0, game.players[0].pieces[0]), getLayout(count).lanes[0][0]);
  }
});

function state() {
  const game = createGame('GATE', 'You', 4, 'host');
  join(game, 'Friend', 'friend');
  return publicGame(game, 'host');
}

test('locked and other-corner entrance hints explain why a piece cannot turn toward the flag', () => {
  const room = state();
  room.players[0].pieces = [51, 40, -1, -1];
  assert.match(homeEntryHelp(room, null)!, /1\/2 there/);
  assert.match(homeEntryHelp(room, null)!, /stack two/);
  room.players[0].pieces = [12, 8, -1, -1];
  assert.match(homeEntryHelp(room, null)!, /Only your outlined white entrance/);
  room.players[0].pieces = [2, 8, -1, -1];
  assert.equal(homeEntryHelp(room, null), null);
});

test('unlocked home-lane hints state the exact distance and allow using both dice', () => {
  const room = state();
  room.players[0].homeUnlocked = true;
  room.players[0].pieces = [54, 51, -1, -1];
  assert.match(homeEntryHelp(room, 0)!, /exactly 3/);
  assert.match(homeEntryHelp(room, 0)!, /one die or both/);
  assert.match(homeEntryHelp(room, null)!, /Heaven is unlocked/);
  room.meId = null;
  assert.equal(homeEntryHelp(room, null), null);
});
