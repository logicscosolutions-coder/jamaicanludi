import { Crown } from 'lucide-react';
import {
  createInitialDraftBoard,
  isDarkSquare,
  type DraftBoard,
  type DraftCoord,
  type DraftMove,
  type DraftPiece,
  type DraftSquareLayout,
  type DraftSide,
} from '@workspace/ludi-engine/draft';
import { DraftMomentBoardEffect, type DraftMoment } from './draft-moments';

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
  lastMoveKey?: string | number;
  showLastMoveHint?: boolean;
  huffSquares?: DraftCoord[];
  selectedHuffTarget?: DraftCoord | null;
  activeAnimation?: ActiveDraftAnimation | null;
  justLandedAt?: DraftCoord | null;
  moment?: DraftMoment | null;
  flipped?: boolean;
  squareLayout?: DraftSquareLayout;
  disabled?: boolean;
  preview?: boolean;
  onSelect?: (coord: DraftCoord | null) => void;
  onMove?: (move: DraftMove) => void;
  onHuffTarget?: (coord: DraftCoord) => void;
  onHuffCapture?: (coord: DraftCoord) => void;
  onBlockedSelect?: () => void;
}

function toVisual(coord: DraftCoord, flipped: boolean): { vr: number; vc: number } {
  return flipped ? { vr: 7 - coord.r, vc: 7 - coord.c } : { vr: coord.r, vc: coord.c };
}

function playTone(
  ctx: AudioContext,
  startAt: number,
  duration: number,
  type: OscillatorType,
  fromHz: number,
  toHz: number,
  peakGain: number,
) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(fromHz, startAt);
  if (toHz !== fromHz) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, toHz), startAt + duration);
  }
  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.linearRampToValueAtTime(peakGain, startAt + Math.min(0.015, duration * 0.25));
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(startAt);
  osc.stop(startAt + duration + 0.02);
}

