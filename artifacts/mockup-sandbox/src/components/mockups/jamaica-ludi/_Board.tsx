import { useMemo } from 'react';
import { motion } from 'framer-motion';
import { getLayout, piecePoint, seatSector, type BoardLayout, type Pt } from './_board-layout';
import { colorOf } from './_game';

export interface BoardPlayer {
  id: string;
  name: string;
  color: string;
  pieces: number[];
}

interface Props {
  players: BoardPlayer[];
  clickable?: Set<string>;
  selected?: { seat: number; piece: number } | null;
  onPieceClick?: (seat: number, piece: number) => void;
  highlights?: { seat: number; progress: number }[];
  currentSeat?: number | null;
  className?: string;
}

const INK = '#1a1410';
const CREAM = '#f4ecd8';
const G = '#0f8a43';
const Y = '#f6c218';
const R = '#d9342b';
const B = '#1f6fd1';
const ARM_PALETTES = [
  [G, Y, B],
  [R, CREAM, B],
  [Y, G, R],
  [B, CREAM, G],
];
const RING = [G, Y, R, B, CREAM, Y];

export function LudiBoard({ players, clickable, selected, onPieceClick, highlights = [], currentSeat = null, className }: Props) {
  const n = Math.max(2, players.length);
  const layout = getLayout(n);
  const sectorOwner = useMemo(() => {
    const m = new Map<number, number>();
    players.forEach((_, i) => m.set(seatSector(i, n), i));
    return m;
  }, [players, n]);

  const tokens = useMemo(() => {
    const list: { seat: number; piece: number; p: Pt; key: string }[] = [];
    players.forEach((pl, seat) =>
      pl.pieces.forEach((prog, piece) => {
        list.push({ seat, piece, p: piecePoint(layout, seat, n, piece, prog), key: `${seat}:${piece}` });
      }),
    );
    const groups = new Map<string, typeof list>();
    list.forEach((t) => {
      const k = `${Math.round(t.p.x)}_${Math.round(t.p.y)}`;
      groups.set(k, [...(groups.get(k) ?? []), t]);
    });
    const off = layout.cell * 0.2;
    groups.forEach((g) => {
      if (g.length < 2) return;
      g.forEach((t, i) => {
        const a = (i / g.length) * Math.PI * 2 - Math.PI / 4;
        t.p = { x: t.p.x + Math.cos(a) * off, y: t.p.y + Math.sin(a) * off };
      });
    });
    return list;
  }, [players, layout, n]);

  const pad = layout.kind === 'classic' ? 26 : 0;
  const vb = `${-pad} ${-pad} ${layout.size + pad * 2} ${layout.size + pad * 2}`;
  const tokenR = layout.cell * 0.34;

  return (
    <svg viewBox={vb} className={className} role="img" aria-label="Ludi board" data-testid="board-svg">
      <defs>
        <linearGradient id="wood" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#e2b578" />
          <stop offset=".35" stopColor="#c48a4c" />
          <stop offset=".6" stopColor="#d6a264" />
          <stop offset="1" stopColor="#9c6230" />
        </linearGradient>
        <pattern id="grain" width="60" height="8" patternUnits="userSpaceOnUse">
          <path d="M0 4 Q15 1 30 4 T60 4" stroke="#7a4a20" strokeOpacity=".18" fill="none" strokeWidth="1.2" />
        </pattern>
        <radialGradient id="tokenShine" cx=".35" cy=".3" r=".7">
          <stop offset="0" stopColor="#fff" stopOpacity=".55" />
          <stop offset=".5" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
      </defs>

      {layout.kind === 'classic' ? (
        <ClassicSurface layout={layout} players={players} sectorOwner={sectorOwner} currentSeat={currentSeat} />
      ) : (
        <ExpandedSurface layout={layout} players={players} sectorOwner={sectorOwner} currentSeat={currentSeat} />
      )}

      {highlights.map((h, i) => {
        const pt = piecePoint(layout, h.seat, n, 0, h.progress);
        return (
          <g key={`hl-${i}`} transform={`translate(${pt.x} ${pt.y})`} pointerEvents="none">
            <circle r={tokenR * 1.25} fill="none" stroke={Y} strokeWidth={3} strokeDasharray="5 4" className="token-pulse" />
            <circle r={tokenR * 0.3} fill={Y} stroke={INK} strokeWidth={1.5} />
          </g>
        );
      })}

      {tokens.map((t) => {
        const c = colorOf(players[t.seat].color);
        const can = clickable?.has(t.key) ?? false;
        const sel = selected?.seat === t.seat && selected.piece === t.piece;
        return (
          <motion.g
            key={t.key}
            initial={false}
            animate={{ x: t.p.x, y: t.p.y }}
            transition={{ type: 'spring', stiffness: 170, damping: 19 }}
            style={{ cursor: can ? 'pointer' : 'default' }}
            onClick={can && onPieceClick ? () => onPieceClick(t.seat, t.piece) : undefined}
            data-testid={`token-${t.seat}-${t.piece}`}
          >
            {can && <circle r={tokenR * 1.45} fill="none" stroke={Y} strokeWidth={3} className="token-pulse" />}
            <ellipse cx={1.5} cy={tokenR * 0.35} rx={tokenR} ry={tokenR * 0.9} fill={INK} opacity={0.45} />
            <circle r={tokenR} fill={c.fill} stroke={sel ? Y : INK} strokeWidth={sel ? 4 : 2.2} />
            <circle r={tokenR * 0.55} fill="none" stroke={c.ink} strokeOpacity={0.55} strokeWidth={1.4} />
            <circle r={tokenR} fill="url(#tokenShine)" />
            <text
              y={tokenR * 0.32}
              textAnchor="middle"
              fontSize={tokenR * 0.9}
              fontFamily="Space Mono, monospace"
              fontWeight={700}
              fill={c.ink}
              pointerEvents="none"
            >
              {t.piece + 1}
            </text>
            {can && <circle r={tokenR * 1.6} fill="transparent" />}
          </motion.g>
        );
      })}
    </svg>
  );
}

