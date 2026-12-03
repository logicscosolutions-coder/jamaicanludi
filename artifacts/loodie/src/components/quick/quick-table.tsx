import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { createPortal } from 'react-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Flag, MessageSquareText, ShieldBan, Volume2, VolumeX, X } from 'lucide-react';
import {
  useGetQuickChat, getGetQuickChatQueryKey, useSendQuickChat, useUpdateQuickSafety, useReportQuickPlayer,
  useHeartbeatQuickMatch, getGetQuickMatchQueryKey,
  type Room, type QuickMessageInputPresetId, type QuickReportInputReason, type QuickSafetyInput, type QuickSeat, type QuickChatView,
} from '@workspace/api-client-react';
import { QUICK_PRESETS, QUICK_REPORT_REASONS } from '@workspace/ludi-engine';
import { QuickAvatar } from '@/components/quick/avatar';
import { certainReject, newRequestId, presetText, quickError, useAbortRequest, useAlive, useNow, useOnline, useVisible, STALE_MS } from '@/lib/quick';

/** Public-table strip: identity, seats with live connection, and preset chat. Never covers the board or dice. */
export function QuickTable({ room, accountKey, chatHost }: { room: Room; accountKey: string; chatHost?: HTMLElement | null }) {
  const code = room.code;
  const qc = useQueryClient();
  const visible = useVisible();
  const alive = useAlive();
  const request = useAbortRequest();
  const member = !!room.meId && room.players.some(p => p.id === room.meId);
  const hb = useHeartbeatQuickMatch({ request });
  const hbRef = useRef(hb.mutateAsync); hbRef.current = hb.mutateAsync;
  const [seatsAt, setSeatsAt] = useState<{ seats: QuickSeat[] | null; at: number }>({ seats: null, at: 0 });
  const online = useOnline();
  const now = useNow();
  // Never assert stale connection status: unknown after STALE_MS, when hidden, or offline.
  const seats = online && visible && now - seatsAt.at <= STALE_MS ? seatsAt.seats : null;
  const playing = room.status === 'playing';
  useEffect(() => {
    if (!member || !playing || !visible) return;
    let stop = false;
    const beat = () => hbRef.current({ data: {} }).then(v => {
      if (stop || !alive.current) return;
      qc.setQueryData([...getGetQuickMatchQueryKey(), accountKey], v);
      setSeatsAt({ seats: v.assignment?.roomCode === code ? v.assignment.seats : null, at: Date.now() });
    }).catch(() => { /* connection indicator just goes stale */ });
    void beat();
    const t = window.setInterval(beat, 3000);
    return () => { stop = true; window.clearInterval(t); };
  }, [member, playing, visible, code, accountKey, qc, alive]);

  const [open, setOpen] = useState(false);
  const chatKey = useMemo(() => [...getGetQuickChatQueryKey(code), accountKey] as const, [code, accountKey]);
  const chat = useGetQuickChat(code, { query: { queryKey: chatKey, enabled: member && room.status !== 'lobby', refetchInterval: visible ? 3000 : false, retry: 1 } });
  const data = chat.data;
  const names = useMemo(() => new Map(room.players.map(p => [p.id, p])), [room.players]);
  const messages = useMemo(() => {
    if (!data) return [];
    const hidden = new Set([...data.mutedPlayerIds, ...data.blockedPlayerIds]);
    return data.messages.filter(m => m.playerId === room.meId || (!data.muteAll && !hidden.has(m.playerId))).slice(-40);
  }, [data, room.meId]);
  const [seenId, setSeenId] = useState<string | null>(null);
  const lastId = messages[messages.length - 1]?.id ?? null;
  useEffect(() => { if (open) setSeenId(lastId); }, [open, lastId]);
  const seenIdx = seenId ? messages.findIndex(m => m.id === seenId) : -1;
  const unread = open ? 0 : messages.slice(seenIdx + 1).filter(m => m.playerId !== room.meId).length;

  const seatConn = (id: string) => seats?.find(s => s.playerId === id)?.connected;
  // Wide screens: chat lives in the GameView side column, beside the board. Phones: same node, styled as a fixed bottom sheet.
  const portal = (n: ReactElement) => chatHost ? createPortal(n, chatHost) : n;

  return (
    <div className="qm-room" data-testid="bar-quick-table">
      <div className="qm-room-bar">
        <span className="qm-room-tag" data-testid="text-public-identity"><span className="qm-live-dot" aria-hidden="true" /> Quick Match · public table</span>
        <ul className="qm-room-seats" aria-label="Players at this table">
          {room.players.map(p => {
            const place = room.finishOrder?.indexOf(p.id) ?? -1;
            const gone = !!room.forfeitedIds?.includes(p.id);
            const c = gone || place >= 0 ? undefined : seatConn(p.id);
            const state = gone ? (place >= 0 ? `left, placed ${ordinal(place + 1)}` : 'left, forfeited') : place >= 0 ? `placed ${ordinal(place + 1)}` : c === false ? 'reconnecting, seat kept' : '';
            return <li key={p.id} data-testid={`seat-room-${p.id}`} className={gone ? 'qm-gone' : undefined} title={`${p.name}${state ? `, ${state}` : ''}`}>
              <QuickAvatar id={p.avatarId ?? ''} label={p.name} color={p.color} me={p.id === room.meId} size={34} connected={c} />
              {(gone || place >= 0) && <span className="qm-seat-tag" aria-hidden="true">{place >= 0 ? ordinal(place + 1) : 'Left'}</span>}
              <span className="sr-only">{p.name}{state ? `, ${state}` : ''}</span>
            </li>;
          })}
        </ul>
        {member && room.status !== 'lobby' && <button type="button" className="qm-chat-btn" aria-expanded={open} aria-controls="qm-chat" onClick={() => setOpen(v => !v)} data-testid="button-toggle-chat">
          <MessageSquareText size={17} aria-hidden="true" /> Table talk
          {unread > 0 && <span className="qm-unread" aria-label={`${unread} unread`} data-testid="text-unread-count">{unread > 9 ? '9+' : unread}</span>}
        </button>}
      </div>
      {member && playing && seatsAt.at > 0 && !seats && <p className="qm-note small" role="status" data-testid="status-seat-unknown">Connection status unknown{online ? ` (last confirmed ${Math.round((now - seatsAt.at) / 1000)}s ago)` : ' while you are offline'}.</p>}
      {seats?.some(s => !s.connected) && <p className="qm-note small" role="status" data-testid="status-seat-reconnecting">A player is reconnecting. Their seat is kept and the 60-second clock keeps running.</p>}
      {open && member && portal(<ChatPanel code={code} chatKey={chatKey} room={room} names={names} messages={messages} data={data}
        loading={chat.isLoading} error={chat.isError && !data} retry={() => void chat.refetch()} onClose={() => setOpen(false)} />)}
      {open && <button type="button" className="qm-sheet-scrim" aria-label="Close table talk" onClick={() => setOpen(false)} data-testid="button-close-chat-scrim" />}
    </div>
  );
}

