import { useEffect, useState } from "react";
import { AppState, Pressable, Text, View } from "react-native";
import { useIsMutating, useQueryClient } from "@tanstack/react-query";
import { Ionicons } from "@expo/vector-icons";
import {
  getGetMyAccomplishmentRoomsQueryKey, getGetRoomAccomplishmentsQueryKey,
  useGetMyAccomplishmentRooms, useGetRoomAccomplishments, useSetRoomAccomplishmentSharing,
  useRevokeAllAccomplishmentSharing, getSetRoomAccomplishmentSharingMutationKey,
} from "@workspace/api-client-react";
import { Button, Card, Copy, Notice, Row } from "@/components/ui";
import { useColors } from "@/hooks/useColors";
import { errorText } from "@/lib/device";

const F = { b: "BricolageGrotesque_700Bold", m: "BricolageGrotesque_500Medium" };

function useActive() {
  const [on, setOn] = useState(AppState.currentState === "active");
  useEffect(() => { const s = AppState.addEventListener("change", st => setOn(st === "active")); return () => s.remove(); }, []);
  return on;
}

export function TableComparison({ userId }: { userId: string }) {
  const c = useColors(), active = useActive();
  const qc = useQueryClient(), revoke = useRevokeAllAccomplishmentSharing();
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
        typeof q.queryKey[0] === "string" && q.queryKey[0].includes("/rooms/") &&
        q.queryKey[0].endsWith("/accomplishments") && q.queryKey.includes(userId) };
      await qc.cancelQueries(filter);
      qc.removeQueries(filter);
      setCode(null);
      setConfirm(false);
      setRemoved(true);
    } catch { /* Keep confirmation and the error available for retry. */ }
    finally { setBusy(false); }
  };
  const rooms = useGetMyAccomplishmentRooms({ query: { queryKey: [...getGetMyAccomplishmentRoomsQueryKey(), userId], enabled: !!userId && active, retry: 1, staleTime: 0, gcTime: 0, refetchInterval: 15000 } });
  const [code, setCode] = useState<string | null>(null);
  const codes = rooms.data?.codes ?? [];
  const sel = code && codes.includes(code) ? code : null;
  return <Card>
    <Copy large>Compare at a table</Copy>
    <Copy muted>Optional and off by default at every table. If you switch it on, only people currently seated there with a linked account see your name, colour, earned milestone names and best win and day streaks. Everything else stays private.</Copy>
    <Copy large>Sharing privacy</Copy>
    <Copy muted>Remove all your existing table sharing permissions together. Your private accomplishments and other players' choices stay unchanged.</Copy>
    {confirm ? <View style={{ gap: 10 }}>
      <Copy>Stop sharing at every table? Sharing again will require a separate choice at each table. Active viewers refresh within a few seconds.</Copy>
      <Button title={busy ? "Stopping sharing…" : "Yes, stop at every table"} danger busy={busy} disabled={busy || writes > 0} testID="cmp-confirm-all" onPress={() => void stopAll()} />
      <Button title="Cancel" secondary disabled={busy} testID="cmp-cancel-all" onPress={() => { setConfirm(false); revoke.reset(); }} />
    </View> : <Button title="Stop sharing at every table" secondary icon="eye-off-outline" disabled={busy || writes > 0} testID="cmp-revoke-all" onPress={() => { setConfirm(true); setRemoved(false); revoke.reset(); }} />}
    {writes > 0 && <Notice>Saving your table choice first…</Notice>}
    {revoke.isError && <Notice error>Could not confirm that all sharing stopped. Please try again. {errorText(revoke.error)}</Notice>}
    {removed && <Notice>Removed your existing table sharing permissions. You can still view friends who share, and choose to share again at a specific table.</Notice>}
    {!active ? <Notice>Paused while the app is in the background.</Notice>
    : rooms.isLoading ? <Notice>Finding your linked tables…</Notice>
    : rooms.isError ? <><Notice error>{errorText(rooms.error)}</Notice><Button title="Try again" secondary testID="cmp-rooms-retry" onPress={() => void rooms.refetch()} /></>
    : codes.length === 0 ? <Copy muted>No linked tables right now. Join an online table and link your account to your seat. Nothing is linked automatically.</Copy>
    : <>
      <Row>{codes.map(k => <Pressable key={k} testID={`cmp-room-${k}`} accessibilityRole="button" accessibilityState={{ selected: sel === k }} onPress={() => setCode(sel === k ? null : k)}
        style={({ pressed }) => ({ minHeight: 44, paddingHorizontal: 14, justifyContent: "center", borderRadius: 99, borderWidth: 1, borderColor: sel === k ? c.foreground : c.border, backgroundColor: sel === k ? c.foreground : c.card, opacity: pressed ? .7 : 1 })}>
        <Text style={{ fontFamily: F.b, fontSize: 13, letterSpacing: 1, color: sel === k ? c.background : c.foreground }}>{k}</Text></Pressable>)}</Row>
      {sel ? <RoomView key={sel} code={sel} userId={userId} locked={confirm || busy} /> : <Copy muted>Pick a table to look. Looking does not share anything.</Copy>}
    </>}
  </Card>;
}

