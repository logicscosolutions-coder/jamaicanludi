import { useEffect, useMemo, useState } from 'react';
import type { Room } from '@workspace/api-client-react';
import { remainingTurnMs } from '@/lib/room-time';

export function useTurnClock(room: Room): number | null {
  const [clientNow, setClientNow] = useState(() => performance.now());
  const sample = useMemo(() => ({
    server: room.serverNow ?? Date.now(),
    client: performance.now(),
  }), [room.serverNow]);
  const running = room.status === 'playing' && room.turnSeconds === 60 && !room.paused;
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setClientNow(performance.now()), 250);
    return () => clearInterval(timer);
  }, [running]);
  const ms = remainingTurnMs(room, sample.server + Math.max(0, clientNow - sample.client));
  return ms === null ? null : Math.ceil(ms / 1000);
}
