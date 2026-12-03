import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { getGetRoomQueryKey, useRoomAction, type Room } from '@workspace/api-client-react';
import { errorMessage } from '@/lib/game';
import { newestRoom } from '@/lib/room-time';
import { reportCompletions } from '@/lib/analytics';
import { useRoomVisit } from '@/hooks/use-room-visit';

// Any seated person can keep clocks and CPUs moving. The server chooses every
// action and timeout under a row lock; clients never supply a move or a deadline.
export function useCpuTurns(code: string, room: Room | undefined) {
  const qc = useQueryClient();
  const { mutateAsync } = useRoomAction();
  const { capture, error, setError } = useRoomVisit(code);
  const joined = !!room?.meId && !!room.players.some(p => p.id === room.meId && !p.isCpu);
  const current = room?.players[room.turnIndex];
  const cpuId = room?.status === 'playing' && current?.isCpu ? current.id : null;
  const ticking = room?.status === 'playing' && !room.paused && (room.turnSeconds === 60 || !!cpuId);

  useEffect(() => {
    const isCurrent = capture();
    setError(null);
    if (!joined || !ticking) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      try {
        const updated = await mutateAsync({ code, data: { type: 'game_tick' } });
        // Report even if the polling effect was cleaned up while awaiting the
        // response: this request, not the next poll or host, owns the receipt.
        reportCompletions(updated.completionEvents, updated.mode);
        if (!stopped && isCurrent()) {
          qc.setQueryData<Room>(getGetRoomQueryKey(code), previous => newestRoom(previous, updated));
          setError(null);
        }
      } catch (err) {
        if (!stopped) setError(`Table update delayed. ${errorMessage(err)} Retrying automatically.`, isCurrent);
      } finally {
        if (!stopped) timer = setTimeout(tick, 1150);
      }
    };
    timer = setTimeout(tick, 450);
    return () => { stopped = true; clearTimeout(timer); };
  }, [code, joined, ticking, cpuId, mutateAsync, qc, capture, setError]);

  return error;
}
