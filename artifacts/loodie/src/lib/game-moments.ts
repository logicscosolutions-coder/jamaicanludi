import type { GameEvent, Room } from '@workspace/api-client-react';

export type MomentKind = NonNullable<GameEvent['kind']>;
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

export function isMomentKind(value: unknown): value is MomentKind {
  return value === 'kill' || value === 'block' || value === 'heaven' || value === 'win';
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
    : `${actor.name} brought all four pieces to Heaven and won!`;
  return { id, kind, actorId: actor.id, actorName: actor.name, targetName: target?.name, color: actor.color, text, preview: true };
}

export function queueMoments(previous: GameMoment[], incoming: GameMoment[]) {
  const latest = [...incoming].reverse();
  const major = latest.find(m => m.kind === 'win') ?? latest.find(m => m.kind === 'heaven');
  return major ? [major] : [...previous, ...incoming].slice(-4);
}