interface SurfaceProps {
  layout: BoardLayout;
  players: BoardPlayer[];
  sectorOwner: Map<number, number>;
  currentSeat: number | null;
}

function ownerFill(players: BoardPlayer[], sectorOwner: Map<number, number>, s: number) {
  const o = sectorOwner.get(s);
  return o === undefined ? null : colorOf(players[o].color).fill;
}

function Flag({ size }: { size: number }) {
  const h = size / 2;
  return (
    <g>
      <rect x={-h} y={-h} width={size} height={size} fill={G} />
      <path d={`M${-h} ${-h} L0 0 L${-h} ${h}Z`} fill={INK} />
      <path d={`M${h} ${-h} L0 0 L${h} ${h}Z`} fill={INK} />
      <path d={`M${-h} ${-h} L${h} ${h} M${h} ${-h} L${-h} ${h}`} stroke={Y} strokeWidth={size * 0.13} />
    </g>
  );
}

function ClassicSurface({ layout, players, sectorOwner, currentSeat }: SurfaceProps) {
  const C = layout.cell;
  const S = layout.size;
  const rotRect = (s: number) => {
    const pts = [
      { x: 0, y: 0 },
      { x: 240, y: 240 },
    ].map((p) => {
      let { x, y } = p;
      for (let i = 0; i < s; i++) [x, y] = [S - y, x];
      return { x, y };
    });
    return { x: Math.min(pts[0].x, pts[1].x), y: Math.min(pts[0].y, pts[1].y) };
  };
  return (
    <g>
      <rect x={-26} y={-26} width={S + 52} height={S + 52} rx={10} fill="url(#wood)" />
      <rect x={-26} y={-26} width={S + 52} height={S + 52} rx={10} fill="url(#grain)" />
      <rect x={-4} y={-4} width={S + 8} height={S + 8} fill={R} />
      <rect x={0} y={0} width={S} height={S} fill={INK} />
      {[0, 1, 2, 3].map((s) => {
        const o = rotRect(s);
        const fill = ownerFill(players, sectorOwner, s);
        const seat = sectorOwner.get(s);
        const active = seat !== undefined && seat === currentSeat;
        return (
          <g key={s}>
            <rect x={o.x + 4} y={o.y + 4} width={232} height={232} fill={fill ?? '#2a221c'} stroke={active ? Y : 'none'} strokeWidth={6} />
            {layout.bases[s].map((p, i) => (
              <circle key={i} cx={p.x} cy={p.y} r={C * 0.48} fill={INK} fillOpacity={fill ? 0.18 : 0.5} stroke={INK} strokeOpacity={0.35} />
            ))}
          </g>
        );
      })}
      {layout.track.map((p, i) => {
        const col = Math.floor(p.x / C);
        const row = Math.floor(p.y / C);
        const arm = Math.floor(i / 13);
        const inArmCol = col >= 6 && col <= 8 && !(row >= 6 && row <= 8);
        const ri = inArmCol ? col - 6 : row - 6;
        const isStart = i % 13 === 0;
        const startFill = isStart ? ownerFill(players, sectorOwner, arm) : null;
        const fill = startFill ?? ARM_PALETTES[(arm + (inArmCol ? 1 : 0)) % 4][Math.max(0, Math.min(2, ri))];
        return (
          <g key={i}>
            <rect x={col * C} y={row * C} width={C} height={C} fill={fill} stroke={INK} strokeWidth={1.6} />
            {isStart && <circle cx={p.x} cy={p.y} r={C * 0.16} fill={INK} stroke={CREAM} strokeWidth={2} />}
          </g>
        );
      })}
      {layout.lanes.map((lane, s) => {
        const fill = ownerFill(players, sectorOwner, s) ?? '#3a3028';
        return lane.map((p, i) => (
          <rect key={`${s}-${i}`} x={p.x - C / 2} y={p.y - C / 2} width={C} height={C} fill={fill} stroke={INK} strokeWidth={1.6} />
        ));
      })}
      <g transform={`translate(${S / 2} ${S / 2})`}>
        <Flag size={C * 3} />
        <rect x={-C * 1.5} y={-C * 1.5} width={C * 3} height={C * 3} fill="none" stroke={INK} strokeWidth={3} />
      </g>
    </g>
  );
}

