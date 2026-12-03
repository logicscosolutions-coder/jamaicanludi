import assert from 'node:assert/strict';
import test from 'node:test';
import { createGame, join, publicGame } from '@workspace/ludi-engine';
import { legacyPlaying } from '../../../../lib/ludi-engine/tests/legacy-fixture.ts';
import { canShareResult, previewResults, resultModel, shareResultRows } from '../components/room/result-model.ts';
import { downloadResultFile, resultCardFile, shareResultFile, wrapCardText } from '../components/room/result-card.ts';

function finished(count = 4) {
  const game = count > 6 ? legacyPlaying(count) : createGame('ONLINE', 'Host', count, 'host');
  if (count <= 6) for (let i = 1; i < count; i++) join(game, `Friend ${i}`, `guest-${i}`);
  game.status = 'finished';
  game.players.forEach((p, i) => {
    p.name = i === 0 ? 'A very long name '.repeat(10) : `Friend ${i}`;
    p.pieces = Array(4).fill(game.trackLength + 5);
  });
  game.finishOrder = game.players.map(p => p.id).reverse();
  game.winnerId = game.finishOrder[0];
  const room = publicGame(game, count > 6 ? 'seat-0' : 'host');
  room.meId = game.players[0].id;
  return room;
}

test('exports 2–10 authoritative rows with chosen colours, explicit names only, and no private fields', () => {
  for (let count = 2; count <= 10; count++) {
    const room = finished(count);
    const before = structuredClone(room);
    const model = resultModel(room);
    const anonymous = shareResultRows(room, new Set());
    assert.equal(anonymous.length, count);
    assert.deepEqual(anonymous.map(r => r.place), Array.from({ length: count }, (_, i) => i + 1));
    assert.deepEqual(anonymous.map(r => r.name), Array.from({ length: count }, (_, i) => `Player ${i + 1}`));
    assert.deepEqual(anonymous.map(r => r.fill), model.ranked.map(r => r.fill));
    for (const row of anonymous) assert.deepEqual(Object.keys(row).sort(), ['colorLabel', 'fill', 'name', 'outcome', 'place']);
    assert.equal(JSON.stringify(anonymous).includes(room.code), false);
    for (const p of room.players) assert.equal(JSON.stringify(anonymous).includes(p.id), false);
    const named = shareResultRows(room, new Set([room.players[0].id]));
    assert.equal(named.at(-1)!.name, room.players[0].name);
    assert.equal(named.filter(r => !r.name.startsWith('Player ')).length, 1);
    assert.deepEqual(room, before, 'export must never mutate game or completion records');
  }
});

test('eligibility excludes live games, observers, CPUs, practice, samples and ambiguous old ordering', () => {
  const room = finished();
  assert.equal(canShareResult(room), true);
  assert.equal(canShareResult({ ...room, mode: 'quick' }), true);
  for (const status of ['lobby', 'playing'] as const) assert.equal(canShareResult({ ...room, status }), false);
  assert.equal(canShareResult({ ...room, meId: null }), false);
  assert.equal(canShareResult({ ...room, meId: 'observer' }), false);
  assert.equal(canShareResult({ ...room, code: 'PRACTICE' }), false);
  assert.equal(canShareResult(previewResults(room, 4)), false);
  assert.equal(canShareResult({ ...room, finishOrder: undefined }), false);
  assert.equal(canShareResult({ ...room, finishOrder: [room.meId!, room.meId!] }), false);
  const cpu = structuredClone(room);
  cpu.players.find(p => p.id === cpu.meId)!.isCpu = true;
  assert.equal(canShareResult(cpu), false);
  assert.throws(() => shareResultRows({ ...room, code: 'PRACTICE' }, new Set()));
});

test('outcomes distinguish home, last remaining, forfeit, unplaced and no-podium closures', () => {
  const room = finished();
  const ids = room.players.map(p => p.id);
  room.finishOrder = [ids[2], ids[0]];
  room.players[0].pieces = [-1, -1, -1, -1];
  room.forfeitedIds = [ids[1]];
  const rows = shareResultRows(room, new Set());
  assert.deepEqual(rows.map(r => r.outcome), ['All four home', 'Last remaining', 'Unplaced', 'Forfeited']);
  room.finishOrder = [ids[0]];
  assert.equal(shareResultRows(room, new Set())[0].outcome, 'Won by forfeit');
  room.finishOrder = [];
  room.winnerId = null;
  assert.ok(shareResultRows(room, new Set()).every(r => r.place === null));
  room.finishOrder = ['departed-id', ids[0]];
  const departed = shareResultRows(room, new Set())[0];
  assert.equal(departed.colorLabel, 'Colour unavailable', 'never invent a departed player’s chosen colour');
});

