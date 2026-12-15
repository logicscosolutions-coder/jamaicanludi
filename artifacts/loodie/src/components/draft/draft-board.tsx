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
  showLastMoveHint?: boolean;
  huffSquares?: DraftCoord[];
  selectedHuffTarget?: DraftCoord | null;
  activeAnimation?: ActiveDraftAnimation | null;
  justLandedAt?: DraftCoord | null;
  flipped?: boolean;
  squareLayout?: DraftSquareLayout;
  disabled?: boolean;
  preview?: boolean;
  onSelect?: (coord: DraftCoord | null) => void;
  onMove?: (move: DraftMove) => void;
  onHuffTarget?: (coord: DraftCoord) => void;
  onBlockedSelect?: () => void;
}

function toVisual(coord: DraftCoord, flipped: boolean): { vr: number; vc: number } {
  return flipped ? { vr: 7 - coord.r, vc: 7 - coord.c } : { vr: coord.r, vc: coord.c };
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
  showLastMoveHint = false,
  huffSquares = [],
  selectedHuffTarget = null,
  activeAnimation = null,
  justLandedAt = null,
  flipped = false,
  squareLayout = 'traditional',
  disabled = false,
  preview = false,
  onSelect,
  onMove,
  onHuffTarget,
  onBlockedSelect,
}: Props) {
  const selectableKeys = new Set(legalMoves.map(m => `${m.from.r},${m.from.c}`));
  const targetMoves = selected
    ? legalMoves.filter(m => m.from.r === selected.r && m.from.c === selected.c)
    : [];
  const targetByKey = new Map(targetMoves.map(m => [`${m.to.r},${m.to.c}`, m]));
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
              const isHuffable = huffKeys.has(key);
              const isHuffTargetSelected = selectedHuffTarget?.r === r && selectedHuffTarget?.c === c;
              const canSelectHuffTarget = !disabled && !preview && isHuffable && Boolean(onHuffTarget);
              const hideStaticPiece = Boolean(activeAnimation) && animFromKey === key;

              const sqBg = !darkSq
                ? 'bg-[#f2ead3]'
                : isLastTo
                  ? 'bg-[#267357]'
                  : isLastFrom
                    ? 'bg-[#1e5c46]'
                    : 'bg-[#174838]';

              const clickable = !preview && Boolean(targetMove || canSelect || isOwnBlockedPiece || canSelectHuffTarget || (selected && !disabled));

              return (
                <button
                  key={key}
                  type="button"
                  disabled={!clickable}
                  onClick={() => {
                    if (preview || disabled) return;
                    if (canSelectHuffTarget) {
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
                  aria-label={preview ? undefined : `Row ${r + 1} column ${c + 1}${piece ? `, ${piece.side} ${piece.king ? 'king' : 'man'}` : ''}${targetMove ? (targetMove.captured ? ', capture here' : ', move here') : ''}${isHuffable ? ', eligible to remove for missed capture' : ''}${isHuffTargetSelected ? ', selected for removal' : ''}`}
                  className={`relative flex items-center justify-center transition-colors duration-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f6c218] ${sqBg} ${clickable ? 'cursor-pointer' : 'cursor-default'}`}
                >
                  {/* Subtle fading origin dot for recent move */}
                  {isLastFrom && !piece && (
                    <span className="pointer-events-none h-[26%] w-[26%] rounded-full bg-[#f6c218]/45 transition-opacity duration-500" />
                  )}

                  {/* Brief landing ripple when a piece lands */}
                  {isJustLanded && (
                    <span className="pointer-events-none absolute inset-[10%] rounded-full border-[3px] border-[#f6c218] animate-ping opacity-70" />
                  )}

                  {/* Huff warning ring */}
                  {isHuffable && (
                    <span className={`pointer-events-none absolute inset-1 rounded-lg animate-pulse ${
                      isHuffTargetSelected ? 'border-4 border-solid border-[#d9342b] shadow-[0_0_0_2px_#fff6e6]' : 'border-2 border-dashed border-[#f6c218]'
                    }`} />
                  )}

                  {/* Clean destination dot (only shown after player taps a piece) */}
                  {targetMove && (
                    <span
                      className={`pointer-events-none rounded-full transition-transform hover:scale-110 ${
                        targetMove.captured
                          ? 'h-[44%] w-[44%] border-2 border-[#fff6e6] bg-[#d9342b]/85 shadow-md'
                          : 'h-[34%] w-[34%] bg-[#f6c218]/80 shadow-sm'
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

          {/* Smooth gliding piece layer for dramatic CPU moves (mounted at `from` during lift, glides to `to`) */}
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
