import { Crown } from 'lucide-react';
import {
  createInitialDraftBoard,
  isDarkSquare,
  type DraftBoard,
  type DraftCoord,
  type DraftMove,
  type DraftPiece,
  type DraftSide,
} from '@workspace/ludi-engine/draft';

export interface ActiveDraftAnimation {
  move: DraftMove;
  piece: DraftPiece;
  phase: 'telegraph' | 'glide';
  isCpu?: boolean;
}

interface Props {
  board: DraftBoard;
  legalMoves: DraftMove[];
  selected: DraftCoord | null;
  mustContinueAt: DraftCoord | null;
  lastMove: DraftMove | null;
  lastMoveWasCpu?: boolean;
  huffSquares?: DraftCoord[];
  activeAnimation?: ActiveDraftAnimation | null;
  justLandedAt?: DraftCoord | null;
  flipped?: boolean;
  disabled?: boolean;
  preview?: boolean;
  onSelect?: (coord: DraftCoord | null) => void;
  onMove?: (move: DraftMove) => void;
}

function toVisual(coord: DraftCoord, flipped: boolean): { vr: number; vc: number } {
  return flipped ? { vr: 7 - coord.r, vc: 7 - coord.c } : { vr: coord.r, vc: coord.c };
}

function centerPct(coord: DraftCoord, flipped: boolean): { x: number; y: number } {
  const { vr, vc } = toVisual(coord, flipped);
  return { x: vc * 12.5 + 6.25, y: vr * 12.5 + 6.25 };
}

export function playDraftSound(kind: 'move' | 'capture' | 'king') {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    if (kind === 'king') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(523.25, now);
      osc.frequency.exponentialRampToValueAtTime(783.99, now + 0.14);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
      osc.start(now);
      osc.stop(now + 0.34);
    } else if (kind === 'capture') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(260, now);
      osc.frequency.exponentialRampToValueAtTime(95, now + 0.12);
      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.start(now);
      osc.stop(now + 0.18);
    } else {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(210, now);
      osc.frequency.exponentialRampToValueAtTime(120, now + 0.07);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      osc.start(now);
      osc.stop(now + 0.1);
    }
    window.setTimeout(() => { void ctx.close().catch(() => {}); }, 500);
  } catch { /* audio optional */ }
}

function PieceDisc({
  piece,
  ringClass = '',
  elevated = false,
}: {
  piece: DraftPiece;
  ringClass?: string;
  elevated?: boolean;
}) {
  return (
    <span
      className={`relative flex h-[78%] w-[78%] items-center justify-center rounded-full border-[3px] transition-all duration-200 ${
        piece.side === 'dark'
          ? 'bg-gradient-to-br from-[#3a3632] to-[#141210] border-[#e8b952]'
          : 'bg-gradient-to-br from-[#f2584c] to-[#b51f18] border-[#fff6e6]'
      } ${elevated ? 'scale-115 shadow-[0_14px_20px_rgba(0,0,0,0.58)]' : 'shadow-[0_4px_8px_rgba(0,0,0,0.45)]'} ${ringClass}`}
    >
      <span
        className={`pointer-events-none absolute inset-[14%] rounded-full border ${
          piece.side === 'dark' ? 'border-[#e8b952]/40' : 'border-[#fff6e6]/45'
        }`}
      />
      {piece.king && (
        <Crown
          className={`h-[52%] w-[52%] drop-shadow ${
            piece.side === 'dark' ? 'text-[#f6c218]' : 'text-[#fff6e6]'
          }`}
          aria-hidden="true"
        />
      )}
    </span>
  );
}

