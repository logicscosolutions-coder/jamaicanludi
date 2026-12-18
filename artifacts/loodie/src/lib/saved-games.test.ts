import assert from 'node:assert/strict';
import test from 'node:test';
import { createGame, join, applyAction, publicGame } from '@workspace/ludi-engine';
import { PRACTICE_HUMAN, PRACTICE_KEY, ROOMS_KEY, savePractice, readPractice, decodePractice, discardPractice, discardPracticeSafely, practiceSession, PracticeConflict, rememberRoom, readRooms, forgetRoom } from './saved-games.ts';
import { guidePosition, guideAction } from './practice-guide.ts';
import { shareInvite } from './share-invite.ts';
import { legacyPlaying } from '../../../../lib/ludi-engine/tests/legacy-fixture.ts';

function store() {
  const data = new Map<string, string>();
  return { data, getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, v: string) => { data.set(key, v); }, removeItem: (key: string) => { data.delete(key); } };
}
function practice(count = 4) {
  const game = count > 4 ? legacyPlaying(count, i => i === 0 ? PRACTICE_HUMAN : `demo-bot-${i}`, 'PRACTICE') : createGame('PRACTICE', 'You', count, PRACTICE_HUMAN, 'Jamaica');
  if (count <= 4) for (let i = 1; i < count; i++) join(game, `Bot ${i}`, `demo-bot-${i}`, `Corner ${i}`);
  game.players.forEach((p, i) => { if (i) { p.isCpu = true; p.cpuDifficulty = 'hard'; } });
  if (count <= 4) applyAction(game, PRACTICE_HUMAN, { type: 'start' }, 1000);
  game.turnIndex = 0; game.players[0].pieces = [50, 10, -1, -1];
  game.dice = [3, 4]; game.remainingDice = [0, 1]; game.extraTurn = false;
  return game;
}

function sharedLocks() {
  let tail = Promise.resolve();
  return {
    request(_name: string, callback: () => unknown) {
      const result = tail.then(callback);
      tail = result.then(() => undefined, () => undefined);
      return result;
    },
  } as unknown as Pick<LockManager, 'request'>;
}

test('two tabs racing from an empty slot cannot silently replace one another', async () => {
  const s = store(), locks = sharedLocks();
  const a = practiceSession(null, s, locks), b = practiceSession(null, s, locks);
  const results = await Promise.allSettled([a.save(practice(2)), b.save(practice(3))]);
  assert.equal(results[0].status, 'fulfilled');
  assert.equal(results[1].status, 'rejected');
  if (results[1].status === 'rejected') assert.ok(results[1].reason instanceof PracticeConflict);
  assert.equal(decodePractice(s.getItem(PRACTICE_KEY)!).game.players.length, 2);
  assert.equal(a.changed(), false); assert.equal(b.changed(), true);
});

test('partial two-die conflicts preserve both branches until explicit reload or keep', async () => {
  const s = store(), locks = sharedLocks(), original = practice();
  savePractice(original, s, 1200);
  const initial = s.getItem(PRACTICE_KEY)!;
  const a = practiceSession(initial, s, locks), b = practiceSession(initial, s, locks);
  const local = applyAction(structuredClone(original), PRACTICE_HUMAN, { type: 'move', piece: 1, dice: [0] }, 1300);
  const other = applyAction(structuredClone(original), PRACTICE_HUMAN, { type: 'move', piece: 1, dice: [1] }, 1300);
  await a.save(other);
  const newer = s.getItem(PRACTICE_KEY)!;
  const held = structuredClone(local);
  await assert.rejects(b.save(local), PracticeConflict);
  assert.deepEqual(local, held);
  assert.equal(s.getItem(PRACTICE_KEY), newer);
  assert.deepEqual(decodePractice(newer).game.remainingDice, [0]);
  const kept = await b.save(local, true);
  assert.deepEqual(kept.remainingDice, [1]); assert.equal(kept.paused, true);
  assert.equal(a.changed(), true);
  await assert.rejects(a.save(other), PracticeConflict);
  const result = readPractice(s);
  if (result.kind !== 'saved') throw new Error('expected saved');
  a.adopt(result.raw);
  const resumed = applyAction(result.game, PRACTICE_HUMAN, { type: 'resume' }, Date.now());
  await a.save(resumed);
  assert.equal(a.changed(), false);
});

