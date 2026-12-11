import { Crown } from 'lucide-react';
import { isDarkSquare, type DraftBoard, type DraftCoord, type DraftMove, type DraftSide } from '@workspace/ludi-engine/draft';

interface Props {
  board: DraftBoard;
  legalMoves: DraftMove[];
  selected: DraftCoord | null;
  mustContinueAt: DraftCoord | null;
  lastMove: DraftMove | null;
  huffSquares?: DraftCoord[];
  flipped?: boolean;
  disabled?: boolean;
  onSelect: (coord: DraftCoord) => void;
  onMove: (move: DraftMove) => void;
}

export function DraftBoardView({
  board,
  legalMoves,
  selected,
  mustContinueAt,
  lastMove,
  huffSquares = [],
  flipped = false,
  disabled = false,
  onSelect,
  onMove,
}: Props) {
  const selectableKeys = new Set(legalMoves.map(m => `${m.from.r},${m.from.c}`));
  const targetMoves = selected
    ? legalMoves.filter(m => m.from.r === selected.r && m.from.c === selected.c)
    : [];
  const targetByKey = new Map(targetMoves.map(m => [`${m.to.r},${m.to.c}`, m]));
  const huffKeys = new Set(huffSquares.map(s => `${s.r},${s.c}`));

  const rows = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
  const cols = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];

  return (
    <div
      className="mx-auto w-full max-w-[540px] rounded-[26px] border-4 border-[#163b30] bg-[#163b30] p-2.5 shadow-[0_20px_30px_rgba(22,59,48,0.28)]"
      data-testid="draft-board"
    >
      <div className="rounded-[18px] border-2 border-[#e8b952] p-1 bg-[#163b30]">
        <div className="grid grid-cols-8 aspect-square overflow-hidden rounded-[12px]">
          {rows.map(r =>
            cols.map(c => {
              const darkSq = isDarkSquare(r, c);
              const piece = board[r][c];
              const key = `${r},${c}`;
              const isSelected = selected?.r === r && selected?.c === c;
              const targetMove = !disabled ? targetByKey.get(key) : undefined;
              const canSelect = !disabled && selectableKeys.has(key);
              const isMust = mustContinueAt?.r === r && mustContinueAt?.c === c;
              const isLast = (lastMove?.from.r === r && lastMove?.from.c === c)
                || (lastMove?.to.r === r && lastMove?.to.c === c);
              const isHuffable = huffKeys.has(key);

              const sqBg = !darkSq
                ? 'bg-[#f2ead3]'
                : isLast
                  ? 'bg-[#1d5e47]'
                  : 'bg-[#174838]';

              const clickable = Boolean(targetMove || canSelect);

              return (
                <button
                  key={key}
                  type="button"
                  disabled={!clickable}
                  onClick={() => {
                    if (targetMove) onMove(targetMove);
                    else if (canSelect) onSelect({ r, c });
                  }}
                  data-testid={`draft-sq-${r}-${c}`}
                  aria-label={`Row ${r + 1} column ${c + 1}${piece ? `, ${piece.side} ${piece.king ? 'king' : 'man'}` : ''}${targetMove ? (targetMove.captured ? ', capture here' : ', move here') : ''}`}
                  className={`relative flex items-center justify-center transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f6c218] ${sqBg} ${clickable ? 'cursor-pointer' : 'cursor-default'}`}
                >
                  {isHuffable && (
                    <span className="pointer-events-none absolute inset-1 rounded-lg border-2 border-dashed border-[#f6c218] animate-pulse" />
                  )}
                  {targetMove && (
                    <span
                      className={`pointer-events-none flex items-center justify-center rounded-full border-2 shadow-md transition-transform hover:scale-110 ${
                        targetMove.captured
                          ? 'h-[62%] w-[62%] border-[#fff6e6] bg-[#d9342b]/85'
                          : 'h-[42%] w-[42%] border-[#163b30] bg-[#f6c218]/90'
                      }`}
                    />
                  )}
                  {piece && (
                    <span
                      className={`relative flex h-[78%] w-[78%] items-center justify-center rounded-full border-[3px] shadow-[0_4px_8px_rgba(0,0,0,0.45)] transition-transform ${
                        piece.side === 'dark'
                          ? 'bg-gradient-to-br from-[#35322e] to-[#141210] border-[#e8b952]'
                          : 'bg-gradient-to-br from-[#ef5347] to-[#b51f18] border-[#fff6e6]'
                      } ${isSelected || isMust ? 'scale-105 ring-4 ring-[#f6c218]' : canSelect ? 'hover:scale-105' : ''}`}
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
                  )}
                </button>
              );
            }),
          )}
        </div>
      </div>
    </div>
  );
}

export function sideLabel(side: DraftSide): string {
  return side === 'dark' ? 'Dark (Black)' : 'Light (Red)';
}
