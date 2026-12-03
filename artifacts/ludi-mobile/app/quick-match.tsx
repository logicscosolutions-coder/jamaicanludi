import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Platform, Pressable, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  useGetQuickMatch, getGetQuickMatchQueryKey, useJoinQuickMatch, useHeartbeatQuickMatch, useCancelQuickMatch, useResetQuickSafety,
  type QuickAssignment, type QuickEntryInputAvatarId, type QuickMatchView,
} from "@workspace/api-client-react";
import { useDevice } from "@/lib/device";
import { useColors } from "@/hooks/useColors";
import { Button, Card, Copy, Notice, Page, Row } from "@/components/ui";
import { NativeBoard } from "@/components/native-board";
import { Arrive, Chip, QuickAvatar } from "@/components/quick";
import { certainReject, quickError, useAbortRequest, useAccountKey, useAlive, useCountdown, useNow, STALE_MS } from "@/lib/quick";

type Outcome = { kind: "started"; roomCode: string } | { kind: "released" } | { kind: "cancelled" } | { kind: "left" } | null;

export default function QuickMatchScreen() {
  const key = useAccountKey(), d = useDevice();
  return <Page title="Quick Match" back>
    {key === null || !d.onlineReady ? <><Notice>{d.error ?? "Connecting your secure device identity…"}</Notice>{d.error && <Button secondary title="Retry" onPress={d.retry} testID="button-retry-device" />}</>
      : <Inner key={key} accountKey={key} />}
  </Page>;
}

function confirmAsk(title: string, body: string, ok: string, run: () => void) {
  if (Platform.OS === "web") { if (globalThis.confirm?.(`${title}\n\n${body}`)) run(); return; }
  Alert.alert(title, body, [{ text: "Keep", style: "cancel" }, { text: ok, style: "destructive", onPress: run }]);
}