test('a stale CPU turn cannot overwrite a new game, even when its revision is lower', async () => {
  const s = store(), locks = sharedLocks(), old = practice();
  old.turnIndex = 1; old.players[1].pieces = [10, -1, -1, -1];
  old.remainingDice = [1]; old.cpuNextActionAt = Date.now() + 500;
  old.revision = 100;
  savePractice(old, s);
  const raw = s.getItem(PRACTICE_KEY)!;
  const stale = practiceSession(raw, s, locks), fresh = practiceSession(raw, s, locks);
  await fresh.save(practice(2));
  const replaced = s.getItem(PRACTICE_KEY)!;
  const cpu = applyAction(structuredClone(old), 'demo-bot-1', { type: 'move', piece: 0, dice: [1] });
  await assert.rejects(stale.save(cpu), PracticeConflict);
  assert.equal(s.getItem(PRACTICE_KEY), replaced);
  const kept = await stale.save(old, true);
  assert.equal(kept.turnIndex, 1); assert.equal(kept.paused, true);
  assert.deepEqual(kept.remainingDice, [1]);
  const frozen = applyAction(structuredClone(kept), PRACTICE_HUMAN, { type: 'game_tick' }, Date.now() + 100_000);
  assert.deepEqual(frozen.players, kept.players);
});

test('identical snapshots and timestamps still get distinct comparison tokens; legacy saves restore', async () => {
  const s = store(), locks = sharedLocks(), game = practice();
  savePractice(game, s, 1200);
  const raw = s.getItem(PRACTICE_KEY)!;
  const stale = practiceSession(raw, s, locks);
  savePractice(game, s, 1200);
  assert.notEqual(s.getItem(PRACTICE_KEY), raw);
  await assert.rejects(stale.save(game), PracticeConflict);
  const legacy = JSON.parse(raw); delete legacy.writeId;
  s.setItem(PRACTICE_KEY, JSON.stringify(legacy));
  assert.equal(readPractice(s).kind, 'saved');
});

test('discard, corrupt replacement, and storage clearing are detected without overwriting', async () => {
  for (const replacement of [null, '{broken']) {
    const s = store(), locks = sharedLocks(), game = practice();
    savePractice(game, s);
    const raw = s.getItem(PRACTICE_KEY)!;
    const tab = practiceSession(raw, s, locks);
    if (replacement === null) discardPractice(s);
    else s.setItem(PRACTICE_KEY, replacement);
    assert.equal(tab.changed(), true);
    await assert.rejects(tab.save(game), PracticeConflict);
    await assert.rejects(discardPracticeSafely(raw, s, locks), PracticeConflict);
    assert.equal(s.getItem(PRACTICE_KEY), replacement);
    await tab.save(game, true);
    await discardPracticeSafely(s.getItem(PRACTICE_KEY), s, locks);
    assert.equal(s.getItem(PRACTICE_KEY), null);
  }
});

test('keep-current rechecks changes made while waiting for the shared lock', async () => {
  const s = store(), locks = sharedLocks(), game = practice();
  savePractice(game, s);
  const tab = practiceSession(s.getItem(PRACTICE_KEY), s, locks);
  const competing = locks.request(PRACTICE_KEY, () => { savePractice(practice(2), s); });
  const keep = tab.save(game, true);
  await competing;
  await assert.rejects(keep, PracticeConflict);
  assert.equal(decodePractice(s.getItem(PRACTICE_KEY)!).game.players.length, 2);
});

