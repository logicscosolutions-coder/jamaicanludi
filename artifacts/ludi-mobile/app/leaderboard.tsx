import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AppState, Platform, Pressable, StyleSheet, Switch, Text, View } from "react-native";
import Animated, { FadeInDown, useReducedMotion } from "react-native-reanimated";
import { useAuth } from "@clerk/expo";
import { useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  useGetLeaderboard, getGetLeaderboardQueryKey, useGetMyLeaderboard, getGetMyLeaderboardQueryKey,
  useEnrollLeaderboard, useWithdrawLeaderboard, type LeaderboardEnrollment,
} from "@workspace/api-client-react";
import { Button, Card, Copy, Notice, Page, Row } from "@/components/ui";
import { useColors } from "@/hooks/useColors";
import { errorText } from "@/lib/device";

const PAGE = 20;
function isCertainReject(e: unknown) { const st = (e as { status?: number } | null)?.status; return typeof st === "number" && st >= 400 && st < 500; }
function mutationError(e: unknown) {
  return isCertainReject(e) ? errorText(e) : "We could not confirm whether that change was saved. Your status is being refreshed; check it before trying again.";
}

function RankBadge({ rank }: { rank: number | null }) {
  const c = useColors();
  const bg = rank === 1 ? c.gold : rank === 2 ? c.board : rank === 3 ? c.mutedForeground : c.primary;
  const fg = rank !== null && rank <= 2 ? c.ink : c.primaryForeground;
  return <View accessibilityLabel={rank ? `Rank ${rank}` : "No rank yet"} style={[s.badge, { backgroundColor: bg, borderColor: c.ink }]}>
    <Text style={{ color: fg, fontFamily: "BricolageGrotesque_800ExtraBold", fontSize: 16 }}>{rank ?? "-"}</Text>
  </View>;
}

function Rankings({ offset, setOffset, myAlias }: { offset: number; setOffset: (n: number) => void; myAlias: string | null }) {
  const c = useColors(), reduce = useReducedMotion();
  const q = useGetLeaderboard({ offset }, { query: { queryKey: getGetLeaderboardQueryKey({ offset }), refetchInterval: 30_000, refetchOnWindowFocus: true, retry: 1 } });
  const page = q.data;
  return <Card>
    <Copy large>All-time first places</Copy>
    <Copy muted>Verified online wins of adults who chose to appear. Positions can shift as new wins arrive.</Copy>
    {q.isLoading ? <View accessibilityLabel="Loading rankings" style={{ gap: 8 }}>{[0, 1, 2, 3, 4].map(i => <View key={i} style={[s.row, { backgroundColor: c.muted, opacity: 1 - i * 0.15 }]} />)}</View>
      : q.isError || !page ? <><Notice error>The public ranking could not load. Your enrollment controls still work.</Notice>
        <Button secondary title="Retry ranking" icon="refresh-outline" onPress={() => void q.refetch()} testID="native-lb-retry" /></>
      : page.entries.length === 0 ? <View style={{ alignItems: "center", gap: 8, paddingVertical: 14 }}>
        <View style={[s.rings, { borderColor: c.gold, backgroundColor: c.primary }]} />
        <Copy>{page.total === 0 ? "No one has joined the board yet." : "This page is empty now."}</Copy>
        {page.total > 0 && <Button secondary title="Back to top" onPress={() => setOffset(0)} />}
      </View>
      : <>
        <View style={{ gap: 8 }} accessibilityState={{ busy: q.isFetching }}>
          {page.entries.map((e, i) => {
            const mine = e.alias === myAlias;
            return <Animated.View key={e.alias} entering={reduce ? undefined : FadeInDown.delay(i * 25).duration(320)}
              style={[s.row, { backgroundColor: mine ? c.gold + "44" : c.background, borderColor: mine ? c.gold : c.border }]}
              accessible accessibilityLabel={`Rank ${e.rank}, ${e.alias}${mine ? ", you" : ""}, ${e.wins} wins`} testID={`native-lb-row-${i}`}>
              <RankBadge rank={e.rank} />
              <Text style={{ flex: 1, color: c.foreground, fontFamily: "BricolageGrotesque_700Bold", fontSize: 16 }}>{e.alias}{mine ? " (you)" : ""}</Text>
              <Text style={{ color: c.primary, fontFamily: "BricolageGrotesque_800ExtraBold", fontSize: 17 }}>{e.wins}</Text>
            </Animated.View>;
          })}
        </View>
        <Copy muted>{page.offset + 1}–{page.offset + page.entries.length} of {page.total}</Copy>
        <Row>
          <Button secondary title="Higher" icon="chevron-back-outline" disabled={offset === 0} onPress={() => setOffset(Math.max(0, offset - PAGE))} />
          <Button secondary title="Lower" icon="chevron-forward-outline" disabled={page.nextOffset === null} onPress={() => page.nextOffset !== null && setOffset(page.nextOffset)} />
        </Row>
      </>}
  </Card>;
}

