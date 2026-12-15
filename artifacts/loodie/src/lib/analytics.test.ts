import assert from 'node:assert/strict';
import test from 'node:test';
import { applyAction, createGame, join, type CompletionEvent } from '@workspace/ludi-engine';
import { claimPracticeResult, reportCompletions, reportPracticeCommit, trackEvent } from './analytics.ts';

function transition() {
  const before = createGame('PRACTICE', 'Private name', 2, 'host', 'Private corner');
  join(before, 'Private CPU', 'cpu');
  before.players[1].isCpu = true;
  applyAction(before, 'host', { type: 'start' });
  before.turnIndex = 0;
  const h = before.trackLength + 5;
  before.players[0].homeUnlocked = true;
  before.players[0].pieces = [h - 1, h, h, h];
  before.dice = [1, 2]; before.remainingDice = [0];
  const after = applyAction(structuredClone(before), 'host', { type: 'move', piece: 0, dice: [0] });
  return { before, after };
}

test('local claims deduplicate concurrent tabs, reloads, and allow a new reset', async () => {
  const seen = new Set<string>();
  const claim = async (key: string) => {
    if (seen.has(key)) return false;
    seen.add(key); return true;
  };
  const events: CompletionEvent[] = [];
  const report = (batch: readonly CompletionEvent[]) => { events.push(...batch); };
  const { before, after } = transition();
  await Promise.all([
    reportPracticeCommit(before, after, claim, report),
    reportPracticeCommit(structuredClone(before), structuredClone(after), claim, report),
  ]);
  await reportPracticeCommit(before, after, claim, report);
  await reportPracticeCommit(after, after, claim, report); // restored finished save
  assert.equal(events.length, 2);
  const reset = transition();
  await reportPracticeCommit(reset.before, reset.after, claim, report);
  assert.equal(events.length, 4);
  assert.ok(events.every(e => e.mode === 'practice'));
});

test('missing/blocked claim storage and reporting failures do not affect the game', async () => {
  const { before, after } = transition();
  const saved = structuredClone(after);
  await reportPracticeCommit(before, after, async () => { throw Error('blocked'); });
  await reportPracticeCommit(before, after, async () => true, () => { throw Error('offline'); });
  assert.deepEqual(after, saved);
  assert.equal(await claimPracticeResult('unavailable'), false);
});

test('practice starts deduplicate replay/concurrent attempts; restore/resume are not starts; reset is new', async () => {
  const seen = new Set<string>();
  const events: CompletionEvent[] = [];
  const claim = async (key: string) => {
    if (seen.has(key)) return false;
    seen.add(key); return true;
  };
  const report = (batch: readonly CompletionEvent[]) => { events.push(...batch); };
  const start = () => {
    const before = createGame('PRACTICE', 'You', 2, 'human');
    join(before, 'Computer', 'cpu');
    before.players[1].isCpu = true;
    return { before, after: applyAction(structuredClone(before), 'human', { type: 'start' }) };
  };
  const { before, after } = start();
  await Promise.all(Array.from({ length: 4 }, () => reportPracticeCommit(before, after, claim, report)));
  await reportPracticeCommit(after, structuredClone(after), claim, report);
  const paused = applyAction(structuredClone(after), 'human', { type: 'pause' });
  const resumed = applyAction(structuredClone(paused), 'human', { type: 'resume' });
  await reportPracticeCommit(paused, resumed, claim, report);
  assert.equal(events.length, 1);
  assert.deepEqual(events[0], { name: 'ludi_game_started', player_count: 2, mode: 'practice', has_cpu: true, outcome: 'normal' });
  const reset = start();
  await reportPracticeCommit(reset.before, reset.after, claim, report);
  assert.equal(events.length, 2);
  await reportPracticeCommit(reset.before, reset.after, async () => false, report);
  assert.equal(events.length, 2);
});

test('tracker is optional, isolates sync/async failures and receives only approved dimensions', async () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'window');
  try {
    Object.defineProperty(globalThis, 'window', { configurable: true, value: {} });
    trackEvent('ludi_game_completed');
    const calls: unknown[] = [];
    window.umami = { track: (name, data) => { calls.push({ name, data }); } };
    reportCompletions([{
      name: 'ludi_game_completed', player_count: 4, mode: 'online', has_cpu: true, outcome: 'normal',
      ...{ roomCode: 'SECRET', nameOfPlayer: 'Private' },
    }]);
    assert.deepEqual(calls, [{ name: 'ludi_game_completed', data: {
      player_count: 4, mode: 'online', has_cpu: true, outcome: 'normal', table_type: 'private',
    } }]);
    reportCompletions([{ name: 'ludi_game_started', player_count: 4, mode: 'practice', has_cpu: true, outcome: 'normal' }]);
    reportCompletions([{ name: 'ludi_first_place', player_count: 4, mode: 'online', has_cpu: false, outcome: 'normal' }], 'quick');
    assert.equal((calls[1] as { data: { table_type: string } }).data.table_type, 'practice');
    assert.equal((calls[2] as { data: { table_type: string } }).data.table_type, 'quick');
    window.umami.track = () => { throw Error('tracker failed'); };
    trackEvent('ludi_game_completed');
    window.umami.track = () => Promise.reject(Error('network failed'));
    trackEvent('ludi_game_completed');
    await new Promise(resolve => setImmediate(resolve));
  } finally {
    if (original) Object.defineProperty(globalThis, 'window', original);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});
