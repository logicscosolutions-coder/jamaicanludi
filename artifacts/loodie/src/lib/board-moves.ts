import type { LegalMove } from '@workspace/api-client-react';

export interface BoardMoveGroup {
  destination: number;
  label: string;
  moves: LegalMove[];
}

/** Keep distinct die orders: intermediate captures can differ at one endpoint. */
export function groupBoardMoves(moves: LegalMove[], dice: number[]): BoardMoveGroup[] {
  const groups = new Map<number, LegalMove[]>();
  for (const move of moves) {
    const group = groups.get(move.destination) ?? [];
    const values = move.dice.map(i => dice[i]).join(',');
    if (!group.some(other => other.dice.map(i => dice[i]).join(',') === values)) group.push(move);
    groups.set(move.destination, group);
  }
  return [...groups].map(([destination, choices]) => ({
    destination,
    moves: choices,
    label: choices.length === 1
      ? choices[0].dice.map(i => dice[i]).join('+')
      : String(choices[0].dice.reduce((sum, i) => sum + dice[i], 0)),
  }));
}
