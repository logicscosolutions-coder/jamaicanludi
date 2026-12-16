import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Eye, Loader2 } from 'lucide-react';
import { getGetRoomQueryKey, useJoinRoom, type Room } from '@workspace/api-client-react';
import { LudiBoard } from '@/components/ludi-board';
import { ErrorNote, Label, PaintButton, PaintInput } from '@/components/paint';
import { colorOf, errorMessage } from '@/lib/game';
import { playerName } from '@/lib/saved-games';
import { COLORS } from '@workspace/ludi-engine';
import { ColorPreference } from '@/components/color-preference';
import { useColorPreference } from '@/hooks/use-color-preference';
import { useRoomVisit } from '@/hooks/use-room-visit';
import { joinFailureOutcome, reportInvitationEvent } from '@/lib/invitation-analytics';
import { reportColorPreferenceEntry } from '@/lib/color-preference';
import { AccountSavePrompt } from '@/components/auth/account-save-prompt';
import { useAccountDisplayName } from '@/hooks/use-account';

export function JoinForm({ room, onSpectate }: { room: Room; onSpectate?: () => void }) {
  const qc = useQueryClient();
  const join = useJoinRoom();
  const preference = useColorPreference();
  const accountDisplayName = useAccountDisplayName();
  const [name, setName] = useState(playerName);
  const nameEditedRef = useRef(false);
  useEffect(() => {
    if (!nameEditedRef.current && !name.trim() && accountDisplayName) {
      setName(accountDisplayName);
    }
  }, [accountDisplayName, name]);
  const [corner, setCorner] = useState('');
  const { capture, error, setError } = useRoomVisit(room.code);
  const full = room.players.length >= room.capacity;
  const host = room.players.find((p) => p.id === room.hostId);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const isCurrent = capture();
    setError(null);
    const n = name.trim();
    if (!n) return setError('Type a name so the table knows who you are.');
    try { localStorage.setItem('loodie:name', n); } catch { /* A nickname is optional local preference. */ }
    const preferredColor = COLORS.find(color => color === preference.color);
    try {
      const r = await join.mutateAsync({ code: room.code, data: { name: n, cornerName: corner.trim() || undefined,
        preferredColor } });
      reportColorPreferenceEntry(preferredColor, r, 'invite_join');
      if (isCurrent()) qc.setQueryData(getGetRoomQueryKey(room.code), r);
      reportInvitationEvent('ludi_invite_join', r.meId && r.players.some(p => p.id === r.meId) ? 'success' : 'unverified');
    } catch (err) {
      reportInvitationEvent('ludi_invite_join', joinFailureOutcome(err));
      setError(errorMessage(err), isCurrent);
    }
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-10 items-center pt-6 md:pt-12 rise">
      <div className="min-w-0 order-2 md:order-1">
        <p className="font-mono text-xs uppercase tracking-[0.22em] text-foreground/60">
          You've been invited to room <span className="text-foreground font-bold" data-testid="text-room-code">{room.code}</span>
        </p>
        <h1 className="font-display text-5xl leading-[0.95] mt-3 break-words">{full ? 'This table is full.' : host ? `Join ${host.name}'s table.` : 'Join this table.'}</h1>
        <div className="mt-5 flex flex-wrap gap-2" data-testid="list-seated">
          {room.players.map((p) => (
            <span key={p.id} className="inline-flex items-center gap-2 rounded-full border-2 border-foreground bg-card px-3 py-1 text-sm font-semibold">
              <span className="w-3 h-3 rounded-full border border-foreground" style={{ background: colorOf(p.color).fill }} />
              {p.name}
              {p.cornerName && <span className="font-normal text-foreground/60 truncate max-w-[10rem]" title={p.cornerName}>· {p.cornerName}</span>}
            </span>
          ))}
          <span className="font-mono text-sm text-foreground/60 self-center">
            {room.players.length} of {room.capacity} seated
          </span>
        </div>

        {full ? (
          <div className="mt-8 space-y-4">
            <ErrorNote testId="text-room-full">All {room.capacity} seats are filled. You can still pull up a chair and watch the game live from the verandah.</ErrorNote>
            {onSpectate && (
              <PaintButton type="button" tone="gold" onClick={onSpectate} data-testid="button-spectate-lobby">
                <Eye className="w-5 h-5" /> Watch as spectator
              </PaintButton>
            )}
          </div>
        ) : (
          <form onSubmit={submit} className="mt-8 rounded-2xl bg-card sticker p-5 max-w-md" data-testid="form-join">
            <Label htmlFor="join-name">Your name</Label>
            <PaintInput id="join-name" value={name} maxLength={24} onChange={(e) => { nameEditedRef.current = true; setName(e.target.value); }} placeholder="e.g. Uncle Desmond" data-testid="input-join-name" autoFocus />
            <div className="mt-4">
              <Label htmlFor="join-corner">Corner name <span className="font-normal text-foreground/50">(optional)</span></Label>
              <PaintInput id="join-corner" value={corner} maxLength={24} onChange={(e) => setCorner(e.target.value)} placeholder="A country, a parish, anything" data-testid="input-join-corner" />
              <p className="mt-1 text-[11px] text-foreground/50">Shown on your corner of the board. Blank uses your name.</p>
            </div>
            <ColorPreference preference={preference} capacity={room.capacity} room={room} disabled={join.isPending} />
            <AccountSavePrompt variant="entry" className="mt-4" />
            {error && (
              <div className="mt-3">
                <ErrorNote testId="text-join-error">{error}</ErrorNote>
              </div>
            )}
            <PaintButton type="submit" tone="green" className="mt-4 w-full" disabled={join.isPending} data-testid="button-join">
              {join.isPending ? <Loader2 className="w-5 h-5 animate-spin" /> : <ArrowRight className="w-5 h-5" />}
              Sit down
            </PaintButton>
            {onSpectate && (
              <button
                type="button"
                onClick={onSpectate}
                data-testid="button-spectate-lobby"
                className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-foreground/20 bg-background/70 px-4 py-2 text-xs font-extrabold text-[#163b30] hover:border-[#156a4b] hover:bg-[#eef9f1] transition-colors cursor-pointer"
              >
                <Eye className="w-4 h-4" aria-hidden="true" /> Just watching? Spectate from the verandah
              </button>
            )}
          </form>
        )}
      </div>
      <div className="order-1 md:order-2 max-w-[460px] w-full mx-auto">
        <LudiBoard players={room.players} className="w-full rotate-2 drop-shadow-[0_20px_26px_rgba(60,30,10,.35)]" />
      </div>
    </div>
  );
}