function Inner({ accountKey }: { accountKey: string }) {
  const d = useDevice(), router = useRouter(), qc = useQueryClient(), alive = useAlive(), request = useAbortRequest();
  const key = useMemo(() => [...getGetQuickMatchQueryKey(), accountKey] as const, [accountKey]);
  const q = useGetQuickMatch({ query: { queryKey: key, refetchInterval: d.active ? 3000 : false, retry: 1 } });
  const join = useJoinQuickMatch({ request }), hb = useHeartbeatQuickMatch({ request }), cancel = useCancelQuickMatch({ request }), reset = useResetQuickSafety({ request });
  const [outcome, setOutcome] = useState<Outcome>(null), [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null), [shaky, setShaky] = useState(false);
  const view = q.data, a = view?.assignment ?? null;
  const pending = a && (a.status === "waiting" || a.status === "countdown") ? a : null;
  const lastWaiting = useRef<string | null>(null), cancelling = useRef(false);
  useEffect(() => {
    if (!view) return;
    if (pending) { lastWaiting.current = pending.roomCode; return; }
    if (lastWaiting.current && !a && !cancelling.current) setOutcome({ kind: "released" });
    lastWaiting.current = null;
  }, [view, pending, a]);
  // Suppressed while the already-started Rejoin / forfeit choice is showing.
  const choosing = outcome?.kind === "started";
  useEffect(() => { if (!choosing && a?.status === "playing") router.replace({ pathname: "/room/[code]", params: { code: a.roomCode } }); }, [choosing, a?.status, a?.roomCode]);
  const hbRef = useRef(hb.mutateAsync); hbRef.current = hb.mutateAsync;
  const hasSeat = !!pending;
  useEffect(() => {
    if (!hasSeat || !d.active) return;
    let stop = false;
    const beat = () => hbRef.current({ data: {} }).then(v => { if (!stop && alive.current) { setShaky(false); qc.setQueryData(key, v); } })
      .catch(() => { if (!stop && alive.current) setShaky(true); });
    void beat();
    const t = setInterval(beat, 3000);
    return () => { stop = true; clearInterval(t); };
  }, [hasSeat, d.active, qc, key, alive]);

  const doCancel = async (confirmForfeit = false) => {
    if (cancel.isPending) return;
    setMsg(null); cancelling.current = true;
    try {
      const r = await cancel.mutateAsync({ data: confirmForfeit ? { confirmForfeit: true } : {} });
      if (!alive.current) return;
      if (r.outcome === "already_started" && r.roomCode) setOutcome({ kind: "started", roomCode: r.roomCode });
      else setOutcome({ kind: r.outcome === "left" ? "left" : "cancelled" });
      await qc.invalidateQueries({ queryKey: key });
    } catch (e) { if (alive.current) { setMsg({ ok: false, text: quickError(e, "We could not confirm the cancel. Checking your seat now.") }); void q.refetch(); } }
    finally { cancelling.current = false; }
  };

  if (q.isLoading) return <Notice>Checking your Quick Match seat…</Notice>;
  if (!view) return <Card><Copy large>Quick Match is not answering.</Copy><Copy muted>The matching service could not be reached. Private rooms are not affected.</Copy>
    <Button title="Try again" onPress={() => void q.refetch()} testID="button-retry-quick" /></Card>;

  if (outcome?.kind === "started") return <Started code={outcome.roomCode} busy={cancel.isPending} msg={msg?.text ?? null}
    onRejoin={() => router.replace({ pathname: "/room/[code]", params: { code: outcome.roomCode } })} onForfeit={() => void doCancel(true)} />;

  if (pending) return <>
    {(shaky || q.isError) && <Notice>Connection is shaky. Still trying to hold your seat. Nothing rejoins automatically.</Notice>}
    <Waiting assignment={pending} serverNow={view.serverNow} confirmedAt={q.dataUpdatedAt} live={d.active} busy={cancel.isPending} onCancel={() => void doCancel()} />
    {msg && <Notice error>{msg.text}</Notice>}
  </>;

  if (a?.status === "finished") return <Card>
    <Copy large>That game is done.</Copy>
    <Copy muted>Full placings stay on the table. Play again releases this table first, then lets you choose a new seat.</Copy>
    <Row><Button secondary title="See results" onPress={() => router.push({ pathname: "/room/[code]", params: { code: a.roomCode } })} testID="link-quick-results" />
      <Button title="Play again" busy={cancel.isPending} onPress={() => void doCancel().then(() => { if (alive.current) setOutcome(null); })} testID="button-quick-play-again" /></Row>
    {msg && <Notice error>{msg.text}</Notice>}
  </Card>;

  return <>
    {outcome && <Notice>{outcome.kind === "released" ? "Your waiting seat was released because this device stopped checking in. Choose again when you are ready." : outcome.kind === "left" ? "You left that game. Earned placings stay." : "Search cancelled. You are not in a queue."}</Notice>}
    <Entry view={view} busy={join.isPending} resetBusy={reset.isPending} msg={msg}
      onJoin={async (alias, avatarId, useAccount) => {
        setMsg(null);
        try {
          const v = await join.mutateAsync({ data: { alias, avatarId: avatarId as QuickEntryInputAvatarId, useAccount, ...(useAccount ? { adultConfirmed: true } : {}) } });
          if (alive.current) { setOutcome(null); qc.setQueryData(key, v); }
        } catch (e) {
          if (!alive.current) return;
          setMsg({ ok: false, text: quickError(e, "We could not confirm whether you joined. Checking your seat; we will not join again for you.") });
          if (!certainReject(e)) void q.refetch();
        }
      }}
      onReset={() => confirmAsk("Reset saved mutes and blocks?", "Players you blocked could be seated with you again.", "Reset", async () => {
        setMsg(null);
        try { await reset.mutateAsync(); if (alive.current) { setMsg({ ok: true, text: "Saved mutes and blocks cleared." }); void q.refetch(); } }
        catch (e) { if (alive.current) { setMsg({ ok: false, text: quickError(e) }); void q.refetch(); } }
      })} />
  </>;
}

