import type { Room } from '@workspace/api-client-react';
import { colorOf, piecesHome } from '../../lib/game.ts';
import { COLORS, MAX_PLAYERS, playerProgress } from '@workspace/ludi-engine';

export type FinishKind = 'home' | 'forfeit-win' | 'last' | 'progress' | 'placed' | 'forfeited' | 'unplaced';
export interface ResultRow {
  id: string; name: string; fill: string; ink: string; colorLabel: string;
  place: number | null; kind: FinishKind; isMe: boolean; departed: boolean;
  progressPct?: number; homeCount?: number;
}

export const FINISH_LABEL: Record<FinishKind, string> = {
  home: 'All four home', 'forfeit-win': 'Won by forfeit', last: 'Last remaining',
  progress: 'By board progress', placed: 'Placed', forfeited: 'Forfeited', unplaced: 'Unplaced',
};

/** The export boundary deliberately has no room, account or player identifiers. */
export interface ShareResultRow {
  name: string;
  fill: string;
  colorLabel: string;
  place: number | null;
  outcome: string;
}

export function canShareResult(room: Room): boolean {
  if (room.status !== 'finished' || !room.meId || ['PRACTICE', 'PREVIEW'].includes(room.code)) return false;
  if (!room.players.some(p => p.id === room.meId && !p.isCpu)) return false;
  // Older snapshots without finishOrder can still be viewed, but not exported
  // as a newly verified result using the winnerId compatibility fallback.
  if (!Array.isArray(room.finishOrder) || new Set(room.finishOrder).size !== room.finishOrder.length) return false;
  const count = new Set([...room.players.map(p => p.id), ...room.finishOrder]).size;
  return count >= 2 && count <= 10;
}

export function shareResultRows(room: Room, includedNames: ReadonlySet<string>): ShareResultRow[] {
  if (!canShareResult(room)) throw new Error('Only participants can share completed online results.');
  return resultModel(room).rows.map((r, i) => ({
    name: includedNames.has(r.id) ? r.name : `Player ${i + 1}`,
    fill: r.departed ? '#d6d3ca' : r.fill,
    colorLabel: r.departed ? 'Colour unavailable' : r.colorLabel,
    place: r.place,
    outcome: FINISH_LABEL[r.kind],
  }));
}

/** finishOrder is the only authority for order; piece count only describes HOW a place was taken. */
export function resultModel(room: Room) {
  const order = room.finishOrder ?? (room.status === 'finished' && room.winnerId ? [room.winnerId] : []);
  const forfeited = new Set(room.forfeitedIds ?? []);
  const finished = room.status === 'finished';
  const nonHomePlacedCount = finished
    ? order.filter((id, i) => {
        if (i === 0) return false;
        const p = room.players.find(x => x.id === id);
        return p ? piecesHome(p.pieces, room.trackLength) < 4 : false;
      }).length
    : 0;
  const endedByProgress = finished && (room.firstPlaceWins === true || nonHomePlacedCount >= 2);
  const row = (id: string, place: number | null): ResultRow => {
    const p = room.players.find(x => x.id === id);
    const c = colorOf(p?.color ?? 'gold');
    const prog = p ? playerProgress(p, room.trackLength) : undefined;
    const home = (p ? piecesHome(p.pieces, room.trackLength) === 4 : false) ||
      (place === 1 && room.events.some(e => e.kind === 'win' && e.actorId === id));
    let kind: FinishKind;
    if (place === null) kind = forfeited.has(id) ? 'forfeited' : 'unplaced';
    else if (home) kind = 'home';
    else if (room.endedEarly) kind = 'progress';
    else if (place === 1) kind = 'forfeit-win';
    else if (endedByProgress) kind = 'progress';
    else if (finished && place === order.length) kind = 'last';
    else kind = 'placed';
    return { id, name: p?.name ?? 'Departed player', fill: c.fill, ink: c.ink, colorLabel: c.label,
      place, kind, isMe: !!room.meId && id === room.meId, departed: !p,
      progressPct: prog?.percent, homeCount: prog?.home };
  };
  const ranked = order.map((id, i) => row(id, i + 1));
  const rest = room.players.filter(p => !order.includes(p.id)).map(p => row(p.id, null))
    .sort((a, b) => Number(a.kind === 'forfeited') - Number(b.kind === 'forfeited'));
  return { order, ranked, rows: [...ranked, ...rest], first: ranked[0] ?? null, nextPlace: order.length + 1 };
}

/** Presentation-only fixture. Never passed to actions, saves or reporting. */
export function previewResults(room: Room, count: number): Room {
  if (!Number.isInteger(count) || count < 2 || count > MAX_PLAYERS) throw new Error('Choose 2–4 sample players.');
  const sample = structuredClone(room);
  const H = Math.max(4, count) * 13 + 5;
  sample.code = 'PREVIEW';
  sample.capacity = count;
  sample.trackLength = H - 5;
  sample.players = Array.from({ length: count }, (_, i) => ({
    ...(sample.players[i] ?? { id: `preview-player-${i}`, name: `Player ${i + 1}`, color: COLORS[i], homeUnlocked: true }),
    pieces: [H, H, H, H],
  }));
  const ids = sample.players.map(p => p.id);
  sample.finishOrder = count > 2 ? [ids[0], ids[2], ids[1], ...ids.slice(3)] : ids;
  sample.winnerId = sample.finishOrder[0];
  sample.players.find(p => p.id === sample.finishOrder!.at(-1))!.pieces = [H - 2, H, -1, -1];
  sample.status = 'finished';
  sample.forfeitedIds = [];
  sample.events = [];
  sample.completionEvents = [];
  sample.dice = [];
  sample.remainingDice = [];
  sample.legalMoves = [];
  sample.extraTurn = false;
  sample.paused = false;
  sample.turnDeadline = null;
  return sample;
}
