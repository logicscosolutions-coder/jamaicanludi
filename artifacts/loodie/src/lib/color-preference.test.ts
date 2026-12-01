import assert from 'node:assert/strict';
import test from 'node:test';
import { createGame, publicGame, COLORS } from '@workspace/ludi-engine';
import { COLOR_PREFERENCE_KEY, readColorPreference, writeColorPreference, colorPreferenceMessage } from './color-preference.ts';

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
test('messages distinguish palette limits, taken colours, available preferences and fixed games', () => {
  const g = createGame('PREF', 'Host', 4, 'host');
  const room = publicGame(g, 'host');
  assert.match(colorPreferenceMessage('', 4, room), /No colour preference/);
  assert.match(colorPreferenceMessage(COLORS[4], 4, room), /only available at expanded tables/);
  assert.match(colorPreferenceMessage(COLORS[0], 4, room), /matching your preference/);
  assert.match(colorPreferenceMessage(COLORS[1], 4, room), /never changes an existing seat/);
  assert.match(colorPreferenceMessage(COLORS[0], 4, publicGame(g, 'outsider')), /taken by Host/);
  room.status = 'playing';
  assert.match(colorPreferenceMessage(COLORS[1], 4, room), /fixed for this game.*current Red corner/);
  room.status = 'finished';
  assert.match(colorPreferenceMessage(COLORS[1], 4, room), /fixed for this game/);
  assert.match(colorPreferenceMessage(COLORS[4]), /still free/);
});
