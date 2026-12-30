import { useEffect, useId, useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { getLayout, heavenRadius, heavenTriangle, isBirthSquare, piecePoint, seatSector, type BoardLayout, type Pt } from '@/lib/board';
import { colorOf } from '@/lib/game';
import { cornerLabel, shorten } from '@/components/corner-name';
import { PlayerSymbol } from '@/components/player-symbol';
import { usePlayerSymbols } from '@/hooks/use-player-symbols';
import { playerIdentifier } from '@/lib/player-identifiers';
import { useHoppingPieces } from '@/hooks/use-hopping-pieces';
import type { BoardReaction } from '@/hooks/use-table-taunts';

export interface BoardPlayer {
  id: string;
  name: string;
  color: string;
  pieces: number[];
  cornerName?: string;
  homeUnlocked?: boolean;
}

interface Props {
  players: BoardPlayer[];
  clickable?: Set<string>;
  selected?: { seat: number; piece: number } | null;
  onPieceClick?: (seat: number, piece: number) => void;
  highlights?: { seat: number; progress: number }[];
  destinations?: { progress: number; label: string; description: string }[];
  onDestinationClick?: (progress: number) => void;
  onDestinationHover?: (progress: number | null) => void;
  currentSeat?: number | null;
  homeGuideSeat?: number;
  reaction?: BoardReaction | null;
  className?: string;
}

const COLORS = ['#339666', '#e8b936', '#e2493d', '#242622', '#d7c98a', '#b89bd6', '#e5a875', '#7fc5be'];
const DARK = '#163b30';
const PALE = '#f2ead3';
const GOLD = '#e8b952';
const CENTER_STRIPE = '#17724f';

export function LudiBoard({ players, clickable, selected, onPieceClick, highlights = [], destinations = [], onDestinationClick, onDestinationHover, currentSeat = null, homeGuideSeat, reaction = null, className }: Props) {
  const { enabled: symbols } = usePlayerSymbols();
  const svgId = useId().replace(/:/g, '');
  const prefersReducedMotion = useReducedMotion();
  const count = Math.max(2, players.length);
  const layout = getLayout(count);
  const sectorOwner = useMemo(() => {
    const map = new Map<number, number>();
    players.forEach((_, index) => map.set(seatSector(index, count), index));
    return map;
  }, [players, count]);
  const walking = useHoppingPieces(players, !!prefersReducedMotion);
  const tokens = useMemo(() => {
    const all: { seat: number; piece: number; point: Pt; key: string }[] = [];
    walking.forEach((player, seat) => player.pieces.forEach((progress, piece) => {
      all.push({ seat, piece, point: piecePoint(layout, seat, count, piece, progress), key: `${seat}:${piece}` });
    }));
    const grouped = new Map<string, typeof all>();
    all.forEach((token) => {
      const k = `${Math.round(token.point.x)}:${Math.round(token.point.y)}`;
      grouped.set(k, [...(grouped.get(k) ?? []), token]);
    });
    grouped.forEach((group) => {
      if (group.length < 2) return;
      group.forEach((token, i) => {
        const angle = (i / group.length) * Math.PI * 2 - Math.PI / 4;
        const offset = layout.cell * .21;
        token.point = { x: token.point.x + Math.cos(angle) * offset, y: token.point.y + Math.sin(angle) * offset };
      });
    });
    return all;
  }, [walking, layout, count]);

  const pad = layout.kind === 'classic' ? 32 : 0;
  const fullSpan = layout.size + pad * 2;
  const viewBox = `${-pad} ${-pad} ${fullSpan} ${fullSpan}`;
  const radius = layout.cell * .34;
  const [zoomDismissed, setZoomDismissed] = useState(false);
  useEffect(() => { setZoomDismissed(false); }, [selected?.seat, selected?.piece, destinations.length]);

  const zoom = useMemo(() => {
    if (zoomDismissed || !selected || destinations.length === 0 || !players[selected.seat]) {
      return { active: false, scale: 1, txPct: 0, tyPct: 0 };
    }
    const pieceProgress = players[selected.seat].pieces[selected.piece];
    if (pieceProgress === undefined) return { active: false, scale: 1, txPct: 0, tyPct: 0 };
    const pts = [
      piecePoint(layout, selected.seat, count, selected.piece, pieceProgress),
      ...destinations.map(d => piecePoint(layout, selected.seat, count, selected.piece, d.progress)),
    ];
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const pt of pts) {
      if (pt.x < minX) minX = pt.x;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.y > maxY) maxY = pt.y;
    }
    const margin = layout.cell * 2.4;
    const span = Math.max(maxX - minX, maxY - minY) + margin * 2;
    const maxZoom = 1.75;
    const rawScale = fullSpan / Math.max(span, fullSpan / maxZoom);
    const scale = rawScale < 1.18 ? 1 : Math.min(maxZoom, rawScale);
    if (scale <= 1) return { active: false, scale: 1, txPct: 0, tyPct: 0 };
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const center = layout.size / 2;
    const maxPct = ((scale - 1) / 2) * 100;
    const clamp = (v: number) => Math.max(-maxPct, Math.min(maxPct, v));
    const txPct = clamp(((center - cx) / fullSpan) * 100 * scale);
    const tyPct = clamp(((center - cy) / fullSpan) * 100 * scale);
    return { active: true, scale, txPct, tyPct };
  }, [zoomDismissed, selected, destinations, players, layout, count, fullSpan]);
  const ownerColor = (sector: number) => {
    const owner = sectorOwner.get(sector);
    return owner === undefined ? null : colorOf(players[owner].color).fill;
  };
  const seatColor = (seat: number) => colorOf(players[seat]?.color ?? 'green').fill;
  const homeGuide = homeGuideSeat !== undefined && players[homeGuideSeat] ? {
    gate: piecePoint(layout, homeGuideSeat, count, 0, layout.trackLength - 1),
    lane: piecePoint(layout, homeGuideSeat, count, 0, layout.trackLength),
    color: seatColor(homeGuideSeat),
  } : null;
  const flag = (size: number) => {
    const half = size / 2;
    return <g>
      <rect x={-half} y={-half} width={size} height={size} fill="#17724f" />
      <path d={`M${-half} ${-half} L0 0 L${-half} ${half}Z`} fill={DARK} />
      <path d={`M${half} ${-half} L0 0 L${half} ${half}Z`} fill={DARK} />
      <path d={`M${-half} ${-half} L${half} ${half} M${half} ${-half} L${-half} ${half}`} stroke={GOLD} strokeWidth={size * .13} />
    </g>;
  };
  const active = (sector: number) => sectorOwner.get(sector) === currentSeat;
  const symbolAt = (seat: number, point: Pt, surface: string, size = layout.cell * .65) => {
    const player = players[seat];
    const identifier = playerIdentifier(player.color);
    if (!symbols || !identifier) return null;
    const surfaceName = surface === 'birth' ? 'birth square'
      : surface.startsWith('lane-') ? `home lane square ${Number(surface.slice(5)) + 1}`
      : surface.startsWith('piece-') ? `piece ${Number(surface.slice(6)) + 1}` : surface;
    return <g key={`symbol-${surface}-${seat}`} transform={`translate(${point.x - size / 2} ${point.y - size / 2})`}
      pointerEvents="none" role="img" aria-label={`${player.name}'s ${surfaceName}, letter ${identifier.name}`}
      data-testid={`symbol-${surface}-${seat}`} data-owner-id={player.id} data-player-symbol={identifier.name}>
      <PlayerSymbol color={player.color} size={size} />
    </g>;
  };
  const heaven = (board: BoardLayout) => Array.from({ length: board.sectors }, (_, sector) => {
    const triangle = heavenTriangle(board, sector);
    const owner = sectorOwner.get(sector);
    const name = owner === undefined ? 'Unoccupied corner' : cornerLabel(players[owner]);
    return <polygon key={`heaven-${sector}`} points={triangle.points.map(p => `${p.x},${p.y}`).join(' ')}
      fill={ownerColor(sector) ?? '#315e4d'} stroke={GOLD} strokeWidth={board.kind === 'classic' ? 3 : 4}
      strokeLinejoin="round" role="img" aria-label={`${name}'s Heaven triangle`}
      data-testid={`heaven-triangle-${sector}`}><title>{`${name} · Heaven`}</title></polygon>;
  });

  const classicSurface = (board: BoardLayout) => {
    const cell = board.cell;
    const size = board.size;
    const rotatedBox = (turn: number) => {
      const points = [{ x: 0, y: 0 }, { x: 240, y: 240 }].map((point) => {
        let { x, y } = point;
        for (let i = 0; i < turn; i++) [x, y] = [size - y, x];
        return { x, y };
      });
      return { x: Math.min(points[0].x, points[1].x), y: Math.min(points[0].y, points[1].y) };
    };
    const armColors = [
      ['#339666', '#e8b936', '#242622'],
      ['#e2493d', PALE, '#242622'],
      ['#e8b936', '#339666', '#e2493d'],
      ['#242622', PALE, '#339666'],
    ];
    return <g>
      <rect className="jm-board-bg" x="-29" y="-29" width={size + 58} height={size + 58} rx="38" />
      <rect className="jm-board-trim" x="-25" y="-25" width={size + 50} height={size + 50} rx="34" />
      <rect x="-7" y="-7" width={size + 14} height={size + 14} rx="12" fill={DARK} />
      {[0, 1, 2, 3].map((sector) => {
        const origin = rotatedBox(sector);
        const fill = ownerColor(sector);
        return <g key={`base-${sector}`}>
          <rect data-testid={`corner-surface-${sector}`} className="jm-base" style={active(sector) ? { stroke: GOLD, strokeWidth: 6 } : undefined} x={origin.x + 4} y={origin.y + 4} width="232" height="232" rx="13"
            fill={fill ?? '#245143'} stroke={active(sector) ? GOLD : DARK} strokeWidth={active(sector) ? 6 : 2} />
          {board.bases[sector].map((point, i) => <circle key={i} cx={point.x} cy={point.y} r={cell * .48}
            fill="#102e25" fillOpacity=".46" stroke="#f4eedb" strokeOpacity=".13" strokeWidth="2" />)}
        </g>;
      })}
      {board.track.map((point, index) => {
        const col = Math.floor(point.x / cell);
        const row = Math.floor(point.y / cell);
        const arm = Math.floor(index / 13);
        const inVerticalArm = col >= 6 && col <= 8 && !(row >= 6 && row <= 8);
        const offset = inVerticalArm ? col - 6 : row - 6;
        const isStart = isBirthSquare(index);
        const fill = (isStart ? ownerColor(arm) : null) ?? armColors[(arm + (inVerticalArm ? 1 : 0)) % 4][Math.max(0, Math.min(2, offset))];
        return <g key={`track-${index}`}>
          <rect data-testid={isStart ? `birth-surface-${arm}` : undefined} className="jm-track-cell" x={col * cell} y={row * cell} width={cell} height={cell} rx="4" fill={fill} />
          {isStart && <circle cx={point.x} cy={point.y} r={cell * .16} fill={DARK} stroke={PALE} strokeWidth="2"
            role="img" aria-label={`Birth square for corner ${arm + 1}`} data-testid={`marker-birth-${arm}`} />}
        </g>;
      })}
      {board.lanes.map((lane, sector) => lane.map((point, i) =>
        <rect data-testid={`home-lane-${sector}-${i}`} className="jm-lane" key={`lane-${sector}-${i}`} x={point.x - cell / 2} y={point.y - cell / 2}
          width={cell} height={cell} rx="4" fill={ownerColor(sector) ?? '#315e4d'} />))}
      <g transform={`translate(${size / 2} ${size / 2})`}>
        <rect x={-cell * 1.5} y={-cell * 1.5} width={cell * 3} height={cell * 3} rx="7" className="jm-home-base" />
      </g>
      {heaven(board)}
      <g transform={`translate(${size / 2} ${size / 2})`} pointerEvents="none">{flag(cell * .6)}</g>
    </g>;
  };

  const expandedSurface = (board: BoardLayout) => {
    const center = board.size / 2;
    const cell = board.cell;
    const flagRadius = heavenRadius(board);
    return <g>
      <circle className="jm-board-trim" cx={center} cy={center} r="496" />
      <circle className="jm-board-bg" cx={center} cy={center} r="477" />
      <circle cx={center} cy={center} r="461" fill="#1d4839" stroke="#35634c" strokeWidth="2" />
      {board.baseCenters.map((base, sector) => <g key={`base-${sector}`}>
        <circle data-testid={`corner-surface-${sector}`} className="jm-base" style={active(sector) ? { stroke: GOLD, strokeWidth: 6 } : undefined} cx={base.x} cy={base.y} r={cell * 1.75} fill={ownerColor(sector) ?? '#285545'}
          stroke={active(sector) ? GOLD : '#f2ead3'} strokeOpacity={active(sector) ? 1 : .38} strokeWidth={active(sector) ? 6 : 2} />
        {board.bases[sector].map((point, index) => <circle key={index} cx={point.x} cy={point.y} r={cell * .42}
          fill="#102e25" fillOpacity=".42" stroke="#ffffff20" strokeWidth="1.5" />)}
      </g>)}
      {board.track.map((point, index) => {
        const angle = (Math.atan2(point.y - center, point.x - center) * 180) / Math.PI;
        const isStart = isBirthSquare(index);
        const palette = [COLORS[0], COLORS[1], COLORS[2], COLORS[3], PALE, COLORS[1]];
        const sector = Math.floor(index / 13);
        const fill = (isStart ? ownerColor(sector) : null) ?? palette[index % palette.length];
        return <g key={`track-${index}`} transform={`translate(${point.x} ${point.y}) rotate(${angle + 90})`}>
          <rect data-testid={isStart ? `birth-surface-${sector}` : undefined} className="jm-track-cell" x={-cell / 2} y={-cell * .55} width={cell} height={cell * 1.1} rx={cell * .14} fill={fill} />
          {isStart && <circle r={cell * .16} fill={DARK} stroke={PALE} strokeWidth="2"
            role="img" aria-label={`Birth square for corner ${sector + 1}`} data-testid={`marker-birth-${sector}`} />}
        </g>;
      })}
      {board.lanes.map((lane, sector) => lane.map((point, index) => {
        const angle = (Math.atan2(point.y - center, point.x - center) * 180) / Math.PI;
        return <rect data-testid={`home-lane-${sector}-${index}`} className="jm-lane" key={`lane-${sector}-${index}`} transform={`translate(${point.x} ${point.y}) rotate(${angle + 90})`}
          x={-cell / 2} y={-cell / 2} width={cell} height={cell} rx="4" fill={ownerColor(sector) ?? '#315e4d'} />;
      }))}
      {heaven(board)}
      <g transform={`translate(${center} ${center})`}>
        {flag(cell * .9)}
        <circle r={flagRadius} fill="none" stroke={PALE} strokeWidth="5" />
        <circle r={flagRadius + 8} fill="none" stroke={GOLD} strokeOpacity=".8" strokeWidth="2" />
      </g>
    </g>;
  };

  return <div className="relative overflow-hidden rounded-[26px]">
    <svg viewBox={viewBox} className={`jm-board ${className ?? ''}`} role="group" aria-label={`${count}-player Jamaican Ludi board`} data-testid="board-svg"
      style={zoom.active ? {
        transform: `translate(${zoom.txPct}%, ${zoom.tyPct}%) scale(${zoom.scale})`,
        transformOrigin: 'center center',
        transition: prefersReducedMotion ? 'none' : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
      } : {
        transform: 'translate(0%, 0%) scale(1)',
        transformOrigin: 'center center',
        transition: prefersReducedMotion ? 'none' : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
      }}>
    <defs>
      <radialGradient id={`${svgId}-piece-gloss`} cx=".3" cy=".2" r=".85">
        <stop offset="0" stopColor="#fff" stopOpacity=".7" /><stop offset=".45" stopColor="#fff" stopOpacity=".15" /><stop offset="1" stopColor="#112c22" stopOpacity=".28" />
      </radialGradient>
    </defs>
    {layout.kind === 'classic' ? classicSurface(layout) : expandedSurface(layout)}
    {symbols && players.map((player, seat) => {
      const sector = seatSector(seat, count);
      const triangle = heavenTriangle(layout, sector);
      // Overlay only: never move the painted owner surfaces or saved piece coordinates.
      const heavenPoint = {
        x: triangle.points.reduce((sum, p) => sum + p.x, 0) / 3,
        y: triangle.points.reduce((sum, p) => sum + p.y, 0) / 3,
      };
      const birth = layout.track.find((_, index) => Math.floor(index / 13) === sector && isBirthSquare(index))!;
      return <g key={`symbols-${player.id}`}>
        {symbolAt(seat, layout.baseCenters[sector], 'corner', layout.cell * .85)}
        {symbolAt(seat, birth, 'birth')}
        {layout.lanes[sector].map((point, index) => symbolAt(seat, point, `lane-${index}`))}
        {symbolAt(seat, heavenPoint, 'Heaven')}
      </g>;
    })}
    {players.map((player, seat) => {
      const sector = seatSector(seat, count);
      const full = cornerLabel(player);
      const custom = !!player.cornerName?.trim();
      let x: number; let y: number; let max: number; let font: number;
      if (layout.kind === 'classic') {
        const b = layout.bases[sector];
        x = (b[0].x + b[1].x + b[2].x + b[3].x) / 4;
        y = Math.min(...b.map((p) => p.y)) - layout.cell * 1.02;
        max = 22; font = 14;
      } else {
        const c = layout.baseCenters[sector];
        const half = layout.size / 2;
        const d = Math.hypot(c.x - half, c.y - half) || 1;
        const pull = layout.cell * 2.55;
        x = c.x - ((c.x - half) / d) * pull;
        y = c.y - ((c.y - half) / d) * pull;
        max = layout.sectors > 7 ? 12 : 16; font = layout.sectors > 7 ? 15 : 17;
      }
      const text = shorten(full, max);
      const w = Math.max(56, text.length * font * .6 + 22);
      const h = font + 12;
      return <g key={`corner-${player.id}`} className="jm-corner-label" transform={`translate(${x} ${y})`} data-testid={`label-corner-${seat}`}>
        <title>{custom ? `${full} (${player.name})` : full}</title>
        <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={h / 2} fill="#fffaea" fillOpacity={custom ? .94 : .8} stroke={active(sector) ? GOLD : DARK} strokeWidth={active(sector) ? 3 : 1.5} />
        <text textAnchor="middle" dominantBaseline="central" fontSize={font} fontWeight={custom ? 800 : 700} fill={DARK} style={{ fontFamily: "'Bricolage Grotesque', sans-serif" }}>{text}</text>
      </g>;
    })}
    {highlights.map((highlight, i) => {
      const point = piecePoint(layout, highlight.seat, count, 0, highlight.progress);
      return <circle key={`highlight-${i}`} cx={point.x} cy={point.y} r={radius * 1.45} fill="none" stroke={GOLD} strokeWidth="4" strokeDasharray="7 5" />;
    })}
    {homeGuide && <g
      transform={`translate(${homeGuide.gate.x} ${homeGuide.gate.y}) rotate(${Math.atan2(homeGuide.lane.y - homeGuide.gate.y, homeGuide.lane.x - homeGuide.gate.x) * 180 / Math.PI})`}
      pointerEvents="none" role="img" aria-label="Your arrow to Heaven. After your lap, continue straight up this lane without a partner or compulsory stop. Finish with an exact count."
      data-testid="marker-home-entrance">
      <rect x={-layout.cell * .45} y={-layout.cell * .45} width={layout.cell * .9} height={layout.cell * .9}
        rx={layout.cell * .12} fill={PALE} stroke={homeGuide.color} strokeWidth="4" />
      <path d={`M${-layout.cell * .22} 0 H${layout.cell * .22} M0 ${-layout.cell * .2} L${layout.cell * .22} 0 L0 ${layout.cell * .2}`}
        fill="none" stroke={homeGuide.color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </g>}
    {tokens.map((token) => {
      const color = colorOf(players[token.seat].color);
      const isSelected = selected?.seat === token.seat && selected.piece === token.piece;
      const isClickable = clickable?.has(token.key) ?? false;
      return <motion.g key={token.key} initial={false} animate={{ x: token.point.x, y: token.point.y }}
        transition={prefersReducedMotion ? { duration: 0 } : { type: 'spring', stiffness: 190, damping: 20 }}
        style={{ cursor: isClickable ? 'pointer' : 'default' }}
        onClick={isClickable && onPieceClick ? () => onPieceClick(token.seat, token.piece) : undefined}
        role={isClickable ? 'button' : 'img'}
        tabIndex={isClickable ? 0 : undefined}
        aria-label={`${players[token.seat].name}${symbols && playerIdentifier(players[token.seat].color) ? `, letter ${playerIdentifier(players[token.seat].color)!.name}` : ''}, piece ${token.piece + 1}${isClickable ? ', select a move' : ''}`}
        onKeyDown={isClickable && onPieceClick ? event => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            onPieceClick(token.seat, token.piece);
          }
        } : undefined}
        data-testid={`token-${token.seat}-${token.piece}`}>
        {isClickable && <circle className="token-pulse" r={radius * 1.45} fill="none" stroke={GOLD} strokeWidth="3" />}
        <ellipse className="jm-piece-shadow" cx="1.5" cy={radius * .43} rx={radius * .95} ry={radius * .78} />
        <circle className="jm-piece" style={isSelected ? { stroke: GOLD, strokeWidth: 4 } : undefined} r={radius} fill={color.fill} stroke={isSelected ? GOLD : '#fff6db'} strokeWidth={isSelected ? 4 : 2.5} />
        <circle className="jm-piece-ring" r={radius * .7} />
        <circle r={radius} fill={`url(#${svgId}-piece-gloss)`} />
        <text className="jm-piece-label" y={radius * .04} fill={color.ink}>{token.piece + 1}</text>
        {symbolAt(token.seat, { x: radius * .78, y: -radius * .78 }, `piece-${token.piece}`, radius * 1.25)}
        {isClickable && <circle r={layout.cell * .85} fill="transparent" />}
      </motion.g>;
    })}
    {selected && destinations.map(destination => {
      const point = piecePoint(layout, selected.seat, count, selected.piece, destination.progress);
      return <g key={`destination-${destination.progress}`}
        transform={`translate(${point.x} ${point.y})`}
        className="jm-move-target" role="button" tabIndex={0}
        aria-label={destination.description}
        data-testid={`destination-${destination.progress}`}
        onClick={() => onDestinationClick?.(destination.progress)}
        onPointerEnter={() => onDestinationHover?.(destination.progress)}
        onPointerLeave={() => onDestinationHover?.(null)}
        onFocus={() => onDestinationHover?.(destination.progress)}
        onBlur={() => onDestinationHover?.(null)}
        onKeyDown={event => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            onDestinationClick?.(destination.progress);
          }
        }}>
        <title>{destination.description}</title>
        <circle r={layout.cell * .88} fill="transparent" />
        <circle r={layout.cell * .62} fill="#fff9e6" fillOpacity=".96" stroke={GOLD} strokeWidth="4" />
        <text textAnchor="middle" dominantBaseline="central" fontSize={layout.cell * (destination.label.length > 2 ? .34 : .46)} fontWeight="900" fill={DARK}>{destination.label}</text>
      </g>;
    })}
  </svg>
  <AnimatePresence>
    {reaction && (() => {
      const sector = seatSector(reaction.seat, count);
      const base = layout.baseCenters[sector] ?? { x: layout.size / 2, y: layout.size / 2 };
      const normX = (base.x + pad) / fullSpan;
      const normY = (base.y + pad) / fullSpan;
      const posStyle: import('react').CSSProperties = {};
      let xOffset: string | number = 0;
      if (normX < 0.38) {
        posStyle.left = '8px';
      } else if (normX > 0.62) {
        posStyle.right = '8px';
      } else {
        posStyle.left = '50%';
        xOffset = '-50%';
      }
      if (normY < 0.38) {
        posStyle.top = '10px';
      } else if (normY > 0.62) {
        posStyle.bottom = '10px';
      } else {
        posStyle.top = '46%';
      }
      const toneClass = reaction.tone === 'kill'
        ? 'bg-[#d9342b] text-[#fff6e6] border-[#fff6e6]'
        : reaction.tone === 'heaven'
          ? 'bg-[#f6c218] text-[#1a1410] border-[#163b30]'
          : 'bg-[#163b30] text-[#fff6e6] border-[#f6c218]';
      return (
        <motion.div
          key={reaction.id}
          initial={prefersReducedMotion ? { opacity: 1, x: xOffset } : { opacity: 0, x: xOffset, y: 10, scale: 0.88 }}
          animate={prefersReducedMotion ? { opacity: 1, x: xOffset } : { opacity: 1, x: xOffset, y: 0, scale: 1 }}
          exit={prefersReducedMotion ? { opacity: 0, x: xOffset } : { opacity: 0, x: xOffset, y: -12, scale: 0.94 }}
          transition={{ duration: 0.25 }}
          style={posStyle}
          role="status"
          aria-live="polite"
          data-testid="floating-board-reaction"
          className={`pointer-events-none absolute z-20 max-w-[min(240px,calc(100%-16px))] rounded-2xl border-2 px-3.5 py-2 shadow-xl ${toneClass}`}
        >
          <p className="flex items-start gap-1.5 text-sm font-extrabold leading-snug">
            <span className="shrink-0" aria-hidden="true">{reaction.badge}</span>
            <span className="break-words">{reaction.text}</span>
          </p>
          <p className="text-[10px] font-semibold opacity-80 truncate">{reaction.actorName}</p>
        </motion.div>
      );
    })()}
  </AnimatePresence>
  {zoom.active && (
    <button
      type="button"
      onClick={() => setZoomDismissed(true)}
      data-testid="button-board-zoom-out"
      className="absolute top-3 right-3 z-10 rounded-full border-2 border-[#163b30] bg-[#fff9e6]/95 px-3 py-1 text-xs font-bold text-[#163b30] shadow-md hover:bg-[#fff9e6]"
    >
      Full board
    </button>
  )}
  </div>;
}
