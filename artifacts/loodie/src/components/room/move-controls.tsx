import { usePieceLabels } from '@/lib/piece-labels';
import { Dices, Loader2, X } from 'lucide-react';
import type { LegalMove, Room } from '@workspace/api-client-react';
import { Die, EmptyDie } from '@/components/dice';
import { PaintButton } from '@/components/paint';
import { homeEntryHelp } from '@/lib/home-entry-help';
import type { ReactNode } from 'react';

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
  guidance?: ReactNode;
  pauseMessage?: string;
  paused?: boolean;
  timeUp?: boolean;
  /** Render seamlessly inside the unified command bar without duplicate outer card chrome. */
  embedded?: boolean;
}

export function MoveControls({ room, myTurn, disabled, pending, selectedPiece, choices, rollKey, onRoll, onClear, onMove, hoveredDice, guidance, pauseMessage, paused = false, timeUp = false, embedded = false }: Props) {
  const canRoll = myTurn && room.remainingDice.length === 0 && !paused && !timeUp && !pauseMessage;
  const current = room.players[room.turnIndex];
  const labels = usePieceLabels();
  const homeHelp = homeEntryHelp(room, selectedPiece);
  const left = room.remainingDice.map(i => room.dice[i]);
  const leftText = left.length ? ` Dice left: ${left.join(' and ')}.` : '';
  const hint = paused ? (myTurn ? 'Table paused. Your dice and pieces wait until the host resumes.' : 'Table paused. Waiting for the host to resume.')
    : timeUp ? 'Time is up for this turn. Moving on.'
    : pauseMessage ?? (!myTurn ? (current?.isCpu ? `${current.name} is taking its turn automatically.` : `Waiting for ${current?.name ?? 'the next player'} to play.`)
    : canRoll ? 'Step 1: roll. A six lets a piece leave base.'
    : selectedPiece !== null ? `Step 3: tap a gold square to move ${labels.style === 'none' ? 'your piece' : `piece ${labels.spoken(selectedPiece)}`}.${leftText}`
    : room.legalMoves.length ? `Step 2: tap a glowing piece.${leftText}`
    : 'No legal moves with these dice. You need a six to enter from base.');

  // The taller lesson card must scroll away instead of sticking over SVG targets.
  const dieSize = embedded ? 38 : 44;
  return <section
    className={embedded ? 'px-3 py-2' : 'jm-play-controls'}
    style={!embedded && guidance ? { position: 'static' } : undefined}
    data-testid="panel-dice"
    aria-label="Board controls"
  >
    {guidance}
    <div className="jm-play-controls-row">
      <div className="flex gap-1.5 shrink-0">
        {room.dice.length ? room.dice.map((value, i) => <Die
          key={i} value={value} size={dieSize} index={i} rollKey={`${rollKey}-${i}`}
          used={!room.remainingDice.includes(i)} selected={hoveredDice?.includes(i)}
          testId={`die-${i}`}
        />) : <><EmptyDie size={dieSize} /><EmptyDie size={dieSize} /></>}
      </div>
      <div className="min-w-0 flex-1">
        {canRoll ? <PaintButton tone="gold" className="w-full !py-1.5 !text-sm" onClick={onRoll} disabled={disabled} data-testid="button-roll">
          {pending ? <Loader2 size={16} className="animate-spin" /> : <Dices size={16} />} Roll
        </PaintButton> : <p className="text-xs sm:text-sm font-bold leading-snug" aria-live="polite" data-testid="text-turn-hint">{hint}</p>}
      </div>
      {selectedPiece !== null && <button type="button" className="jm-clear-piece" onClick={onClear} aria-label="Cancel piece selection" data-testid="button-clear-piece"><X size={16} /></button>}
    </div>
    {canRoll && <p className="jm-play-hint !mt-1 !text-[11px]" data-testid="text-turn-hint">{hint}</p>}
    {homeHelp && <div className="mt-2 rounded-lg border border-[#176a4b]/25 bg-[#eef4e6] px-2.5 py-2" data-testid="panel-home-entry">
      <p className="text-xs font-extrabold text-[#163b30]" role="status" data-testid="status-home-entrance">
        Follow your arrow to Heaven
      </p>
      <p className="jm-play-hint !mt-1 !text-[#294f3f]" data-testid="text-home-entry-help">{homeHelp}</p>
    </div>}
    {!!choices.length && <div className="jm-dice-order" role="group" aria-label="Choose the dice order for this destination">
      <p>Same destination, different order. Choose your dice:</p>
      {choices.map(move => <button key={move.dice.join('-')} type="button" disabled={disabled} onClick={() => onMove(move)} data-testid={`button-board-order-${move.dice.join('-')}`}>
        {move.dice.map(i => room.dice[i]).join(' then ')}
      </button>)}
    </div>}
  </section>;
}
