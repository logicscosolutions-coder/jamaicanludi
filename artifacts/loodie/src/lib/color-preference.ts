import { COLORS, colorIdentity, cornerColors } from '@workspace/ludi-engine';
import type { Room } from '@workspace/api-client-react';
import { colorOf } from './game.ts';

// Deliberately separate from guest identity, room shortcuts and practice saves.
export const COLOR_PREFERENCE_KEY = 'loodie:preferred-corner-color:v1';
type PreferenceStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export function readColorPreference(storage?: PreferenceStorage): { color: string; error: string } {
  try {
    const value = (storage ?? window.localStorage).getItem(COLOR_PREFERENCE_KEY);
    if (value === null) return { color: '', error: '' };
    if (!COLORS.some(c => c === value)) return { color: '', error: 'The saved colour was not recognised. Choose a colour again or select No preference to clear it.' };
    return { color: value, error: '' };
  } catch {
    return { color: '', error: 'This browser cannot read your colour preference. You can still enter a table.' };
  }
}

export function writeColorPreference(color: string, storage?: PreferenceStorage) {
  if (color && !COLORS.some(c => c === color)) throw new Error('Choose a recognised corner colour.');
  const target = storage ?? window.localStorage;
  if (color) target.setItem(COLOR_PREFERENCE_KEY, color);
  else target.removeItem(COLOR_PREFERENCE_KEY);
}

export function colorPreferenceMessage(preferred: string, capacity?: number, room?: Room): string {
  if (!preferred) return 'No colour preference. New tables use the usual available colour.';
  const label = colorOf(preferred).label;
  const me = room?.players.find(p => p.id === room.meId);
  const current = me ? ` Your current ${colorOf(me.color).label} corner stays yours.` : '';
  if (room && room.status !== 'lobby' && me) {
    return `Colours are fixed for this game.${current} Preferred ${label} is only requested for new tables.`;
  }
  if (capacity !== undefined && !cornerColors(capacity).some(c => c === preferred)) {
    return `${label} is only available at expanded tables with 5–10 seats. This table uses Red, Green, Gold and Black.${current || ' You will receive an available table colour.'}`;
  }
  if (me && colorIdentity(me.color) === preferred) return `Your corner is ${label}, matching your preference.`;
  const owner = room?.players.find(p => p.id !== me?.id && colorIdentity(p.color) === preferred);
  if (owner) return `Preferred ${label} is taken by ${owner.name}.${current || ' You will receive another available colour.'} Nobody else’s corner will change.`;
  if (me) return `Preferred ${label} is available, but saving a preference never changes an existing seat.${current} Use the table’s colour buttons to change it before starting.`;
  return `We’ll request ${label} when you enter a new table, if its palette allows it and it is still free. Otherwise you keep the assigned colour.`;
}
