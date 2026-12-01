import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation, useParams } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import { Home as HomeIcon, RefreshCw } from 'lucide-react';
import { getGetRoomQueryKey, useGetRoom, useRoomAction, type ActionInput, type Room } from '@workspace/api-client-react';
import { SiteHeader } from '@/components/site-header';
import { PaintButton } from '@/components/paint';
import { JoinForm } from '@/components/room/join-form';
import { Lobby } from '@/components/room/lobby';
import { GameView } from '@/components/room/game-view';
import { errorMessage, errorStatus } from '@/lib/game';
import { useCpuTurns } from '@/hooks/use-cpu-turns';
import { newestRoom } from '@/lib/room-time';

export default function RoomPage() {
  const params = useParams<{ code: string }>();
  const code = (params.code ?? '').toUpperCase();
  const [, navigate] = useLocation();
  const qc = useQueryClient();
  const roomQ = useGetRoom(code, { query: { queryKey: getGetRoomQueryKey(code), refetchInterval: 1000, retry: 1,
    structuralSharing: (previous, incoming) => newestRoom(previous as Room | undefined, incoming as Room),
  } });
  const action = useRoomAction();
  const [actionError, setActionError] = useState<string | null>(null);
  const cpuError = useCpuTurns(code, roomQ.data);
  const mutateRef = action.mutateAsync;

  useEffect(() => {
    document.title = `Room ${code} | Jamaican Ludi`;
    return () => {
      document.title = 'Jamaican Ludi — Play with friends';
    };
  }, [code]);

  const act = useCallback(
    async (data: ActionInput) => {
      setActionError(null);
      try {
        const room = await mutateRef({ code, data });
        qc.setQueryData<Room>(getGetRoomQueryKey(code), previous => newestRoom(previous, room));
        return room;
      } catch (err) {
        setActionError(errorMessage(err));
        return null;
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [code, qc],
  );

  const leave = async () => {
    const r = await act({ type: 'leave' });
    if (r) {
      qc.removeQueries({ queryKey: getGetRoomQueryKey(code) });
      navigate('/');
    }
  };

  const room = roomQ.data;

  if (roomQ.isLoading) return <RoomSkeleton />;

  if (!room) {
    const status = errorStatus(roomQ.error);
    return (
      <Shell>
        <div className="max-w-md mx-auto text-center py-16 rise" data-testid="state-room-error">
          <div className="mx-auto w-24 h-24 rounded-2xl sticker bg-[#1a1410] grid grid-cols-2 gap-1.5 p-3 -rotate-6">
            <span className="rounded-full bg-[#d9342b]" />
            <span className="rounded-full bg-[#f6c218]/30" />
            <span className="rounded-full bg-[#f6c218]/30" />
            <span className="rounded-full bg-[#0f8a43]" />
          </div>
          <h1 className="font-display text-4xl mt-8">{status === 404 ? 'No table by that code.' : 'The table went quiet.'}</h1>
          <p className="mt-3 text-foreground/70">
            {status === 404
              ? `We couldn't find room ${code}. Check the code with whoever sent it, or open your own.`
              : errorMessage(roomQ.error)}
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            {status !== 404 && (
              <PaintButton tone="gold" onClick={() => roomQ.refetch()} data-testid="button-retry">
                <RefreshCw className="w-4 h-4" /> Try again
              </PaintButton>
            )}
            <Link href="/" className="sticker btn-press inline-flex items-center gap-2 rounded-xl px-5 py-3 font-bold bg-[#0f8a43] text-[#fff6e6]" data-testid="link-back-home">
              <HomeIcon className="w-4 h-4" /> Back home
            </Link>
          </div>
        </div>
      </Shell>
    );
  }

  const joined = !!room.meId && room.players.some((p) => p.id === room.meId);

  if (room.status === 'lobby') {
    if (!joined) {
      return (
        <Shell>
          <JoinForm room={room} />
        </Shell>
      );
    }
    return (
      <Shell>
        <Lobby room={room} act={act} busy={action.isPending} error={actionError} onLeave={leave} />
      </Shell>
    );
  }

  return (
    <Shell>
      <GameView room={room} act={act} busy={action.isPending} error={actionError ?? cpuError} onLeave={leave} stale={roomQ.isError} />
    </Shell>
  );
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-[100dvh]">
      <SiteHeader />
      <main className="mx-auto max-w-6xl px-3 sm:px-6 pb-16">{children}</main>
    </div>
  );
}

function RoomSkeleton() {
  return (
    <Shell>
      <div className="grid lg:grid-cols-[1fr_380px] gap-6 pt-4" data-testid="state-room-loading">
        <div className="aspect-square w-full max-w-[640px] mx-auto rounded-2xl bg-[#c48a4c]/30 animate-pulse p-6">
          <div className="w-full h-full rounded-lg bg-foreground/10" />
        </div>
        <div className="space-y-4">
          <div className="h-24 rounded-2xl bg-foreground/10 animate-pulse" />
          <div className="h-40 rounded-2xl bg-foreground/10 animate-pulse" />
          <div className="h-56 rounded-2xl bg-foreground/10 animate-pulse" />
        </div>
      </div>
    </Shell>
  );
}