function Enrollment({ userId, onChanged, onAlias }: { userId: string; onChanged: () => void; onAlias: (a: string | null) => void }) {
  const c = useColors(), qc = useQueryClient();
  const key = [...getGetMyLeaderboardQueryKey(), userId];
  const me = useGetMyLeaderboard({ query: { queryKey: key, enabled: !!userId, refetchInterval: 30_000, refetchOnWindowFocus: true, retry: 1 } });
  const ctl = useRef(new AbortController());
  useLayoutEffect(() => {
    if (ctl.current.signal.aborted) ctl.current = new AbortController();
    const cur = ctl.current;
    return () => cur.abort();
  }, []);
  const request = { get signal() { return ctl.current.signal; } } as RequestInit;
  const enroll = useEnrollLeaderboard({ request }), withdraw = useWithdrawLeaderboard({ request });
  const [alias, setAlias] = useState(""), [adult, setAdult] = useState(false), [consent, setConsent] = useState(false);
  const [editing, setEditing] = useState(false), [confirmLeave, setConfirmLeave] = useState(false);
  const [msg, setMsg] = useState<string | null>(null), [err, setErr] = useState<string | null>(null);
  const alive = useRef(true), onAliasRef = useRef(onAlias);
  onAliasRef.current = onAlias;
  useEffect(() => { alive.current = true; return () => { alive.current = false; onAliasRef.current(null); }; }, []);
  const d = me.data;
  useEffect(() => { onAliasRef.current(d?.enrolled ? d.alias : null); }, [d?.enrolled, d?.alias]);
  const busy = enroll.isPending || withdraw.isPending;
  const refresh = () => { void qc.invalidateQueries({ queryKey: getGetLeaderboardQueryKey() }); void qc.invalidateQueries({ queryKey: key }); };
  const submit = async () => {
    if (!alias || !adult || !consent || busy) return;
    setMsg(null); setErr(null);
    try {
      const saved = await enroll.mutateAsync({ data: { alias, adultConfirmed: true, publicSharingConsent: true } });
      if (!alive.current) return;
      qc.setQueryData(key, saved);
      setAdult(false); setConsent(false); setEditing(false); setAlias("");
      onChanged(); refresh(); setMsg(`Published as ${saved.alias ?? alias}. Change or withdraw any time.`);
    } catch (e) { if (alive.current) { setErr(mutationError(e)); if (!isCertainReject(e)) refresh(); } }
  };
  const leave = async () => {
    if (busy) return;
    setMsg(null); setErr(null);
    try {
      await withdraw.mutateAsync();
      if (!alive.current) return;
      await qc.cancelQueries({ queryKey: key });
      qc.setQueryData<LeaderboardEnrollment>(key, old => old ? { ...old, enrolled: false, alias: null, position: null } : old);
      onAliasRef.current(null);
      setConfirmLeave(false); setEditing(false); setAdult(false); setConsent(false);
      onChanged(); refresh(); setMsg("Withdrawn. Your alias is no longer public. Records and badges stay.");
    } catch (e) { if (alive.current) { setErr(mutationError(e)); if (!isCertainReject(e)) refresh(); } }
  };
  const withdrawBlock = confirmLeave
    ? <Card><Copy>Remove your alias from the public board? Games, records and badges stay.</Copy>
      <Row><Button danger title="Yes, withdraw" busy={withdraw.isPending} onPress={() => void leave()} testID="native-lb-withdraw-confirm" />
        <Button secondary title="Keep it" disabled={busy} onPress={() => setConfirmLeave(false)} /></Row></Card>
    : <Button secondary title="Withdraw from leaderboard" disabled={busy} onPress={() => setConfirmLeave(true)} testID="native-lb-withdraw" />;
  const feedback = <>{msg && <Notice>{msg}</Notice>}{err && <Notice error>{err}</Notice>}</>;

  if (me.isLoading) return <Card><Copy large>Your place on the board</Copy><View style={[s.row, { backgroundColor: c.muted }]} /><Copy muted>Loading your enrollment…</Copy></Card>;
  if (me.isError || !d) return <Card><Copy large>Your place on the board</Copy>
    <Notice error>Your enrollment could not load. Withdrawing still works.</Notice>
    <Button secondary title="Retry" icon="refresh-outline" onPress={() => void me.refetch()} />{withdrawBlock}{feedback}</Card>;

  const showForm = !d.enrolled || editing;
  return <Card>
    <Copy large>Your place on the board</Copy>
    {d.enrolled ? <Row><RankBadge rank={d.position?.rank ?? null} /><View style={{ flex: 1 }}><Copy large>{d.alias}</Copy>
      <Copy muted>{d.position ? `Rank ${d.position.rank} with ${d.position.wins} ${d.position.wins === 1 ? "win" : "wins"}` : "Position updating"}</Copy></View></Row>
      : <Copy muted>You are not on the public board. Keep playing privately; nothing is published unless you choose it below.</Copy>}
    {showForm ? <>
      <Copy>{d.enrolled ? "Choose a new alias" : "Pick a public alias"}</Copy>
      {d.aliasChoices.length === 0 ? <Copy muted>No aliases available right now. Pull to refresh.</Copy> :
        <View accessibilityRole="radiogroup" style={s.chips}>{d.aliasChoices.map(a => {
          const on = alias === a;
          return <Pressable key={a} accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={() => setAlias(a)} disabled={busy}
            style={({ pressed }) => [s.chip, { backgroundColor: on ? c.primary : c.background, borderColor: on ? c.ink : c.border, transform: [{ scale: pressed ? 0.97 : 1 }] }]}>
            <Text style={{ color: on ? c.primaryForeground : c.foreground, fontFamily: "BricolageGrotesque_700Bold", fontSize: 15 }}>{a}</Text>
          </Pressable>;
        })}</View>}
      <Row><Switch accessibilityLabel="I am 18 or older" value={adult} onValueChange={setAdult} disabled={busy} />
        <View style={{ flex: 1 }}><Copy>I am 18 or older. This is my own statement, not age verification.</Copy></View></Row>
      <Row><Switch accessibilityLabel="I consent to publish my alias and lifetime verified win total" value={consent} onValueChange={setConsent} disabled={busy} />
        <View style={{ flex: 1 }}><Copy>I consent to publish my alias and lifetime verified win total.</Copy></View></Row>
      <View style={[s.preview, { borderColor: c.primary, backgroundColor: c.secondary }]}>
        <Text style={{ color: c.primary, fontFamily: "BricolageGrotesque_600SemiBold", fontSize: 11, letterSpacing: 1.4 }}>WILL BE PUBLISHED</Text>
        <Copy large>{alias ? `${alias} · ${d.eligibleWins} ${d.eligibleWins === 1 ? "win" : "wins"}` : "Choose an alias to preview"}</Copy>
        <Copy muted>Counts existing verified first places in normal online games, including computer-player tables. Practice, guest games and forfeit wins never count. Profile answers, usage stats and table sharing are separate and not published.</Copy>
      </View>
      <Button title={d.enrolled ? "Publish new alias" : "Join the leaderboard"} icon="trophy-outline" busy={enroll.isPending}
        disabled={!alias || !adult || !consent || busy} onPress={() => void submit()} testID="native-lb-enroll" />
      {d.enrolled && <Button secondary title="Cancel" disabled={busy} onPress={() => { setEditing(false); setAdult(false); setConsent(false); }} />}
      <Copy muted>Under 18 or not sure? Stay off the board and keep playing privately.</Copy>
    </> : <Button secondary title="Change alias" onPress={() => { setEditing(true); setAlias(""); }} testID="native-lb-change" />}
    {d.enrolled && withdrawBlock}
    {feedback}
  </Card>;
}

