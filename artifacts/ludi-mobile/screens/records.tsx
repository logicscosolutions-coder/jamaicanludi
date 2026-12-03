import { useAuth } from "@clerk/expo";
import { useRouter } from "expo-router";
import { useGetMyRecord, getGetMyRecordQueryKey } from "@workspace/api-client-react";
import { ordinal } from "@workspace/ludi-engine";
import { Button, Card, Copy, Notice, Page, Row } from "@/components/ui";
import { errorText } from "@/lib/device";

export default function RecordsScreen() {
  const {userId,isSignedIn,isLoaded}=useAuth(),router=useRouter();
  const record=useGetMyRecord(undefined,{query:{queryKey:[...getGetMyRecordQueryKey(),userId??null],enabled:!!userId,staleTime:0,gcTime:0,retry:1}});
  return <Page title="Your Ludi record" onRefresh={()=>void record.refetch()} refreshing={record.isFetching}>
    <Button title="Milestones, streaks and daily goals" icon="ribbon-outline" secondary testID="open-accomplishments" onPress={()=>router.push("/accomplishments")}/>
    {!isLoaded?<Notice>Checking your account. Guest play is always available.</Notice>:!isSignedIn?<Card><Copy large>Keep your story across phones</Copy>
      <Copy>Sign in to see eligible account-linked online results. Guest games and practice do not create account wins.</Copy>
      <Button title="Sign in or create account" onPress={()=>router.push("/auth")}/></Card>:
      record.isLoading?<Notice>Loading your record…</Notice>:record.isError?<Card><Notice error>{errorText(record.error)}</Notice><Button title="Try again" secondary onPress={()=>void record.refetch()}/></Card>:record.data?<>
        <Row><Card><Copy large>{record.data.summary.normalWins}</Copy><Copy>Wins</Copy></Card>
          <Card><Copy large>{record.data.summary.podiumFinishes}</Copy><Copy>Podiums</Copy></Card>
          <Card><Copy large>{record.data.summary.matchesPlayed}</Copy><Copy>Rounds</Copy></Card></Row>
        <Copy muted>Wins mean first home normally. Forfeit wins and automatic last places are not normal wins.</Copy>
        <Copy large>Accomplishments</Copy>
        {record.data.achievements.map(a=><Card key={a.id}><Copy large>{a.title}</Copy><Copy>{a.description}</Copy>
          <Copy muted>{a.earnedAt?`Earned ${new Date(a.earnedAt).toLocaleDateString()}`:`${a.progress} / ${a.target}`}</Copy></Card>)}
        <Copy large>Recent results</Copy>
        {record.data.recentResults.length===0&&<Notice>Your first eligible online round will appear here. Link your own seat before the round starts.</Notice>}
        {record.data.recentResults.map(r=><Card key={r.roundId}><Copy large>{r.place?ordinal(r.place):"Unfinished"} · {r.playerCount} players</Copy>
          <Copy>{r.finishKind==="home"?"All four home":r.finishKind==="forfeit-win"?"Won by forfeit":r.finishKind==="last"?"Last remaining place":r.finishKind==="forfeited"?"Forfeited":"Round not finished"}</Copy>
          <Copy muted>{new Date(r.startedAt).toLocaleDateString()} · {r.hasCpu?"With computers":"With friends"}</Copy></Card>)}
      </>:null}
  </Page>;
}
