import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link, Redirect, useLocation, useParams, useSearch } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import { Check, Eye, Home as HomeIcon, RefreshCw, Share2, Users } from 'lucide-react';
import { getGetRoomQueryKey, useGetRoom, useRoomAction, getGetMySettingsQueryKey, useGetMySettings, type ActionInput, type Room } from '@workspace/api-client-react';
import { SiteHeader } from '@/components/site-header';
import { LudiBoard } from '@/components/ludi-board';
import { PaintButton } from '@/components/paint';
import { JoinForm } from '@/components/room/join-form';
import { Lobby } from '@/components/room/lobby';
import { PlayerSymbolsControl } from '@/components/player-symbol';
import { GameView } from '@/components/room/game-view';
import { colorOf, errorMessage, errorStatus } from '@/lib/game';
import { copyInvite, inviteUrl, shareInvite } from '@/lib/share-invite';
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
  const roomQ = useGetRoom(code, { query: {
    queryKey: getGetRoomQueryKey(code),
    refetchInterval: (query) => {
      const status = (query.state.data as Room | undefined)?.status;
      // Keep checking a waiting table in the background so join alerts arrive.
      if (!visible) return status === 'lobby' ? 5000 : false;
      return status === 'finished' ? 5000 : 1000;
    },
    refetchIntervalInBackground: true,
    refetchOnWindowFocus: true,
    retry: 1,
    structuralSharing: (previous, incoming) => newestRoom(previous as Room | undefined, incoming as Room),
  } });
  useEffect(() => {
    if (visible) void roomQ.refetch();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);
  const action = useRoomAction();
  const { capture, error: actionError, setError: setActionError } = useRoomVisit(code);
  const [storageError, setStorageError] = useState<string | null>(null);
  const cpuError = useCpuTurns(code, roomQ.data);
  const mutateRef = action.mutateAsync;
  const room = roomQ.data;
  const joined = !!room?.meId && !!room.players.some(p => p.id === room.meId);
  const arrivals = useLobbyArrivals(joined ? room : undefined);
  const search = useSearch();
  const searchParams = new URLSearchParams(search);
  const continuing = searchParams.get('continue') === '1';
  const [spectatingLobby, setSpectatingLobby] = useState(() => searchParams.get('spectate') === '1');
  useEffect(() => {
    if (searchParams.get('spectate') === '1') setSpectatingLobby(true);
  }, [search]);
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
        <GameView room={publicView} sidePanel={<div ref={setChatHost} className="qm-side-slot" />} act={act} busy={action.isPending} error={actionError} onLeave={leave} stale={roomQ.isError} onRetry={() => void roomQ.refetch()}
          finishedPanel={accountKey ? <QuickFinishedPanel key={accountKey} onLeave={leave} busy={action.isPending} /> : undefined}
          milestoneNotice={<MilestoneNotice awards={milestones.awards} dismiss={milestones.dismiss} />} />
      </Shell>
    );
  }

  const tools = <>
    {storageError && <p role="alert" className="my-3 rounded-xl bg-red-50 p-3 text-sm text-red-900" data-testid="text-room-storage-error">{storageError} <Link href="/" className="underline">Home</Link></p>}
    {joined && <RecordingStatus room={room} joined={joined} />}
    {joined && <ReturnControls room={room} busy={action.isPending || roomQ.isError} act={act} onReturn={returnHome} />}
  </>;

  if (room.status === 'lobby') {
    if (!joined) {
      if (spectatingLobby) {
        return (
          <Shell>
            <SpectatorLobbyView room={room} onTakeSeat={() => setSpectatingLobby(false)} />
          </Shell>
        );
      }
      return (
        <Shell>
          <JoinForm room={room} onSpectate={() => setSpectatingLobby(true)} />
          <div className="mt-6"><OpenMobileRoom code={code} /></div>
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
      {!joined && <SpectatorLiveBar room={room} />}
      <GameView room={room} act={act} busy={action.isPending} error={actionError ?? cpuError} onLeave={leave} stale={roomQ.isError} onRetry={() => void roomQ.refetch()}
        milestoneNotice={<MilestoneNotice awards={milestones.awards} dismiss={milestones.dismiss} />} />
      {!joined && <div className="mt-6"><OpenMobileRoom code={code} /></div>}
    </Shell>
  );
}

function ShareWatchButton({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  const handleShare = async () => {
    const url = `${inviteUrl(code)}?spectate=1`;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      const res = await shareInvite(code, url, navigator.share.bind(navigator));
      if (res === 'shared' || res === 'cancelled') return;
    }
    const ok = await copyInvite(url, 'link');
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    }
  };
  return (
    <button
      type="button"
      onClick={() => void handleShare()}
      data-testid="button-share-spectate"
      className="inline-flex items-center gap-1.5 rounded-xl border border-[#156a4b]/35 bg-[#eef9f1] px-3 py-1.5 text-xs font-extrabold text-[#156a4b] hover:bg-[#dff4e5] transition-colors cursor-pointer"
    >
      {copied ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <Share2 className="h-3.5 w-3.5" aria-hidden="true" />}
      {copied ? 'Watch link copied!' : 'Invite to watch'}
    </button>
  );
}

