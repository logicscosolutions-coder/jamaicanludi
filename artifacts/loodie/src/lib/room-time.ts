import type { Room } from '@workspace/api-client-react';

export function remainingTurnMs(room: Room, serverNow: number): number | null {
  if (room.status !== 'playing' || room.turnSeconds !== 60) return null;
  if (room.paused) return Math.max(0, room.pausedRemainingMs ?? 0);
  return room.turnDeadline == null ? null : Math.max(0, room.turnDeadline - serverNow);
}

// A late poll or CPU response must not undo a newer Pause/Resume or player move.
export function newestRoom(previous: Room | undefined, incoming: Room): Room {
  if (!previous || previous.code !== incoming.code) return incoming;
  const before = previous.revision ?? 0;
  const after = incoming.revision ?? 0;
  if (before > after || (before === after && (previous.serverNow ?? 0) > (incoming.serverNow ?? 0))) return previous;
  return incoming;
}
