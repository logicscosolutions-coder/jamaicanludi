import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AccessibilityInfo, Animated, Pressable, StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  useGetQuickChat, getGetQuickChatQueryKey, useSendQuickChat, useUpdateQuickSafety, useReportQuickPlayer,
  useHeartbeatQuickMatch, useCancelQuickMatch, getGetQuickMatchQueryKey,
  type Room, type QuickChatView, type QuickSeat, type QuickSafetyInput, type QuickMessageInputPresetId, type QuickReportInputReason,
} from "@workspace/api-client-react";
import { QUICK_PRESETS, QUICK_REPORT_REASONS } from "@workspace/ludi-engine";
import { useColors } from "@/hooks/useColors";
import { Button, Card, Copy, Notice, Row } from "@/components/ui";
import { avatarUri, certainReject, newRequestId, presetText, quickError, useAbortRequest, useAlive, useNow, STALE_MS } from "@/lib/quick";

export function QuickAvatar({ id, label, color, me = false, size = 52, connected }: { id: string; label: string; color?: string; me?: boolean; size?: number; connected?: boolean }) {
  const c = useColors();
  return <View accessible={!!label} accessibilityLabel={label || undefined} style={{ width: size + 8, height: size + 8, alignItems: "center", justifyContent: "center" }}>
    <View style={{ width: size + 8, height: size + 8, borderRadius: (size + 8) / 2, borderWidth: 3, borderColor: me ? c.gold : color ?? c.sea, padding: 1, backgroundColor: c.paper }}>
      <Image source={{ uri: avatarUri(id) }} style={{ width: size, height: size, borderRadius: size / 2 }} contentFit="contain" accessibilityIgnoresInvertColors />
    </View>
    {connected !== undefined && <View style={[styles.dot, { backgroundColor: connected ? c.online : c.offline, borderColor: c.paper }]} />}
    {me && <View style={[styles.you, { backgroundColor: c.gold, borderColor: c.ink }]}><Text style={{ fontFamily: "BricolageGrotesque_800ExtraBold", fontSize: 10, color: c.ink }}>You</Text></View>}
  </View>;
}

export function Chip({ title, selected = false, onPress, disabled = false, testID }: { title: string; selected?: boolean; onPress: () => void; disabled?: boolean; testID?: string }) {
  const c = useColors();
  return <Pressable accessibilityRole="radio" accessibilityState={{ selected, disabled }} testID={testID} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [styles.chip, { borderColor: c.ink, backgroundColor: selected ? c.gold : c.paper, opacity: disabled ? .5 : pressed ? .8 : 1 }]}>
    <Text style={{ fontFamily: "BricolageGrotesque_700Bold", color: c.ink, fontSize: 15 }}>{title}</Text>
  </Pressable>;
}

/** Gentle arrival; respects the OS reduce-motion setting. */
export function Arrive({ children }: { children: ReactNode }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    let live = true;
    AccessibilityInfo.isReduceMotionEnabled().then(reduce => {
      if (!live) return;
      if (reduce) v.setValue(1); else Animated.timing(v, { toValue: 1, duration: 420, useNativeDriver: true }).start();
    }).catch(() => v.setValue(1));
    return () => { live = false; };
  }, [v]);
  return <Animated.View style={{ opacity: v, transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [.92, 1] }) }] }}>{children}</Animated.View>;
}