test('long unbroken and international names wrap without losing characters', () => {
  for (const name of ['A'.repeat(150), 'A very long name '.repeat(20), '棋手🎲'.repeat(35), '<script>&"']) {
    const lines = wrapCardText(name, 20, text => Array.from(text).length);
    assert.equal(lines.join(''), name);
    assert.ok(lines.every(line => Array.from(line).length <= 20));
  }
});

test('Web Share sends only the prepared file; cancellation never downloads or retries', async t => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'navigator', original);
    else Reflect.deleteProperty(globalThis, 'navigator');
  });
  let calls = 0;
  const file = new File(['png'], 'jamaican-ludi-result.png', { type: 'image/png' });
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {
    canShare(data: ShareData) { assert.deepEqual(Object.keys(data).sort(), ['files', 'title']); return true; },
    async share(data: ShareData) {
      calls++;
      assert.equal(data.files![0], file);
      throw new DOMException('User cancelled', 'AbortError');
    },
  } });
  assert.equal(await shareResultFile(file), 'cancelled');
  assert.equal(calls, 1);
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {} });
  assert.equal(await shareResultFile(file), 'unavailable');
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {
    canShare: () => false, share: () => { throw new Error('Must not run'); },
  } });
  assert.equal(await shareResultFile(file), 'unavailable');
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {
    canShare: () => true, share: async () => { calls++; },
  } });
  assert.equal(await shareResultFile(file), 'shared');
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {
    canShare: () => true, share: async () => { throw new Error('Permission denied'); },
  } });
  await assert.rejects(shareResultFile(file), /Permission denied/);
});

test('PNG drawing contains the reviewed names, colours and outcomes for 2–10 players', async t => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'document');
  t.after(() => original ? Object.defineProperty(globalThis, 'document', original) : Reflect.deleteProperty(globalThis, 'document'));
  const drawn: string[] = [];
  const ctx = {
    fillRect() {}, beginPath() {}, arc() {}, fill() {}, stroke() {},
    measureText(text: string) { return { width: Array.from(text).length * 16 }; },
    fillText(text: string) { drawn.push(text); },
  };
  Object.defineProperty(globalThis, 'document', { configurable: true, value: {
    createElement(tag: string) {
      assert.equal(tag, 'canvas');
      return { getContext: () => ctx, width: 0, height: 0,
        toBlob(callback: (blob: Blob) => void, type: string) { callback(new Blob(['raster'], { type })); } };
    },
  } });
  for (let count = 2; count <= 10; count++) {
    drawn.length = 0;
    const room = finished(count);
    const rows = shareResultRows(room, new Set([room.players[0].id]));
    const file = await resultCardFile(rows);
    assert.equal(file.type, 'image/png');
    assert.equal(file.name, 'jamaican-ludi-result.png');
    for (const row of rows) assert.ok(drawn.includes(`${row.colorLabel} · ${row.outcome}`));
    assert.ok(drawn.join('').includes(room.players[0].name));
    assert.equal(drawn.join('').includes(room.code), false);
  }
});

test('explicit download uses a generic filename and releases its object URL', t => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'document');
  t.after(() => original ? Object.defineProperty(globalThis, 'document', original) : Reflect.deleteProperty(globalThis, 'document'));
  let clicked = 0, removed = 0;
  const anchor = { href: '', download: '', click() { clicked++; }, remove() { removed++; } };
  Object.defineProperty(globalThis, 'document', { configurable: true, value: {
    createElement: () => anchor, body: { appendChild(value: unknown) { assert.equal(value, anchor); } },
  } });
  t.mock.method(URL, 'createObjectURL', () => 'blob:result-test');
  const revoked: string[] = [];
  t.mock.method(URL, 'revokeObjectURL', (url: string) => { revoked.push(url); });
  t.mock.method(globalThis, 'setTimeout', (callback: () => void) => { callback(); return 0 as never; });
  downloadResultFile(new File(['png'], 'jamaican-ludi-result.png', { type: 'image/png' }));
  assert.equal(anchor.download, 'jamaican-ludi-result.png');
  assert.equal(clicked, 1);
  assert.equal(removed, 1);
  assert.deepEqual(revoked, ['blob:result-test']);
});