function Entry({ view, busy, resetBusy, msg, onJoin, onReset }: {
  view: QuickMatchView; busy: boolean; resetBusy: boolean; msg: { ok: boolean; text: string } | null;
  onJoin: (alias: string, avatarId: string, useAccount: boolean) => void; onReset: () => void;
}) {
  const c = useColors(), signedIn = useAccountKey()?.startsWith("u:") ?? false;
  const [alias, setAlias] = useState(""), [avatar, setAvatar] = useState(""), [useAcct, setUseAcct] = useState(false), [adult, setAdult] = useState(false);
  const ready = view.enabled && view.aliasChoices.includes(alias) && view.avatars.some(v => v.id === avatar) && (!useAcct || adult) && !busy;
  const chosen = view.avatars.find(v => v.id === avatar);
  return <>
    <Text style={{ fontFamily: "BricolageGrotesque_800ExtraBold", fontSize: 30, lineHeight: 33, color: c.ink }}>Four strangers.{"\n"}<Text style={{ color: c.sea }}>One good table.</Text></Text>
    <Card>
      <Copy><Text style={{ fontFamily: "BricolageGrotesque_800ExtraBold" }}>4 human players.</Text> No computers, invites or codes.</Copy>
      <Copy><Text style={{ fontFamily: "BricolageGrotesque_800ExtraBold" }}>Preset chat only.</Text> Six friendly phrases. No typing, links or voice.</Copy>
      <Copy><Text style={{ fontFamily: "BricolageGrotesque_800ExtraBold" }}>Fixed 60-second turns.</Text> If you drop, your seat waits and the clock keeps going.</Copy>
      <Copy muted>Nobody sees your name, photo or account. Mute, block or report anyone from the table.</Copy>
    </Card>
    {!view.enabled && <Notice>Quick Match is not open yet. It is waiting on a release review. Private rooms and practice work as usual.</Notice>}
    <Card>
      <Copy large>Your table alias</Copy>
      {view.aliasChoices.length === 0 ? <Copy muted>No aliases offered right now. Pull to refresh in a moment.</Copy> :
        <Row>{view.aliasChoices.map(v => <Chip key={v} title={v} selected={alias === v} disabled={busy} onPress={() => setAlias(v)} testID={`chip-quick-alias-${v}`} />)}</Row>}
      <Copy large>Your avatar</Copy>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {view.avatars.map(v => <Pressable key={v.id} accessibilityRole="radio" accessibilityLabel={v.label} accessibilityState={{ selected: avatar === v.id }} disabled={busy}
          onPress={() => setAvatar(v.id)} testID={`radio-quick-avatar-${v.id}`}
          style={{ width: 76, alignItems: "center", padding: 6, borderRadius: 16, borderWidth: 2, borderColor: avatar === v.id ? c.ink : "transparent", backgroundColor: avatar === v.id ? c.seaSoft : "transparent" }}>
          <QuickAvatar id={v.id} label="" size={46} />
          <Text numberOfLines={2} style={{ fontSize: 12, textAlign: "center", fontFamily: "BricolageGrotesque_600SemiBold", color: c.ink }}>{v.label}</Text>
        </Pressable>)}
      </View>
      <Copy muted>Profile photos are switched off for public tables. Only these illustrations are shown.</Copy>
      {signedIn ? <>
        <Copy large>Records</Copy>
        <Row><Chip title="Play as guest" selected={!useAcct} onPress={() => { setUseAcct(false); setAdult(false); }} testID="radio-quick-guest" />
          <Chip title="Count for my record" selected={useAcct} onPress={() => setUseAcct(true)} testID="radio-quick-account" /></Row>
        {useAcct && <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: adult }} onPress={() => setAdult(v => !v)} testID="checkbox-quick-adult"
          style={{ flexDirection: "row", gap: 10, alignItems: "flex-start", minHeight: 44 }}>
          <View style={{ width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: c.ink, backgroundColor: adult ? c.sea : c.paper, marginTop: 2 }} />
          <View style={{ flex: 1 }}><Copy>I am 18 or older. This is my own statement, not age verification. It links this game to my normal records only; nothing is published.</Copy></View>
        </Pressable>}
      </> : <Copy muted>Playing as a guest. No account, age or personal details needed.</Copy>}
      {chosen && <Row><QuickAvatar id={chosen.id} label={chosen.label} me size={40} /><Copy>The table will see <Text style={{ fontFamily: "BricolageGrotesque_800ExtraBold" }}>{alias || "your alias"}</Text></Copy></Row>}
      <Button title="Join Quick Match" icon="arrow-forward-outline" disabled={!ready} busy={busy} onPress={() => onJoin(alias, avatar, useAcct)} testID="button-quick-join" />
      {msg && <Notice error={!msg.ok}>{msg.text}</Notice>}
    </Card>
    <Card>
      <Copy muted>{view.savedSafetyCount} saved {view.savedSafetyCount === 1 ? "mute or block" : "mutes and blocks"}. Guest blocks stay on this device; clearing app data removes them.</Copy>
      <Button secondary title="Reset saved mutes & blocks" disabled={view.savedSafetyCount === 0} busy={resetBusy} onPress={onReset} testID="button-quick-reset-safety" />
      <Copy muted>Chat is kept up to 24 hours (100 messages), reports 30 days, saved mutes and blocks 180 days.</Copy>
    </Card>
  </>;
}

