import { Link } from 'wouter';
import { useState } from 'react';
import { Home, Loader2, LogOut, RotateCcw, Share2 } from 'lucide-react';
import type { ActionInput, Player, Room } from '@workspace/api-client-react';
import { PaintButton } from '@/components/paint';
import { Standings } from './standings';
import { ResultHeader } from './result-header';
import { canShareResult } from './result-model';
import { ResultShareDialog } from './result-share-dialog';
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
  const [shareOpen, setShareOpen] = useState(false);
  const [shareKey, setShareKey] = useState(0);
  return (
    <section className="wp sticker" data-testid="panel-winner">
      <ResultHeader room={room} />
      <div className="paint-stripe h-1.5" />
      <Standings room={room} />
      <div className="wp-actions">
        {canShareResult(room) && (
          <PaintButton tone="paper" className="min-h-[44px]" onClick={() => { setShareKey(k => k + 1); setShareOpen(true); }} data-testid="button-open-share-result">
            <Share2 className="w-4 h-4" /> Share result
          </PaintButton>
        )}
        {shareOpen && <ResultShareDialog key={shareKey} room={room} open={shareOpen} onOpenChange={setShareOpen} />}
        {isHost ? (
          <PaintButton tone="gold" disabled={busy} onClick={() => act({ type: 'rematch' })} data-testid="button-rematch">
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <RotateCcw className="w-4 h-4" />} Run it back
          </PaintButton>
        ) : (
          <p className="text-center text-xs text-foreground/60">Waiting on the host for a rematch.</p>
        )}
        {joined ? (
          <div className="flex flex-wrap items-center justify-center gap-4">
            <Link href="/" className="inline-flex items-center justify-center gap-2 text-sm font-semibold py-2 min-h-[44px]" data-testid="link-winner-home">
              <Home className="w-4 h-4" /> Home
            </Link>
            <button onClick={onLeave} disabled={busy} className="inline-flex items-center justify-center gap-2 text-sm font-semibold py-2 min-h-[44px] hover:text-[#d9342b]" data-testid="button-leave-finished">
              <LogOut className="w-4 h-4" /> Leave table
            </button>
          </div>
        ) : (
          <Link href="/" className="inline-flex items-center justify-center gap-2 text-sm font-semibold py-2 min-h-[44px]" data-testid="link-winner-home">
            <Home className="w-4 h-4" /> Home
          </Link>
        )}
      </div>
    </section>
  );
}
