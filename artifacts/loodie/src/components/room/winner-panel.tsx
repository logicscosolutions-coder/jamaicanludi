import { Link } from 'wouter';
import { Home, Loader2, LogOut, RotateCcw } from 'lucide-react';
import type { ActionInput, Player, Room } from '@workspace/api-client-react';
import { PaintButton } from '@/components/paint';
import { Standings } from './standings';
import { ResultHeader } from './result-header';
import './results.css';

interface Props {
  room: Room;
  winner?: Player;
  act: (d: ActionInput) => Promise<Room | null>;
  busy: boolean;
  onLeave: () => void;
}

export function WinnerPanel({ room, act, busy, onLeave }: Props) {
  const isHost = room.meId === room.hostId;
  const joined = room.players.some((p) => p.id === room.meId);
  return (
    <section className="wp sticker" data-testid="panel-winner">
      <ResultHeader room={room} />
      <div className="paint-stripe h-1.5" />
      <Standings room={room} />
      <div className="wp-actions">
        {isHost ? (
          <PaintButton tone="gold" disabled={busy} onClick={() => act({ type: 'rematch' })} data-testid="button-rematch">
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <RotateCcw className="w-4 h-4" />} Run it back
          </PaintButton>
        ) : (
          <p className="text-center text-xs text-foreground/60">Waiting on the host for a rematch.</p>
        )}
        {joined ? (
          <button onClick={onLeave} disabled={busy} className="inline-flex items-center justify-center gap-2 text-sm font-semibold py-2 min-h-[44px] hover:text-[#d9342b]" data-testid="button-leave-finished">
            <LogOut className="w-4 h-4" /> Leave table
          </button>
        ) : (
          <Link href="/" className="inline-flex items-center justify-center gap-2 text-sm font-semibold py-2 min-h-[44px]" data-testid="link-winner-home">
            <Home className="w-4 h-4" /> Home
          </Link>
        )}
      </div>
    </section>
  );
}