function Waiting({ assignment, serverNow, confirmedAt, live, busy, onCancel }: { assignment: QuickAssignment; confirmedAt: number; live: boolean; serverNow: string; busy: boolean; onCancel: () => void }) {
  const c = useColors();
  const seconds = useCountdown(assignment.status === "countdown" ? assignment.startsAt : null, serverNow);
  const now = useNow(), fresh = live && now - confirmedAt <= STALE_MS, age = Math.max(0, Math.round((now - confirmedAt) / 1000));
  const seats = assignment.seats, connected = seats.filter(s => s.connected).length;
  const board = seats.map(s => ({ id: s.playerId, name: s.alias, color: s.color, pieces: [-1, -1, -1, -1], homeUnlocked: false }));
  const Seat = ({ i }: { i: number }) => { const s = seats[i];
    return <View testID={`seat-quick-${i}`} style={{ flex: 1, minHeight: 130, alignItems: "center", justifyContent: "center", gap: 6, padding: 10, borderRadius: 18, borderWidth: 2, borderStyle: s ? "solid" : "dashed", borderColor: s ? c.ink : c.border, backgroundColor: s ? c.card : "transparent" }}>
      {s ? <Arrive key={s.playerId}><View style={{ alignItems: "center", gap: 4 }}>
        <QuickAvatar id={s.avatarId} label={`${s.alias}, ${!fresh ? "status unknown" : s.connected ? "connected" : "reconnecting"}`} color={s.color} me={s.playerId === assignment.meId} size={56} connected={fresh ? s.connected : undefined} />
        <Text style={{ fontFamily: "BricolageGrotesque_800ExtraBold", color: c.ink, textAlign: "center", marginTop: 6 }}>{s.alias}</Text>
        <Text style={{ fontSize: 12, color: c.mutedForeground }}>{!fresh ? "Status unknown" : s.connected ? "Connected" : "Reconnecting"}</Text></View></Arrive>
      : <><View style={{ width: 56, height: 56, borderRadius: 28, borderWidth: 2, borderStyle: "dashed", borderColor: c.mutedForeground }} /><Text style={{ color: c.mutedForeground, fontFamily: "BricolageGrotesque_600SemiBold" }}>Open seat</Text></>}
    </View>; };
  return <View style={{ gap: 14 }}>
    <View accessibilityLiveRegion="polite" accessible>
      <Text style={{ fontFamily: "BricolageGrotesque_800ExtraBold", fontSize: 26, color: c.ink, textAlign: "center" }} testID="text-quick-status">
        {assignment.status === "countdown" ? `Table full. Starting in ${seconds ?? "…"}` : "Filling the table…"}</Text>
      <Text style={{ textAlign: "center", color: c.mutedForeground, fontFamily: "BricolageGrotesque_600SemiBold" }} testID="text-quick-counts">{seats.length}/4 seated · {fresh ? `${connected}/4 connected` : `connections unknown (last confirmed ${age}s ago)`}</Text>
    </View>
    <Button danger title="Cancel" busy={busy} onPress={onCancel} testID="button-quick-cancel" />
    <View style={{ flexDirection: "row", gap: 10 }}><Seat i={0} /><Seat i={1} /></View>
    <View style={{ width: "62%", maxWidth: 240, alignSelf: "center" }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <NativeBoard players={board.length ? board : [{ id: "x", name: "", color: c.primary, pieces: [-1, -1, -1, -1], homeUnlocked: false }]} />
    </View>
    <View style={{ flexDirection: "row", gap: 10 }}><Seat i={3} /><Seat i={2} /></View>
    <Copy muted>Keep the app open. Your seat stays yours while this device checks in. The game starts on the server.</Copy>
  </View>;
}

function Started({ code, busy, msg, onRejoin, onForfeit }: { code: string; busy: boolean; msg: string | null; onRejoin: () => void; onForfeit: () => void }) {
  const [confirm, setConfirm] = useState(false);
  return <Card>
    <Copy large>Your game already started.</Copy>
    <Copy muted>Table {code} is running with your seat kept. The 60-second clock keeps going.</Copy>
    {!confirm ? <Row><Button title="Rejoin my table" onPress={onRejoin} testID="button-quick-rejoin" /><Button secondary title="Leave game" onPress={() => setConfirm(true)} testID="button-quick-leave" /></Row>
      : <><Copy>Leave and forfeit? Your pieces are removed and you cannot return. Earned placings stay.</Copy>
        <Row><Button secondary title="Keep my seat" onPress={() => setConfirm(false)} testID="button-quick-keep-seat" /><Button danger title="Forfeit and leave" busy={busy} onPress={onForfeit} testID="button-quick-confirm-forfeit" /></Row></>}
    {msg && <Notice error>{msg}</Notice>}
  </Card>;
}