test('failed writes retain the comparison token for a safe retry', async () => {
  const s = store(), locks = sharedLocks(), game = practice();
  let blocked = true;
  const storage = { ...s, setItem(key: string, value: string) {
    if (blocked) throw new Error('QuotaExceededError');
    s.setItem(key, value);
  } };
  const tab = practiceSession(null, storage, locks);
  await assert.rejects(tab.save(game), /Quota/);
  assert.equal(s.getItem(PRACTICE_KEY), null); assert.equal(tab.changed(), false);
  blocked = false;
  await tab.save(game);
  assert.equal(tab.changed(), false);
});

test('unavailable tab coordination and unreadable storage fail without replacing a save', async () => {
  const s = store(), game = practice();
  savePractice(game, s);
  const raw = s.getItem(PRACTICE_KEY)!;
  await assert.rejects(practiceSession(raw, s, null).save(game), /cannot safely coordinate/);
  assert.equal(s.getItem(PRACTICE_KEY), raw);
  const blocked = { ...s, getItem() { throw new Error('SecurityError'); } };
  const tab = practiceSession(raw, blocked, sharedLocks());
  assert.throws(() => tab.changed(), /SecurityError/);
  await assert.rejects(tab.save(game), /SecurityError/);
  assert.equal(s.getItem(PRACTICE_KEY), raw);
});
test('first and second placings restore paused, and complete standings retain the last remaining player', () => {
  const s = store();
  let game = practice();
  for (let seat = 0; seat < 3; seat++) {
    const H = game.trackLength + 5;
    game.turnIndex = seat; game.players[seat].homeUnlocked = true; game.players[seat].pieces = [H - 1, H, H, H];
    game.dice = [1, 6]; game.remainingDice = [0, 1]; game.extraTurn = true;
    game = applyAction(game, game.members[game.players[seat].id], { type: 'move', piece: 0, dice: [0] }, 2000 + seat * 1000);
    savePractice(game, s, 2100 + seat * 1000);
    const restored = decodePractice(s.getItem(PRACTICE_KEY)!).game;
    assert.deepEqual(restored.finishOrder, game.finishOrder);
    assert.equal(restored.winnerId, game.players[0].id);
    assert.deepEqual(restored.players, game.players);
    assert.equal(restored.status, seat < 2 ? 'playing' : 'finished');
    assert.equal(restored.paused, seat < 2);
    if (seat < 2) {
      assert.equal(restored.turnIndex, seat + 1);
      const resumed = applyAction(restored, PRACTICE_HUMAN, { type: 'resume' }, 100_000);
      assert.ok(!resumed.paused);
      assert.ok(!resumed.finishOrder!.includes(resumed.players[resumed.turnIndex].id));
    } else {
      assert.deepEqual(restored.finishOrder, restored.players.map(p => p.id));
      assert.notDeepEqual(restored.players[3].pieces, [H, H, H, H]);
    }
  }
});

test('first-place-only practice saves keep the winner first and rank remaining players by board progress', () => {
  const s = store();
  let game = practice(2);
  game.firstPlaceWins = true;
  const H = game.trackLength + 5;
  game.players[0].homeUnlocked = true;
  game.players[0].pieces = [H - 1, H, H, H];
  game.dice = [1, 6]; game.remainingDice = [0, 1]; game.extraTurn = true;
  game = applyAction(game, PRACTICE_HUMAN, { type: 'move', piece: 0, dice: [0] }, 2000);
  assert.equal(game.status, 'finished');
  assert.deepEqual(game.finishOrder, [game.players[0].id, game.players[1].id]);
  savePractice(game, s, 2100);
  const restored = decodePractice(s.getItem(PRACTICE_KEY)!).game;
  assert.equal(restored.firstPlaceWins, true);
  assert.equal(restored.homeEntranceBlock, true);
  assert.deepEqual(restored.finishOrder, [game.players[0].id, game.players[1].id]);
  const legacySingle = JSON.parse(s.getItem(PRACTICE_KEY)!);
  legacySingle.state.finishOrder = [game.players[0].id];
  assert.deepEqual(decodePractice(JSON.stringify(legacySingle)).game.finishOrder, [game.players[0].id]);
  legacySingle.state.firstPlaceWins = false;
  assert.throws(() => decodePractice(JSON.stringify(legacySingle)), /Inconsistent practice save/);
});

