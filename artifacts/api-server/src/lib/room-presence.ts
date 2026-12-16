/**
 * Lightweight in-memory live presence tracker for active online Ludi tables
 * (both seated players and verandah spectators).
 * Updated on room polls and committed actions; never stores cookies, account IDs, or PII.
 */
const ONLINE_WINDOW_MS = 20_000;
const STALE_PRUNE_MS = 60 * 60 * 1000;

const lastSeen = new Map<string, number>();
const spectators = new Map<string, Map<string, number>>();
let lastPrune = 0;

function keyFor(roomCode: string, playerId: string) {
  return `${roomCode.toUpperCase()}:${playerId}`;
}

function maybePrune(now: number) {
  if (now - lastPrune <= 5 * 60 * 1000) return;
  lastPrune = now;
  for (const [k, ts] of lastSeen) {
    if (now - ts > STALE_PRUNE_MS) lastSeen.delete(k);
  }
  for (const [code, viewers] of spectators) {
    for (const [viewerId, ts] of viewers) {
      if (now - ts > ONLINE_WINDOW_MS) viewers.delete(viewerId);
    }
    if (viewers.size === 0) spectators.delete(code);
  }
}

export function touchSeatPresence(roomCode: string, playerId: string, now = Date.now()) {
  lastSeen.set(keyFor(roomCode, playerId), now);
  maybePrune(now);
}

export function isSeatOnline(roomCode: string, playerId: string, now = Date.now()): boolean {
  const ts = lastSeen.get(keyFor(roomCode, playerId));
  return ts !== undefined && now - ts <= ONLINE_WINDOW_MS;
}

export function touchSpectatorPresence(roomCode: string, viewerKey: string, now = Date.now()) {
  if (!viewerKey) return;
  const code = roomCode.toUpperCase();
  let viewers = spectators.get(code);
  if (!viewers) {
    viewers = new Map();
    spectators.set(code, viewers);
  }
  viewers.set(viewerKey, now);
  maybePrune(now);
}

export function removeSpectatorPresence(roomCode: string, viewerKey: string) {
  if (!viewerKey) return;
  const code = roomCode.toUpperCase();
  const viewers = spectators.get(code);
  if (!viewers) return;
  viewers.delete(viewerKey);
  if (viewers.size === 0) spectators.delete(code);
}

export function countSpectators(roomCode: string, now = Date.now()): number {
  const code = roomCode.toUpperCase();
  const viewers = spectators.get(code);
  if (!viewers) return 0;
  let active = 0;
  for (const [viewerId, ts] of viewers) {
    if (now - ts <= ONLINE_WINDOW_MS) active += 1;
    else viewers.delete(viewerId);
  }
  if (viewers.size === 0) spectators.delete(code);
  return active;
}
