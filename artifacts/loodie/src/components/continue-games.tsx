import { useEffect, useState } from 'react';
import { Link } from 'wouter';
import { ArrowRight, Dices, PauseCircle, Play, RefreshCw, Users, X } from 'lucide-react';
import { useQueries } from '@tanstack/react-query';
import { useGetRoom, getGetRoomQueryKey, getGetRoomQueryOptions } from '@workspace/api-client-react';
import { discardPracticeSafely, forgetRoom, PracticeConflict, readDraftRooms, readPractice, readRooms, ROOMS_KEY } from '@/lib/saved-games';
import { ContinueDraftGames } from '@/components/draft/continue-draft-games';
import { GameName } from '@/components/game-name';
import { EndGameButton } from '@/components/end-game-button';
import { errorStatus, errorMessage } from '@/lib/game';

export function ContinueGames() {
  const [practice, setPractice] = useState(readPractice);
  const [rooms, setRooms] = useState(readRooms);
  const [draftRooms, setDraftRooms] = useState(readDraftRooms);
  const [error, setError] = useState('');
  // Finished tables are tucked away so games still going stay easy to find.
  const checks = useQueries({ queries: rooms.codes.map(code => getGetRoomQueryOptions(code, { query: { queryKey: getGetRoomQueryKey(code), retry: false } })) });
  const finished = rooms.codes.filter((_, i) => checks[i]?.data?.status === 'finished');
  const card = (code: string) => (
    <RememberedRoom
      key={code}
      code={code}
      onForget={() => {
        try { forgetRoom(code); refresh(); } catch (e) { setError(errorMessage(e)); }
      }}
    />
  );
  const refresh = () => { setPractice(readPractice()); setRooms(readRooms()); setDraftRooms(readDraftRooms()); };
  useEffect(() => {
    window.addEventListener('focus', refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      window.removeEventListener('storage', refresh);
    };
  }, []);

  const discard = async () => {
    if (practice.kind !== 'saved' && practice.kind !== 'invalid') return;
    if (!window.confirm('Discard only the saved practice game on this browser? This cannot be undone.')) return;
    try { await discardPracticeSafely(practice.raw); setError(''); refresh(); }
    catch (err) {
      setError(err instanceof PracticeConflict ? 'Practice changed in another tab. The newer save was not removed. Review it before trying again.' : 'Could not remove this save. Browser storage may be blocked or safe tab coordination is unavailable.');
      refresh();
    }
  };

  const hasContent = practice.kind !== 'none' || rooms.codes.length > 0 || draftRooms.codes.length > 0 || Boolean(rooms.error) || Boolean(error);
  if (!hasContent) return null;

  return (
    <section className="my-3 space-y-2.5" aria-label="Saved games" data-testid="panel-continue">
      {rooms.codes.filter(code => !finished.includes(code)).map(card)}

      <ContinueDraftGames />

      {finished.length > 0 && (
        <details className="rounded-xl border border-[#bdccbb] bg-[#fffdf5] p-3" data-testid="panel-finished-games">
          <summary className="cursor-pointer text-sm font-extrabold text-[#142622]">Finished games ({finished.length})</summary>
          <div className="mt-2 space-y-2">{finished.map(card)}</div>
        </details>
      )}

      {practice.kind === 'saved' && (
        <div className="rounded-2xl border-2 border-[#163b30]/20 bg-[#f4fbf6] p-3.5 shadow-sm">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#163b30] text-[#f6c218]" aria-hidden="true">
                <Dices size={16} />
              </span>
              <div>
                <strong className="block text-sm font-extrabold text-[#142622]">
                  {practice.game.status === 'finished' ? 'Practice result saved' : 'Resume solo practice'}
                </strong>
                <p className="text-xs text-[#4a625b]">
                  {practice.game.players.length} players · saved {new Date(practice.savedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
                  {practice.game.status === 'playing' ? ' · Paused' : ' · Finished'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={discard}
              className="rounded-lg p-1 text-[#4a625b] hover:bg-black/5 hover:text-[#142622]"
              aria-label="Discard practice save"
              title="Discard practice save"
            >
              <X size={15} />
            </button>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Link
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#156a4b] px-4 py-2 text-xs font-extrabold text-[#fffdf5] shadow-[0_3px_0_#0e5038] hover:bg-[#125a3f] transition-colors"
              href="/demo?continue=1"
              data-testid="link-continue-practice"
            >
              <Play size={13} aria-hidden="true" />
              {practice.game.status === 'finished' ? 'View practice result' : 'Continue practice'}
              <ArrowRight size={13} aria-hidden="true" />
            </Link>
            <button type="button" className="text-xs font-semibold text-[#4a625b] underline hover:text-[#142622]" onClick={discard}>
              Discard
            </button>
          </div>
        </div>
      )}

      {(practice.kind === 'invalid' || practice.kind === 'error') && (
        <div className="jm-notice jm-error" role="alert">
          {practice.message}{' '}
          {practice.kind === 'invalid' && (
            <button type="button" className="underline font-bold" onClick={discard}>
              Discard unreadable practice save
            </button>
          )}
        </div>
      )}

      {rooms.error && (
        <div className="jm-notice jm-error" role="alert">
          {rooms.error}{' '}
          <button
            type="button"
            className="underline"
            onClick={() => {
              if (!window.confirm('Clear only the unreadable room-shortcut list? This does not leave any tables or delete practice.')) return;
              try { window.localStorage.removeItem(ROOMS_KEY); refresh(); } catch { setError('Storage is blocked. No shortcuts were changed.'); }
            }}
          >
            Clear unreadable shortcuts
          </button>
        </div>
      )}

      {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
    </section>
  );
}

function RememberedRoom({ code, onForget }: { code: string; onForget: () => void }) {
  const q = useGetRoom(code, {
    query: { queryKey: getGetRoomQueryKey(code), retry: false, staleTime: 0, refetchOnMount: 'always' },
  });
  const room = q.data;
  const member = !!room?.meId && room.players.some(p => p.id === room.meId);
  const verified = !q.isFetching && !q.isError;
  const activeSeat = verified && member && room && room.status !== 'finished';
  const myTurn = activeSeat && room.status === 'playing' && !room.paused && room.players[room.turnIndex]?.id === room.meId;
  const playerNames = room?.players.map(p => p.name).join(', ');

  if (activeSeat && room) {
    const statusLabel = myTurn
      ? 'Your turn!'
      : room.paused
        ? 'Paused'
        : room.status === 'lobby'
          ? 'In lobby'
          : 'Game in progress';

    return (
      <div
        className="rounded-2xl border-2 border-[#156a4b] bg-gradient-to-br from-[#eef9f1] via-[#fffdf5] to-[#fff8dc] p-3.5 shadow-sm"
        data-testid={`continue-room-${code}`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wide ${
                myTurn
                  ? 'bg-[#f6c218] text-[#142622]'
                  : room.paused
                    ? 'bg-[#163b30]/15 text-[#163b30]'
                    : 'bg-[#156a4b] text-[#fffdf5]'
              }`}>
                {room.paused ? <PauseCircle size={12} aria-hidden="true" /> : <Users size={12} aria-hidden="true" />}
                {statusLabel}
              </span>
              <strong className="text-sm font-extrabold text-[#142622]">Room {code}</strong>
            </div>
            <GameName code={code} />
            {playerNames && (
              <p className="mt-1 truncate text-xs font-medium text-[#37534a]">
                Table: {playerNames}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onForget}
            className="rounded-lg p-1 text-[#4a625b] hover:bg-black/5 hover:text-[#142622]"
            aria-label={`Forget shortcut for room ${code}`}
            title="Forget shortcut"
          >
            <X size={15} />
          </button>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <Link
            className="inline-flex items-center gap-2 rounded-xl bg-[#156a4b] px-4 py-2.5 text-sm font-extrabold text-[#fffdf5] shadow-[0_4px_0_#0e5038] hover:bg-[#125a3f] transition-colors"
            href={`/room/${code}?continue=1`}
            data-testid={`link-continue-${code}`}
          >
            <Play size={14} aria-hidden="true" />
            Rejoin game
            <ArrowRight size={15} aria-hidden="true" />
          </Link>
          <button
            type="button"
            className="text-xs font-semibold text-[#4a625b] underline hover:text-[#142622]"
            onClick={onForget}
          >
            Forget shortcut
          </button>
        </div>
        <EndGameButton code={code} />
      </div>
    );
  }

  const text = !verified
    ? q.isError
      ? errorStatus(q.error) === 404
        ? 'This room has closed.'
        : 'Could not check your seat right now.'
      : 'Checking your seat…'
    : !member
      ? 'Your seat is no longer on this browser. You may have left, or your browser cleared its guest cookie.'
      : 'This game has finished. Open the result or join a rematch.';

  return (
    <div className="rounded-xl border border-[#bdccbb] bg-[#fffdf5] p-3 text-sm" data-testid={`continue-room-${code}`}>
      <div className="flex items-center justify-between gap-2">
        <strong className="text-[#142622]">Room {code}</strong>
        <button type="button" className="text-xs text-[#4a625b] underline hover:text-[#142622]" onClick={onForget}>
          Remove
        </button>
      </div>
      <GameName code={code} />
      <p className="my-1 text-xs text-[#4a625b]">{text}</p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {verified && room && (
          <Link
            className="jm-ghost"
            href={`/room/${code}${member ? '?continue=1' : ''}`}
            data-testid={`link-continue-${code}`}
          >
            {member && room.status !== 'finished' ? 'Continue game' : 'Open table'}
          </Link>
        )}
        {q.isError && errorStatus(q.error) !== 404 && (
          <button type="button" className="jm-ghost inline-flex items-center gap-1" onClick={() => void q.refetch()}>
            <RefreshCw size={12} aria-hidden="true" /> Retry
          </button>
        )}
      </div>
    </div>
  );
}
