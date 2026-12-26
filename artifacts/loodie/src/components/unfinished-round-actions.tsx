import { useState } from 'react';
import { Link } from 'wouter';
import { Check, Copy, Play, Share2 } from 'lucide-react';
import { GameName } from '@/components/game-name';
import { EndGameButton } from '@/components/end-game-button';
import { copyInvite, inviteUrl, shareInvite } from '@/lib/share-invite';

export function UnfinishedRoundActions({ roomCode, compact = false }: { roomCode: string; compact?: boolean }) {
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleInviteAll = async () => {
    if (busy) return;
    setBusy(true);
    setStatus(null);
    const url = inviteUrl(roomCode);
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        const res = await shareInvite(roomCode, url, navigator.share.bind(navigator));
        if (res === 'shared') {
          setStatus(`Invite sent for Room ${roomCode}.`);
          return;
        }
        if (res === 'cancelled') return;
      }
      const copied = await copyInvite(url, 'link');
      setStatus(
        copied
          ? `Invite link copied — send it to your players to rejoin Room ${roomCode}!`
          : `Share link: ${url}`,
      );
    } finally {
      setBusy(false);
    }
  };

  const handleCopyLink = async () => {
    const url = inviteUrl(roomCode);
    const copied = await copyInvite(url, 'link');
    setStatus(
      copied
        ? `Link copied for Room ${roomCode}.`
        : `Copy this link: ${url}`,
    );
  };

  return (
    <div className={compact ? 'mt-2.5 space-y-1.5' : 'ac-result-actions'} data-testid={`actions-unfinished-${roomCode}`}>
      <GameName code={roomCode} />
      <div className="flex flex-wrap items-center gap-2">
        <Link
          href={`/room/${roomCode}?continue=1`}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#156a4b] px-3.5 py-2 text-xs font-extrabold text-[#fffdf5] shadow-[0_3px_0_#0e5038] hover:bg-[#125a3f] transition-colors"
          data-testid={`link-rejoin-unfinished-${roomCode}`}
        >
          <Play size={13} aria-hidden="true" /> Rejoin game
        </Link>
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleInviteAll()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#156a4b]/35 bg-[#eef9f1] px-3 py-2 text-xs font-extrabold text-[#156a4b] hover:bg-[#dff4e5] transition-colors cursor-pointer disabled:opacity-60"
          data-testid={`button-invite-unfinished-${roomCode}`}
        >
          <Share2 size={13} aria-hidden="true" /> Invite players back
        </button>
        <button
          type="button"
          onClick={() => void handleCopyLink()}
          className="inline-flex items-center gap-1 rounded-xl border border-[#c9d3c6] bg-[#fffdf5] px-2.5 py-2 text-xs font-bold text-[#37534a] hover:bg-[#f4f2e9] transition-colors cursor-pointer"
          data-testid={`button-copy-unfinished-${roomCode}`}
          title="Copy room invite link"
        >
          {status?.toLowerCase().includes('copied') ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
          Copy link
        </button>
      </div>
      <EndGameButton code={roomCode} />
      {status && (
        <p role="status" className="text-xs font-semibold text-[#156a4b]" data-testid={`status-invite-unfinished-${roomCode}`}>
          {status}
        </p>
      )}
    </div>
  );
}
