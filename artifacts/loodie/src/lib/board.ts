import { BIRTH_POSITION } from '@workspace/ludi-engine';

export type Pt = { x: number; y: number };

export interface BoardLayout {
  kind: 'classic' | 'expanded';
  size: number;
  cell: number;
  sectors: number;
  trackLength: number;
  track: Pt[];
  /** lanes per sector index */
  lanes: Pt[][];
  /** base slots per sector */
  bases: Pt[][];
  baseCenters: Pt[];
  home: Pt;
}

export const sectorsFor = (playerCount: number) => (playerCount <= 4 ? 4 : playerCount);
export const seatSector = (p: number, playerCount: number) =>
  Math.floor((p * sectorsFor(playerCount)) / Math.max(1, playerCount));
export const seatStart = (p: number, playerCount: number) => seatSector(p, playerCount) * 13;
export const isBirthSquare = (index: number) => index % 13 === BIRTH_POSITION;

const CLASSIC_PATH: [number, number][] = [
  [1, 6], [2, 6], [3, 6], [4, 6], [5, 6],
  [6, 5], [6, 4], [6, 3], [6, 2], [6, 1], [6, 0],
  [7, 0],
  [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5],
  [9, 6], [10, 6], [11, 6], [12, 6], [13, 6], [14, 6],
  [14, 7],
  [14, 8], [13, 8], [12, 8], [11, 8], [10, 8], [9, 8],
  [8, 9], [8, 10], [8, 11], [8, 12], [8, 13], [8, 14],
  [7, 14],
  [6, 14], [6, 13], [6, 12], [6, 11], [6, 10], [6, 9],
  [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
  [0, 7], [0, 6],
];

function rot(p: Pt, k: number, size: number): Pt {
  let { x, y } = p;
  for (let i = 0; i < k; i++) [x, y] = [size - y, x];
  return { x, y };
}

function classic(): BoardLayout {
  const C = 40;
  const size = 600;
  const c = (col: number, row: number): Pt => ({ x: (col + 0.5) * C, y: (row + 0.5) * C });
  // Shared position 0 is the corner immediately after the white entrance.
  // Birth is position 1; position 51 still ends ON the white entrance and
  // position 52 goes straight into the lane. Never shift saved coordinates.
  const track = [...CLASSIC_PATH.slice(-1), ...CLASSIC_PATH.slice(0, -1)].map(([a, b]) => c(a, b));
  const lanes: Pt[][] = [];
  const bases: Pt[][] = [];
  const baseCenters: Pt[] = [];
  const base0 = [c(1.5, 1.5), c(3.5, 1.5), c(1.5, 3.5), c(3.5, 3.5)].map((p) => ({ x: p.x - 20, y: p.y - 20 + 0 }));
  for (let s = 0; s < 4; s++) {
    lanes.push([1, 2, 3, 4, 5].map((col) => rot(c(col, 7), s, size)));
    bases.push(base0.map((p) => rot({ x: p.x + 20, y: p.y + 20 }, s, size)));
    baseCenters.push(rot({ x: 3 * C, y: 3 * C }, s, size));
  }
  return { kind: 'classic', size, cell: C, sectors: 4, trackLength: 52, track, lanes, bases, baseCenters, home: { x: 300, y: 300 } };
}

function expanded(sectors: number): BoardLayout {
  const size = 1000;
  const cx = 500;
  const L = sectors * 13;
  const R = 430;
  const cell = Math.min(40, ((2 * Math.PI * R) / L) * 0.92);
  const ang = (i: number) => -Math.PI / 2 + ((i + 0.5) * 2 * Math.PI) / L;
  const at = (a: number, r: number): Pt => ({ x: cx + Math.cos(a) * r, y: cx + Math.sin(a) * r });
  const track = Array.from({ length: L }, (_, i) => at(ang(i), R));
  const step = Math.min(cell * 1.08, 44);
  const lanes: Pt[][] = [];
  const bases: Pt[][] = [];
  const baseCenters: Pt[] = [];
  for (let s = 0; s < sectors; s++) {
    const start = s * 13;
    const entry = (start + L - 1) % L;
    lanes.push([1, 2, 3, 4, 5].map((k) => at(ang(entry), R - k * step)));
    const bc = at(ang(start + 6), sectors > 7 ? 268 : 285);
    baseCenters.push(bc);
    const g = Math.max(17, cell * 0.62);
    bases.push([
      { x: bc.x - g, y: bc.y - g },
      { x: bc.x + g, y: bc.y - g },
      { x: bc.x - g, y: bc.y + g },
      { x: bc.x + g, y: bc.y + g },
    ]);
  }
  return { kind: 'expanded', size, cell, sectors, trackLength: L, track, lanes, bases, baseCenters, home: { x: cx, y: cx } };
}

const cache = new Map<number, BoardLayout>();
export function getLayout(playerCount: number): BoardLayout {
  const s = sectorsFor(playerCount);
  if (!cache.has(s)) cache.set(s, s === 4 ? classic() : expanded(s));
  return cache.get(s)!;
}

export function piecePoint(layout: BoardLayout, seat: number, playerCount: number, pieceIdx: number, progress: number): Pt {
  const sector = seatSector(seat, playerCount);
  const L = layout.trackLength;
  if (progress < 0) return layout.bases[sector][pieceIdx];
  if (progress < L) return layout.track[(sector * 13 + progress) % L];
  if (progress < L + 5) return layout.lanes[sector][progress - L];
  const a = (seat / Math.max(1, playerCount)) * Math.PI * 2 - Math.PI / 2;
  const r = layout.cell * 0.9;
  return { x: layout.home.x + Math.cos(a) * r, y: layout.home.y + Math.sin(a) * r };
}

export function describeProgress(progress: number, L: number): string {
  if (progress < 0) return 'In base';
  if (progress === BIRTH_POSITION) return 'Birth square';
  if (progress === L - 1) return 'Home entrance';
  if (progress < L) return `Track step ${progress + 1} of ${L}`;
  if (progress < L + 5) return `Home lane ${progress - L + 1} of 5`;
  return 'Heaven';
}
