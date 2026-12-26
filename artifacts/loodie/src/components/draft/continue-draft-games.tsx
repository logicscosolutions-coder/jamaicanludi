import { useEffect, useState } from 'react';
import { Link } from 'wouter';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Check, Copy, Play, RefreshCw, Users, X } from 'lucide-react';
import { GameName } from '@/components/game-name';
import { getDraftRoom } from '@/lib/draft-api';
import { DRAFT_ROOMS_KEY, forgetDraftRoom, readDraftRooms } from '@/lib/saved-games';

export function ContinueDraftGames({ heading }: { heading?: string }) {
  const [rooms, setRooms] = useState(readDraftRooms);
  const [error, setError] = useState('');

  const refresh = () => setRooms(readDraftRooms());
  useEffect(() => {
    window.addEventListener('focus', refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      window.removeEventListener('storage', refresh);
    };
  }, []);

  if (rooms.codes.length === 0 && !rooms.error && !error) return null;

  return (
    <section className="space-y-2.5" aria-label="Unfinished Draughts games" data-testid="panel-continue-draft">
      {heading && (
        <p className="text-xs font-extrabold uppercase tracking-wider text-[#163b30]">
          {heading}
        </p>
      )}
      {rooms.codes.map((code) => (
        <RememberedDraftRoom
          key={code}
          code={code}
          onForget={() => {
            try { forgetDraftRoom(code); setError(''); refresh(); }
            catch (err) { setError(err instanceof Error ? err.message : 'Could not update Draughts shortcuts.'); }
          }}
        />
      ))}
      {rooms.error && (
        <div className="jm-notice jm-error" role="alert">
          {rooms.error}{' '}
          <button
            type="button"
            className="underline font-bold"
            onClick={() => {
              try { window.localStorage.removeItem(DRAFT_ROOMS_KEY); refresh(); }
              catch { setError('Storage is blocked. No shortcuts were changed.'); }
            }}
          >
            Clear unreadable shortcuts
          </button>
        </div>
      )}
      {error && <p role="alert" className="text-xs font-semibold text-red-800">{error}</p>}
    </section>
  );
}

function RememberedDraftRoom({ code, onForget }: { code: string; onForget: () => void }) {
  const [copied, setCopied] = useState(false);
  const q = useQuery({
    queryKey: ['draft-room-shortcut', code],
    queryFn: () => getDraftRoom(code),
    retry: false,
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const room = q.data;
  const member = !!room?.meId && room.players.some((p) => p.id === room.meId);
  const verified = !q.isFetching && !q.isError;
  const activeSeat = verified && member && room && room.status !== 'finished';

  if (q.isLoading) {
    return (
      <div className="rounded-2xl border border-[#163b30]/15 bg-[#fffdf5] px-4 py-3 text-xs text-[#4a625b]">
        Checking Draughts table <span className="font-mono font-bold">{code}</span>…
      </div>
    );
  }

  if (q.isError) {
    const errText = q.error instanceof Error ? q.error.message : '';
    const gone = /not found|404|expired|no longer/i.test(errText);
    if (gone) return null;
    return (
      <div className="rounded-2xl border border-foreground/15 bg-card px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2">
        <span className="text-foreground/75">
          Could not check Draughts table <strong className="font-mono">{code}</strong>.
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void q.refetch()}
            className="inline-flex items-center gap-1 font-bold text-[#156a4b] underline cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" aria-hidden="true" /> Retry
          </button>
          <button type="button" onClick={onForget} className="text-foreground/60 underline cursor-pointer">
            Dismiss
          </button>
        </div>
      </div>
    );
  }

  if (!activeSeat || !room) {
    return null;
  }

  const me = room.players.find((p) => p.id === room.meId);
  const myTurn = room.status === 'playing' && me?.side === room.turn;
  const statusLabel = myTurn
    ? 'Your turn!'
    : room.status === 'lobby'
      ? 'Waiting for opponent'
      : 'Game in progress';
  const playerNames = room.players.map((p) => p.name).join(' vs ');

  const copyLink = async () => {
    const url = `${window.location.origin}${import.meta.env.BASE_URL}draft/${code}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch { /* ignore clipboard errors */ }
  };

  return (
    <div
      className="rounded-2xl border-2 border-[#163b30] bg-gradient-to-br from-[#fff9e6] via-[#fffdf5] to-[#eef9f1] p-3.5 shadow-sm"
      data-testid={`continue-draft-room-${code}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center rounded-full bg-[#163b30] px-2.5 py-0.5 font-mono text-[11px] font-extrabold text-[#f6c218]">
              DRAUGHTS · {code}
            </span>
            <span
              className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${
                myTurn
                  ? 'bg-[#f6c218] text-[#1a1410]'
                  : 'bg-[#eef9f1] text-[#156a4b] border border-[#156a4b]/25'
              }`}
            >
              {statusLabel}
            </span>
          </div>
          <GameName code={code} />
          <p className="mt-1.5 flex items-center gap-1.5 text-xs font-semibold text-[#37534a] truncate">
            <Users className="w-3.5 h-3.5 shrink-0 text-[#156a4b]" aria-hidden="true" />
            <span className="truncate">{playerNames}</span>
            {room.status === 'lobby' && (
              <span className="font-mono text-[11px] text-foreground/60 shrink-0">
                · {room.players.length}/2 seated
              </span>
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={onForget}
          className="rounded-lg p-1 text-[#4a625b] hover:bg-black/5 hover:text-[#142622] cursor-pointer"
          aria-label={`Hide Draughts table ${code}`}
          title="Hide shortcut"
        >
          <X size={15} />
        </button>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Link
          href={`/draft/${code}`}
          data-testid={`link-continue-draft-${code}`}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#156a4b] px-4 py-2 text-xs font-extrabold text-[#fffdf5] shadow-[0_3px_0_#0e5038] hover:bg-[#125a3f] transition-colors"
        >
          <Play size={13} aria-hidden="true" />
          Rejoin Draughts table
          <ArrowRight size={13} aria-hidden="true" />
        </Link>
        <button
          type="button"
          onClick={() => void copyLink()}
          data-testid={`button-copy-draft-${code}`}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#163b30]/25 bg-[#fffdf5] px-3 py-2 text-xs font-extrabold text-[#163b30] hover:bg-[#eef9f1] transition-colors cursor-pointer"
        >
          {copied ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
          {copied ? 'Link copied!' : 'Copy invite link'}
        </button>
      </div>
    </div>
  );
}
