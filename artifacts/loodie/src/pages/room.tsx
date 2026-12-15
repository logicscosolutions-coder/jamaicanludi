import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link, Redirect, useLocation, useParams, useSearch } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import { Home as HomeIcon, RefreshCw } from 'lucide-react';
import { getGetRoomQueryKey, useGetRoom, useRoomAction, getGetMySettingsQueryKey, useGetMySettings, type ActionInput, type Room } from '@workspace/api-client-react';
import { SiteHeader } from '@/components/site-header';
import { PaintButton } from '@/components/paint';
import { JoinForm } from '@/components/room/join-form';
import { Lobby } from '@/components/room/lobby';
import { PlayerSymbolsControl } from '@/components/player-symbol';
import { GameView } from '@/components/room/game-view';
import { errorMessage, errorStatus } from '@/lib/game';
import { useCpuTurns } from '@/hooks/use-cpu-turns';
import { newestRoom } from '@/lib/room-time';
import { isWithinPlayerLimit, MAX_PLAYERS } from '@workspace/ludi-engine';
import { rememberRoom, forgetRoom } from '@/lib/saved-games';
import { ReturnControls } from '@/components/room/return-controls';
import { reportCompletions } from '@/lib/analytics';
import { reportInvitationEvent } from '@/lib/invitation-analytics';
import { useInvitationVisit } from '@/hooks/use-invitation-visit';
import { FixedGameColorPreference } from '@/components/color-preference';
import { RecordingStatus } from '@/components/room/recording-status';
import { OpenMobileRoom } from '@/components/open-mobile-room';
import { useAccount } from '@/hooks/use-account';
import { useRoomVisit } from '@/hooks/use-room-visit';
import { MilestoneNotice } from '@/components/room/milestone-notice';
import { useMilestoneAnnouncements } from '@/hooks/use-milestone-announcements';
import { useLobbyArrivals } from '@/hooks/use-lobby-arrivals';
import { QuickTable } from '@/components/quick/quick-table';
import { QuickFinishedPanel } from '@/components/quick/quick-finished';
import { useAccountKey } from '@/lib/quick';
import '@/quick.css';