function ExpandedSurface({ layout, players, sectorOwner, currentSeat }: SurfaceProps) {
  const c = layout.size / 2;
  const cell = layout.cell;
  const flagR = Math.max(70, Math.hypot(layout.lanes[0][4].x - c, layout.lanes[0][4].y - c) - cell * 0.9);
  return (
    <g>
      <circle cx={c} cy={c} r={498} fill="url(#wood)" />
      <circle cx={c} cy={c} r={498} fill="url(#grain)" />
      <circle cx={c} cy={c} r={472} fill={R} />
      <circle cx={c} cy={c} r={466} fill={INK} />
      {layout.baseCenters.map((bc, s) => {
        const fill = ownerFill(players, sectorOwner, s);
        const seat = sectorOwner.get(s);
        const active = seat !== undefined && seat === currentSeat;
        return (
          <g key={s}>
            <circle cx={bc.x} cy={bc.y} r={cell * 1.75} fill={fill ?? '#2a221c'} stroke={active ? Y : CREAM} strokeOpacity={active ? 1 : 0.25} strokeWidth={active ? 6 : 2} />
            {layout.bases[s].map((p, i) => (
              <circle key={i} cx={p.x} cy={p.y} r={cell * 0.42} fill={INK} fillOpacity={0.22} />
            ))}
          </g>
        );
      })}
      {layout.track.map((p, i) => {
        const a = (Math.atan2(p.y - c, p.x - c) * 180) / Math.PI;
        const isStart = i % 13 === 0;
        const fill = (isStart && ownerFill(players, sectorOwner, i / 13)) || RING[i % RING.length];
        return (
          <g key={i} transform={`translate(${p.x} ${p.y}) rotate(${a + 90})`}>
            <rect x={-cell / 2} y={-cell * 0.55} width={cell} height={cell * 1.1} rx={2} fill={fill} stroke={INK} strokeWidth={1.5} />
            {isStart && <circle r={cell * 0.16} fill={INK} stroke={CREAM} strokeWidth={2} />}
          </g>
        );
      })}
      {layout.lanes.map((lane, s) => {
        const fill = ownerFill(players, sectorOwner, s) ?? '#3a3028';
        return lane.map((p, i) => {
          const a = (Math.atan2(p.y - c, p.x - c) * 180) / Math.PI;
          return (
            <rect
              key={`${s}-${i}`}
              transform={`translate(${p.x} ${p.y}) rotate(${a + 90})`}
              x={-cell / 2}
              y={-cell / 2}
              width={cell}
              height={cell}
              rx={3}
              fill={fill}
              stroke={INK}
              strokeWidth={1.5}
            />
          );
        });
      })}
      <clipPath id="flagClip">
        <circle cx={0} cy={0} r={flagR} />
      </clipPath>
      <g transform={`translate(${c} ${c})`}>
        <g clipPath="url(#flagClip)">
          <Flag size={flagR * 2} />
        </g>
        <circle r={flagR} fill="none" stroke={CREAM} strokeWidth={4} />
      </g>
    </g>
  );
}
