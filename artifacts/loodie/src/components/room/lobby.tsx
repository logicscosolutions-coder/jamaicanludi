import { Bot, Timer, Copy, Crown, Link2, Loader2, LogOut, Play, Plus, X } from 'lucide-react';
import type { ActionInput, Room } from '@workspace/api-client-react';
import { LudiBoard } from '@/components/ludi-board';
import { ErrorNote, PaintButton } from '@/components/paint';
import { useToast } from '@/hooks/use-toast';
import { colorOf } from '@/lib/game';
import { CornerEditor, CornerTag } from '@/components/corner-name';

interface Props {
  room: Room;
  act: (d: ActionInput) => Promise<Room | null>;
  busy: boolean;
  error: string | null;
  onLeave: () => void;
}

export function inviteUrl(code: string) {
  const base = import.meta.env.BASE_URL.replace(/\/$/, '');
  return `${window.location.origin}${base}/room/${code}`;
}

export function Lobby({ room, act, busy, error, onLeave }: Props) {
  const { toast } = useToast();
  const isHost = room.meId === room.hostId;
  const canStart = room.players.length >= 2;
  const cpuCount = room.players.filter(p => p.isCpu).length;
  const canAddCpu = isHost && room.status === 'lobby' && room.players.length < 4;
  const opensSeat = room.players.length >= room.capacity;
  const expanded = room.capacity > 4 || room.players.length > 4;

  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast({ title: `${what} copied`, description: text });
    } catch {
      toast({ title: 'Could not copy', description: text, variant: 'destructive' });
    }
  };

  return (
    <div className="grid lg:grid-cols-[1fr_420px] gap-8 lg:gap-12 pt-4 lg:pt-8 items-start">
      <div className="order-2 lg:order-1 max-w-[600px] w-full mx-auto">
        <LudiBoard players={room.players} className="w-full drop-shadow-[0_20px_26px_rgba(60,30,10,.35)]" />
        <p className="mt-3 text-center font-mono text-xs text-foreground/60" data-testid="text-board-label">
          {room.players.length <= 4
            ? 'Traditional board. Seats spread across the four arms.'
            : `Expanded ${room.players.length}-sector board, custom adaptation.`}
          {expanded && room.players.length <= 4 && ' Grows to an expanded ring once a fifth player sits.'}
        </p>
      </div>

      <div className="order-1 lg:order-2 space-y-5 rise">
        <div className="rounded-2xl bg-foreground text-[#f6e9c9] p-5 sticker">
          <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-[#f6e9c9]/60">Room code</p>
          <div className="flex items-end justify-between gap-3 mt-1">
            <span className="font-display text-6xl tracking-wider text-[#f6c218]" data-testid="text-lobby-code">
              {room.code}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2 mt-4">
            <button onClick={() => copy(room.code, 'Room code')} className="btn-press inline-flex items-center justify-center gap-2 rounded-lg bg-[#f6e9c9]/10 hover:bg-[#f6e9c9]/20 py-2.5 text-sm font-bold" data-testid="button-copy-code">
              <Copy className="w-4 h-4" /> Copy code
            </button>
            <button onClick={() => copy(inviteUrl(room.code), 'Invite link')} className="btn-press inline-flex items-center justify-center gap-2 rounded-lg bg-[#f6c218] text-[#1a1410] py-2.5 text-sm font-bold" data-testid="button-copy-link">
              <Link2 className="w-4 h-4" /> Copy invite link
            </button>
          </div>
          <p className="mt-3 font-mono text-[11px] break-all text-[#f6e9c9]/50" data-testid="text-invite-url">
            {inviteUrl(room.code)}
          </p>
        </div>

        <div className="rounded-2xl bg-card sticker p-5">
          <div className="flex items-baseline justify-between">
            <h2 className="font-display text-2xl">At the table</h2>
            <span className="font-mono text-sm text-foreground/60" data-testid="text-seat-count">
              {room.players.length}/{room.capacity}
            </span>
          </div>
          <ul className="mt-4 space-y-2">
            {Array.from({ length: room.capacity }, (_, i) => {
              const p = room.players[i];
              if (!p)
                return (
                  <li key={`empty-${i}`} className="flex items-center gap-3 rounded-xl border-2 border-dashed border-foreground/20 px-3 py-2.5 text-foreground/40 text-sm">
                    <span className="w-8 h-8 rounded-full border-2 border-dashed border-foreground/25" />
                    Open seat
                  </li>
                );
              const c = colorOf(p.color);
              return (
                <li key={p.id} className="flex items-center gap-3 rounded-xl border-2 border-foreground px-3 py-2.5 bg-[#fffaf0]" data-testid={`row-player-${p.id}`}>
                  <span className="w-8 h-8 rounded-full border-2 border-foreground grid place-items-center font-mono text-xs font-bold" style={{ background: c.fill, color: c.ink }}>
                    {p.name.slice(0, 1).toUpperCase()}
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="font-bold block truncate">{p.name}</span><CornerTag player={p} />
                    {p.isCpu && (isHost && room.status === 'lobby' ? (
                      <label className="mt-1 flex flex-wrap items-center gap-1 text-xs font-semibold">
                        Difficulty
                        <select
                          className="min-h-9 max-w-full rounded-lg border border-foreground/25 bg-card px-2 text-foreground disabled:opacity-50"
                          aria-label={`${p.name} difficulty`}
                          data-testid={`select-cpu-difficulty-${p.id}`}
                          value={p.cpuDifficulty ?? 'standard'}
                          disabled={busy}
                          onChange={e => {
                            const cpuDifficulty = e.target.value;
                            if (cpuDifficulty === 'easy' || cpuDifficulty === 'standard' || cpuDifficulty === 'hard') {
                              void act({ type: 'set_cpu_difficulty', playerId: p.id, cpuDifficulty });
                            }
                          }}
                        >
                          <option value="easy">Easy</option>
                          <option value="standard">Standard</option>
                          <option value="hard">Hard</option>
                        </select>
                      </label>
                    ) : <span className="block text-xs capitalize text-foreground/60">{p.cpuDifficulty ?? 'standard'} difficulty</span>)}
                  </span>
                  <span className="font-mono text-[11px] uppercase text-foreground/55">{c.label}</span>
                  {p.isCpu && <span className="jm-cpu-badge" aria-label="Computer player, takes automatic turns" data-testid={`badge-cpu-${p.id}`}><Bot size={12} aria-hidden="true" /> CPU</span>}
                  {p.id === room.hostId && <Crown className="w-4 h-4 text-[#b88a00]" aria-label="Host" />}
                  {p.id === room.meId && <span className="rounded-full bg-[#0f8a43] text-[#fff6e6] text-[10px] font-bold px-2 py-0.5">YOU</span>}
                  {isHost && p.isCpu && room.status === 'lobby' && <button type="button" className="jm-cpu-remove" disabled={busy} onClick={() => act({ type: 'remove_cpu', playerId: p.id })} aria-label={`Remove computer player ${p.name}`} data-testid={`button-remove-cpu-${p.id}`}><X size={15} /></button>}
                </li>
              );
            })}
          </ul>
          {isHost && (canAddCpu || cpuCount > 0) && <div className="jm-cpu-panel" data-testid="panel-cpu">
            {canAddCpu ? <button type="button" className="jm-cpu-add" disabled={busy} onClick={() => act({ type: 'add_cpu' })} data-testid="button-add-cpu">
              <Plus size={16} aria-hidden="true" /> Add computer player{opensSeat ? ' (opens an extra seat)' : ''}
            </button> : <p className="font-semibold">Your computer players are ready.</p>}
            <p>Optional. Computers take their turns automatically. Remove them before starting if friends join.</p>
            {cpuCount > 0 && <p>Easy picks random legal moves. Standard uses the original strategy. Hard also weighs blocks, capture risks, and entering home. Set each computer before starting.</p>}
          </div>}
          <div className="jm-timer-opt" data-testid="panel-timer">
            <label className="flex items-center gap-2 font-bold text-[#163b30]">
              <Timer size={15} aria-hidden="true" />
              <input type="checkbox" className="w-4 h-4 accent-[#176a4b]" checked={room.turnSeconds === 60} disabled={!isHost || busy || room.status !== 'lobby'}
                onChange={e => void act({ type: 'timer', turnSeconds: e.target.checked ? 60 : 0 })} data-testid="input-turn-timer" />
              60-second turns
            </label>
            <p>{room.turnSeconds === 60 ? 'Each turn, including both dice, gets one minute. Unused dice are skipped when time runs out.' : 'No limit. Casual, take your time.'}{!isHost && ' The host sets this.'}{isHost && ' The host can pause the table any time.'}</p>
          </div>
          {!isHost && cpuCount > 0 && <p className="mt-3 text-xs text-foreground/60">{cpuCount} computer {cpuCount === 1 ? 'player plays' : 'players play'} automatically.</p>}
        </div>

        {error && <ErrorNote testId="text-lobby-error">{error}</ErrorNote>}

        {isHost ? (
          <PaintButton tone="green" className="w-full text-lg py-4" disabled={!canStart || busy} onClick={() => act({ type: 'start' })} data-testid="button-start">
            {busy ? <Loader2 className="w-5 h-5 animate-spin" /> : <Play className="w-5 h-5" />}
            {canStart ? `Start with ${room.players.length} players` : 'Invite a friend or add a computer'}
          </PaintButton>
        ) : (
          <div className="rounded-xl border-2 border-dashed border-foreground/30 p-4 text-center text-sm font-semibold text-foreground/70" data-testid="text-waiting-host">
            Waiting for the host to start. Everyone rolls one die for first turn.
          </div>
        )}

        <div className="rounded-2xl bg-card sticker p-5" data-testid="panel-corner">
          <CornerEditor room={room} act={act} busy={busy} />
        </div>

        <button onClick={onLeave} disabled={busy} className="w-full inline-flex items-center justify-center gap-2 text-sm font-semibold text-foreground/60 hover:text-[#d9342b] py-2" data-testid="button-leave-lobby">
          <LogOut className="w-4 h-4" /> Leave room
        </button>
      </div>
    </div>
  );
}
