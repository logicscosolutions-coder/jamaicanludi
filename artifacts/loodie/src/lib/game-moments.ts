import type { GameEvent, Room } from '@workspace/api-client-react';
import { MAX_PLAYERS } from '@workspace/ludi-engine';

export type MomentKind = 'kill' | 'block' | 'heaven' | 'win';
export interface GameMoment {
  id: string;
  kind: MomentKind;
  actorId: string;
  actorName: string;
  targetName?: string;
  color: string;
  text: string;
  preview: boolean;
  piece?: number;
}

export interface MomentHistory {
  code: string;
  roster: string;
  status: Room['status'];
  winnerId: string | null;
  seen: Set<string>;
}

export function createMomentHistory(room: Room): MomentHistory {
  return {
    code: room.code, roster: room.players.map(p => p.id).join('\0'),
    status: room.status, winnerId: room.winnerId,
    seen: new Set(room.events.map(e => e.id)),
  };
}

/** Seed on entry/new rounds, never replay an older table's events. */
export function advanceMomentHistory(room: Room, history: MomentHistory) {
  const reset = room.code !== history.code ||
    room.players.map(p => p.id).join('\0') !== history.roster ||
    room.status === 'lobby' ||
    (!!history.winnerId && !room.winnerId) ||
    (history.status === 'finished' && room.status === 'playing');
  if (reset) return { history: createMomentHistory(room), reset, moments: [] as GameMoment[] };
  const moments = collectNewMoments(room, history.seen);
  return { history: { ...history, status: room.status, winnerId: room.winnerId }, reset, moments };
}

export function isMomentKind(value: unknown): value is MomentKind {
  return value === 'kill' || value === 'block' || value === 'heaven' || value === 'win';
}

export function practiceVisualPreview(search: string) {
  const params = new URLSearchParams(search);
  const value = params.get('effect');
  const effect = isMomentKind(value) ? value : undefined;
  const count = Number(params.get('players') ?? 4);
  const resultsCount = params.get('results') === 'preview' && Number.isInteger(count) && count >= 2 && count <= 10 ? Math.min(count, MAX_PLAYERS) : undefined;
  // Even malformed/obsolete preview URLs must never load or replace a real save.
  return { effect, resultsCount, isolated: !!effect || params.get('results') === 'preview' };
}

// Seed with the current snapshot on mount. Old game events must never replay
// celebrations when someone joins, refreshes, renames a corner, or polls again.
export function collectNewMoments(room: Room, seen: Set<string>): GameMoment[] {
  const incoming = room.events.filter(e => !seen.has(e.id));
  for (const e of room.events) seen.add(e.id);
  if (seen.size > 800) {
    const recent = [...seen].slice(-400);
    seen.clear();
    recent.forEach(id => seen.add(id));
  }
  const moments = incoming.flatMap(e => {
    const actor = room.players.find(p => p.id === e.actorId);
    if (!isMomentKind(e.kind) || !actor) return [];
    // Only the normal, earned first place gets the winner treatment. A later
    // Heaven, stale round event or last-survivor award is not a first-place win.
    if (e.kind === 'win' && (
      room.status === 'lobby' || room.winnerId !== actor.id ||
      (room.finishOrder?.[0] ?? actor.id) !== actor.id ||
      !actor.pieces.every(p => p === room.trackLength + 5)
    )) return [];
    return [{
      id: e.id, kind: e.kind, actorId: actor.id, actorName: actor.name,
      targetName: room.players.find(p => p.id === e.targetId)?.name,
      color: actor.color, text: e.text, piece: e.piece, preview: false,
    }];
  });
  const winners = new Set(moments.filter(m => m.kind === 'win').map(m => m.actorId));
  // The fourth piece gets one big win celebration, not Heaven followed by win.
  return moments.filter(m => m.kind !== 'heaven' || !winners.has(m.actorId));
}

export function previewMoment(room: Room, kind: MomentKind, id: string): GameMoment | null {
  const actor = room.players.find(p => p.id === room.meId) ?? room.players[0];
  if (!actor) return null;
  const target = room.players.find(p => p.id !== actor.id);
  const text = kind === 'kill' ? `${actor.name} killed a piece from ${target?.name ?? 'an opponent'}. Back to base!`
    : kind === 'block' ? `${actor.name} formed a block. No passing!`
    : kind === 'heaven' ? `${actor.name} reached Heaven at the Jamaican flag!`
    : `${actor.name} takes 1st place! All four pieces are home in Heaven.`;
  return { id, kind, actorId: actor.id, actorName: actor.name, targetName: target?.name, color: actor.color, text, preview: true };
}

export function queueMoments(previous: GameMoment[], incoming: GameMoment[]) {
  const latest = [...incoming].reverse();
  const win = latest.find(m => m.kind === 'win');
  const heldWin = previous.find(m => m.kind === 'win' && !m.preview);
  if (heldWin && !win) {
    const following = latest.find(m => m.kind === 'heaven');
    return [heldWin, ...(following ? [following] : incoming)].slice(0, 4);
  }
  const major = win ?? latest.find(m => m.kind === 'heaven');
  return major ? [major] : [...previous, ...incoming].slice(-4);
}
