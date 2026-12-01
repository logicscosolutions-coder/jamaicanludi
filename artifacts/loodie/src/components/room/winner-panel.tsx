import { motion } from 'framer-motion';
import { Link } from 'wouter';
import { Home, Loader2, LogOut, RotateCcw } from 'lucide-react';
import type { ActionInput, Player, Room } from '@workspace/api-client-react';
import { PaintButton } from '@/components/paint';
import { colorOf, piecesHome } from '@/lib/game';

interface Props {
  room: Room;
  winner?: Player;
  act: (d: ActionInput) => Promise<Room | null>;
  busy: boolean;
  onLeave: () => void;
}

export function WinnerPanel({ room, winner, act, busy, onLeave }: Props) {
  const isHost = room.meId === room.hostId;
  const joined = room.players.some((p) => p.id === room.meId);
  const c = winner ? colorOf(winner.color) : colorOf('gold');
  const youWon = !!winner && winner.id === room.meId;
  const wonByHeaven = !!winner && (piecesHome(winner.pieces, room.trackLength) === 4 ||
    room.events.some(e => e.kind === 'win' && e.actorId === winner.id));
  const standings = [...room.players].sort((a, b) => piecesHome(b.pieces, room.trackLength) - piecesHome(a.pieces, room.trackLength));

  return (
    <motion.div
      initial={{ scale: 0.6, rotate: -8, opacity: 0 }}
      animate={{ scale: 1, rotate: -1.5, opacity: 1 }}
      transition={{ type: 'spring', stiffness: 160, damping: 12 }}
      className="w-full max-w-sm rounded-2xl bg-card sticker overflow-hidden"
      data-testid="panel-winner"
    >
      <div className="px-5 pt-5 pb-4 relative" style={{ background: c.fill, color: c.ink }}>
        <p className="font-mono text-[11px] uppercase tracking-[0.22em] opacity-80">{wonByHeaven ? 'All four home' : winner ? 'Won by forfeit' : 'Table closed'}</p>
        <h2 className="font-display text-4xl leading-none mt-1" data-testid="text-winner">
          {youWon ? 'You win!' : winner ? `${winner.name} wins!` : 'Game over'}
        </h2>
      </div>
      <div className="paint-stripe h-1.5" />
      <ol className="p-4 space-y-1.5">
        {standings.map((p, i) => (
          <li key={p.id} className="flex items-center gap-2 text-sm">
            <span className="font-mono w-4 text-foreground/50">{i + 1}</span>
            <span className="w-3.5 h-3.5 rounded-full border border-foreground" style={{ background: colorOf(p.color).fill }} />
            <span className="flex-1 font-semibold truncate">{p.name}</span>
            <span className="font-mono text-xs">{piecesHome(p.pieces, room.trackLength)}/4</span>
          </li>
        ))}
      </ol>
      <div className="px-4 pb-4 grid gap-2">
        {isHost ? (
          <PaintButton tone="gold" disabled={busy} onClick={() => act({ type: 'rematch' })} data-testid="button-rematch">
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <RotateCcw className="w-4 h-4" />} Run it back
          </PaintButton>
        ) : (
          <p className="text-center text-xs text-foreground/60">Waiting on the host for a rematch.</p>
        )}
        {joined ? (
          <button onClick={onLeave} disabled={busy} className="inline-flex items-center justify-center gap-2 text-sm font-semibold py-2 hover:text-[#d9342b]" data-testid="button-leave-finished">
            <LogOut className="w-4 h-4" /> Leave table
          </button>
        ) : (
          <Link href="/" className="inline-flex items-center justify-center gap-2 text-sm font-semibold py-2" data-testid="link-winner-home">
            <Home className="w-4 h-4" /> Home
          </Link>
        )}
      </div>
    </motion.div>
  );
}
