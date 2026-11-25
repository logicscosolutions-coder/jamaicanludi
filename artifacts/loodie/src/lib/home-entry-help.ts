import type { Room } from '@workspace/api-client-react';

export function homeEntryHelp(room: Room, selectedPiece: number | null): string | null {
  const me = room.players.find(p => p.id === room.meId);
  if (!me) return null;
  const L = room.trackLength;
  const selected = selectedPiece === null ? undefined : me.pieces[selectedPiece];
  if (!me.homeUnlocked) {
    const atGate = me.pieces.filter(p => p === L - 1).length;
    if (atGate || me.pieces.some(p => p >= L - 6 && p < L)) {
      return `Heaven is locked: stack two of your pieces on your outlined white entrance (${atGate}/2 there). That block unlocks your lane.`;
    }
    if (me.pieces.some(p => p >= 0 && p < L - 1 && p % 13 === 12)) {
      return "Only your outlined white entrance leads to your lane. Complete the lap to that entrance, then stack two pieces there.";
    }
    return null;
  }
  if (selected !== undefined && selected >= L && selected < L + 5) {
    return `Piece ${(selectedPiece ?? 0) + 1} needs exactly ${L + 5 - selected} to reach Heaven, using one die or both. You cannot overshoot the flag.`;
  }
  if (me.pieces.some(p => p >= L - 1 && p < L + 5)) {
    return 'Heaven is unlocked. Follow your lane to the flag; the final roll must be exact, using one die or both.';
  }
  return null;
}
