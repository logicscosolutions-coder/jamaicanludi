import assert from 'node:assert/strict';
import test from 'node:test';
import { applyAction, COLORS, colorIdentity, createGame, join } from '../src/index.ts';
import { CreateRoomBody, JoinRoomBody } from '../../api-zod/src/generated/api.ts';

test('optional preference is validated without requiring old clients to send it', () => {
  assert.ok(CreateRoomBody.safeParse({ name: 'Host', capacity: 4 }).success);
  assert.ok(JoinRoomBody.safeParse({ name: 'Friend' }).success);
  for (const preferredColor of COLORS) {
    assert.ok(CreateRoomBody.safeParse({ name: 'Host', capacity: 4, preferredColor }).success);
    assert.ok(JoinRoomBody.safeParse({ name: 'Friend', preferredColor }).success);
  }
  for (const preferredColor of ['red', '#ffffff', '', null, 1, { playerId: 'other' }]) {
    assert.equal(JoinRoomBody.safeParse({ name: 'Friend', preferredColor }).success, false);
  }
});

test('creation honours allowed preferences, with normal fallback on traditional tables', () => {
  for (let capacity = 2; capacity <= 10; capacity++) {
    for (const preferred of COLORS) {
      const g = createGame('PREF', 'Host', capacity, 'host', 'Jamaica', preferred);
      assert.equal(g.players[0].color, capacity > 4 || COLORS.slice(0, 4).some(c => c === preferred)
        ? preferred : COLORS[0]);
      assert.equal(g.players[0].cornerName, 'Jamaica');
      assert.equal(g.members[g.hostId], 'host');
      assert.ok(!('preferredColor' in g), 'the hint must not be stored with online identity or game state');
    }
  }
});

test('new joins claim only their own free colour without modifying other players or seats', () => {
  const g = createGame('PREF', 'Host', 6, 'host', '', COLORS[2]);
  const hostBefore = structuredClone(g.players[0]);
  join(g, 'Friend', 'friend', 'Brazil', COLORS[8]);
  assert.deepEqual(g.players[0], hostBefore);
  assert.equal(g.players[1].color, COLORS[8]);
  const friendBefore = structuredClone(g.players[1]);
  join(g, 'Third', 'third', '', COLORS[8]);
  assert.equal(g.players[2].color, COLORS[0], 'losing claim uses normal assignment');
  assert.deepEqual(g.players[1], friendBefore);
  assert.equal(new Set(g.players.map(p => colorIdentity(p.color))).size, 3);
});

test('CPU and legacy colour ownership count as taken; out-of-palette preferences fall back', () => {
  const g = createGame('PREF', 'Host', 4, 'host');
  g.players[0].color = '#3480ce';
  applyAction(g, 'host', { type: 'add_cpu' });
  assert.equal(g.players[1].color, COLORS[0]);
  const before = structuredClone(g.players);
  join(g, 'Friend', 'friend', '', COLORS[3]);
  assert.equal(g.players[2].color, COLORS[1]);
  join(g, 'Fourth', 'fourth', '', COLORS[8]);
  assert.equal(g.players[3].color, COLORS[2]);
  assert.deepEqual(g.players.slice(0, 2), before);
});

test('repeated joins never recolour existing seats, including running and finished games', () => {
  const g = createGame('PREF', 'Host', 4, 'host');
  join(g, 'Friend', 'friend');
  for (const status of ['lobby', 'playing', 'finished'] as const) {
    g.status = status;
    const before = structuredClone(g);
    join(g, 'Changed name', 'host', 'Changed corner', COLORS[3]);
    join(g, 'Changed name', 'friend', '', COLORS[2]);
    assert.deepEqual(g, before);
    if (status !== 'lobby') {
      assert.throws(() => join(g, 'Outsider', 'outsider', '', COLORS[2]), /already started/);
      assert.deepEqual(g, before);
    }
  }
});

test('full tables cannot be joined using a preference and rematches do not replay it', () => {
  const g = createGame('PREF', 'Host', 2, 'host', '', COLORS[2]);
  join(g, 'Friend', 'friend', '', COLORS[3]);
  assert.throws(() => join(g, 'Third', 'third', '', COLORS[1]), /full/);
  applyAction(g, 'host', { type: 'start' });
  g.status = 'finished';
  const before = structuredClone(g.players);
  applyAction(g, 'host', { type: 'rematch' });
  assert.deepEqual(g.players, before);
});