function SpectatorLiveBar({ room }: { room: Room }) {
  return (
    <div
      role="status"
      className="mx-auto mt-2 mb-1 flex max-w-[680px] flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#cfe0d3] bg-[#f4fbf6] px-3.5 py-2 text-xs text-[#163b30] shadow-xs"
      data-testid="text-invite-started"
    >
      <div className="flex items-center gap-2 min-w-0">
        <span className="inline-block h-2 w-2 shrink-0 rounded-full bg-[#16a34a] shadow-[0_0_0_3px_rgba(22,163,74,0.2)]" aria-hidden="true" />
        <span className="font-extrabold">
          {room.status === 'finished' ? 'Finished table · Spectator view' : 'Watching live · Room ' + room.code}
        </span>
        {(room.spectatorCount ?? 0) > 0 && (
          <span className="inline-flex items-center gap-1 rounded-full bg-[#163b30] px-2 py-0.5 font-mono text-[10px] font-bold text-[#f6c218]">
            <Eye className="h-3 w-3" aria-hidden="true" /> {room.spectatorCount}
          </span>
        )}
      </div>
      <div className="flex items-center gap-2">
        <ShareWatchButton code={room.code} />
        <Link href="/" className="text-xs font-bold text-[#4a625b] underline hover:text-[#142622]">
          Leave
        </Link>
      </div>
    </div>
  );
}

function SpectatorLobbyView({ room, onTakeSeat }: { room: Room; onTakeSeat: () => void }) {
  const full = room.players.length >= room.capacity;
  const host = room.players.find(p => p.id === room.hostId);
  return (
    <div className="mx-auto max-w-[680px] space-y-3 pt-3 rise" data-testid="panel-spectator-lobby">
      <section className="rounded-2xl border border-[#cfe0d3] bg-[#fffdf5] p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-2 rounded-full bg-[#163b30] px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-[#f6c218]">
            <span className="inline-block h-2 w-2 rounded-full bg-[#4ade80]" aria-hidden="true" />
            Watching Room {room.code}
          </div>
          <div className="flex items-center gap-2">
            {(room.spectatorCount ?? 0) > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#eef9f1] border border-[#0f8a43]/25 px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#0f8a43]">
                <Eye className="h-3 w-3" aria-hidden="true" /> {room.spectatorCount} watching
              </span>
            )}
            <span className="inline-flex items-center gap-1 font-mono text-xs text-foreground/65">
              <Users className="h-3.5 w-3.5" aria-hidden="true" /> {room.players.length}/{room.capacity}
            </span>
          </div>
        </div>

        <p className="text-sm font-medium text-[#37534a]">
          {host
            ? `Waiting for ${host.name} to start — live play will appear here automatically.`
            : 'Waiting for the host to start — live play will appear here automatically.'}
        </p>

        <div className="flex flex-wrap items-center gap-1.5" data-testid="list-spectator-seated">
          {room.players.map(p => (
            <span key={p.id} className="inline-flex items-center gap-1.5 rounded-full border border-foreground/20 bg-background/70 px-2.5 py-1 text-xs font-bold text-[#142622]">
              <span className="h-2.5 w-2.5 rounded-full border border-foreground/40" style={{ background: colorOf(p.color).fill }} />
              {p.name}
            </span>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          {!full && (
            <PaintButton type="button" tone="green" className="!py-1.5 !px-3.5 !text-xs" onClick={onTakeSeat} data-testid="button-spectator-take-seat">
              Seat open · Sit down
            </PaintButton>
          )}
          <ShareWatchButton code={room.code} />
          <Link href="/" className="ml-auto inline-flex items-center gap-1 text-xs font-bold text-[#4a625b] underline hover:text-[#142622]">
            <HomeIcon className="h-3.5 w-3.5" aria-hidden="true" /> Home
          </Link>
        </div>
      </section>

      <div className="mx-auto max-w-[520px] w-full">
        <LudiBoard players={room.players} className="w-full drop-shadow-[0_18px_24px_rgba(60,30,10,.28)]" />
      </div>
    </div>
  );
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-[100dvh]">
      <SiteHeader />
      <main className="mx-auto max-w-6xl px-3 sm:px-6 pb-16">
        {children}
        <div className="mt-6 max-w-[680px] mx-auto">
          <PlayerSymbolsControl />
        </div>
      </main>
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
