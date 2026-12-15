/**
 * Lightweight in-memory live presence tracker for active online Ludi tables.
 * Updated on room polls and committed actions; never stores cookies, account IDs, or PII.
 */
const ONLINE_WINDOW_MS = 20_000;
const STALE_PRUNE_MS = 60 * 60 * 1000;

const lastSeen = new Map<string, number>();
let lastPrune = 0;

function keyFor(roomCode: string, playerId: string) {
  return `${roomCode.toUpperCase()}:${playerId}`;
}

export function touchSeatPresence(roomCode: string, playerId: string, now = Date.now()) {
  lastSeen.set(keyFor(roomCode, playerId), now);
  if (now - lastPrune > 5 * 60 * 1000) {
    lastPrune = now;
    for (const [k, ts] of lastSeen) {
      if (now - ts > STALE_PRUNE_MS) lastSeen.delete(k);
    }
  }
}

export function isSeatOnline(roomCode: string, playerId: string, now = Date.now()): boolean {
  const ts = lastSeen.get(keyFor(roomCode, playerId));
  return ts !== undefined && now - ts <= ONLINE_WINDOW_MS;
}
