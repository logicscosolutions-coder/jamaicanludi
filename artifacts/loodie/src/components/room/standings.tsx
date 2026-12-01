import type { Room } from '@workspace/api-client-react';
import { ordinal } from '@workspace/ludi-engine';
import { colorOf, piecesHome } from '@/lib/game';

/** Never infer finishing order from piece counts or from seat order. */
export function Standings({ room, compact = false }: { room: Room; compact?: boolean }) {
  const order = room.finishOrder ?? (room.status === 'finished' && room.winnerId ? [room.winnerId] : []);
  const ranked = order.flatMap(id => room.players.find(p => p.id === id) ?? []);
  if (compact && !ranked.length) return null;
  const rows = compact ? ranked : [...ranked, ...room.players.filter(p => !order.includes(p.id))];
  const myPlace = order.indexOf(room.meId ?? '');
  return <section className={compact ? 'mb-3 rounded-xl border border-[#c7a647] bg-[#fff5d7] p-3' : 'p-4'}
    data-testid={compact ? 'panel-live-placings' : 'panel-final-placings'} aria-label="Game placings">
    {compact && <p className="text-sm font-bold" role="status">
      {myPlace >= 0 ? `You placed ${ordinal(myPlace + 1)}! ` : ''}
      Playing for {ordinal(order.length + 1)} place.
    </p>}
    <ol className={compact ? 'mt-2 flex flex-wrap gap-2' : 'space-y-2'}>
      {rows.map(p => {
        const index = order.indexOf(p.id);
        const forfeited = room.forfeitedIds?.includes(p.id);
        const last = index >= 0 && piecesHome(p.pieces, room.trackLength) < 4;
        return <li key={p.id} className={compact ? 'inline-flex min-w-0 max-w-full items-center gap-1.5 text-xs' : 'flex items-center gap-2 text-sm'}
          data-testid={`placing-${p.id}`}>
          <span className="shrink-0 rounded-full border border-black/20 px-2 py-0.5 font-mono font-bold">
            {index >= 0 ? ordinal(index + 1) : forfeited ? 'DNF' : '—'}
          </span>
          <span className="h-3 w-3 shrink-0 rounded-full border border-black/40" style={{ background: colorOf(p.color).fill }} />
          <span className="min-w-0 flex-1 truncate font-semibold">{p.name}</span>
          {!compact && <span className="shrink-0 text-[11px] text-foreground/65">
            {forfeited ? 'Forfeited' : last ? 'Last remaining' : index >= 0 ? 'Finished' : 'Unplaced'}
          </span>}
        </li>;
      })}
    </ol>
    {compact && myPlace >= 0 && <p className="mt-2 text-xs">Your place is secured. Watch the remaining players, or Save & return.</p>}
  </section>;
}