/** Public room strip + preset chat. Placed in normal flow below the board so dice and pieces stay unobstructed. */
export function QuickRoomPanel({ room, accountKey, active }: { room: Room; accountKey: string; active: boolean }) {
  const c = useColors(), qc = useQueryClient(), alive = useAlive(), request = useAbortRequest();
  const code = room.code, member = !!room.meId && room.players.some(p => p.id === room.meId);
  const hb = useHeartbeatQuickMatch({ request }), hbRef = useRef(hb.mutateAsync); hbRef.current = hb.mutateAsync;
  const [seatsAt, setSeatsAt] = useState<{ seats: QuickSeat[] | null; at: number }>({ seats: null, at: 0 });
  const now = useNow();
  const seats = active && now - seatsAt.at <= STALE_MS ? seatsAt.seats : null;
  useEffect(() => {
    if (!member || room.status !== "playing" || !active) return;
    let stop = false;
    const beat = () => hbRef.current({ data: {} }).then(v => {
      if (stop || !alive.current) return;
      qc.setQueryData([...getGetQuickMatchQueryKey(), accountKey], v);
      setSeatsAt({ seats: v.assignment?.roomCode === code ? v.assignment.seats : null, at: Date.now() });
    }).catch(() => {});
    void beat();
    const t = setInterval(beat, 3000);
    return () => { stop = true; clearInterval(t); };
  }, [member, room.status, active, code, accountKey, qc, alive]);

  const chatKey = useMemo(() => [...getGetQuickChatQueryKey(code), accountKey] as const, [code, accountKey]);
  const chat = useGetQuickChat(code, { query: { queryKey: chatKey, enabled: member && room.status !== "lobby", refetchInterval: active ? 3000 : false, retry: 1 } });
  const data = chat.data;
  const messages = useMemo(() => {
    if (!data) return [];
    const hidden = new Set([...data.mutedPlayerIds, ...data.blockedPlayerIds]);
    return data.messages.filter(m => m.playerId === room.meId || (!data.muteAll && !hidden.has(m.playerId))).slice(-40);
  }, [data, room.meId]);
  const [open, setOpen] = useState(false), [seen, setSeen] = useState<string | null>(null);
  const lastId = messages[messages.length - 1]?.id ?? null;
  useEffect(() => { if (open) setSeen(lastId); }, [open, lastId]);
  const idx = seen ? messages.findIndex(m => m.id === seen) : -1;
  const unread = open ? 0 : messages.slice(idx + 1).filter(m => m.playerId !== room.meId).length;

  return <View style={{ gap: 12 }}>
    <View style={[styles.bar, { backgroundColor: c.sea }]} testID="bar-quick-table">
      <Text style={{ color: c.paper, fontFamily: "BricolageGrotesque_700Bold", fontSize: 12, letterSpacing: 1 }}>QUICK MATCH · PUBLIC TABLE</Text>
      <View style={{ flexDirection: "row", gap: 10, flexWrap: "wrap" }}>
        {room.players.map(p => {
          const place = room.finishOrder?.indexOf(p.id) ?? -1, gone = !!room.forfeitedIds?.includes(p.id);
          const conn = gone || place >= 0 ? undefined : seats?.find(s => s.playerId === p.id)?.connected;
          const state = gone ? (place >= 0 ? `left, placed ${ordinal(place + 1)}` : "left, forfeited") : place >= 0 ? `placed ${ordinal(place + 1)}` : conn === false ? "reconnecting, seat kept" : "";
          return <View key={p.id} style={{ alignItems: "center", opacity: gone ? .5 : 1 }}>
            <QuickAvatar id={p.avatarId ?? ""} label={`${p.name}${state ? `, ${state}` : ""}`} color={p.color} me={p.id === room.meId} size={30} connected={conn} />
            {(gone || place >= 0) && <Text style={{ color: c.paper, fontSize: 10, fontFamily: "BricolageGrotesque_800ExtraBold" }}>{place >= 0 ? ordinal(place + 1) : "Left"}</Text>}
          </View>; })}
      </View>
      {member && room.status !== "lobby" && <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={`Table talk${unread ? `, ${unread} unread` : ""}`}
        testID="button-toggle-chat" onPress={() => setOpen(v => !v)} style={[styles.chatBtn, { backgroundColor: c.paper, borderColor: c.ink }]}>
        <Text style={{ fontFamily: "BricolageGrotesque_800ExtraBold", color: c.ink }}>{open ? "Hide table talk" : "Table talk"}</Text>
        {unread > 0 && <View style={[styles.badge, { backgroundColor: c.destructive }]}><Text style={{ color: c.paper, fontSize: 12, fontFamily: "BricolageGrotesque_700Bold" }}>{unread > 9 ? "9+" : unread}</Text></View>}
      </Pressable>}
    </View>
    {member && room.status === "playing" && seatsAt.at > 0 && !seats && <Copy muted>Connection status unknown (last confirmed {Math.round((now - seatsAt.at) / 1000)}s ago).</Copy>}
    {seats?.some(s => !s.connected) && <Copy muted>A player is reconnecting. Their seat is kept and the 60-second clock keeps running.</Copy>}
    {open && member && <ChatCard code={code} chatKey={chatKey} room={room} data={data} messages={messages} loading={chat.isLoading} error={chat.isError && !data} retry={() => void chat.refetch()} />}
    {room.status === "finished" && member && <QuickFinished accountKey={accountKey} />}
  </View>;
}

