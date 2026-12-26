import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Flag } from 'lucide-react';
import { getGetMyRecordQueryKey, getGetRoomQueryKey, useGetRoom, useRoomAction } from '@workspace/api-client-react';
import { errorMessage } from '@/lib/game';

/** Shown only to the host of a private game that is being played. */
export function EndGameButton({ code }: { code: string }) {
  const client = useQueryClient();
  const q = useGetRoom(code, { query: {
    // Reuse what the page already loaded: refetching on mount would reload the
    // card around this button, remount it and loop.
    queryKey: getGetRoomQueryKey(code), retry: false, staleTime: 30_000, refetchOnMount: false,
  } });
  const action = useRoomAction();
  const [error, setError] = useState('');
  const room = q.data;
  if (!room || room.status !== 'playing' || room.mode === 'quick' || room.meId !== room.hostId) return null;

  const end = async () => {
    if (!window.confirm('End this game for everyone? Places are ranked by how far each player got. It will not count as a win, and it cannot be resumed.')) return;
    setError('');
    try {
      const next = await action.mutateAsync({ code, data: { type: 'end_game' } });
      client.setQueryData(getGetRoomQueryKey(code), next);
      void client.invalidateQueries({ queryKey: getGetMyRecordQueryKey() });
    } catch (e) { setError(errorMessage(e)); }
  };

  return (
    <div>
      <button type="button" disabled={action.isPending} onClick={() => void end()} className="inline-flex min-h-[40px] items-center gap-1.5 text-xs font-extrabold text-[#a42720] underline" data-testid={`button-end-game-${code}`}>
        <Flag size={12} aria-hidden="true" /> {action.isPending ? 'Ending…' : 'End game and show results'}
      </button>
      {error && <p role="alert" className="text-xs text-red-800">{error}</p>}
    </div>
  );
}
