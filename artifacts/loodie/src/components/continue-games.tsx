import { useEffect, useState } from 'react';
import { Link } from 'wouter';
import { useGetRoom, getGetRoomQueryKey } from '@workspace/api-client-react';
import { discardPracticeSafely, forgetRoom, PracticeConflict, readPractice, readRooms, ROOMS_KEY } from '@/lib/saved-games';
import { errorStatus, errorMessage } from '@/lib/game';

export function ContinueGames() {
  const [practice, setPractice] = useState(readPractice);
  const [rooms, setRooms] = useState(readRooms);
  const [error, setError] = useState('');
  const refresh = () => { setPractice(readPractice()); setRooms(readRooms()); };
  useEffect(() => {
    window.addEventListener('focus', refresh); window.addEventListener('storage', refresh);
    return () => { window.removeEventListener('focus', refresh); window.removeEventListener('storage', refresh); };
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
  return <section className="my-4 space-y-2" aria-label="Saved games" data-testid="panel-continue">
    {practice.kind === 'saved' && <div className="jm-notice">
      <strong>{practice.game.status === 'finished' ? 'Practice result saved' : 'Your practice game is saved'}</strong>
      <p className="text-xs my-1">This browser only · {practice.game.players.length} players · saved {new Date(practice.savedAt).toLocaleString()}. {practice.game.status === 'playing' ? 'Returns paused.' : 'Finished result.'}</p>
      <Link className="jm-ghost" href="/demo?continue=1" data-testid="link-continue-practice">{practice.game.status === 'finished' ? 'View practice result' : 'Continue practice'}</Link>
      <button className="ml-3 text-xs underline" onClick={discard}>Discard practice save</button>
    </div>}
    {(practice.kind === 'invalid' || practice.kind === 'error') && <div className="jm-notice jm-error" role="alert">
      {practice.message} {practice.kind === 'invalid' && <button className="underline font-bold" onClick={discard}>Discard unreadable practice save</button>}
    </div>}
    {rooms.codes.map(code => <RememberedRoom key={code} code={code} onForget={() => {
      try { forgetRoom(code); refresh(); } catch (e) { setError(errorMessage(e)); }
    }} />)}
    {rooms.error && <div className="jm-notice jm-error" role="alert">{rooms.error} <button className="underline" onClick={() => {
      if (!window.confirm('Clear only the unreadable room-shortcut list? This does not leave any tables or delete practice.')) return;
      try { window.localStorage.removeItem(ROOMS_KEY); refresh(); } catch { setError('Storage is blocked. No shortcuts were changed.'); }
    }}>Clear unreadable shortcuts</button></div>}
    {rooms.codes.length > 0 && <p className="text-xs text-foreground/60">Seats require this browser’s guest cookie. A room code alone cannot recover a seat on another device.</p>}
    {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
  </section>;
}
function RememberedRoom({ code, onForget }: { code: string; onForget: () => void }) {
  const q = useGetRoom(code, { query: { queryKey: getGetRoomQueryKey(code), retry: false, staleTime: 0, refetchOnMount: 'always' } });
  const room = q.data;
  const member = !!room?.meId && room.players.some(p => p.id === room.meId);
  const verified = !q.isFetching && !q.isError;
  const text = !verified ? q.isError ? (errorStatus(q.error) === 404 ? 'Room no longer exists.' : 'Cannot check access. Retry before continuing.') : 'Checking your seat…'
    : !member ? 'Your seat is not available on this browser. You may have left, or your guest cookie may have expired.'
    : room?.status === 'finished' ? 'This game has finished. Open the result or wait for a rematch.'
    : room?.paused ? 'Table paused. Your existing seat is available.' : 'Your existing seat is available. The table may still be playing.';
  return <div className="rounded-xl border border-[#bdccbb] bg-[#fffdf5] p-3 text-sm" data-testid={`continue-room-${code}`}>
    <strong>Room {code}</strong><p className="my-1 text-xs">{text}</p>
    {verified && room && <Link className="jm-ghost" href={`/room/${code}${member ? '?continue=1' : ''}`} data-testid={`link-continue-${code}`}>
      {member && room.status !== 'finished' ? 'Continue game' : 'Open table'}
    </Link>}
    {q.isError && errorStatus(q.error) !== 404 && <button className="jm-ghost" onClick={() => void q.refetch()}>Retry</button>}
    <button className="ml-3 text-xs underline" onClick={onForget}>Forget shortcut</button>
  </div>;
}
