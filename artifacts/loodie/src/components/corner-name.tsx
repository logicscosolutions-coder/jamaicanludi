import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Check, Loader2, MapPin } from 'lucide-react';
import type { ActionInput, Player, Room } from '@workspace/api-client-react';

export const CORNER_MAX = 24;

export function cornerLabel(p: { name: string; cornerName?: string }) {
  const c = p.cornerName?.trim();
  return c ? c : p.name;
}

export function shorten(text: string, max: number) {
  return text.length > max ? `${text.slice(0, Math.max(1, max - 1)).trimEnd()}…` : text;
}

/** Inline subtitle for player lists: shows the corner only when one is set. */
export function CornerTag({ player, className }: { player: Player; className?: string }) {
  if (!player.cornerName?.trim()) return null;
  return (
    <span className={`jm-corner-tag ${className ?? ''}`} title={`Corner: ${player.cornerName}`} data-testid={`text-corner-${player.id}`}>
      <MapPin size={11} aria-hidden="true" /> <span className="truncate">{player.cornerName}</span>
    </span>
  );
}

interface EditorProps {
  room: Room;
  act: (d: ActionInput) => Promise<Room | null>;
  busy: boolean;
  compact?: boolean;
}

/** Self-only editor. Other players' corners are display-only elsewhere. */
export function CornerEditor({ room, act, busy, compact }: EditorProps) {
  const me = room.players.find((p) => p.id === room.meId);
  const [value, setValue] = useState(me?.cornerName ?? '');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const lastServer = useRef<{ id: string; corner: string } | null>(null);
  const dirty = value.trim() !== (me?.cornerName ?? '');

  useEffect(() => {
    if (!me) { lastServer.current = null; return; }
    const previous = lastServer.current;
    const corner = me.cornerName ?? '';
    // Follow a change from another tab, but never overwrite an unsaved edit.
    setValue(current => !previous || previous.id !== me.id || current.trim() === previous.corner ? corner : current);
    lastServer.current = { id: me.id, corner };
  }, [me?.id, me?.cornerName]);

  if (!me) return null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving || busy || !dirty) return;
    setSaving(true);
    setSaved(false);
    const r = await act({ type: 'corner', cornerName: value.trim() });
    setSaving(false);
    if (r) {
      const updated = r.players.find((p) => p.id === r.meId);
      setValue(updated?.cornerName ?? '');
      setSaved(true);
    }
  };

  return (
    <form onSubmit={submit} className={`jm-corner-editor ${compact ? 'is-compact' : ''}`} data-testid="form-corner">
      <label htmlFor="corner-editor-input" className="jm-corner-editor-label">
        <MapPin size={13} aria-hidden="true" /> Your corner
        <span>{value.length}/{CORNER_MAX}</span>
      </label>
      <div className="jm-corner-editor-row">
        <input
          id="corner-editor-input"
          className="jm-control"
          value={value}
          maxLength={CORNER_MAX}
          placeholder={`Blank shows "${me.name}"`}
          onChange={(e) => { setValue(e.target.value); setSaved(false); }}
          disabled={saving}
          data-testid="input-corner-editor"
        />
        <button type="submit" className="jm-corner-save" disabled={saving || busy || !dirty} data-testid="button-save-corner">
          {saving ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <Check size={15} aria-hidden="true" />}
          Save
        </button>
      </div>
      <p className="jm-corner-editor-hint" aria-live="polite">
        {saved && !dirty ? 'Saved. Everyone at the table sees it.' : 'Name it after a country, a parish, anything. Leave blank to use your name.'}
      </p>
    </form>
  );
}
