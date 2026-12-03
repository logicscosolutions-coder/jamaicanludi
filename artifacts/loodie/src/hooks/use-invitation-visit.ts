import { useEffect, useRef } from 'react';
import type { Room } from '@workspace/api-client-react';
import { errorStatus } from '@/lib/game';
import { reportInvitationEvent } from '@/lib/invitation-analytics';

type VisitQuery = {
  data?: Room;
  isFetchedAfterMount: boolean;
  isFetching: boolean;
  isError: boolean;
  error: unknown;
};

export function useInvitationVisit(code: string, continuing: boolean, query: VisitQuery) {
  const reported = useRef('');
  const { data: room, isFetchedAfterMount, isFetching, isError, error } = query;
  useEffect(() => {
    const visit = `${code}:${continuing}`;
    // Cached shortcuts are not proof of a seat. Ignore polls after the first
    // settled server read, including React's repeated development effects.
    if (reported.current === visit || !isFetchedAfterMount || isFetching) return;
    if (room?.mode === 'quick' || /^Q[0-9A-F]{16}$/.test(code)) return;
    reported.current = visit;
    const joined = !!room?.meId && room.players.some(p => p.id === room.meId);
    if (continuing) {
      reportInvitationEvent('ludi_online_continue', isError ? errorStatus(error) === 404 ? 'not_found' : 'failed' : joined ? 'success' : 'seat_unavailable');
    } else if (!joined) {
      reportInvitationEvent('ludi_invite_landing', isError ? errorStatus(error) === 404 ? 'not_found' : 'failed'
        : !room ? 'failed' : room.status === 'playing' ? 'started' : room.status === 'finished' ? 'finished'
        : room.players.length >= room.capacity ? 'full' : 'available');
    }
  }, [code, continuing, room, isFetchedAfterMount, isFetching, isError, error]);
}