export default function LeaderboardScreen() {
  const { isSignedIn, userId } = useAuth(), router = useRouter(), qc = useQueryClient(), c = useColors();
  const [offset, setOffset] = useState(0), [mine, setMine] = useState<{ userId: string; alias: string | null } | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const signedIn = !!isSignedIn && !!userId;
  const myAlias = signedIn && mine?.userId === userId ? mine.alias : null;
  const reload = () => Promise.all([
    qc.invalidateQueries({ queryKey: getGetLeaderboardQueryKey() }),
    userId ? qc.invalidateQueries({ queryKey: [...getGetMyLeaderboardQueryKey(), userId] }) : Promise.resolve(),
  ]);
  const reloadRef = useRef(reload); reloadRef.current = reload;
  useEffect(() => {
    const sub = AppState.addEventListener("change", st => { if (st === "active") void reloadRef.current(); });
    return () => sub.remove();
  }, []);
  const onRefresh = () => { setRefreshing(true); void reload().finally(() => setRefreshing(false)); };
  return <Page title="Leaderboard" back refreshing={refreshing} onRefresh={onRefresh}>
    <View style={[s.hero, { backgroundColor: c.primary, borderColor: c.ink }]}>
      <Text style={{ color: c.gold, fontFamily: "BricolageGrotesque_600SemiBold", fontSize: 11, letterSpacing: 1.6 }}>LIVE · EVERY 30 SECONDS</Text>
      <Text style={{ color: c.primaryForeground, fontFamily: "BricolageGrotesque_800ExtraBold", fontSize: 30, lineHeight: 34 }}>Who rules the table</Text>
      <Text style={{ color: c.primaryForeground, opacity: 0.88, fontFamily: "BricolageGrotesque_500Medium", fontSize: 15, lineHeight: 21 }}>Lifetime first places from real online games. Anyone can look; only adults who opt in appear.</Text>
    </View>
    <Rankings offset={offset} setOffset={setOffset} myAlias={myAlias} />
    {signedIn ? <Enrollment key={userId} userId={userId!} onChanged={() => setOffset(0)} onAlias={a => setMine({ userId: userId!, alias: a })} />
      : <Card><Copy large>Want your name up here?</Copy><Copy muted>Adults with an optional account can choose to appear. Viewing never needs one.</Copy>
        <Button title="Sign in / Create account" icon="person-outline" onPress={() => router.push("/auth")} /></Card>}
    {Platform.OS === "ios" && <Notice>Apple Game Center is not available in this build. This in-game leaderboard and your alias here are separate from any Apple Game Center identity.</Notice>}
  </Page>;
}

const s = StyleSheet.create({
  badge: { width: 40, height: 40, borderRadius: 20, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  row: { minHeight: 56, borderRadius: 14, borderWidth: 1, borderColor: "transparent", paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 12 },
  rings: { width: 64, height: 64, borderRadius: 32, borderWidth: 10 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { minHeight: 48, paddingHorizontal: 16, borderRadius: 24, borderWidth: 2, justifyContent: "center" },
  preview: { borderWidth: 2, borderStyle: "dashed", borderRadius: 14, padding: 14, gap: 6 },
  hero: { borderRadius: 22, borderWidth: 2, padding: 20, gap: 8 },
});