export function DraftBoardView({
  board,
  legalMoves,
  selected,
  mustContinueAt,
  lastMove,
  lastMoveWasCpu = false,
  huffSquares = [],
  activeAnimation = null,
  justLandedAt = null,
  flipped = false,
  disabled = false,
  preview = false,
  onSelect,
  onMove,
}: Props) {
  const selectableKeys = new Set(legalMoves.map(m => `${m.from.r},${m.from.c}`));
  const hasCapture = legalMoves.some(m => Boolean(m.captured));
  const captureSourceKeys = new Set(legalMoves.filter(m => m.captured).map(m => `${m.from.r},${m.from.c}`));

  const targetMoves = selected
    ? legalMoves.filter(m => m.from.r === selected.r && m.from.c === selected.c)
    : [];
  const targetByKey = new Map(targetMoves.map(m => [`${m.to.r},${m.to.c}`, m]));
  const jumpedBySelectedKeys = new Set(
    targetMoves.filter(m => m.captured).map(m => `${m.captured!.r},${m.captured!.c}`),
  );
  const huffKeys = new Set(huffSquares.map(s => `${s.r},${s.c}`));

  const rows = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
  const cols = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];

  const animFromKey = activeAnimation ? `${activeAnimation.move.from.r},${activeAnimation.move.from.c}` : null;
  const animCapturedKey = activeAnimation?.move.captured
    ? `${activeAnimation.move.captured.r},${activeAnimation.move.captured.c}`
    : null;

  // Arrow overlay geometry
  const trailMove = activeAnimation ? activeAnimation.move : lastMove;
  const trailFrom = trailMove ? centerPct(trailMove.from, flipped) : null;
  const trailTo = trailMove ? centerPct(trailMove.to, flipped) : null;
  const trailIsDramatic = Boolean(activeAnimation || lastMoveWasCpu);

  // Floating gliding piece coordinates
  const glidePos = activeAnimation
    ? activeAnimation.phase === 'glide'
      ? toVisual(activeAnimation.move.to, flipped)
      : toVisual(activeAnimation.move.from, flipped)
    : null;

  return (
    <div
      className={`mx-auto w-full ${preview ? '' : 'max-w-[540px]'} rounded-[26px] border-4 border-[#163b30] bg-[#163b30] p-2.5 shadow-[0_20px_30px_rgba(22,59,48,0.28)]`}
      data-testid={preview ? 'draft-board-preview' : 'draft-board'}
    >
      <div className="rounded-[18px] border-2 border-[#e8b952] p-1 bg-[#163b30]">
        <div className="relative grid grid-cols-8 aspect-square overflow-hidden rounded-[12px]">
          {rows.map(r =>
            cols.map(c => {
              const darkSq = isDarkSquare(r, c);
              const piece = board[r][c];
              const key = `${r},${c}`;
              const isSelected = selected?.r === r && selected?.c === c;
              const targetMove = !disabled && !preview ? targetByKey.get(key) : undefined;
              const canSelect = !disabled && !preview && selectableKeys.has(key);
              const isCaptureSource = canSelect && captureSourceKeys.has(key);
              const isMust = mustContinueAt?.r === r && mustContinueAt?.c === c;
              const isLastFrom = !activeAnimation && lastMove?.from.r === r && lastMove?.from.c === c;
              const isLastTo = !activeAnimation && lastMove?.to.r === r && lastMove?.to.c === c;
              const isJustLanded = justLandedAt?.r === r && justLandedAt?.c === c;
              const isHuffable = huffKeys.has(key);
              const isJumpedTarget = jumpedBySelectedKeys.has(key) || animCapturedKey === key;
              const hideStaticPiece = Boolean(activeAnimation) && animFromKey === key;
              const isTelegraphPiece = false;

              const sqBg = !darkSq
                ? 'bg-[#f2ead3]'
                : isLastTo
                  ? 'bg-[#21694f]'
                  : isLastFrom
                    ? 'bg-[#1b5440]'
                    : 'bg-[#174838]';

              const clickable = !preview && Boolean(targetMove || canSelect || (selected && !disabled));

              return (
                <button
                  key={key}
                  type="button"
                  disabled={!clickable}
                  onClick={() => {
                    if (preview || disabled) return;
                    if (targetMove) {
                      onMove?.(targetMove);
                      return;
                    }
                    if (canSelect) {
                      // Friendly quick-move: tapping an already-selected piece that has only 1 legal move executes it!
                      if (isSelected && targetMoves.length === 1) {
                        onMove?.(targetMoves[0]);
                      } else {
                        onSelect?.({ r, c });
                      }
                      return;
                    }
                    if (selected && !mustContinueAt) onSelect?.(null);
                  }}
                  data-testid={preview ? undefined : `draft-sq-${r}-${c}`}
                  aria-label={preview ? undefined : `Row ${r + 1} column ${c + 1}${piece ? `, ${piece.side} ${piece.king ? 'king' : 'man'}` : ''}${targetMove ? (targetMove.captured ? ', capture here' : ', move here') : ''}`}
                  className={`relative flex items-center justify-center transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f6c218] ${sqBg} ${clickable ? 'cursor-pointer' : 'cursor-default'}`}
                >
                  {/* Vacated origin marker so player can always spot where the last move came from */}
                  {isLastFrom && !piece && (
                    <span className="pointer-events-none h-[44%] w-[44%] rounded-full border-2 border-dashed border-[#f6c218]/75 bg-[#f6c218]/15" />
                  )}

                  {/* Dramatic landing ripple on CPU/player landing square */}
                  {isJustLanded && (
                    <span className="pointer-events-none absolute inset-[8%] rounded-full border-[3px] border-[#f6c218] animate-ping opacity-75" />
                  )}

                  {/* Huff warning ring */}
                  {isHuffable && (
                    <span className="pointer-events-none absolute inset-1 rounded-lg border-2 border-dashed border-[#f6c218] animate-pulse" />
                  )}

                  {/* Destination target with friendly ghost piece & capture badge */}
                  {targetMove && (
                    <span
                      className={`pointer-events-none flex items-center justify-center rounded-full border-2 shadow-lg transition-transform hover:scale-110 ${
                        targetMove.captured
                          ? 'h-[74%] w-[74%] border-[#fff6e6] bg-[#d9342b]/85 ring-4 ring-[#f6c218]/65 animate-pulse'
                          : 'h-[62%] w-[62%] border-[#f6c218] bg-[#f6c218]/45 ring-2 ring-[#fff6e6]/60'
                      }`}
                    >
                      <span
                        className={`rounded-full ${
                          targetMove.captured ? 'h-[32%] w-[32%] bg-[#fff6e6]' : 'h-[40%] w-[40%] bg-[#f6c218]'
                        }`}
                      />
                    </span>
                  )}

                  {/* Static piece */}
                  {piece && !hideStaticPiece && (
                    <PieceDisc
                      piece={piece}
                      elevated={isTelegraphPiece}
                      ringClass={
                        isTelegraphPiece
                          ? 'ring-4 ring-[#f6c218] animate-pulse'
                          : isSelected || isMust
                            ? 'scale-108 ring-4 ring-[#f6c218]'
                            : isCaptureSource
                              ? 'ring-[3px] ring-[#f6c218] shadow-[0_0_16px_rgba(246,194,24,0.85)] animate-pulse hover:scale-108'
                              : canSelect
                                ? hasCapture
                                  ? 'hover:scale-105'
                                  : 'ring-2 ring-[#f6c218]/70 hover:scale-108 hover:ring-[#f6c218]'
                                : isLastTo && lastMoveWasCpu
                                  ? 'ring-[3px] ring-[#f6c218]/90'
                                  : ''
                      }
                    />
                  )}

                  {/* Red target cross over any enemy piece about to be captured */}
                  {isJumpedTarget && (
                    <span className="pointer-events-none absolute inset-[6%] flex items-center justify-center rounded-full border-[3px] border-[#ff5247] bg-[#d9342b]/25 animate-pulse">
                      <span className="text-sm font-black leading-none text-[#fff6e6] drop-shadow">×</span>
                    </span>
                  )}
                </button>
              );
            }),
          )}

          {/* SVG overlay: persistent directional arrow for last move / CPU telegraph + selected move preview lines */}
          {!preview && (
            <svg
              viewBox="0 0 100 100"
              className="pointer-events-none absolute inset-0 h-full w-full z-10"
              aria-hidden="true"
            >
              <defs>
                <marker id="draft-arrow-gold" markerWidth="5" markerHeight="5" refX="3.6" refY="2.5" orient="auto">
                  <path d="M0,0.4 L4.4,2.5 L0,4.6 z" fill="#f6c218" />
                </marker>
                <marker id="draft-arrow-red" markerWidth="5" markerHeight="5" refX="3.6" refY="2.5" orient="auto">
                  <path d="M0,0.4 L4.4,2.5 L0,4.6 z" fill="#ff6b5f" />
                </marker>
              </defs>

              {/* Persistent last-move or CPU-telegraph arrow */}
              {trailFrom && trailTo && (
                <line
                  x1={trailFrom.x}
                  y1={trailFrom.y}
                  x2={trailTo.x}
                  y2={trailTo.y}
                  stroke={trailMove?.captured ? '#ff6b5f' : '#f6c218'}
                  strokeWidth={trailIsDramatic ? 1.8 : 1.15}
                  strokeOpacity={activeAnimation ? 0.95 : lastMoveWasCpu ? 0.85 : 0.45}
                  strokeDasharray={activeAnimation ? '2.4 1.6' : undefined}
                  strokeLinecap="round"
                  markerEnd={trailMove?.captured ? 'url(#draft-arrow-red)' : 'url(#draft-arrow-gold)'}
                />
              )}

              {/* Helpful dashed lines from selected piece to each legal target */}
              {selected && targetMoves.map(m => {
                const a = centerPct(m.from, flipped);
                const b = centerPct(m.to, flipped);
                return (
                  <line
                    key={`${m.to.r}-${m.to.c}`}
                    x1={a.x}
                    y1={a.y}
                    x2={b.x}
                    y2={b.y}
                    stroke={m.captured ? '#ff6b5f' : '#f6c218'}
                    strokeWidth={1.35}
                    strokeOpacity={0.85}
                    strokeDasharray="2 1.8"
                    strokeLinecap="round"
                  />
                );
              })}
            </svg>
          )}

          {/* Smooth gliding piece layer for dramatic CPU moves (mounted at `from` during telegraph, glides to `to` during glide) */}
          {activeAnimation && glidePos && (
            <div
              className="pointer-events-none absolute top-0 left-0 z-20 flex h-[12.5%] w-[12.5%] items-center justify-center transition-transform duration-[440ms] ease-out"
              style={{
                transform: `translate3d(${glidePos.vc * 100}%, ${glidePos.vr * 100}%, 0)`,
              }}
            >
              <PieceDisc
                piece={activeAnimation.piece}
                elevated
                ringClass={activeAnimation.phase === 'telegraph' ? 'ring-4 ring-[#f6c218] animate-pulse' : 'ring-4 ring-[#f6c218]'}
              />
            </div>
          )}

          {/* Subtle floating banner during CPU telegraph/glide so the eye catches it immediately */}
          {activeAnimation?.isCpu && (
            <div className="pointer-events-none absolute top-2.5 left-1/2 z-30 -translate-x-1/2 rounded-full border-2 border-[#f6c218] bg-[#163b30]/95 px-3.5 py-1 text-xs font-extrabold tracking-wide text-[#fff6e6] shadow-lg">
              {activeAnimation.move.captured ? 'Computer jumping!' : 'Computer moving…'}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

const PREVIEW_BOARD = createInitialDraftBoard();

export function DraftBoardPreview({ className = '' }: { className?: string }) {
  return (
    <div className={className}>
      <DraftBoardView
        board={PREVIEW_BOARD}
        legalMoves={[]}
        selected={null}
        mustContinueAt={null}
        lastMove={null}
        preview
      />
    </div>
  );
}

export function sideLabel(side: DraftSide): string {
  return side === 'dark' ? 'Dark (Black)' : 'Light (Red)';
}
