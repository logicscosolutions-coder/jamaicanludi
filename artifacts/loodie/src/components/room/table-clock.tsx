import { Pause, Play, Timer } from 'lucide-react';
import type { ActionInput, Room } from '@workspace/api-client-react';

interface Props {
  room: Room;
  secondsLeft: number | null;
  isHost: boolean;
  disabled: boolean;
  act: (d: ActionInput) => Promise<Room | null>;
  /** Inline mode for embedding inside the unified turn bar. */
  inline?: boolean;
}

/** Compact countdown plus host Pause/Resume. Never disabled by pause or move lock. */
export function TableClock({ room, secondsLeft, isHost, disabled, act, inline = false }: Props) {
  const paused = !!room.paused;
  const pauser = room.players.find(p => p.id === room.pausedBy);
  const host = room.players.find(p => p.id === room.hostId);
  const low = secondsLeft !== null && secondsLeft <= 10 && !paused;
  const mm = secondsLeft === null ? '' : `${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, '0')}`;

  if (inline) {
    return (
      <div className="flex items-center gap-1.5 shrink-0" data-paused={paused || undefined}>
        {secondsLeft !== null && (
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums ${
              low ? 'bg-[#e9785d] text-[#1c140e]' : 'bg-[#163b30]/90 text-[#f6c218]'
            }`}
            aria-label={paused ? `Turn clock paused at ${secondsLeft} seconds` : `About ${secondsLeft} seconds left this turn`}
            data-testid="timer-countdown"
          >
            <Timer size={12} aria-hidden="true" />
            {secondsLeft === 0 && !paused ? 'Time' : mm}
          </span>
        )}
        {isHost && (paused ? (
          <button
            type="button"
            className="inline-flex items-center gap-1 rounded-lg bg-[#163b30] px-2.5 py-1 text-[11px] font-extrabold text-[#fffdf5] shadow-xs hover:bg-[#0e2a22] disabled:opacity-50 cursor-pointer"
            disabled={disabled}
            onClick={() => void act({ type: 'resume' })}
            data-testid="button-resume"
          >
            <Play size={12} aria-hidden="true" /> Resume
          </button>
        ) : (
          <button
            type="button"
            className="inline-flex items-center gap-1 rounded-lg bg-black/15 px-2.5 py-1 text-[11px] font-extrabold text-current hover:bg-black/25 disabled:opacity-50 cursor-pointer"
            disabled={disabled}
            onClick={() => void act({ type: 'pause' })}
            data-testid="button-pause"
          >
            <Pause size={12} aria-hidden="true" /> Pause
          </button>
        ))}
      </div>
    );
  }

  return <div className="jm-clock" data-paused={paused || undefined}>
    {secondsLeft !== null && <span className="jm-clock-time" data-low={low || undefined}
      aria-label={paused ? `Turn clock paused at ${secondsLeft} seconds` : `About ${secondsLeft} seconds left this turn`}
      data-testid="timer-countdown">
      <Timer size={14} aria-hidden="true" />{secondsLeft === 0 && !paused ? 'Time' : mm}
    </span>}
    {secondsLeft === null && !paused && <span className="jm-clock-calm">No time limit</span>}
    {paused && <p className="jm-clock-paused" role="status" data-testid="text-game-paused">
      <strong>Paused{pauser ? ` by ${pauser.name}` : ''}.</strong> {isHost ? 'Resume when everyone is ready.' : `Waiting for ${host?.name ?? 'the host'} to resume.`}
    </p>}
    {isHost && (paused
      ? <button type="button" className="jm-clock-btn jm-clock-resume" disabled={disabled} onClick={() => void act({ type: 'resume' })} data-testid="button-resume"><Play size={14} aria-hidden="true" /> Resume</button>
      : <button type="button" className="jm-clock-btn" disabled={disabled} onClick={() => void act({ type: 'pause' })} data-testid="button-pause"><Pause size={14} aria-hidden="true" /> Pause</button>)}
  </div>;
}

export function PausedBanner({ room, isHost }: { room: Room; isHost: boolean }) {
  if (!room.paused) return null;
  const pauser = room.players.find(p => p.id === room.pausedBy);
  const host = room.players.find(p => p.id === room.hostId);
  return (
    <p
      className="border-b border-[#e2c98f] bg-[#f7eed9] px-3 py-1.5 text-xs text-[#684d27]"
      role="status"
      data-testid="text-game-paused"
    >
      <strong className="text-[#163b30]">Paused{pauser ? ` by ${pauser.name}` : ''}.</strong>{' '}
      {isHost ? 'Tap Resume when everyone is ready.' : `Waiting for ${host?.name ?? 'the host'} to resume.`}
    </p>
  );
}