test('invalid placings never replace an existing save; older saves without placings remain readable', () => {
  const s = store(); savePractice(practice(), s, 1200);
  const raw = s.getItem(PRACTICE_KEY)!;
  const old = JSON.parse(raw); delete old.state.finishOrder;
  assert.equal(decodePractice(JSON.stringify(old)).game.status, 'playing');
  const legacyFinished = JSON.parse(JSON.stringify(old));
  legacyFinished.state.status = 'finished';
  legacyFinished.state.winnerId = legacyFinished.state.players[0].id;
  legacyFinished.state.players[0].pieces = [57, 57, 57, 57];
  assert.equal(decodePractice(JSON.stringify(legacyFinished)).game.status, 'finished');
  for (const order of [['unknown'], [old.state.players[1].id, old.state.players[1].id]]) {
    const invalid = practice(); invalid.finishOrder = order;
    assert.throws(() => savePractice(invalid, s, 1400));
    assert.equal(s.getItem(PRACTICE_KEY), raw);
  }
});
test('saved practice round-trips paused for supported 2–4 player tables', () => {
  for (const count of [2, 3, 4]) {
    const s = store();
    let g = practice(count);
    g = applyAction(g, PRACTICE_HUMAN, { type: 'move', piece: 1, dice: [0] }, 1100);
    const original = structuredClone(g);
    savePractice(g, s, 1200);
    assert.deepEqual(g, original, 'autosave must not pause or mutate the live game');
    const raw = s.getItem(PRACTICE_KEY)!;
    assert.ok(!raw.includes('"members"') && !raw.includes('demo-human') && !raw.includes('demo-bot-') && !raw.includes('"departed"'));
    const r = readPractice(s);
    assert.equal(r.kind, 'saved');
    if (r.kind !== 'saved') throw new Error('expected saved');
    assert.deepEqual(r.game.players, original.players);
    assert.deepEqual(r.game.remainingDice, [1]);
    assert.equal(r.game.turnIndex, 0);
    assert.equal(r.game.paused, true);
    assert.deepEqual(publicGame(r.game, PRACTICE_HUMAN, 1300).legalMoves, []);
    const resumed = applyAction(r.game, PRACTICE_HUMAN, { type: 'resume' }, 1400);
    assert.ok(publicGame(resumed, PRACTICE_HUMAN, 1400).legalMoves.some(m => m.piece === 1 && m.destination === 17));
  }
});