export default function RoomPage() {
  const params = useParams<{ code: string }>();
  const code = (params.code ?? '').toUpperCase();
  const [, navigate] = useLocation();
  const qc = useQueryClient();
  const account = useAccount();
  const accountKey = useAccountKey();
  const [chatHost, setChatHost] = useState<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(document.visibilityState === 'visible');
  useEffect(() => {
    const update = () => setVisible(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', update);
    return () => document.removeEventListener('visibilitychange', update);
  }, []);
  const settings = useGetMySettings({ query: {
    queryKey: [...getGetMySettingsQueryKey(), account.kind === 'signed-in' ? account.userId : null],
    enabled: account.kind === 'signed-in', retry: 1, refetchOnMount: 'always',
    refetchInterval: visible ? 10000 : false,
  } });
  const milestones = useMilestoneAnnouncements(account.kind === 'signed-in' ? `${account.userId}:${code}` : null, visible, settings.data?.milestoneMessagesEnabled === true);
  const roomQ = useGetRoom(code, { query: { queryKey: getGetRoomQueryKey(code), refetchInterval: 1000, retry: 1,
    structuralSharing: (previous, incoming) => newestRoom(previous as Room | undefined, incoming as Room),
  } });
  const action = useRoomAction();
  const { capture, error: actionError, setError: setActionError } = useRoomVisit(code);
  const [storageError, setStorageError] = useState<string | null>(null);
  const cpuError = useCpuTurns(code, roomQ.data);
  const mutateRef = action.mutateAsync;
  const room = roomQ.data;
  const joined = !!room?.meId && !!room.players.some(p => p.id === room.meId);
  const arrivals = useLobbyArrivals(joined ? room : undefined);
  const search = useSearch();
  const continuing = new URLSearchParams(search).get('continue') === '1';
  useInvitationVisit(code, continuing, roomQ);
  useEffect(() => {
    if (!joined || room?.mode === 'quick' || /^Q[0-9A-F]{16}$/.test(code)) return; // public tables are never private shortcuts
    try { rememberRoom(code); setStorageError(null); }
    catch { setStorageError(`Could not remember room ${code} on this browser. Keep the code/link yourself; the online game is still saved on the server.`); }
  }, [code, joined, room?.mode]);

  useEffect(() => {
    document.title = arrivals.tabAlert ? `● ${arrivals.tabAlert} · Room ${code}` : `Room ${code} | Jamaican Ludi`;
    return () => {
      document.title = 'Jamaican Ludi — Play with friends';
    };
  }, [code, arrivals.tabAlert]);

  const act = useCallback(
    async (data: ActionInput) => {
      const isCurrent = capture();
      if (!isCurrent()) return null;
      setActionError(null);
      try {
        const room = await mutateRef({ code, data });
        if (data.type === 'move') milestones.receive(room.milestoneAnnouncements);
        // This request owns its completion receipt even after leaving the visit.
        reportCompletions(room.completionEvents, room.mode);
        if (!isCurrent()) return null;
        qc.setQueryData<Room>(getGetRoomQueryKey(code), previous => newestRoom(previous, { ...room, milestoneAnnouncements: undefined }));
        return room;
      } catch (err) {
        setActionError(errorMessage(err), isCurrent);
        return null;
      }
    },
    [code, qc, milestones.receive, mutateRef, capture, setActionError],
  );

  const leave = async () => {
    const isCurrent = capture();
    const finished = room?.status === 'finished';
    const placed = room?.finishOrder?.includes(room.meId ?? '') || finished;
    const prompt = finished
      ? 'Leave this finished table? Your recorded result stays, and you will not be seated if the host starts a rematch.'
      : `Permanently leave this table? ${placed ? 'Your recorded result stays, but you give up your seat for the next game.' : 'You forfeit this seat and your pieces.'} During a game you cannot reclaim the seat by reopening its link. This is NOT Save & return.`;
    if (!window.confirm(prompt)) return;
    const r = await act({ type: 'leave' });
    if (r && isCurrent()) {
      if (room?.mode !== 'quick') try { forgetRoom(code); }
      catch { setStorageError('You permanently left, but this browser could not remove the shortcut. It no longer grants access; remove it from Home when storage is available.'); return; }
      qc.removeQueries({ queryKey: getGetRoomQueryKey(code) });
      navigate('/');
    }
  };

  const returnHome = () => {
    try { rememberRoom(code); setStorageError(null); reportInvitationEvent('ludi_online_save_return', 'success'); navigate('/'); }
    catch { reportInvitationEvent('ludi_online_save_return', 'storage_failure'); setStorageError(`Could not save the shortcut for ${code}. Your online seat and game remain on the server. Keep the code, then use Home if you want to return without a shortcut.`); }
  };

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
          <h1 className="font-display text-4xl mt-8">{status === 404 ? 'No table by that code.' : status === 410 ? 'This older table is no longer playable.' : 'The table went quiet.'}</h1>
          <p className="mt-3 text-foreground/70">
            {status === 404
              ? `We couldn't find room ${code}. Check the code with whoever sent it, or open your own.`
              : errorMessage(roomQ.error)}
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            {status !== 404 && status !== 410 && (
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

  if (room.mode !== 'quick' && !isWithinPlayerLimit(room.capacity, room.players.length)) {
    return (
      <Shell>
        <div className="max-w-md mx-auto text-center py-16 rise" data-testid="state-room-over-limit">
          <h1 className="font-display text-4xl">This older table is no longer playable.</h1>
          <p className="mt-3 text-foreground/70">
            Jamaican Ludi now supports up to {MAX_PLAYERS} players. This saved room and its results have not been deleted.
          </p>
          <Link href="/" className="sticker btn-press mt-8 inline-flex items-center gap-2 rounded-xl px-5 py-3 font-bold bg-[#0f8a43] text-[#fff6e6]" data-testid="link-back-home">
            <HomeIcon className="w-4 h-4" /> Back home
          </Link>
        </div>
      </Shell>
    );
  }

  if (room.mode === 'quick') {
    // Public tables: no invites, codes, CPU, colour, corner, timer, pause or rematch controls. The internal host has no privileges.
    if (room.status === 'lobby') return <Redirect to="/quick-match" />;
    const publicView: Room = { ...room, hostId: '' };
    return (
      <Shell>
        {accountKey && <QuickTable key={`${accountKey}:${code}`} room={room} accountKey={accountKey} chatHost={chatHost} />}
        {!joined && <p role="status" className="mt-3 rounded-xl bg-[#f6c218]/25 p-3 text-sm" data-testid="text-quick-not-member">This public table is for its four seated players. <Link href="/quick-match" className="underline">Go to your Quick Match</Link>.</p>}
        <GameView room={publicView} sidePanel={<div ref={setChatHost} className="qm-side-slot" />} act={act} busy={action.isPending} error={actionError} onLeave={leave} stale={roomQ.isError}
          finishedPanel={accountKey ? <QuickFinishedPanel key={accountKey} onLeave={leave} busy={action.isPending} /> : undefined}
          milestoneNotice={<MilestoneNotice awards={milestones.awards} dismiss={milestones.dismiss} />} />
      </Shell>
    );
  }

  const tools = <>
    {!joined && <OpenMobileRoom code={code} />}
    {storageError && <p role="alert" className="my-3 rounded-xl bg-red-50 p-3 text-sm text-red-900" data-testid="text-room-storage-error">{storageError} <Link href="/" className="underline">Home</Link></p>}
    <RecordingStatus room={room} joined={joined} />
    <ReturnControls room={room} busy={action.isPending || roomQ.isError} act={act} onReturn={returnHome} />
  </>;

  if (room.status === 'lobby') {
    if (!joined) {
      return (
        <Shell>
          <OpenMobileRoom code={code} />
          <JoinForm room={room} />
        </Shell>
      );
    }
    return (
      <Shell>
        {tools}
        <Lobby room={room} act={act} busy={action.isPending} error={actionError} onLeave={leave} arrivals={arrivals} />
      </Shell>
    );
  }

  return (
    <Shell>
      {tools}
      {joined && <FixedGameColorPreference room={room} />}
      {!joined && <p role="status" className="mt-3 rounded-xl bg-[#f6c218]/25 p-3 text-sm" data-testid="text-invite-started">
        {room.status === 'finished' ? 'This game has finished.' : 'This game is already underway.'} New or departed guests can watch, but must wait for the host’s next lobby to join. Your guest cookie, not a name or invite link, identifies an existing seat.
      </p>}
      <GameView room={room} act={act} busy={action.isPending} error={actionError ?? cpuError} onLeave={leave} stale={roomQ.isError}
        milestoneNotice={<MilestoneNotice awards={milestones.awards} dismiss={milestones.dismiss} />} />
    </Shell>
  );
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-[100dvh]">
      <SiteHeader />
      <main className="mx-auto max-w-6xl px-3 sm:px-6 pb-16"><PlayerSymbolsControl />{children}</main>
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
