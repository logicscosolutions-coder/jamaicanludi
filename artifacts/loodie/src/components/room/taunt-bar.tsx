import { useState, type FormEvent } from 'react';
import { Flame, MessageCircle, Volume2, VolumeX, X } from 'lucide-react';
import type { ActionInput, Room } from '@workspace/api-client-react';
import { presetsForContext, TAUNT_PHRASE_MAX, TAUNT_PRESETS, type TauntCategory } from '@workspace/ludi-engine';
import { Label, PaintButton, PaintInput } from '@/components/paint';

export function TauntBar({
  suggested,
  coolingDown,
  cooldownSec,
  busy,
  voiceEnabled = true,
  onToggleVoice,
  onSend,
  onDismissSuggestion,
}: {
  suggested: TauntCategory | null;
  coolingDown: boolean;
  cooldownSec: number;
  busy: boolean;
  voiceEnabled?: boolean;
  onToggleVoice?: () => void;
  onSend: (tauntId: string) => void;
  onDismissSuggestion: () => void;
}) {
  const [open, setOpen] = useState(false);
  const showContextual = suggested !== null && !open;
  const presets = showContextual ? presetsForContext(suggested) : TAUNT_PRESETS;

  return (
    <div className="rounded-2xl bg-card sticker p-3.5" data-testid="panel-taunts">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setOpen(v => !v)}
          className="inline-flex items-center gap-2 text-sm font-bold text-[#163b30]"
          data-testid="button-toggle-taunts"
        >
          {showContextual ? <Flame className="w-4 h-4 text-[#d9342b]" aria-hidden="true" /> : <MessageCircle className="w-4 h-4 text-[#0f8a43]" aria-hidden="true" />}
          {showContextual
            ? suggested === 'kill' ? 'Nice kill! Send a taunt' : suggested === 'heaven' ? 'Heaven! Celebrate' : 'Block formed! React'
            : open ? 'Hide taunts' : 'Send a taunt'}
        </button>
        <div className="flex items-center gap-2">
          {coolingDown && <span className="font-mono text-[11px] text-foreground/60">Wait {cooldownSec}s</span>}
          {onToggleVoice && (
            <button
              type="button"
              onClick={onToggleVoice}
              aria-pressed={voiceEnabled}
              aria-label={voiceEnabled ? 'Mute voice reactions' : 'Enable voice reactions'}
              data-testid="button-toggle-voice-reactions"
              className="inline-flex items-center gap-1 rounded-full border border-foreground/20 px-2 py-0.5 text-[11px] font-semibold text-foreground/75 hover:bg-[#eaf7ee]"
            >
              {voiceEnabled ? <Volume2 className="w-3 h-3 text-[#0f8a43]" aria-hidden="true" /> : <VolumeX className="w-3 h-3 text-foreground/45" aria-hidden="true" />}
              {voiceEnabled ? 'Voice on' : 'Voice muted'}
            </button>
          )}
          {showContextual && (
            <button type="button" onClick={onDismissSuggestion} aria-label="Dismiss taunt suggestions" className="p-1 text-foreground/50 hover:text-foreground">
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {(showContextual || open) && (
        <div className="mt-2.5 flex flex-wrap gap-1.5" data-testid="list-taunt-presets">
          {presets.map(preset => (
            <button
              key={preset.id}
              type="button"
              disabled={busy || coolingDown}
              onClick={() => {
                onSend(preset.id);
                setOpen(false);
              }}
              data-testid={`button-taunt-${preset.id}`}
              className="inline-flex items-center gap-1.5 rounded-full border-2 border-foreground/20 bg-[#fffaf0] px-3 py-1.5 text-xs font-bold text-[#163b30] hover:border-[#0f8a43] hover:bg-[#eaf7ee] disabled:opacity-45 transition-colors"
            >
              <span aria-hidden="true">{preset.badge}</span>
              <span>{preset.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const KILL_SUGGESTIONS = ['Backside!', 'Cock-a-faat!', 'Back to base!', 'Lick shot!', 'Go siddung!'];
const HEAVEN_SUGGESTIONS = ['Gone a Heaven!', 'Wicked!', 'Touch down!', 'Yard champion!'];

export function CatchphraseEditor({
  room,
  act,
  busy,
}: {
  room: Room;
  act: (d: ActionInput) => Promise<Room | null>;
  busy: boolean;
}) {
  const me = room.players.find(p => p.id === room.meId);
  const [killTaunt, setKillTaunt] = useState(me?.killTaunt ?? '');
  const [heavenTaunt, setHeavenTaunt] = useState(me?.heavenTaunt ?? '');
  const [saved, setSaved] = useState(false);

  if (!me) return null;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaved(false);
    const updated = await act({ type: 'taunt_phrase', killTaunt: killTaunt.trim(), heavenTaunt: heavenTaunt.trim() });
    if (updated) setSaved(true);
  }

  return (
    <details className="rounded-2xl bg-card sticker p-5" data-testid="panel-catchphrases">
      <summary className="cursor-pointer font-display text-xl text-[#163b30] select-none">
        Your Kill &amp; Heaven catchphrases <span className="font-sans text-xs font-normal text-foreground/60">(optional)</span>
      </summary>
      <form onSubmit={submit} className="mt-3 space-y-3">
        <div>
          <Label htmlFor="input-kill-taunt">When you make a Kill</Label>
          <PaintInput
            id="input-kill-taunt"
            value={killTaunt}
            maxLength={TAUNT_PHRASE_MAX}
            onChange={e => { setKillTaunt(e.target.value); setSaved(false); }}
            placeholder="e.g. Back to base!"
            data-testid="input-kill-taunt"
          />
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {KILL_SUGGESTIONS.map(s => (
              <button key={s} type="button" onClick={() => { setKillTaunt(s); setSaved(false); }} className="rounded-full border border-foreground/20 px-2.5 py-0.5 text-[11px] font-semibold text-foreground/70 hover:bg-[#eaf7ee]">
                {s}
              </button>
            ))}
          </div>
        </div>
        <div>
          <Label htmlFor="input-heaven-taunt">When you reach Heaven</Label>
          <PaintInput
            id="input-heaven-taunt"
            value={heavenTaunt}
            maxLength={TAUNT_PHRASE_MAX}
            onChange={e => { setHeavenTaunt(e.target.value); setSaved(false); }}
            placeholder="e.g. Gone a Heaven!"
            data-testid="input-heaven-taunt"
          />
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {HEAVEN_SUGGESTIONS.map(s => (
              <button key={s} type="button" onClick={() => { setHeavenTaunt(s); setSaved(false); }} className="rounded-full border border-foreground/20 px-2.5 py-0.5 text-[11px] font-semibold text-foreground/70 hover:bg-[#eaf7ee]">
                {s}
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-3">
          <PaintButton type="submit" tone="gold" disabled={busy} className="px-4 py-2 text-sm" data-testid="button-save-catchphrases">
            Save catchphrases
          </PaintButton>
          {saved && <span role="status" className="text-xs font-bold text-[#0f8a43]">Saved for this table</span>}
        </div>
      </form>
    </details>
  );
}