test('legacy local practice above four players stays stored but cannot be restored', () => {
  const s = store();
  savePractice(practice(4), s, 1200);
  const prior = JSON.parse(s.getItem(PRACTICE_KEY)!);
  prior.state.capacity = 5;
  const raw = JSON.stringify(prior);
  s.setItem(PRACTICE_KEY, raw);
  const result = readPractice(s);
  assert.equal(result.kind, 'invalid');
  assert.equal(s.getItem(PRACTICE_KEY), raw, 'unsupported saved data is not deleted');
});
test('CPU-turn and timed snapshots remain frozen until Resume, then preserve the pending die', () => {
  const s = store(), g = practice();
  g.turnIndex = 1; g.players[1].pieces = [10, -1, -1, -1];
  g.turnSeconds = 60; g.turnDeadline = 51_000;
  g.cpuNextActionAt = 2500; g.remainingDice = [1];
  savePractice(g, s, 2000);
  const r = decodePractice(s.getItem(PRACTICE_KEY)!).game;
  assert.equal(r.pausedRemainingMs, 49_000); assert.equal(r.cpuPausedRemainingMs, 500);
  const frozen = applyAction(structuredClone(r), PRACTICE_HUMAN, { type: 'game_tick' }, 500_000);
  assert.deepEqual(frozen.players, r.players); assert.deepEqual(frozen.remainingDice, [1]);
  const resumed = applyAction(r, PRACTICE_HUMAN, { type: 'resume' }, 600_000);
  assert.equal(resumed.turnDeadline, 649_000);
  assert.equal(resumed.cpuNextActionAt, 600_500);
  assert.deepEqual(resumed.remainingDice, [1]);
});
test('bad versions, impossible positions, duplicate dice and foreign credentials are rejected without deletion', () => {
  const s = store(); savePractice(practice(), s, 1200); const valid = s.getItem(PRACTICE_KEY)!;
  const mutations = [
    (v: any) => { v.version = 99; },
    (v: any) => { v.state.players[0].pieces[0] = 136; },
    (v: any) => { v.state.players[0].isCpu = true; },
    (v: any) => { v.state.remainingDice = [1, 1]; },
    (v: any) => { v.state.members = { attacker: 'secret' }; },
    (v: any) => { v.state.trackLength = 130; },
  ];
  for (const change of mutations) {
    const bad = JSON.parse(valid); change(bad);
    s.setItem(PRACTICE_KEY, JSON.stringify(bad));
    assert.equal(readPractice(s).kind, 'invalid');
    assert.equal(s.getItem(PRACTICE_KEY), JSON.stringify(bad));
  }
  s.setItem(PRACTICE_KEY, '{broken'); assert.equal(readPractice(s).kind, 'invalid');
  const online = createGame('ABC234', 'Host', 4, 'do-not-store-this');
  assert.throws(() => savePractice(online, s), /isolated/);
  assert.ok(!s.getItem(PRACTICE_KEY)!.includes('do-not-store-this'));
});
test('quota/read failures are explicit and owned-key removal leaves unrelated data alone', () => {
  const s = store(); savePractice(practice(), s, 1200); const prior = s.getItem(PRACTICE_KEY);
  const blocked = { ...s, setItem: () => { throw new Error('QuotaExceededError'); } };
  assert.throws(() => savePractice(practice(), blocked), /Quota/);
  assert.equal(s.getItem(PRACTICE_KEY), prior);
  assert.equal(readPractice({ ...s, getItem: () => { throw new Error('SecurityError'); } }).kind, 'error');
  s.setItem('unrelated', 'keep'); s.setItem(ROOMS_KEY, '{"version":1,"codes":["ABC234"]}');
  discardPractice(s);
  assert.equal(s.getItem('unrelated'), 'keep'); assert.ok(s.getItem(ROOMS_KEY));
});
test('guide positions and actions do not overwrite the ordinary save', () => {
  const s = store(), original = practice(); savePractice(original, s, 1200);
  const raw = s.getItem(PRACTICE_KEY);
  let tutorial = guidePosition(original, 'roll');
  tutorial = guideAction(tutorial, PRACTICE_HUMAN, 'roll', { type: 'roll' }).game;
  assert.deepEqual(tutorial.dice, [6, 3]); assert.equal(s.getItem(PRACTICE_KEY), raw);
});
test('room shortcuts contain codes only, deduplicate, forget selectively, and preserve malformed data', () => {
  const s = store();
  rememberRoom('ABC234', s); rememberRoom('XYZ789', s); rememberRoom('ABC234', s);
  assert.deepEqual(readRooms(s).codes, ['XYZ789', 'ABC234']);
  forgetRoom('ABC234', s); assert.deepEqual(readRooms(s).codes, ['XYZ789']);
  s.setItem(ROOMS_KEY, 'broken'); assert.ok(readRooms(s).error);
  assert.throws(() => rememberRoom('ABC234', s)); assert.equal(s.getItem(ROOMS_KEY), 'broken');
});
test('share distinguishes successful handoff, cancellation, lack of support and failure', async () => {
  assert.equal(await shareInvite('ABC234', 'https://example.com/room/ABC234'), 'unsupported');
  assert.equal(await shareInvite('ABC234', 'https://example.com/room/ABC234', async () => {}), 'shared');
  assert.equal(await shareInvite('ABC234', 'https://example.com/room/ABC234', async () => { throw Object.assign(new Error('cancel'), { name: 'AbortError' }); }), 'cancelled');
  assert.equal(await shareInvite('ABC234', 'https://example.com/room/ABC234', async () => { throw new Error('blocked'); }), 'failed');
});
