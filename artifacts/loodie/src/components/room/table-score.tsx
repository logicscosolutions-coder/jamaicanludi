import type { Room } from '@workspace/api-client-react';
import { colorOf } from '@/lib/game';

/** Wins at this table since it opened, shown once someone has one. */
export function TableScore({ room }: { room: Room }) {
  if (!room.players.some(p => p.wins)) return null;
  const ranked = [...room.players].sort((a, b) => (b.wins ?? 0) - (a.wins ?? 0));
  const top = ranked[0]!.wins ?? 0;
  return (
    <div className="mb-2 flex flex-wrap items-center justify-center gap-2 rounded-2xl bg-[#10261f] px-3 py-2 text-[#fffdf5]" data-testid="card-table-score">
      <span className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-[#f6c218]">Table score</span>
      {ranked.map(p => (
        <span key={p.id} className="inline-flex min-w-0 items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-sm font-bold">
          <span className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-white/50" style={{ background: colorOf(p.color).fill }} aria-hidden="true" />
          <span className="max-w-[9rem] truncate">{p.name}</span>
          <span className="font-display text-lg leading-none tabular-nums">{p.wins ?? 0}</span>
          {(p.wins ?? 0) === top && <span role="img" aria-label="leading">👑</span>}
        </span>
      ))}
    </div>
  );
}