export function playDraftSound(kind: 'move' | 'capture' | 'huff' | 'king' | 'win') {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    if (kind === 'king') {
      // Regal 3-note fanfare chord
      playTone(ctx, now, 0.16, 'triangle', 523.25, 523.25, 0.14);
      playTone(ctx, now + 0.09, 0.18, 'triangle', 659.25, 659.25, 0.14);
      playTone(ctx, now + 0.18, 0.36, 'triangle', 783.99, 1046.5, 0.16);
      playTone(ctx, now + 0.18, 0.34, 'sine', 523.25, 523.25, 0.08);
    } else if (kind === 'win') {
      // Celebratory ascending arpeggio
      playTone(ctx, now, 0.14, 'triangle', 523.25, 523.25, 0.14);
      playTone(ctx, now + 0.1, 0.14, 'triangle', 659.25, 659.25, 0.14);
      playTone(ctx, now + 0.2, 0.16, 'triangle', 783.99, 783.99, 0.15);
      playTone(ctx, now + 0.3, 0.44, 'triangle', 1046.5, 1046.5, 0.17);
      playTone(ctx, now + 0.3, 0.42, 'sine', 523.25, 523.25, 0.09);
    } else if (kind === 'huff') {
      // Punchy snatch double-snap + low thump
      playTone(ctx, now, 0.11, 'sine', 210, 72, 0.22);
      playTone(ctx, now + 0.03, 0.09, 'triangle', 640, 320, 0.13);
      playTone(ctx, now + 0.12, 0.14, 'triangle', 420, 150, 0.15);
    } else if (kind === 'capture') {
      // Satisfying weighted thump + crisp snap pop
      playTone(ctx, now, 0.14, 'sine', 250, 78, 0.22);
      playTone(ctx, now + 0.02, 0.1, 'triangle', 520, 260, 0.12);
    } else {
      // Warm wooden disc tap
      playTone(ctx, now, 0.08, 'triangle', 220, 125, 0.11);
    }
    window.setTimeout(() => { void ctx.close().catch(() => {}); }, 900);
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
          ? 'bg-gradient-to-br from-[#433e39] via-[#24211e] to-[#110f0d] border-[#e8b952]'
          : 'bg-gradient-to-br from-[#ff6a5e] via-[#d9342b] to-[#9b1711] border-[#fff6e6]'
      } ${elevated ? 'scale-115 shadow-[0_14px_20px_rgba(0,0,0,0.58)]' : 'shadow-[0_4px_9px_rgba(0,0,0,0.48)]'} ${ringClass}`}
    >
      <span
        className={`pointer-events-none absolute inset-[14%] rounded-full border ${
          piece.side === 'dark' ? 'border-[#e8b952]/45' : 'border-[#fff6e6]/50'
        }`}
      />
      <span
        className="pointer-events-none absolute top-[10%] left-[18%] h-[22%] w-[44%] rounded-full bg-white/20 blur-[1px]"
      />
      {piece.king && (
        <Crown
          className={`h-[52%] w-[52%] drop-shadow-[0_2px_3px_rgba(0,0,0,0.45)] ${
            piece.side === 'dark' ? 'text-[#f6c218]' : 'text-[#fff6e6]'
          }`}
          aria-hidden="true"
        />
      )}
    </span>
  );
}

function LastMoveArrow({
  move,
  flipped,
  arrowKey,
}: {
  move: DraftMove;
  flipped: boolean;
  arrowKey: string | number;
}) {
  const from = toVisual(move.from, flipped);
  const to = toVisual(move.to, flipped);
  const x1Raw = from.vc * 100 + 50;
  const y1Raw = from.vr * 100 + 50;
  const x2Raw = to.vc * 100 + 50;
  const y2Raw = to.vr * 100 + 50;
  const dx = x2Raw - x1Raw;
  const dy = y2Raw - y1Raw;
  const dist = Math.hypot(dx, dy);
  if (dist < 1) return null;

  const ux = dx / dist;
  const uy = dy / dist;
  const startPad = 18;
  const endPad = 28;
  const x1 = x1Raw + ux * startPad;
  const y1 = y1Raw + uy * startPad;
  const tipX = x2Raw - ux * endPad;
  const tipY = y2Raw - uy * endPad;

  // Arrowhead triangle
  const headLen = 28;
  const headWidth = 17;
  const baseX = tipX - ux * headLen;
  const baseY = tipY - uy * headLen;
  const px = -uy;
  const py = ux;
  const p1 = `${tipX},${tipY}`;
  const p2 = `${baseX + px * headWidth},${baseY + py * headWidth}`;
  const p3 = `${baseX - px * headWidth},${baseY - py * headWidth}`;
  const strokeColor = move.captured ? '#ff7b54' : '#f6c218';

  return (
    <div key={arrowKey} className="dm-last-arrow" aria-hidden="true" data-testid="draft-last-move-arrow">
      <svg viewBox="0 0 800 800" className="h-full w-full">
        <circle cx={x1Raw} cy={y1Raw} r="14" fill="none" stroke={strokeColor} strokeWidth="6" opacity="0.7" />
        <line
          x1={x1}
          y1={y1}
          x2={baseX}
          y2={baseY}
          stroke="#142622"
          strokeWidth="18"
          strokeLinecap="round"
          opacity="0.45"
          className="dm-last-arrow-path"
        />
        <line
          x1={x1}
          y1={y1}
          x2={baseX}
          y2={baseY}
          stroke={strokeColor}
          strokeWidth="11"
          strokeLinecap="round"
          className="dm-last-arrow-path"
        />
        <polygon points={`${p1} ${p2} ${p3}`} fill={strokeColor} stroke="#142622" strokeWidth="3" strokeLinejoin="round" />
      </svg>
    </div>
  );
}

export function DraftBoardView({
  board,
  legalMoves,
  selected,
  mustContinueAt,
  lastMove,
  lastMoveKey,
  showLastMoveHint = false,
  huffSquares = [],
  selectedHuffTarget = null,
  activeAnimation = null,
  justLandedAt = null,
  moment = null,
  flipped = false,
  squareLayout = 'traditional',
  disabled = false,
  preview = false,
  onSelect,
  onMove,
  onHuffTarget,
  onHuffCapture,
  onBlockedSelect,
}: Props) {
  const selectableKeys = new Set(legalMoves.map(m => `${m.from.r},${m.from.c}`));
  const targetMoves = selected
    ? legalMoves.filter(m => m.from.r === selected.r && m.from.c === selected.c)
    : [];
  const targetByKey = new Map(targetMoves.map(m => [`${m.to.r},${m.to.c}`, m]));
  const capturedPreviewKeys = new Set(
    targetMoves.filter(m => m.captured).map(m => `${m.captured!.r},${m.captured!.c}`),
  );
  const huffKeys = new Set(huffSquares.map(s => `${s.r},${s.c}`));

  const rows = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
  const cols = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];

  const animFromKey = activeAnimation ? `${activeAnimation.move.from.r},${activeAnimation.move.from.c}` : null;
  const glidePos = activeAnimation
    ? activeAnimation.phase === 'glide'
      ? toVisual(activeAnimation.move.to, flipped)
      : toVisual(activeAnimation.move.from, flipped)
    : null;

  // Identify the active player's side from legal moves so tapping a blocked own piece can give a gentle hint
  const mySide = legalMoves.length > 0 ? board[legalMoves[0].from.r][legalMoves[0].from.c]?.side ?? null : null;

  const computedArrowKey = lastMoveKey ?? (lastMove ? `${lastMove.from.r},${lastMove.from.c}-${lastMove.to.r},${lastMove.to.c}` : '');

  return (
    <div
      className={`mx-auto w-full ${preview ? '' : 'max-w-[540px]'} rounded-[26px] border-4 border-[#163b30] bg-[#163b30] p-2.5 shadow-[0_20px_30px_rgba(22,59,48,0.28)]`}
      data-testid={preview ? 'draft-board-preview' : 'draft-board'}
    >
      <div className="rounded-[18px] border-2 border-[#e8b952] p-1 bg-[#163b30]">
        <div className="relative grid grid-cols-8 aspect-square overflow-hidden rounded-[12px]">
          {rows.map(r =>
            cols.map(c => {
              const darkSq = isDarkSquare(r, c, squareLayout);
              const piece = board[r][c];
              const key = `${r},${c}`;
              const isSelected = selected?.r === r && selected?.c === c;
              const targetMove = !disabled && !preview ? targetByKey.get(key) : undefined;
              const canSelect = !disabled && !preview && selectableKeys.has(key);
              const isOwnBlockedPiece = !disabled && !preview && Boolean(piece && mySide && piece.side === mySide && !canSelect);
              const isMust = mustContinueAt?.r === r && mustContinueAt?.c === c;
              const isLastFrom = showLastMoveHint && !activeAnimation && lastMove?.from.r === r && lastMove?.from.c === c;
              const isLastTo = showLastMoveHint && !activeAnimation && lastMove?.to.r === r && lastMove?.to.c === c;
              const isJustLanded = justLandedAt?.r === r && justLandedAt?.c === c;
              const isCaptureTarget = capturedPreviewKeys.has(key);
              const isHuffable = huffKeys.has(key);
              const isHuffTargetSelected = selectedHuffTarget?.r === r && selectedHuffTarget?.c === c;
              const canInteractHuff = !disabled && !preview && isHuffable && Boolean(onHuffCapture || onHuffTarget);
              const hideStaticPiece = Boolean(activeAnimation) && animFromKey === key;

              const sqBg = !darkSq
                ? 'bg-[#f2ead3]'
                : isLastTo
                  ? 'bg-[#267357]'
                  : isLastFrom
                    ? 'bg-[#1e5c46]'
                    : 'bg-[#174838]';

              const clickable = !preview && Boolean(targetMove || canSelect || isOwnBlockedPiece || canInteractHuff || (selected && !disabled));

              return (
                <button
                  key={key}
                  type="button"
                  disabled={!clickable}
                  onClick={() => {
                    if (preview || disabled) return;
                    if (canInteractHuff) {
                      if (huffSquares.length === 1 && onHuffCapture) {
                        onHuffCapture({ r, c });
                        return;
                      }
                      if (isHuffTargetSelected && onHuffCapture) {
                        onHuffCapture({ r, c });
                        return;
                      }
                      onHuffTarget?.({ r, c });
                      return;
                    }
                    if (targetMove) {
                      onMove?.(targetMove);
                      return;
                    }
                    if (canSelect) {
                      onSelect?.(isSelected && !mustContinueAt ? null : { r, c });
                      return;
                    }
                    if (isOwnBlockedPiece) {
                      onBlockedSelect?.();
                      return;
                    }
                    if (selected && !mustContinueAt) onSelect?.(null);
                  }}
                  data-testid={preview ? undefined : `draft-sq-${r}-${c}`}
                  aria-label={preview ? undefined : `Row ${r + 1} column ${c + 1}${piece ? `, ${piece.side} ${piece.king ? 'king' : 'man'}` : ''}${targetMove ? (targetMove.captured ? ', capture here' : ', move here') : ''}${isHuffable ? (huffSquares.length === 1 ? ', tap to take for missed capture' : isHuffTargetSelected ? ', tap again to take for missed capture' : ', eligible to take for missed capture') : ''}`}
                  className={`relative flex items-center justify-center transition-colors duration-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f6c218] ${sqBg} ${clickable ? 'cursor-pointer' : 'cursor-default'}`}
                >
                  {/* Brief landing ripple when a piece lands */}
                  {isJustLanded && (
                    <span className="pointer-events-none absolute inset-[10%] rounded-full border-[3px] border-[#f6c218] animate-ping opacity-75" />
                  )}

                  {/* Capture preview ring on the enemy piece about to be jumped */}
                  {isCaptureTarget && (
                    <span className="pointer-events-none absolute inset-[6%] rounded-full border-[3px] border-dashed border-[#ff6a5e] animate-pulse" />
                  )}

                  {/* Missed-capture target reticle — feels like grabbing/taking an offending piece */}
                  {isHuffable && (
                    <>
                      <span
                        className={`pointer-events-none absolute inset-[5%] rounded-full transition-all ${
                          isHuffTargetSelected
                            ? 'border-[3px] border-[#f6c218] bg-[#d9342b]/30 shadow-[0_0_12px_rgba(217,52,43,0.75)] scale-105'
                            : 'border-[3px] border-dashed border-[#ff6a5e] bg-[#d9342b]/18 animate-pulse'
                        }`}
                      />
                      {canInteractHuff && (
                        <span
                          className={`pointer-events-none absolute bottom-0.5 left-1/2 z-20 -translate-x-1/2 rounded-full px-1.5 py-[1px] text-[8px] font-black uppercase tracking-wider shadow ${
                            isHuffTargetSelected
                              ? 'bg-[#f6c218] text-[#1a1410]'
                              : 'bg-[#d9342b] text-[#fff6e6]'
                          }`}
                        >
                          {huffSquares.length === 1 || isHuffTargetSelected ? 'TAKE' : 'PICK'}
                        </span>
                      )}
                    </>
                  )}

                  {/* Clean destination dot (only shown after player taps a piece) */}
                  {targetMove && (
                    <span
                      className={`pointer-events-none rounded-full transition-transform hover:scale-110 ${
                        targetMove.captured
                          ? 'h-[48%] w-[48%] border-2 border-[#fff6e6] bg-[#d9342b]/90 shadow-[0_0_10px_rgba(217,52,43,0.65)] animate-pulse'
                          : 'h-[34%] w-[34%] bg-[#f6c218]/85 shadow-sm'
                      }`}
                    />
                  )}

                  {/* Static piece — clean and natural until selected */}
                  {piece && !hideStaticPiece && (
                    <PieceDisc
                      piece={piece}
                      ringClass={
                        isSelected || isMust
                          ? 'scale-108 ring-[3px] ring-[#f6c218]'
                          : isHuffTargetSelected
                            ? 'scale-108 ring-[3px] ring-[#ff6a5e]'
                            : canSelect
                              ? 'hover:scale-105'
                              : ''
                      }
                    />
                  )}
                </button>
              );
            }),
          )}

          {/* Temporary fading arrow illustrating the last move */}
          {showLastMoveHint && lastMove && !activeAnimation && (
            <LastMoveArrow move={lastMove} flipped={flipped} arrowKey={computedArrowKey} />
          )}

          {/* Smooth gliding piece layer for dramatic moves */}
          {activeAnimation && glidePos && (
            <div
              className="pointer-events-none absolute top-0 left-0 z-20 flex h-[12.5%] w-[12.5%] items-center justify-center transition-transform duration-[460ms] ease-out"
              style={{
                transform: `translate3d(${glidePos.vc * 100}%, ${glidePos.vr * 100}%, 0)`,
              }}
            >
              <PieceDisc
                piece={activeAnimation.piece}
                elevated
                ringClass={activeAnimation.phase === 'telegraph' ? 'ring-[3px] ring-[#f6c218]' : 'ring-2 ring-[#f6c218]/80'}
              />
            </div>
          )}

          {/* Celebratory board bursts for captures, kingings, missed-capture takes, and wins */}
          {moment && <DraftMomentBoardEffect moment={moment} flipped={flipped} />}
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
