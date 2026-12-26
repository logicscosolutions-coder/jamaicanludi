import { useState } from 'react';
import { Pencil } from 'lucide-react';
import { GAME_NAME_MAX, gameName, saveGameName } from '@/lib/game-names';

export function GameName({ code }: { code: string }) {
  const [name, setName] = useState(() => gameName(code));
  const [draft, setDraft] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  if (draft === null) {
    return (
      <div className="my-1 flex flex-wrap items-center gap-x-2">
        {name && <strong className="text-base font-extrabold text-[#142622] break-words" data-testid={`text-game-name-${code}`}>{name}</strong>}
        <button type="button" className="inline-flex items-center gap-1 py-1 text-xs font-bold text-[#156a4b] underline" onClick={() => setDraft(name)} data-testid={`button-name-game-${code}`}>
          <Pencil size={11} aria-hidden="true" /> {name ? 'Rename' : 'Name this game'}
        </button>
      </div>
    );
  }
  return (
    <form className="my-1.5 flex flex-wrap items-center gap-2" onSubmit={e => {
      e.preventDefault();
      if (!saveGameName(code, draft)) { setFailed(true); return; }
      setName(gameName(code)); setDraft(null); setFailed(false);
    }}>
      <input autoFocus value={draft} maxLength={GAME_NAME_MAX} onChange={e => setDraft(e.target.value)} aria-label="Name for this game" placeholder="Sunday with Auntie" className="min-w-0 flex-1 rounded-lg border border-[#163b30]/30 bg-white px-2.5 py-1.5 text-base" />
      <button type="submit" className="rounded-lg bg-[#156a4b] px-3 py-1.5 text-xs font-extrabold text-[#fffdf5]">Save</button>
      <button type="button" className="text-xs underline" onClick={() => setDraft(null)}>Cancel</button>
      <p className="w-full text-[11px] text-[#4a625b]">{failed ? 'This browser would not save the name.' : 'Only you see this name, on this device.'}</p>
    </form>
  );
}
