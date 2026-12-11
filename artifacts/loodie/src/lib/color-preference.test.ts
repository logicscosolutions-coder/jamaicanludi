import assert from 'node:assert/strict';
import test from 'node:test';
import { createGame, publicGame, join, COLORS } from '@workspace/ludi-engine';
import { COLOR_PREFERENCE_KEY, readColorPreference, writeColorPreference, colorPreferenceMessage, reportColorPreferenceChange, reportColorPreferenceEntry } from './color-preference.ts';
import type { Room } from '@workspace/api-client-react';

function store() {
  const data = new Map<string, string>([['loodie:name', 'Keep'], ['loodie:practice', 'practice'], ['loodie:rooms', 'rooms']]);
  return { data, getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { data.set(key, value); },
    removeItem: (key: string) => { data.delete(key); } };
}
test('saving, reload and clearing touch only the preference key', () => {
  const s = store(), original = new Map(s.data);
  assert.equal(readColorPreference(s).color, '');
  for (const color of COLORS) {
    writeColorPreference(color, s);
    assert.deepEqual(readColorPreference(s), { color, error: '' });
  }
  writeColorPreference('', s);
  assert.deepEqual(s.data, original);
});
test('malformed data and blocked storage are explicit and do not alter other saves', () => {
  const s = store();
  for (const value of ['red', '{}', '"#e2493d"', '#ffffff']) {
    s.setItem(COLOR_PREFERENCE_KEY, value);
    assert.ok(readColorPreference(s).error);
    assert.equal(readColorPreference(s).color, '');
    assert.equal(s.getItem(COLOR_PREFERENCE_KEY), value);
  }
  assert.throws(() => writeColorPreference('other', s), /recognised/);
  const blocked = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('quota'); }, removeItem: () => { throw new Error('blocked'); } };
  assert.ok(readColorPreference(blocked).error);
  assert.throws(() => writeColorPreference(COLORS[0], blocked), /quota/);
  assert.throws(() => writeColorPreference('', blocked), /blocked/);
  assert.equal(s.getItem('loodie:practice'), 'practice');
});
test('messages distinguish taken colours, available preferences and fixed games', () => {
  const g = createGame('PREF', 'Host', 4, 'host');
  const room = publicGame(g, 'host');
  assert.match(colorPreferenceMessage('', 4, room), /No colour preference/);
  assert.match(colorPreferenceMessage(COLORS[4], 4, room), /never changes an existing seat/);
  assert.match(colorPreferenceMessage(COLORS[0], 4, room), /matching your preference/);
  assert.match(colorPreferenceMessage(COLORS[1], 4, room), /never changes an existing seat/);
  assert.match(colorPreferenceMessage(COLORS[0], 4, publicGame(g, 'outsider')), /taken by Host/);
  room.status = 'playing';
  assert.match(colorPreferenceMessage(COLORS[1], 4, room), /fixed for this game.*current Red corner/);
  room.status = 'finished';
  assert.match(colorPreferenceMessage(COLORS[1], 4, room), /fixed for this game/);
  assert.match(colorPreferenceMessage(COLORS[4]), /still free/);
});

test('entry analytics use confirmed assignments and an explicit privacy allowlist', async () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const calls: { name: string; data?: Record<string, string | number | boolean> }[] = [];
  try {
    Object.defineProperty(globalThis, 'window', { configurable: true, value: {
      umami: { track: (name: string, data?: Record<string, string | number | boolean>) => { calls.push({ name, data }); } },
    } });
    const g = createGame('PRIVATE-CODE', 'Private host', 4, 'private-guest', 'Private corner', COLORS[0]);
    const host = publicGame(g, 'private-guest') as Room;
    reportColorPreferenceChange(COLORS[0]);
    reportColorPreferenceChange('');
    reportColorPreferenceChange('invalid');
    assert.deepEqual(calls.splice(0), [
      { name: 'ludi_color_preference_changed', data: { action: 'saved' } },
      { name: 'ludi_color_preference_changed', data: { action: 'cleared' } },
    ]);
    reportColorPreferenceEntry(COLORS[0], host, 'create');
    const expandedHost = publicGame(createGame('PREF-PURPLE', 'Purple host', 4, 'purple-guest', '', COLORS[4]), 'purple-guest') as Room;
    reportColorPreferenceEntry(COLORS[4], expandedHost, 'create');
    join(g, 'Private joiner', 'joiner', 'Private second corner', COLORS[0]);
    const joined = { ...publicGame(g, 'joiner'), preferenceSeatPreserved: false } as Room;
    reportColorPreferenceEntry(COLORS[0], joined, 'home_join');
    reportColorPreferenceEntry(COLORS[1], joined, 'invite_join');
    reportColorPreferenceEntry(COLORS[0], { ...joined, preferenceSeatPreserved: true }, 'home_join');
    reportColorPreferenceEntry(COLORS[1], { ...joined, preferenceSeatPreserved: true }, 'invite_join');
    assert.deepEqual(calls.splice(0), [
      { name: 'ludi_color_preference_entry', data: { entry_point: 'create', capacity: 4, outcome: 'preference_matched', preference_matched: true } },
      { name: 'ludi_color_preference_entry', data: { entry_point: 'create', capacity: 4, outcome: 'preference_matched', preference_matched: true } },
      { name: 'ludi_color_preference_entry', data: { entry_point: 'home_join', capacity: 4, outcome: 'colour_taken', preference_matched: false } },
      { name: 'ludi_color_preference_entry', data: { entry_point: 'invite_join', capacity: 4, outcome: 'preference_matched', preference_matched: true } },
      { name: 'ludi_color_preference_entry', data: { entry_point: 'home_join', capacity: 4, outcome: 'existing_seat_preserved', preference_matched: false } },
      { name: 'ludi_color_preference_entry', data: { entry_point: 'invite_join', capacity: 4, outcome: 'existing_seat_preserved', preference_matched: true } },
    ]);
    for (const preference of ['', undefined, 'Private free text']) reportColorPreferenceEntry(preference, joined, 'home_join');
    reportColorPreferenceEntry(COLORS[0], { ...joined, meId: null }, 'home_join');
    reportColorPreferenceEntry(COLORS[0], host, 'home_join'); // no receipt: old server / GET
    reportColorPreferenceEntry(COLORS[0], { ...joined, mode: 'quick' }, 'home_join');
    assert.deepEqual(calls, []);
    delete window.umami;
    reportColorPreferenceEntry(COLORS[0], host, 'create');
    reportColorPreferenceChange('');
    window.umami = { track: () => { throw Error('tracker failure'); } };
    reportColorPreferenceEntry(COLORS[0], host, 'create');
    reportColorPreferenceChange(COLORS[0]);
    window.umami.track = () => Promise.reject(Error('network failure'));
    reportColorPreferenceEntry(COLORS[0], host, 'create');
    reportColorPreferenceChange('');
    await new Promise(resolve => setImmediate(resolve));
  } finally {
    if (original) Object.defineProperty(globalThis, 'window', original);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});
