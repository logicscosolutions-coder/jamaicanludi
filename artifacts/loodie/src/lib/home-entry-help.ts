import type { Room } from '@workspace/api-client-react';

export function homeEntryHelp(room: Room, selectedPiece: number | null): string | null {
  const me = room.players.find(p => p.id === room.meId);
  if (!me) return null;
  const L = room.trackLength;
  const selected = selectedPiece === null ? undefined : me.pieces[selectedPiece];
  if (selected !== undefined && selected >= L - 1 && selected < L + 5) {
    return `Piece ${(selectedPiece ?? 0) + 1} needs exactly ${L + 5 - selected} to reach Heaven, using one die or both. Follow your arrow straight up the lane; no partner or stop is needed.`;
  }
  if (me.pieces.some(p => p >= L - 6 && p < L + 5)) {
    return 'After your lap, follow your outlined arrow straight up the lane. Keep counting the same dice steps—no partner or compulsory stop. The final count into Heaven must be exact.';
  }
  if (me.pieces.some(p => p >= 0 && p < L - 1 && p % 13 === 12)) {
    return 'Continue around to your own outlined arrow. Other corners lead to other players’ lanes.';
  }
  return null;
}