function ChatCard({ code, chatKey, room, data, messages, loading, error, retry }: {
  code: string; chatKey: readonly unknown[]; room: Room; data: QuickChatView | undefined; messages: QuickChatView["messages"]; loading: boolean; error: boolean; retry: () => void;
}) {
  const c = useColors(), qc = useQueryClient(), alive = useAlive(), request = useAbortRequest();
  const send = useSendQuickChat({ request }), safety = useUpdateQuickSafety({ request }), report = useReportQuickPlayer({ request });
  const [draft, setDraft] = useState<{ presetId: QuickMessageInputPresetId; requestId: string; uncertain: boolean } | null>(null);
  const [cooldown, setCooldown] = useState(false), [note, setNote] = useState<string | null>(null), [tab, setTab] = useState<"talk" | "safety">("talk");
  const names = new Map(room.players.map(p => [p.id, p]));
  const sendPreset = async (d: { presetId: QuickMessageInputPresetId; requestId: string }) => {
    if (send.isPending || cooldown) return;
    setNote(null); setDraft({ ...d, uncertain: false });
    try {
      await send.mutateAsync({ code, data: { requestId: d.requestId, presetId: d.presetId } });
      if (!alive.current) return;
      setDraft(null); setCooldown(true); setTimeout(() => { if (alive.current) setCooldown(false); }, 3000);
      void qc.invalidateQueries({ queryKey: chatKey });
    } catch (e) {
      if (!alive.current) return;
      if (certainReject(e)) { setDraft(null); setNote(quickError(e)); } else setDraft({ ...d, uncertain: true });
    }
  };
  const setSafety = async (input: QuickSafetyInput) => {
    if (safety.isPending) return;
    setNote(null);
    try { const v = await safety.mutateAsync({ code, data: input }); if (alive.current) qc.setQueryData(chatKey, v); }
    catch (e) { if (alive.current) { setNote(quickError(e)); retry(); } }
  };
  const others = room.players.filter(p => p.id !== room.meId && !p.isCpu && !room.forfeitedIds?.includes(p.id));
  return <Card>
    <Row><Chip title="Talk" selected={tab === "talk"} onPress={() => setTab("talk")} testID="tab-chat-talk" /><Chip title="Players & safety" selected={tab === "safety"} onPress={() => setTab("safety")} testID="tab-chat-safety" /></Row>
    {tab === "talk" ? <>
      {loading ? <Copy muted>Loading messages…</Copy> : error ? <><Notice error>Messages could not load.</Notice><Button secondary title="Retry" onPress={retry} testID="button-retry-chat" /></> :
        <View style={{ gap: 8 }} accessibilityLiveRegion="polite">
          {data?.muteAll && <Copy muted>Everyone else is muted.</Copy>}
          {messages.length === 0 && !data?.muteAll && <Copy muted>Quiet table so far. Say good luck.</Copy>}
          {messages.map(m => { const p = names.get(m.playerId), mine = m.playerId === room.meId;
            return <View key={m.id} style={{ flexDirection: mine ? "row-reverse" : "row", gap: 8, alignItems: "flex-end" }}>
              <QuickAvatar id={p?.avatarId ?? m.avatarId} label="" color={p?.color} size={24} />
              <View style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: 14, backgroundColor: mine ? c.gold : c.seaSoft, maxWidth: "78%" }}>
                <Text style={{ fontSize: 11, color: c.mutedForeground, fontFamily: "BricolageGrotesque_600SemiBold" }}>{mine ? "You" : p?.name ?? m.alias}</Text>
                <Text style={{ fontSize: 15, color: c.ink, fontFamily: "BricolageGrotesque_700Bold" }}>{presetText(m.presetId)}</Text>
              </View>
            </View>; })}
        </View>}
      {draft?.uncertain && <><Notice>"{presetText(draft.presetId)}" may not have sent. Retry sends it once; it will not double up.</Notice>
        <Row><Button secondary title="Retry" busy={send.isPending} onPress={() => void sendPreset(draft)} testID="button-chat-retry-send" /><Button secondary title="Discard" onPress={() => setDraft(null)} testID="button-chat-discard" /></Row></>}
      <Row>{QUICK_PRESETS.map(p => <Chip key={p.id} title={p.text} disabled={send.isPending || cooldown || !!draft?.uncertain} onPress={() => void sendPreset({ presetId: p.id, requestId: newRequestId() })} testID={`button-preset-${p.id}`} />)}</Row>
      <Copy muted>{cooldown ? "Sent. Next message in a few seconds." : "Preset phrases only. Messages disappear within 24 hours."}</Copy>
    </> : <>
      <Button secondary={!data?.muteAll} title={data?.muteAll ? "Unmute everyone" : "Mute everyone"} disabled={!data || safety.isPending} onPress={() => void setSafety({ muteAll: !data?.muteAll })} testID="button-mute-all" />
      {others.map(p => <PlayerSafety key={p.id} code={code} player={p} muted={!!data?.mutedPlayerIds.includes(p.id)} blocked={!!data?.blockedPlayerIds.includes(p.id)}
        disabled={!data || safety.isPending} onSafety={setSafety} report={report.mutateAsync} reporting={report.isPending} />)}
      <Copy muted>Blocking hides their messages and avoids seating you together later. Nobody is told or removed from this game. Guest blocks stay on this device and end if the app data is cleared.</Copy>
    </>}
    {note && <Notice error>{note}</Notice>}
  </Card>;
}