function RoomView({ code, userId, locked }: { code: string; userId: string; locked: boolean }) {
  const qc = useQueryClient(), c = useColors();
  const [gen, setGen] = useState(0);
  const [override, setOverride] = useState<boolean | null>(null);
  const base = [...getGetRoomAccomplishmentsQueryKey(code), userId];
  const q = useGetRoomAccomplishments(code, { query: { queryKey: [...base, gen], enabled: !!code && !!userId, retry: 1, staleTime: 0, gcTime: 0, refetchInterval: 3000 } });
  const share = useSetRoomAccomplishmentSharing({ mutation: {
    onMutate: async ({ data }) => {
      await qc.cancelQueries({ queryKey: base }); qc.removeQueries({ queryKey: base }); setGen(g => g + 1);
      if (!data.enabled) setOverride(false);
    },
  } });
  useEffect(() => () => { const k = [...getGetRoomAccomplishmentsQueryKey(code), userId]; void qc.cancelQueries({ queryKey: k }); qc.removeQueries({ queryKey: k }); }, [qc, code, userId]);
  const fresh = q.isSuccess ? q.data : undefined;
  const enabled = override ?? fresh?.sharingEnabled ?? false;
  useEffect(() => { if (fresh && override !== null && fresh.sharingEnabled === override) setOverride(null); }, [fresh, override]);
  const toggle = async (next: boolean) => {
    if (locked) return;
    try {
      const r = await share.mutateAsync({ code, data: { enabled: next } });
      await qc.cancelQueries({ queryKey: base }); qc.removeQueries({ queryKey: base });
      setOverride(r.enabled); setGen(g => g + 1);
    } catch { setOverride(null); setGen(g => g + 1); }
  };
  const players = override === false || share.isPending ? [] : fresh?.players ?? [];
  return <View style={{ gap: 10 }} testID={`cmp-panel-${code}`}>
    <Text testID="cmp-sharing-status" style={{ fontFamily: F.b, fontSize: 15, color: c.foreground }}>{enabled ? "You are sharing at this table" : "You are not sharing at this table"}</Text>
    <Copy muted>{enabled ? "Turn it off any time. Other active viewers refresh within a few seconds." : "You can see friends who share without sharing your own summary."}</Copy>
    <Button title={enabled ? (share.isPending ? "Stopping…" : "Stop sharing") : (share.isPending ? "Sharing…" : "Share at this table")} secondary={enabled} busy={share.isPending}
      disabled={locked || share.isPending || (q.isLoading && override === null)} icon={enabled ? "eye-off-outline" : "share-social-outline"} testID={enabled ? "cmp-revoke" : "cmp-enable"} onPress={() => void toggle(!enabled)} />
    {share.isError && <Notice error>That change did not save. {errorText(share.error)}</Notice>}
    {q.isError ? <><Notice error>{errorText(q.error)}</Notice><Button title="Try again" secondary testID="cmp-retry" onPress={() => void q.refetch()} /></>
    : q.isLoading || share.isPending ? <Notice>Loading the table…</Notice>
    : <>
      {!enabled && <Copy muted>Your accomplishments remain hidden from this table.</Copy>}
      {fresh?.hasCpu && <Copy muted>Computer seats at this table never have stats.</Copy>}
      {fresh?.includesCpuTables && <Copy muted>Shared lifetime accomplishments include tables played with computers.</Copy>}
      {players.length === 0 ? <Copy muted>Nobody here is sharing yet.</Copy>
      : players.map((p, i) => <View key={`${p.color}-${i}`} testID={`cmp-player-${i}`} style={{ flexDirection: "row", gap: 12, padding: 14, borderRadius: 16, borderWidth: 1, borderColor: c.border, alignItems: "center" }}>
        <View style={{ width: 16, height: 16, borderRadius: 8, backgroundColor: p.color, borderWidth: 2, borderColor: c.border }} />
        <View style={{ flex: 1, gap: 3 }}>
          <Text style={{ fontFamily: F.b, fontSize: 15, color: c.foreground }}>{p.displayName}</Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}><Ionicons name="trophy-outline" size={13} color={c.mutedForeground} /><Text style={{ fontFamily: F.m, fontSize: 12, color: c.foreground }}>Best {p.bestWins} wins · Best {p.bestDays} days</Text></View>
          <Text style={{ fontFamily: F.m, fontSize: 12, color: c.mutedForeground }}>{p.milestones.length === 0 ? "No milestones earned yet" : p.milestones.map(m => m.title).join(" · ")}</Text>
        </View>
        <Text style={{ fontFamily: F.b, fontSize: 20, color: c.primary }}>{p.milestones.length}</Text>
      </View>)}
    </>}
  </View>;
}
