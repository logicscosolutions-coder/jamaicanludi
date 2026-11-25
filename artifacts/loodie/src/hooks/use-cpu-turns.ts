import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { getGetRoomQueryKey, useRoomAction, type Room } from '@workspace/api-client-react';
import { errorMessage } from '@/lib/game';

// Any seated person can keep the table moving. The server chooses the action
// and serializes/throttles it; this client never supplies a CPU move or roll.
export function useCpuTurns(code: string, room: Room | undefined) {
  const qc = useQueryClient();
  const { mutateAsync } = useRoomAction();
  const [error, setError] = useState<string | null>(null);
  const joined = !!room?.meId && !!room.players.some(p => p.id === room.meId && !p.isCpu);
  const current = room?.players[room.turnIndex];
  const cpuId = room?.status === 'playing' && current?.isCpu ? current.id : null;

  useEffect(() => {
    setError(null);
    if (!joined || !cpuId) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      try {
        const updated = await mutateAsync({ code, data: { type: 'cpu_tick' } });
        if (!stopped) {
          qc.setQueryData(getGetRoomQueryKey(code), updated);
          setError(null);
        }
      } catch (err) {
        if (!stopped) setError(`Computer turn paused. ${errorMessage(err)} Retrying automatically.`);
      } finally {
        if (!stopped) timer = setTimeout(tick, 1150);
      }
    };
    timer = setTimeout(tick, 450);
    return () => { stopped = true; clearTimeout(timer); };
  }, [code, joined, cpuId, mutateAsync, qc]);

  return error;
}