function PlayerSafety({ code, player, muted, blocked, disabled, onSafety, report, reporting }: {
  code: string; player: Room["players"][number]; muted: boolean; blocked: boolean; disabled: boolean;
  onSafety: (i: QuickSafetyInput) => Promise<void>; report: ReturnType<typeof useReportQuickPlayer>["mutateAsync"]; reporting: boolean;
}) {
  const c = useColors(), alive = useAlive();
  const [open, setOpen] = useState(false), [reason, setReason] = useState<QuickReportInputReason | null>(null);
  const pending = useRef<{ reason: string; requestId: string } | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const submit = async () => {
    if (!reason || reporting) return;
    if (!pending.current || pending.current.reason !== reason) pending.current = { reason, requestId: newRequestId() };
    setMsg(null);
    try {
      await report({ code, data: { requestId: pending.current.requestId, targetPlayerId: player.id, reason } });
      if (!alive.current) return;
      pending.current = null; setOpen(false); setReason(null);
      setMsg({ ok: true, text: "Report received. The owner reviews reports privately; this is a receipt, not a promise of a ban." });
    } catch (e) {
      if (!alive.current) return;
      if (certainReject(e)) pending.current = null;
      setMsg({ ok: false, text: quickError(e, "Not sure that report arrived. Send again; it will count once.") });
    }
  };
  return <View style={{ gap: 8, padding: 12, borderRadius: 14, backgroundColor: c.paper, borderWidth: 1, borderColor: c.border }}>
    <Row><QuickAvatar id={player.avatarId ?? ""} label="" color={player.color} size={30} /><Copy large>{player.name}</Copy></Row>
    <Row>
      <Button secondary title={muted ? "Unmute" : "Mute"} disabled={disabled} onPress={() => void onSafety({ targetPlayerId: player.id, muted: !muted })} testID={`button-mute-${player.id}`} />
      <Button secondary title={blocked ? "Unblock" : "Block"} disabled={disabled} onPress={() => void onSafety({ targetPlayerId: player.id, blocked: !blocked })} testID={`button-block-${player.id}`} />
      <Button secondary title={open ? "Close report" : "Report"} onPress={() => setOpen(v => !v)} testID={`button-report-${player.id}`} />
    </Row>
    {open && <>
      <Row>{QUICK_REPORT_REASONS.map(r => <Chip key={r.id} title={r.text} selected={reason === r.id} onPress={() => setReason(r.id)} testID={`radio-reason-${r.id}-${player.id}`} />)}</Row>
      <Button danger title="Send report" disabled={!reason} busy={reporting} onPress={() => void submit()} testID={`button-submit-report-${player.id}`} />
    </>}
    {msg && <Notice error={!msg.ok}>{msg.text}</Notice>}
  </View>;
}

function QuickFinished({ accountKey }: { accountKey: string }) {
  const router = useRouter(), qc = useQueryClient(), alive = useAlive();
  const cancel = useCancelQuickMatch({ request: useAbortRequest() });
  const [err, setErr] = useState<string | null>(null);
  const again = async () => {
    setErr(null);
    try {
      await cancel.mutateAsync({ data: {} });
      if (!alive.current) return;
      await qc.invalidateQueries({ queryKey: [...getGetQuickMatchQueryKey(), accountKey] });
      router.replace("/quick-match");
    } catch (e) { if (alive.current) setErr(quickError(e, "Could not confirm your old seat was released. Try again.")); }
  };
  return <Card>
    <Copy large>Good game, table.</Copy>
    <Copy muted>Placings above are final. Play again releases this table, then lets you choose a brand-new seat. Nobody is queued for you.</Copy>
    <Button title="Play again" icon="refresh-outline" busy={cancel.isPending} onPress={() => void again()} testID="button-quick-play-again-room" />
    {err && <Notice error>{err}</Notice>}
  </Card>;
}

const styles = StyleSheet.create({
  dot: { position: "absolute", right: 0, top: 0, width: 12, height: 12, borderRadius: 6, borderWidth: 2 },
  you: { position: "absolute", bottom: -6, paddingHorizontal: 6, borderRadius: 8, borderWidth: 1 },
  chip: { minHeight: 44, paddingHorizontal: 14, paddingVertical: 9, borderRadius: 22, borderWidth: 2, justifyContent: "center" },
  bar: { padding: 14, borderRadius: 18, gap: 10 },
  chatBtn: { flexDirection: "row", alignItems: "center", gap: 8, alignSelf: "flex-start", minHeight: 44, paddingHorizontal: 14, borderRadius: 22, borderWidth: 2 },
  badge: { minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 5, alignItems: "center", justifyContent: "center" },
});

function ordinal(n: number) { return n === 1 ? "1st" : n === 2 ? "2nd" : n === 3 ? "3rd" : `${n}th`; }