type ChatData = QuickChatView;

function ChatPanel({ code, chatKey, room, names, messages, data, loading, error, retry, onClose }: {
  code: string; chatKey: readonly unknown[]; room: Room; names: Map<string, Room['players'][number]>;
  messages: ChatData['messages']; data: ChatData | undefined; loading: boolean; error: boolean; retry: () => void; onClose: () => void;
}) {
  const qc = useQueryClient();
  const alive = useAlive();
  const request = useAbortRequest();
  const send = useSendQuickChat({ request });
  const safety = useUpdateQuickSafety({ request });
  const report = useReportQuickPlayer({ request });
  const [draft, setDraft] = useState<{ presetId: QuickMessageInputPresetId; requestId: string; uncertain: boolean } | null>(null);
  const [cooldown, setCooldown] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [tab, setTab] = useState<'talk' | 'safety'>('talk');
  const listRef = useRef<HTMLOListElement>(null);
  useEffect(() => { listRef.current?.scrollTo({ top: listRef.current.scrollHeight }); }, [messages.length]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, [onClose]);

  async function sendPreset(d: { presetId: QuickMessageInputPresetId; requestId: string }) {
    if (send.isPending || cooldown) return;
    setNote(null);
    setDraft({ ...d, uncertain: false });
    try {
      await send.mutateAsync({ code, data: { requestId: d.requestId, presetId: d.presetId } });
      if (!alive.current) return;
      setDraft(null);
      setCooldown(true); window.setTimeout(() => { if (alive.current) setCooldown(false); }, 3000);
      void qc.invalidateQueries({ queryKey: chatKey });
    } catch (e) {
      if (!alive.current) return;
      if (certainReject(e)) { setDraft(null); setNote({ ok: false, text: quickError(e) }); }
      else { setDraft({ ...d, uncertain: true }); setNote({ ok: false, text: 'Not sure that sent. Retry sends the same message once; it will not double up.' }); }
    }
  }

  async function setSafety(input: QuickSafetyInput) {
    if (safety.isPending) return;
    setNote(null);
    try {
      const v = await safety.mutateAsync({ code, data: input });
      if (!alive.current) return;
      qc.setQueryData(chatKey, v);
    } catch (e) { if (alive.current) { setNote({ ok: false, text: quickError(e) }); retry(); } }
  }

  // Departed (forfeited) seats are no longer members; the server would refuse per-player actions.
  const others = room.players.filter(p => p.id !== room.meId && !p.isCpu && !room.forfeitedIds?.includes(p.id));
  const labelFor = (m: ChatData['messages'][number]) => names.get(m.playerId)?.name ?? m.alias;

  return (
    <section id="qm-chat" className="qm-chat" role="dialog" aria-modal="false" aria-label="Table talk" data-testid="panel-chat">
      <header className="qm-chat-head">
        <div className="qm-seg small" role="tablist">
          <button type="button" role="tab" aria-selected={tab === 'talk'} onClick={() => setTab('talk')} data-testid="tab-chat-talk">Talk</button>
          <button type="button" role="tab" aria-selected={tab === 'safety'} onClick={() => setTab('safety')} data-testid="tab-chat-safety">Players & safety</button>
        </div>
        <button type="button" className="qm-x" onClick={onClose} aria-label="Close table talk" data-testid="button-close-chat"><X size={17} /></button>
      </header>

      {tab === 'talk' ? <>
        {loading ? <div className="qm-chat-list" role="status" aria-label="Loading messages"><div className="qm-skel" /><div className="qm-skel mt short" /></div>
          : error ? <div className="qm-msg err" role="alert">Messages could not load. <button type="button" className="qm-link" onClick={retry} data-testid="button-retry-chat">Retry</button></div>
          : <ol ref={listRef} className="qm-chat-list" aria-live="polite" data-testid="list-chat">
            {data?.muteAll && <li className="qm-note small">Everyone else is muted. Turn it off under Players & safety.</li>}
            {messages.length === 0 && !data?.muteAll && <li className="qm-chat-empty">Quiet table so far. Say good luck.</li>}
            {messages.map(m => {
              const p = names.get(m.playerId);
              const mine = m.playerId === room.meId;
              return <li key={m.id} className={`qm-bubble${mine ? ' mine' : ''}`} data-testid={`row-chat-${m.id}`}>
                <QuickAvatar id={p?.avatarId ?? m.avatarId} label="" color={p?.color} size={28} />
                <span><small>{mine ? 'You' : labelFor(m)}</small>{presetText(m.presetId)}</span>
              </li>;
            })}
          </ol>}
        {draft?.uncertain && <div className="qm-banner warn inline" role="status">
          "{presetText(draft.presetId)}" may not have sent.
          <button type="button" className="qm-link" disabled={send.isPending} onClick={() => void sendPreset(draft)} data-testid="button-chat-retry-send">Retry</button>
          <button type="button" className="qm-link" onClick={() => { setDraft(null); setNote(null); }} data-testid="button-chat-discard">Discard</button>
        </div>}
        <div className="qm-presets" role="group" aria-label="Send a preset message">
          {QUICK_PRESETS.map(p => <button key={p.id} type="button" className="qm-chip" disabled={send.isPending || cooldown || !!draft?.uncertain}
            onClick={() => void sendPreset({ presetId: p.id, requestId: newRequestId() })} data-testid={`button-preset-${p.id}`}>{p.text}</button>)}
        </div>
        <p className="qm-note small">{cooldown ? 'Sent. Next message in a few seconds.' : 'Preset phrases only. Messages disappear within 24 hours.'}</p>
      </> : <div className="qm-safety">
        <label className="qm-check row">
          <input type="checkbox" checked={!!data?.muteAll} disabled={!data || safety.isPending} onChange={e => void setSafety({ muteAll: e.target.checked })} data-testid="checkbox-mute-all" />
          <span><b>Mute everyone</b> at this table</span>
        </label>
        {others.length === 0 && <p className="qm-note">No other players at this table.</p>}
        {others.map(p => <PlayerSafety key={p.id} code={code} player={p} muted={!!data?.mutedPlayerIds.includes(p.id)} blocked={!!data?.blockedPlayerIds.includes(p.id)}
          disabled={!data || safety.isPending} onSafety={setSafety} report={report.mutateAsync} reporting={report.isPending} />)}
        <p className="qm-note small">Blocking hides their messages and avoids seating you together later. Nobody is told, and nobody is removed from this game. Guest blocks live on this device and end if site data is cleared.</p>
      </div>}
      {note && <p className={`qm-msg ${note.ok ? 'ok' : 'err'}`} role={note.ok ? 'status' : 'alert'} data-testid="status-chat-note">{note.text}</p>}
    </section>
  );
}

