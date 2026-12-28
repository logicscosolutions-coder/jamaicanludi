import { Bot, Timer, Crown, Loader2, LogOut, Play, Plus, Shield, Trophy, UserCheck, X } from 'lucide-react';
import type { ActionInput, Room } from '@workspace/api-client-react';
import { LudiBoard } from '@/components/ludi-board';
import { TableScore } from '@/components/room/table-score';
import { ErrorNote, PaintButton } from '@/components/paint';
import { colorOf } from '@/lib/game';
import { CornerEditor, CornerTag } from '@/components/corner-name';
import { CatchphraseEditor } from '@/components/room/taunt-bar';
import { ShareInvite } from '@/components/room/share-invite';
import { ColorPicker } from '@/components/room/color-picker';
import { MAX_PLAYERS } from '@workspace/ludi-engine';
import { PlayerSymbol } from '@/components/player-symbol';
import { usePlayerSymbols } from '@/hooks/use-player-symbols';
import { AdSlot } from '@/components/ads/ad-slot';
import { NotifyMe } from '@/components/notify-me';
import type { LobbyArrivals } from '@/hooks/use-lobby-arrivals';

interface Props {
  room: Room;
  act: (d: ActionInput) => Promise<Room | null>;
  busy: boolean;
  error: string | null;
  onLeave: () => void;
  arrivals?: LobbyArrivals;
}

