import { useEffect, useState } from 'react';

type Walker = { id: string; pieces: number[] };
const STEP_MS = 120;
// Two dice move a piece at most 12 squares. Bigger jumps are a reset or a
// late refresh, so they land straight away.
const MAX_HOPS = 12;

/**
 * Returns the players with each advancing piece walking one square at a time.
 * A captured piece stays where it was until the walking piece arrives.
 */
export function useHoppingPieces<T extends Walker>(players: T[], still: boolean): T[] {
  const [shown, setShown] = useState<Record<string, number[]>>(
    () => Object.fromEntries(players.map(p => [p.id, p.pieces])));
  const walks = (from: number | undefined, to: number) =>
    !still && from !== undefined && from >= 0 && to > from && to - from <= MAX_HOPS;
  const hopping = players.some(p => p.pieces.some((to, i) => walks(shown[p.id]?.[i], to)));
  const view = players.map(p => ({
    ...p,
    pieces: p.pieces.map((to, i) => {
      const from = shown[p.id]?.[i];
      if (walks(from, to)) return from!;
      return hopping && to === -1 && from !== undefined ? from : to;
    }),
  }));
  const signature = JSON.stringify(players.map(p => [p.id, p.pieces]));

  useEffect(() => {
    if (!hopping) {
      // Only store a change: a fresh object on every pass would loop forever.
      const settled = Object.fromEntries(players.map(p => [p.id, p.pieces]));
      if (JSON.stringify(settled) !== JSON.stringify(shown)) setShown(settled);
      return;
    }
    const timer = setTimeout(() => setShown(Object.fromEntries(view.map((p, seat) => [p.id,
      p.pieces.map((at, i) => walks(shown[p.id]?.[i], players[seat]!.pieces[i]!) ? at + 1 : at)]))), STEP_MS);
    return () => clearTimeout(timer);
    // The signature, not the array identity, so polling cannot stall a walk.
  }, [signature, shown, still]);

  return view;
}
