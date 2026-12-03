import { useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useAuth } from "@clerk/expo";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useGetMyAccomplishments, getGetMyAccomplishmentsQueryKey, type Milestone } from "@workspace/api-client-react";
import { Button, Card, Copy, Notice, Page, Row } from "@/components/ui";
import { useColors } from "@/hooks/useColors";
import { errorText } from "@/lib/device";
import { TableComparison } from "@/components/TableComparison";

type Cat = "all" | Milestone["category"];
type St = "all" | "earned" | "locked";
const F = { b: "BricolageGrotesque_700Bold", x: "BricolageGrotesque_800ExtraBold", m: "BricolageGrotesque_500Medium" };

function Bar({ v, gold }: { v: number; gold?: boolean }) {
  const c = useColors();
  return <View style={{ height: 6, borderRadius: 6, backgroundColor: c.secondary, overflow: "hidden" }}><View style={{ width: `${Math.max(0, Math.min(1, v)) * 100}%`, height: "100%", backgroundColor: gold ? c.gold : c.primary }} /></View>;
}
function Chip({ label, on, onPress, id }: { label: string; on: boolean; onPress: () => void; id: string }) {
  const c = useColors();
  return <Pressable accessibilityRole="button" accessibilityState={{ selected: on }} testID={id} onPress={onPress}
    style={({ pressed }) => ({ minHeight: 44, paddingHorizontal: 13, justifyContent: "center", borderRadius: 99, borderWidth: 1, borderColor: on ? c.foreground : c.border, backgroundColor: on ? c.foreground : c.card, opacity: pressed ? .7 : 1 })}>
    <Text style={{ fontFamily: F.b, fontSize: 13, color: on ? c.background : c.foreground }}>{label}</Text>
  </Pressable>;
}

