import { useId } from 'react';
import type { Room } from '@workspace/api-client-react';
import { COLORS } from '@workspace/ludi-engine';
import { colorOf } from '@/lib/game';
import { colorPreferenceMessage } from '@/lib/color-preference';
import { useColorPreference } from '@/hooks/use-color-preference';

export function ColorPreference({ preference, capacity, room, disabled }: {
  preference: ReturnType<typeof useColorPreference>;
  capacity?: number;
  room?: Room;
  disabled?: boolean;
}) {
  const id = useId();
  return <div className="my-4 text-sm" data-testid="panel-color-preference">
    <label htmlFor={id} className="jm-label">Preferred corner colour <span>Optional</span></label>
    <select id={id} className="jm-control mt-2 w-full" value={preference.color} disabled={disabled}
      aria-describedby={`${id}-help ${id}-status`} data-testid="select-preferred-color"
      onChange={event => preference.choose(event.target.value)}>
      <option value="">No preference</option>
      {COLORS.map(color => <option key={color} value={color}>{colorOf(color).label}</option>)}
    </select>
    <p id={`${id}-help`} className="mt-2 text-xs text-foreground/70">Remembered only in this browser for new tables. This does not move seats, change your current colour, or affect practice saves.</p>
    <p id={`${id}-status`} role="status" className="mt-2 text-xs text-foreground/80" data-testid="text-color-preference-status">
      {colorPreferenceMessage(preference.color, capacity, room)}
    </p>
    {preference.error && <p role="alert" className="mt-2 text-xs text-red-800" data-testid="text-color-preference-error">{preference.error}</p>}
  </div>;
}

export function FixedGameColorPreference({ room }: { room: Room }) {
  const preference = useColorPreference();
  if (!preference.color) return null;
  return <p className="my-3 rounded-xl bg-[#f6c218]/20 p-3 text-sm" role="status" data-testid="text-fixed-color-preference">
    {colorPreferenceMessage(preference.color, room.capacity, room)}
  </p>;
}