export function Lobby({ room, act, busy, error, onLeave, arrivals }: Props) {
  const { enabled: symbols } = usePlayerSymbols();
  const isHost = room.meId === room.hostId;
  const host = room.players.find(p => p.id === room.hostId);
  const overLimit = room.capacity > MAX_PLAYERS || room.players.length > MAX_PLAYERS;
  const canStart = room.players.length >= 2 && !overLimit;
  const newCapacity = Math.min(room.capacity, MAX_PLAYERS);
  const cpuCount = room.players.filter(p => p.isCpu).length;
  const canAddCpu = isHost && room.status === 'lobby' && room.players.length < 4;
  const opensSeat = room.players.length >= room.capacity;
  const expanded = overLimit;

  const inviteCard = (
    <div className="rounded-2xl bg-foreground text-[#f6e9c9] p-5 sticker">
      <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-[#f6e9c9]/60">Room code</p>
      <div className="flex items-end justify-between gap-3 mt-1">
        <span className="font-display text-6xl tracking-wider text-[#f6c218]" data-testid="text-lobby-code">
          {room.code}
        </span>
      </div>
      <div className="mt-3"><ShareInvite code={room.code} /></div>
    </div>
  );

  return (
    <div className="grid lg:grid-cols-[1fr_420px] gap-8 lg:gap-12 pt-4 lg:pt-8 items-start">
      <div className="order-2 lg:order-1 max-w-[600px] w-full mx-auto">
        <LudiBoard players={room.players} className="w-full drop-shadow-[0_20px_26px_rgba(60,30,10,.35)]" />
        <p className="mt-3 text-center font-mono text-xs text-foreground/60" data-testid="text-board-label">
          {overLimit
            ? 'Unsupported older table. This room is no longer playable.'
            : 'Traditional board. Seats spread across the four arms.'}
        </p>
        <AdSlot placement="lobby" format="rectangle" />
      </div>

      <div className="order-1 lg:order-2 space-y-5 rise">
        <TableScore room={room} />
        <NotifyMe />
        {arrivals?.banner && (
          <div
            role="status"
            aria-live="polite"
            data-testid="banner-player-joined"
            className="rounded-2xl border-2 border-[#0f8a43] bg-[#eaf7ee] text-[#113d27] p-4 sticker flex items-start gap-3"
          >
            <span className="mt-0.5 w-8 h-8 rounded-full bg-[#0f8a43] text-[#fff6e6] grid place-items-center shrink-0">
              <UserCheck className="w-4 h-4" aria-hidden="true" />
            </span>
            <div className="flex-1 min-w-0">
              <p className="font-bold text-sm leading-snug">{arrivals.banner.headline}</p>
              <p className="text-xs text-[#113d27]/80 mt-0.5">
                {room.players.length}/{newCapacity} seated
                {isHost && canStart ? ' · Ready whenever you want to start.' : host ? ` · Waiting for ${host.name} to start.` : '.'}
              </p>
            </div>
            <button
              type="button"
              onClick={arrivals.dismiss}
              aria-label="Dismiss join notification"
              className="p-1 rounded-lg text-[#113d27]/60 hover:text-[#113d27]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {isHost ? inviteCard : (
          <div className="rounded-2xl border-2 border-[#0f8a43] bg-[#eaf7ee] text-[#113d27] p-4 text-sm font-semibold flex items-center gap-3" data-testid="text-waiting-host">
            <span className="w-2.5 h-2.5 rounded-full bg-[#0f8a43] animate-pulse shrink-0" aria-hidden="true" />
            <span>You’re seated. Waiting for {host ? host.name : 'the host'} to start. Everyone stays in base until they roll their own six.</span>
          </div>
        )}

        <div className="rounded-2xl bg-card sticker p-5">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="font-display text-2xl">At the table</h2>
            <span className="font-mono text-sm text-foreground/60" data-testid="text-seat-count">
              {room.players.length}/{newCapacity}
            </span>
          </div>
          {isHost && (
            <p className="mt-1.5 flex items-center gap-2 text-xs font-semibold text-foreground/70" data-testid="text-lobby-live-status">
              <span className={`w-2 h-2 rounded-full shrink-0 ${canStart ? 'bg-[#0f8a43]' : 'bg-[#f6c218] animate-pulse'}`} aria-hidden="true" />
              {canStart
                ? `${room.players.length} players ready. Start now or wait for more friends.`
                : 'Waiting for friends to join… They will appear here automatically.'}
            </p>
          )}
          <ul className="mt-4 space-y-2">
            {Array.from({ length: Math.max(newCapacity, room.players.length) }, (_, i) => {
              const p = room.players[i];
              if (!p)
                return (
                  <li key={`empty-${i}`} className="flex items-center gap-3 rounded-xl border-2 border-dashed border-foreground/20 px-3 py-2.5 text-foreground/40 text-sm">
                    <span className="w-8 h-8 rounded-full border-2 border-dashed border-foreground/25" />
                    Open seat
                  </li>
                );
              const c = colorOf(p.color);
              const justJoined = arrivals?.recentIds.has(p.id) ?? false;
              return (
                <li
                  key={p.id}
                  className={`flex items-center gap-3 rounded-xl border-2 px-3 py-2.5 transition-colors ${
                    justJoined ? 'border-[#0f8a43] bg-[#eaf7ee]' : 'border-foreground bg-[#fffaf0]'
                  }`}
                  data-testid={`row-player-${p.id}`}
                >
                  <span className="w-8 h-8 rounded-full border-2 border-foreground grid place-items-center font-mono text-xs font-bold" style={{ background: c.fill, color: c.ink }}>
                    {symbols ? <PlayerSymbol color={p.color} /> : p.name.slice(0, 1).toUpperCase()}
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
                  {justJoined && <span className="rounded-full bg-[#f6c218] text-[#1a1410] text-[10px] font-bold px-2 py-0.5" data-testid={`badge-joined-${p.id}`}>JOINED</span>}
                  {p.isCpu && <span className="jm-cpu-badge" aria-label="Computer player, takes automatic turns" data-testid={`badge-cpu-${p.id}`}><Bot size={12} aria-hidden="true" /> CPU</span>}
                  {p.id === room.hostId && <Crown className="w-4 h-4 text-[#b88a00]" aria-label="Host" />}
                  {p.id === room.meId && <span className="rounded-full bg-[#0f8a43] text-[#fff6e6] text-[10px] font-bold px-2 py-0.5">YOU</span>}
                  {isHost && p.isCpu && room.status === 'lobby' && <button type="button" className="jm-cpu-remove" disabled={busy} onClick={() => act({ type: 'remove_cpu', playerId: p.id })} aria-label={`Remove computer player ${p.name}`} data-testid={`button-remove-cpu-${p.id}`}><X size={15} /></button>}
                </li>
              );
            })}
          </ul>

          {isHost && (
            <div className="mt-4">
              {error && <div className="mb-3"><ErrorNote testId="text-lobby-error">{error}</ErrorNote></div>}
              <PaintButton tone="green" className="w-full text-lg py-4" disabled={!canStart || busy} onClick={() => act({ type: 'start' })} data-testid="button-start">
                {busy ? <Loader2 className="w-5 h-5 animate-spin" /> : <Play className="w-5 h-5" />}
                {overLimit ? 'Six-player maximum for new rounds' : canStart ? `Start with ${room.players.length} players` : 'Invite a friend or add a computer'}
              </PaintButton>
            </div>
          )}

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
          <div className="jm-timer-opt" data-testid="panel-home-entrance-block">
            <label className="flex items-center gap-2 font-bold text-[#163b30]">
              <Shield size={15} aria-hidden="true" />
              <input type="checkbox" className="w-4 h-4 accent-[#176a4b]" checked={room.homeEntranceBlock === true} disabled={!isHost || busy || room.status !== 'lobby'}
                onChange={e => void act({ type: 'home_entrance_block', homeEntranceBlock: e.target.checked })} data-testid="input-home-entrance-block" />
              Home Entrance Block rule
            </label>
            <p>{room.homeEntranceBlock
              ? 'Form a block of at least two pieces on your home entrance square first to unlock your home lane. Exact count still required for Heaven.'
              : 'Off: any piece can turn straight into its home lane after a lap.'}{room.homeEntranceBlock && ' On by default for new games.'}{!isHost && ' The host sets this.'}</p>
          </div>
          <div className="jm-timer-opt" data-testid="panel-first-place-wins">
            <label className="flex items-center gap-2 font-bold text-[#163b30]">
              <Trophy size={15} aria-hidden="true" />
              <input type="checkbox" className="w-4 h-4 accent-[#176a4b]" checked={room.firstPlaceWins === true} disabled={!isHost || busy || room.status !== 'lobby'}
                onChange={e => void act({ type: 'first_place_wins', firstPlaceWins: e.target.checked })} data-testid="input-first-place-wins" />
              First place ends the game
            </label>
            <p>{room.firstPlaceWins
              ? 'The first player to bring all four pieces to Heaven wins, and remaining players are ranked by board progress.'
              : 'Off by default: after 1st place, keep playing for remaining places — or the host can end the game anytime after 1st place.'}{!isHost && ' The host sets this.'}</p>
          </div>
          {!isHost && cpuCount > 0 && <p className="mt-3 text-xs text-foreground/60">{cpuCount} computer {cpuCount === 1 ? 'player plays' : 'players play'} automatically.</p>}
        </div>

        <div className="rounded-2xl bg-card sticker p-5">
          <ColorPicker room={room} act={act} busy={busy} />
        </div>

        {overLimit && <p role="status" className="rounded-xl border border-foreground/20 bg-card p-4 text-sm" data-testid="text-legacy-lobby">
          This older table is no longer playable because Jamaican Ludi supports up to four players. Its saved data and rankings have not been deleted.
        </p>}
        {!isHost && error && <ErrorNote testId="text-lobby-error">{error}</ErrorNote>}

        <div className="rounded-2xl bg-card sticker p-5" data-testid="panel-corner">
          <CornerEditor room={room} act={act} busy={busy} />
        </div>

        <CatchphraseEditor room={room} act={act} busy={busy} />

        {!isHost && inviteCard}

        <button onClick={onLeave} disabled={busy} className="w-full inline-flex items-center justify-center gap-2 text-sm font-semibold text-foreground/60 hover:text-[#d9342b] py-2" data-testid="button-leave-lobby">
          <LogOut className="w-4 h-4" /> Leave room
        </button>
      </div>
    </div>
  );
}
