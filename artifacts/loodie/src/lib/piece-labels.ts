import { useSyncExternalStore } from 'react';

export type PieceLabelStyle = 'numbers' | 'letters' | 'none';
const key = 'loodie:piece-labels';
const changed = 'loodie:piece-labels-changed';
let visit: PieceLabelStyle | undefined;

function snapshot(): PieceLabelStyle {
  if (visit) return visit;
  try {
    const saved = localStorage.getItem(key);
    return saved === 'letters' || saved === 'none' ? saved : 'numbers';
  } catch { return 'numbers'; }
}
function subscribe(refresh: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === key || event.key === null) { visit = undefined; refresh(); }
  };
  window.addEventListener(changed, refresh);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(changed, refresh);
    window.removeEventListener('storage', onStorage);
  };
}

/** How the four men are marked, on this browser only. */
export function usePieceLabels() {
  const style = useSyncExternalStore(subscribe, snapshot, (): PieceLabelStyle => 'numbers');
  const letter = (piece: number) => 'ABCD'[piece] ?? String(piece + 1);
  return {
    style,
    /** Text painted on the man; empty when labels are off. */
    mark: (piece: number) => style === 'none' ? '' : style === 'letters' ? letter(piece) : String(piece + 1),
    /** Screen readers still need to tell the men apart when labels are off. */
    spoken: (piece: number) => style === 'letters' ? letter(piece) : String(piece + 1),
    /** Rewrites the game log, which the server writes with numbers. */
    log: (text: string) => style === 'numbers' ? text : text.replace(/\b(moved|with) piece ([1-4])\b/g,
      (_, verb: string, n: string) => style === 'letters' ? `${verb} piece ${letter(Number(n) - 1)}` : `${verb} a piece`),
    choose(next: PieceLabelStyle) {
      visit = next;
      try { localStorage.setItem(key, next); } catch { /* Kept for this visit. */ }
      window.dispatchEvent(new Event(changed));
    },
  };
}
