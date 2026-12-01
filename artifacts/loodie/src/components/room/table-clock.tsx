import { Pause, Play, Timer } from 'lucide-react';
import type { ActionInput, Room } from '@workspace/api-client-react';

interface Props {
  room: Room;
  secondsLeft: number | null;
  isHost: boolean;
  disabled: boolean;
  act: (d: ActionInput) => Promise<Room | null>;
}

/** Compact countdown plus host Pause/Resume. Never disabled by pause or move lock. */
export function TableClock({ room, secondsLeft, isHost, disabled, act }: Props) {
  const paused = !!room.paused;
  const pauser = room.players.find(p => p.id === room.pausedBy);
  const host = room.players.find(p => p.id === room.hostId);
  const low = secondsLeft !== null && secondsLeft <= 10 && !paused;
  const mm = secondsLeft === null ? '' : `${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, '0')}`;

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