export default function AccomplishmentsScreen() {
  const { userId, isSignedIn, isLoaded } = useAuth(), router = useRouter(), c = useColors();
  const q = useGetMyAccomplishments({ query: { queryKey: [...getGetMyAccomplishmentsQueryKey(), userId ?? null], enabled: !!userId, retry: 1, refetchInterval: 15000, staleTime: 0 } });
  const [cat, setCat] = useState<Cat>("all");
  const [st, setSt] = useState<St>("all");
  const list = useMemo(() => (q.data?.milestones ?? []).filter(m => (cat === "all" || m.category === cat) && (st === "all" || (st === "earned" ? !!m.earnedAt : !m.earnedAt))), [q.data, cat, st]);
  const rules = <Copy muted>Counts signed-in online tables, with friends or computers, when your seat is linked before the round starts. Practice, guest seats and previews do not count. One legal online move marks the day; days reset at midnight Jamaica time (UTC-5). Losses, last place, departures and wins by forfeit end a win streak; unfinished rounds do not. Earned badges and best streaks stay. Move and daily tracking began with this feature.</Copy>;
  const a = q.data;
  const atTopLevel = !!a && a.summary.level >= Math.floor(a.milestones.reduce((sum, m) => sum + m.points, 0) / 250) + 1;
  const expired = q.error && "status" in q.error && q.error.status === 401;
  return <Page title="Accomplishments" back onRefresh={() => void q.refetch()} refreshing={q.isFetching && !q.isLoading}>
    {!isLoaded ? <Notice>Checking your account. Guest play is always available.</Notice>
    : !isSignedIn ? <><Card dark><Text style={{ fontFamily: F.x, fontSize: 24, color: c.primaryForeground }}>Your trophy case is waiting</Text>
        <Text style={{ fontFamily: F.m, fontSize: 15, lineHeight: 22, color: c.primaryForeground }}>Sign in to collect 24 milestones, keep streaks and track daily goals: 5 legal moves, 1 kill and 1 piece to Heaven.</Text>
        <Button title="Sign in or create account" secondary testID="acc-sign-in" onPress={() => router.push("/auth")} /></Card>{rules}</>
    : q.isLoading ? <Notice>Opening your trophy case…</Notice>
    : expired ? <Card><Notice>Your session ended. Sign in again to open your trophy case.</Notice><Button title="Sign in again" testID="acc-sign-in-again" onPress={() => router.push("/auth")} /></Card>
    : q.isError || !a ? <Card><Notice error>{errorText(q.error)}</Notice><Button title="Try again" secondary testID="acc-retry" onPress={() => void q.refetch()} /></Card>
    : <>
      <Button title="Play a round" icon="dice-outline" testID="acc-play" onPress={() => router.replace("/")} />
      <Card dark>
        <Text style={{ fontFamily: F.b, fontSize: 11, letterSpacing: 1.5, color: c.gold }}>LEVEL</Text>
        <Text testID="acc-level" style={{ fontFamily: F.x, fontSize: 48, lineHeight: 52, color: c.primaryForeground }}>{a.summary.level}</Text>
        <Bar v={atTopLevel ? 1 : (a.summary.points % 250) / 250} gold />
        <Text style={{ fontFamily: F.m, color: c.primaryForeground, fontSize: 14 }}>{a.summary.points} points · {a.summary.earned} of {a.summary.total} milestones · {atTopLevel ? "Highest badge level reached. Keep building your best streaks." : `${250 - (a.summary.points % 250)} to next level.`} Cosmetic only.</Text>
      </Card>
      <Card>
        <Copy large>Today{a.daily.playedToday ? " · played" : ""}</Copy>
        <View style={{ flexDirection: "row", gap: 6 }}>{a.daily.week.map(d => <View key={d.day} accessibilityLabel={`${d.day} ${d.active ? "played" : "not played"}`} style={{ flex: 1, aspectRatio: 1, borderRadius: 9, backgroundColor: d.active ? c.primary : c.secondary, borderWidth: d.day === a.daily.day ? 2 : 0, borderColor: c.gold }} />)}</View>
        {a.daily.goals.map(g => { const done = g.progress >= g.target; return <View key={g.id} testID={`goal-${g.id}`} style={{ gap: 6 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}><Ionicons name={done ? "checkmark-circle" : "ellipse-outline"} size={22} color={done ? c.primary : c.mutedForeground} />
            <Text style={{ flex: 1, fontFamily: F.b, color: c.foreground, fontSize: 15 }}>{g.title}</Text><Text style={{ fontFamily: F.m, color: c.mutedForeground }}>{done ? "Done" : `${g.progress}/${g.target}`}</Text></View>
          <Bar v={g.progress / (g.target || 1)} /></View>; })}
        <Copy muted>Resets at midnight Jamaica time.</Copy>
      </Card>
      <Row>
        <Card><Copy large>{a.streaks.currentWins}</Copy><Copy>Win streak</Copy><Copy muted>Best {a.streaks.bestWins}</Copy></Card>
        <Card><Copy large>{a.streaks.currentDays}</Copy><Copy>Day streak</Copy><Copy muted>Best {a.streaks.bestDays}</Copy></Card>
      </Row>
      <Copy muted>{a.totals.moves} moves · {a.totals.kills} kills · {a.totals.blocks} blocks · {a.totals.heaven} to Heaven · {a.totals.wins} wins · {a.totals.activeDays} active days</Copy>
      <Copy large>Milestones</Copy>
      <Row>{(["all", "victories", "board", "dedication"] as Cat[]).map(k => <Chip key={k} id={`acc-cat-${k}`} label={k === "all" ? "All" : k === "board" ? "On the board" : k[0].toUpperCase() + k.slice(1)} on={cat === k} onPress={() => setCat(k)} />)}</Row>
      <Row>{(["all", "earned", "locked"] as St[]).map(k => <Chip key={k} id={`acc-st-${k}`} label={k === "all" ? "Any state" : k === "earned" ? "Earned" : "Locked"} on={st === k} onPress={() => setSt(k)} />)}</Row>
      {list.length === 0 ? <Card><Copy>{st === "earned" ? "Nothing earned in this view yet. Play a signed-in online round to begin." : "No milestones in this view."}</Copy><Button title="Show all" secondary testID="acc-clear" onPress={() => { setCat("all"); setSt("all"); }} /></Card>
      : list.map(m => <View key={m.id} testID={`milestone-${m.id}`} style={{ flexDirection: "row", gap: 12, padding: 16, borderRadius: 18, borderWidth: 1, borderColor: m.earnedAt ? c.gold : c.border, backgroundColor: c.card }}>
          <View style={{ width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center", backgroundColor: m.earnedAt ? c.primary : c.secondary }}><Ionicons name={m.earnedAt ? "ribbon" : "lock-closed"} size={20} color={m.earnedAt ? c.gold : c.mutedForeground} /></View>
          <View style={{ flex: 1, gap: 4 }}><Text style={{ fontFamily: F.b, fontSize: 15, color: c.foreground }}>{m.title}</Text>
            <Text style={{ fontFamily: F.m, fontSize: 13, color: c.mutedForeground }}>{m.description}</Text>
            <Bar v={m.earnedAt ? 1 : m.progress / (m.target || 1)} gold={!!m.earnedAt} />
            <Text style={{ fontFamily: F.m, fontSize: 12, color: c.mutedForeground }}>{m.earnedAt ? `Earned ${new Date(m.earnedAt).toLocaleDateString()}` : `${m.progress} / ${m.target}`} · {m.points} pts</Text></View>
        </View>)}
      <Copy muted>Your trophy case is private by default. Sharing is optional, per table, and limited to a small summary.</Copy>
      {rules}
    </>}
    {/* Privacy controls are independent of the private progress request. */}
    {isLoaded && isSignedIn && userId && <TableComparison key={userId} userId={userId} />}
  </Page>;
}