function PlayerSafety({ code, player, muted, blocked, disabled, onSafety, report, reporting }: {
  code: string; player: Room['players'][number]; muted: boolean; blocked: boolean; disabled: boolean;
  onSafety: (i: QuickSafetyInput) => Promise<void>;
  report: ReturnType<typeof useReportQuickPlayer>['mutateAsync']; reporting: boolean;
}) {
  const alive = useAlive();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<QuickReportInputReason | ''>('');
  const pending = useRef<{ reason: string; requestId: string } | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  async function submit() {
    if (!reason || reporting) return;
    if (!pending.current || pending.current.reason !== reason) pending.current = { reason, requestId: newRequestId() };
    setMsg(null);
    try {
      await report({ code, data: { requestId: pending.current.requestId, targetPlayerId: player.id, reason } });
      if (!alive.current) return;
      pending.current = null; setOpen(false); setReason('');
      setMsg({ ok: true, text: 'Report received. The owner reviews reports privately; this is a receipt, not a promise of a ban.' });
    } catch (e) {
      if (!alive.current) return;
      if (certainReject(e)) pending.current = null;
      setMsg({ ok: false, text: quickError(e, 'Not sure that report arrived. Submit again; it will count once.') });
    }
  }
  return (
    <div className="qm-ps" data-testid={`row-safety-${player.id}`}>
      <div className="qm-ps-top">
        <QuickAvatar id={player.avatarId ?? ''} label="" color={player.color} size={36} />
        <b>{player.name}</b>
        <div className="qm-ps-actions">
          <button type="button" className="qm-pill" aria-pressed={muted} disabled={disabled} onClick={() => void onSafety({ targetPlayerId: player.id, muted: !muted })} data-testid={`button-mute-${player.id}`}>
            {muted ? <><Volume2 size={14} /> Unmute</> : <><VolumeX size={14} /> Mute</>}</button>
          <button type="button" className="qm-pill" aria-pressed={blocked} disabled={disabled} onClick={() => void onSafety({ targetPlayerId: player.id, blocked: !blocked })} data-testid={`button-block-${player.id}`}>
            <ShieldBan size={14} /> {blocked ? 'Unblock' : 'Block'}</button>
          <button type="button" className="qm-pill warn" aria-expanded={open} onClick={() => setOpen(v => !v)} data-testid={`button-report-${player.id}`}><Flag size={14} /> Report</button>
        </div>
      </div>
      {open && <div className="qm-report">
        <div className="qm-chips" role="radiogroup" aria-label="Report reason">
          {QUICK_REPORT_REASONS.map(r => <button key={r.id} type="button" role="radio" aria-checked={reason === r.id} className="qm-chip" onClick={() => setReason(r.id)} data-testid={`radio-reason-${r.id}-${player.id}`}>{r.text}</button>)}
        </div>
        <button type="button" className="qm-btn danger" disabled={!reason || reporting} onClick={() => void submit()} data-testid={`button-submit-report-${player.id}`}>{reporting ? 'Sending…' : 'Send report'}</button>
        <p className="qm-note small">Recent preset messages may be attached as evidence. Limit: one report a minute.</p>
      </div>}
      {msg && <p className={`qm-msg ${msg.ok ? 'ok' : 'err'}`} role={msg.ok ? 'status' : 'alert'}>{msg.text}</p>}
    </div>
  );
}

function ordinal(n: number) { return n === 1 ? '1st' : n === 2 ? '2nd' : n === 3 ? '3rd' : `${n}th`; }
