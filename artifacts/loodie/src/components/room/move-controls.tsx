import { Dices, Loader2, X } from 'lucide-react';
import type { LegalMove, Room } from '@workspace/api-client-react';
import { Die, EmptyDie } from '@/components/dice';
import { PaintButton } from '@/components/paint';

interface Props {
  room: Room;
  myTurn: boolean;
  disabled: boolean;
  pending: boolean;
  selectedPiece: number | null;
  choices: LegalMove[];
  rollKey: string;
  onRoll: () => void;
  onClear: () => void;
  onMove: (move: LegalMove) => void;
  hoveredDice?: number[];
}

export function MoveControls({ room, myTurn, disabled, pending, selectedPiece, choices, rollKey, onRoll, onClear, onMove, hoveredDice }: Props) {
  const canRoll = myTurn && room.remainingDice.length === 0;
  const current = room.players[room.turnIndex];
  const hint = !myTurn ? `Waiting for ${current?.name ?? 'the next player'}`
    : canRoll ? 'Roll, then tap a glowing piece.'
    : selectedPiece !== null ? `Piece ${selectedPiece + 1} selected · tap a gold destination.`
    : room.legalMoves.length ? 'Tap a glowing piece to see its moves.'
    : 'No legal moves with these dice.';

  return <section className="jm-play-controls" data-testid="panel-dice" aria-label="Board controls">
    <div className="jm-play-controls-row">
      <div className="flex gap-2 shrink-0">
        {room.dice.length ? room.dice.map((value, i) => <Die
          key={i} value={value} size={44} index={i} rollKey={`${rollKey}-${i}`}
          used={!room.remainingDice.includes(i)} selected={hoveredDice?.includes(i)}
          testId={`die-${i}`}
        />) : <><EmptyDie size={44} /><EmptyDie size={44} /></>}
      </div>
      <div className="min-w-0 flex-1">
        {canRoll ? <PaintButton tone="gold" className="w-full !py-2" onClick={onRoll} disabled={disabled} data-testid="button-roll">
          {pending ? <Loader2 size={18} className="animate-spin" /> : <Dices size={18} />} Roll
        </PaintButton> : <p className="text-sm font-bold leading-tight" aria-live="polite">{hint}</p>}
      </div>
      {selectedPiece !== null && <button type="button" className="jm-clear-piece" onClick={onClear} aria-label="Cancel piece selection" data-testid="button-clear-piece"><X size={18} /></button>}
    </div>
    {canRoll && <p className="jm-play-hint">{hint}</p>}
    {!!choices.length && <div className="jm-dice-order" role="group" aria-label="Choose the dice order for this destination">
      <p>Same destination, different order. Choose your dice:</p>
      {choices.map(move => <button key={move.dice.join('-')} type="button" disabled={disabled} onClick={() => onMove(move)} data-testid={`button-board-order-${move.dice.join('-')}`}>
        {move.dice.map(i => room.dice[i]).join(' then ')}
      </button>)}
    </div>}
  </section>;
}
