import type { ActionInput, Room } from '@workspace/api-client-react';
import { colorIdentity, cornerColors } from '@workspace/ludi-engine';
import { colorOf } from '@/lib/game';
import { ColorPreference } from '@/components/color-preference';
import { useColorPreference } from '@/hooks/use-color-preference';
import { usePlayerSymbols } from '@/hooks/use-player-symbols';
import { PlayerSymbol } from '@/components/player-symbol';
import { playerIdentifier } from '@/lib/player-identifiers';

export function ColorPicker({ room, act, busy }: {
  room: Room;
  act: (data: ActionInput) => Promise<Room | null>;
  busy: boolean;
}) {
  const preference = useColorPreference();
  const { enabled: symbols } = usePlayerSymbols();
  const me = room.players.find(p => p.id === room.meId);
  if (!me || me.isCpu || room.status !== 'lobby') return null;
  return <fieldset disabled={busy} data-testid="panel-corner-color">
    <legend className="font-display text-2xl">Your corner colour</legend>
    <p className="mt-1 text-sm text-foreground/70">Choose before starting. Your seat stays the same. Taken colours belong to other players.</p>
    <ColorPreference preference={preference} room={room} capacity={room.capacity} disabled={busy} />
    <div className="mt-3 grid grid-cols-2 gap-2">
      {cornerColors(room.capacity).map(color => {
        const c = colorOf(color);
        const selected = colorIdentity(me.color) === color;
        const owner = room.players.find(p => p.id !== me.id && colorIdentity(p.color) === color);
        return <button key={color} type="button"
          className={`min-h-11 rounded-xl border-2 px-3 py-2 text-sm font-bold flex flex-wrap items-center gap-2 disabled:opacity-50 ${selected ? 'border-foreground bg-[#f6e9c9]' : 'border-foreground/25 bg-[#fffaf0]'}`}
          disabled={busy || !!owner || selected} aria-pressed={selected}
          aria-label={`${c.label}${symbols ? `, ${playerIdentifier(color)?.name} symbol` : ''}${selected ? ', selected' : owner ? `, taken by ${owner.name}` : ', available'}`}
          data-testid={`button-color-${c.label.toLowerCase()}`}
          onClick={() => void act({ type: 'color', color })}>
          <span aria-hidden="true" className="h-5 w-5 shrink-0 rounded-full border border-foreground/30" style={{ background: c.fill }} />
          {symbols && <PlayerSymbol color={color} />}
          {c.label}
          <span className="text-xs font-normal">{selected ? 'Selected' : owner ? 'Taken' : ''}</span>
        </button>;
      })}
    </div>
  </fieldset>;
}
