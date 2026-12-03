import { playerIdentifier } from '@/lib/player-identifiers';
import { usePlayerSymbols } from '@/hooks/use-player-symbols';

export function PlayerSymbol({ color, size = 22 }: { color: string; size?: number }) {
  const identifier = playerIdentifier(color);
  if (!identifier) return null;
  return <svg width={size} height={size} viewBox="0 0 24 24" className="shrink-0"
    role="img" aria-label={`${identifier.name} symbol`} data-player-symbol={identifier.name}>
    <rect x="0" y="0" width="24" height="24" rx="4" fill="#fffaf0" />
    <path d={identifier.path} fill="#163b30" />
  </svg>;
}

export function PlayerSymbolsControl() {
  const { enabled, choose, error } = usePlayerSymbols();
  return <div className="my-3 rounded-xl border border-foreground/25 bg-card px-3 py-2 text-sm">
    <label className="flex min-h-11 cursor-pointer items-center gap-3 font-bold">
      <input type="checkbox" className="h-5 w-5 accent-[#176a4b]" checked={enabled}
        onChange={event => choose(event.target.checked)} data-testid="toggle-player-symbols"
        aria-describedby="player-symbols-help" />
      Show player symbols
    </label>
    <p id="player-symbols-help" className="text-xs text-foreground/70">Match symbols on pieces, corners, birth squares, home lanes and Heaven. Only changes your view on this browser.</p>
    {error && <p role="status" className="mt-1">{error}</p>}
  </div>;
}
