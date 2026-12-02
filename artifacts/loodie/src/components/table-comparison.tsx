import { useEffect, useState } from 'react';
import { useIsMutating, useQueryClient } from '@tanstack/react-query';
import { Crown, EyeOff, Flame, RefreshCw, Share2, Users } from 'lucide-react';
import {
  getGetMyAccomplishmentRoomsQueryKey, getGetRoomAccomplishmentsQueryKey,
  useGetMyAccomplishmentRooms, useGetRoomAccomplishments, useSetRoomAccomplishmentSharing,
  useRevokeAllAccomplishmentSharing, getSetRoomAccomplishmentSharingMutationKey,
} from '@workspace/api-client-react';
import { errorMessage } from '@/lib/game';

function usePageVisible() {
  const [visible, setVisible] = useState(() => typeof document === 'undefined' || document.visibilityState !== 'hidden');
  useEffect(() => {
    const on = () => setVisible(document.visibilityState !== 'hidden');
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, []);
  return visible;
}

export function TableComparison({ userId }: { userId: string }) {
  const visible = usePageVisible();
  const qc = useQueryClient();
  const revoke = useRevokeAllAccomplishmentSharing();
  const writes = useIsMutating({ mutationKey: getSetRoomAccomplishmentSharingMutationKey() });
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [removed, setRemoved] = useState(false);
  const stopAll = async () => {
    if (busy || writes) return;
    setBusy(true);
    setRemoved(false);
    try {
      await revoke.mutateAsync();
      const filter = { predicate: (q: { queryKey: readonly unknown[] }) =>
        typeof q.queryKey[0] === 'string' && q.queryKey[0].includes('/rooms/') &&
        q.queryKey[0].endsWith('/accomplishments') && q.queryKey.includes(userId) };
      await qc.cancelQueries(filter);
      qc.removeQueries(filter);
      setCode(null);
      setConfirm(false);
      setRemoved(true);
    } catch { /* The mutation error remains visible; no success is claimed. */ }
    finally { setBusy(false); }
  };
  const rooms = useGetMyAccomplishmentRooms({ query: { queryKey: [...getGetMyAccomplishmentRoomsQueryKey(), userId], enabled: !!userId && visible, retry: 1, staleTime: 0, gcTime: 0, refetchInterval: 15000 } });
  const [code, setCode] = useState<string | null>(null);
  const codes = rooms.data?.codes ?? [];
  const active = code && codes.includes(code) ? code : null;
  return (
    <section className="ax-card ax-cmp" aria-label="Compare at a table" data-testid="section-acc-compare">
      <h3><Users size={17} aria-hidden="true" /> Compare at a table</h3>
      <p className="ax-sub">Optional and off by default at every table. If you switch it on, only people currently seated at that table with a linked account can see your name, colour, earned milestone names and best win and day streaks. Points, totals, daily goals and history stay private.</p>
      <div className="ax-cmp-privacy" aria-label="Sharing privacy" aria-busy={busy}>
        <strong>Sharing privacy</strong>
        <p className="ax-sub">Remove all your existing table sharing permissions together. Your private accomplishments and other players' choices stay unchanged.</p>
        {confirm ? <div role="group" aria-label="Confirm stopping all sharing">
          <p>Stop sharing at every table? Sharing again will require a separate choice at each table. Active viewers refresh within a few seconds.</p>
          <div className="ac-panel-actions">
            <button type="button" className="ac-rs-btn" disabled={busy || writes > 0} onClick={() => void stopAll()} data-testid="button-cmp-confirm-all">{busy ? 'Stopping sharing…' : 'Yes, stop at every table'}</button>
            <button type="button" className="ac-ghost" disabled={busy} onClick={() => { setConfirm(false); revoke.reset(); }} data-testid="button-cmp-cancel-all">Cancel</button>
          </div>
        </div> : <button type="button" className="ac-ghost" disabled={busy || writes > 0} onClick={() => { setConfirm(true); setRemoved(false); revoke.reset(); }} data-testid="button-cmp-revoke-all"><EyeOff size={15} aria-hidden="true" /> Stop sharing at every table</button>}
        {writes > 0 && <p role="status">Saving your table choice first…</p>}
        {revoke.isError && <p role="alert" data-testid="state-cmp-revoke-all-error">Could not confirm that all sharing stopped. Please try again. {errorMessage(revoke.error)}</p>}
        {removed && <p role="status" data-testid="state-cmp-revoke-all-success">Removed your existing table sharing permissions. You can still view friends who share, and choose to share again at a specific table.</p>}
      </div>
      {!visible ? <p className="ax-sub" data-testid="state-cmp-paused">Paused while this tab is hidden.</p>
        : rooms.isLoading ? <div className="ac-skel" style={{ height: 44, borderRadius: 12 }} data-testid="state-cmp-rooms-loading" aria-busy="true" />
        : rooms.isError ? <div className="ax-cmp-msg" role="alert" data-testid="state-cmp-rooms-error"><span>Your tables would not load. {errorMessage(rooms.error)}</span><button type="button" className="ax-chip" onClick={() => rooms.refetch()} data-testid="button-cmp-rooms-retry"><RefreshCw size={13} aria-hidden="true" /> Try again</button></div>
        : codes.length === 0 ? <div className="ax-cmp-msg" data-testid="state-cmp-no-rooms"><span>No linked tables right now. Join an online table and link your account to your seat; comparisons only show while you are seated there. Nothing is linked automatically.</span></div>
        : <>
          <div className="ax-filters" role="group" aria-label="Your linked tables">
            {codes.map(c => <button key={c} type="button" className="ax-chip ac-mono" aria-pressed={active === c} onClick={() => setCode(active === c ? null : c)} data-testid={`button-cmp-room-${c}`}>{c}</button>)}
          </div>
          {active ? <RoomView key={active} code={active} userId={userId} locked={confirm || busy} /> : <p className="ax-sub" data-testid="state-cmp-pick">Pick a table to look. Looking does not share anything.</p>}
        </>}
    </section>
  );
}

function RoomView({ code, userId, locked }: { code: string; userId: string; locked: boolean }) {
  const qc = useQueryClient();
  const [gen, setGen] = useState(0);
  const [override, setOverride] = useState<boolean | null>(null);
  const base = [...getGetRoomAccomplishmentsQueryKey(code), userId];
  const q = useGetRoomAccomplishments(code, { query: { queryKey: [...base, gen], enabled: !!code && !!userId, retry: 1, staleTime: 0, gcTime: 0, refetchInterval: 3000 } });
  const share = useSetRoomAccomplishmentSharing({ mutation: {
    onMutate: async ({ data }) => {
      await qc.cancelQueries({ queryKey: base });
      qc.removeQueries({ queryKey: base });
      setGen(g => g + 1);
      if (!data.enabled) setOverride(false);
    },
  } });
  useEffect(() => () => { void qc.cancelQueries({ queryKey: [...getGetRoomAccomplishmentsQueryKey(code), userId] }); qc.removeQueries({ queryKey: [...getGetRoomAccomplishmentsQueryKey(code), userId] }); }, [qc, code, userId]);
  const fresh = q.isSuccess && !q.isError ? q.data : undefined;
  const enabled = override ?? fresh?.sharingEnabled ?? false;
  useEffect(() => { if (fresh && override !== null && fresh.sharingEnabled === override) setOverride(null); }, [fresh, override]);

  const toggle = async (next: boolean) => {
    if (locked) return;
    try {
      const r = await share.mutateAsync({ code, data: { enabled: next } });
      await qc.cancelQueries({ queryKey: base });
      qc.removeQueries({ queryKey: base });
      setOverride(r.enabled);
      setGen(g => g + 1);
    } catch { setOverride(null); setGen(g => g + 1); }
  };

  const players = override === false || share.isPending ? [] : fresh?.players ?? [];
  return (
    <div className="ax-cmp-room" data-testid={`panel-cmp-${code}`}>
      <div className="ax-cmp-share">
        <div>
          <strong data-testid="status-cmp-sharing">{enabled ? 'You are sharing at this table' : 'You are not sharing at this table'}</strong>
          <span>{enabled ? 'Turn it off any time. Other active viewers refresh within a few seconds.' : 'You can see friends who share without sharing your own summary.'}</span>
        </div>
        <button type="button" className={enabled ? 'ac-ghost' : 'ac-rs-btn'} disabled={locked || share.isPending || (q.isLoading && override === null)} onClick={() => void toggle(!enabled)} data-testid={enabled ? 'button-cmp-revoke' : 'button-cmp-enable'}>
          {enabled ? <><EyeOff size={15} aria-hidden="true" /> {share.isPending ? 'Stopping…' : 'Stop sharing'}</> : <><Share2 size={15} aria-hidden="true" /> {share.isPending ? 'Sharing…' : 'Share at this table'}</>}
        </button>
      </div>
      {share.isError && <p className="ax-cmp-msg" role="alert" data-testid="state-cmp-share-error">That change did not save. {errorMessage(share.error)}</p>}
      {q.isError ? <div className="ax-cmp-msg" role="alert" data-testid="state-cmp-error"><span>Comparison unavailable. {errorMessage(q.error)}</span><button type="button" className="ax-chip" onClick={() => q.refetch()} data-testid="button-cmp-retry"><RefreshCw size={13} aria-hidden="true" /> Try again</button></div>
        : q.isLoading || share.isPending ? <div className="ac-skel" style={{ height: 90, borderRadius: 14 }} data-testid="state-cmp-loading" aria-busy="true" />
        : <>
          {!enabled && <p className="ax-sub" data-testid="state-cmp-off">Your accomplishments remain hidden from this table.</p>}
          {fresh?.hasCpu && <p className="ax-sub" data-testid="text-cmp-cpu">Computer seats at this table never have stats.</p>}
          {fresh?.includesCpuTables && <p className="ax-sub" data-testid="text-cmp-includes-cpu">Shared lifetime accomplishments include tables played with computers.</p>}
          {players.length === 0 ? <p className="ax-sub" data-testid="state-cmp-empty">Nobody here is sharing yet.</p> : (
            <ul className="ax-cmp-list">
              {players.map((p, i) => (
                <li key={`${p.color}-${i}`} className="ax-cmp-p" data-testid={`row-cmp-player-${i}`}>
                  <i style={{ background: p.color }} aria-hidden="true" />
                  <div>
                    <strong data-testid={`text-cmp-name-${i}`}>{p.displayName}</strong>
                    <span className="ax-cmp-stats"><Crown size={13} aria-hidden="true" /> Best {p.bestWins} wins <Flame size={13} aria-hidden="true" /> Best {p.bestDays} days</span>
                    <span className="ax-cmp-ms">{p.milestones.length === 0 ? 'No milestones earned yet' : p.milestones.map(m => m.title).join(' · ')}</span>
                  </div>
                  <b className="ac-mono">{p.milestones.length}</b>
                </li>
              ))}
            </ul>
          )}
        </>}
    </div>
  );
}
