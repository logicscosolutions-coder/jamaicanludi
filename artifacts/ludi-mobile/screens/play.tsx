import { useRef, useState } from "react";
import { Animated, View, Text, Image } from "react-native";
import { useRouter } from "expo-router";
import { useAuth } from "@clerk/expo";
import { useCreateRoom, useJoinRoom, useGetRoom, getGetRoomQueryKey } from "@workspace/api-client-react";
import { COLORS } from "@workspace/ludi-engine";
import { createInitialDraftBoard } from "@workspace/ludi-engine/draft";
import { useDevice, errorText } from "@/lib/device";
import { useColors } from "@/hooks/useColors";
import { Button, Card, Copy, Field, Notice, Page, Row } from "@/components/ui";
import { NativeBoard } from "@/components/native-board";
import { NativeDraftBoard } from "@/app/draft";

const DRAFT_PREVIEW_BOARD = createInitialDraftBoard();

function ContinueRoom({code}:{code:string}) {
  const d=useDevice(),{userId}=useAuth(),router=useRouter();
  const query=useGetRoom(code,{query:{queryKey:[...getGetRoomQueryKey(code),userId??"guest"],enabled:d.onlineReady,staleTime:0,retry:false}});
  return <Card><Row><View style={{flex:1}}><Copy large>{code}</Copy><Copy muted>{query.isLoading?"Checking your original seat…":query.data?.meId?"Your table is saved online.":query.isError?"Cannot check this table right now.":"No matching seat on this device/account."}</Copy></View></Row>
    <Row><Button title={query.data?.meId?"Continue":"View table"} secondary onPress={()=>router.push({pathname:"/room/[code]",params:{code}})}/>
      <Button title="Remove shortcut" secondary onPress={()=>void d.forget(code).catch(()=>{})}/></Row></Card>;
}
export default function PlayScreen() {
  const d=useDevice(),c=useColors(),router=useRouter(),{isSignedIn}=useAuth();
  const [name,setName]=useState<string|null>(null),[corner,setCorner]=useState<string|null>(null);
  const [size,setSize]=useState(4),[mode,setMode]=useState<"create"|"join">("create"),[code,setCode]=useState("");
  const [color,setColor]=useState<string|null>(null),[error,setError]=useState<string|null>(null);
  const [boardFlipped,setBoardFlipped]=useState(false);
  const flipAnim=useRef(new Animated.Value(0)).current;
  const toggleFlip=()=>{
    const next=!boardFlipped;
    setBoardFlipped(next);
    Animated.timing(flipAnim,{toValue:next?1:0,duration:520,useNativeDriver:true}).start();
  };
  const flipScaleX=flipAnim.interpolate({inputRange:[0,0.5,1],outputRange:[1,0.02,1]});
  const create=useCreateRoom(),join=useJoinRoom(),busy=create.isPending||join.isPending;
  const currentName=name??d.prefs.name,currentCorner=corner??d.prefs.corner,preferred=color??d.prefs.color;
  const submit=async()=>{
    if(busy||!currentName.trim()||!d.onlineReady)return;
    setError(null);
    try{
      const preferredColor=COLORS.find(v=>v===preferred);
      const data={name:currentName.trim(),cornerName:currentCorner.trim()||undefined,preferredColor};
      const room=mode==="create"?await create.mutateAsync({data:{...data,capacity:size}}):await join.mutateAsync({code:code.trim().toUpperCase(),data});
      void d.save({name:currentName.trim(),corner:currentCorner.trim(),color:preferred}).then(()=>d.remember(room.code)).catch(()=>{});
      router.push({pathname:"/room/[code]",params:{code:room.code}});
    }catch(err){setError(errorText(err));}
  };
  const preview=Array.from({length:size},(_,i)=>({id:`preview-${i}`,name:["You","Shanice","Andre","Keisha","Devon","Talia"][i]!,
    color:COLORS[i]!,pieces:[-1,-1,-1,-1],homeUnlocked:false}));
  return <Page title={boardFlipped?"Jamaican Draughts · Flip side":isSignedIn?"Your family table":"Pull up a seat"}>
    <Row><Image source={require("../assets/images/icon.png")} style={{width:54,height:54,borderRadius:14}}/>
      <View style={{flex:1}}><Text style={{fontSize:32,color:c.primary,fontFamily:"BricolageGrotesque_800ExtraBold",lineHeight:34}}>{boardFlipped?"Jamaican Draughts.\nYour move.":"Good company.\nGreat game."}</Text></View></Row>
      <Copy muted>{boardFlipped?"8×8 black playable squares, forward & backward captures, flying kings, and clear draw rules. Flip back anytime for Jamaican Ludi.":"Private rooms. Your corner, your people. Play with two to four friends."}</Copy>
    {d.error&&<Notice error>{d.error}</Notice>}
    {d.error&&<Button secondary title="Retry connection & storage" onPress={d.retry}/>}
    <Button secondary title={boardFlipped?"Flip back to Jamaican Ludi":"Flip board · Play Draughts"} icon="swap-horizontal-outline" testID="open-draft" onPress={toggleFlip}/>
    {boardFlipped?(
      <>
        <View style={{width:"100%",maxWidth:370,alignSelf:"center",gap:8}}>
          <Animated.View style={{transform:[{scaleX:flipScaleX}]}}>
            <NativeDraftBoard board={DRAFT_PREVIEW_BOARD} legalMoves={[]} selected={null} mustContinueAt={null} lastMove={null} preview />
          </Animated.View>
          <Copy muted>Active board: Jamaican Draughts · 8×8 black squares</Copy>
        </View>
        <Card dark>
          <Text style={{fontSize:20,color:c.primaryForeground,fontFamily:"BricolageGrotesque_800ExtraBold"}}>Play Jamaican Draughts</Text>
          <Text style={{fontSize:15,lineHeight:22,color:c.primaryForeground,fontFamily:"BricolageGrotesque_500Medium"}}>Play solo against Easy, Standard, Hard, or Champion AI — or create a private 2-player Draughts table with your crew.</Text>
          <Button title="Open Draughts Solo & Private Tables" icon="play-outline" testID="enter-draft" onPress={()=>router.push("/draft")}/>
        </Card>
      </>
    ):(
      <>
        <Card dark>
          <Text style={{fontSize:20,color:c.primaryForeground,fontFamily:"BricolageGrotesque_800ExtraBold"}}>Play online</Text>
          <Text style={{fontSize:15,lineHeight:22,color:c.primaryForeground,fontFamily:"BricolageGrotesque_500Medium"}}>Quick Match seats you with three other people: alias and avatar only, preset chat, 60-second turns. Private Room is for your own crew, below.</Text>
          <Button title="Quick Match" icon="globe-outline" testID="open-quick-match" onPress={()=>router.push("/quick-match")}/>
        </Card>
        <Button title="Practice solo" icon="dice-outline" testID="practice-solo" onPress={()=>router.push("/practice")}/>
        <Button secondary title="Leaderboard" icon="trophy-outline" testID="open-leaderboard" onPress={()=>router.push("/leaderboard")}/>
        <View style={{width:"100%",maxWidth:370,alignSelf:"center",gap:8}}>
          <Animated.View style={{transform:[{scaleX:flipScaleX}]}}>
            <NativeBoard players={preview}/>
          </Animated.View>
          <Copy muted>{size}-player board preview · not a saved game</Copy>
        </View>
        <Card>
          <Row><Button title="Create room" secondary={mode!=="create"} onPress={()=>setMode("create")}/>
            <Button title="Join room" secondary={mode!=="join"} onPress={()=>setMode("join")}/></Row>
          <Field label="Your name" maxLength={24} value={currentName} onChangeText={setName} autoComplete="nickname" testID="input-native-name"/>
          <Field label="Corner name · optional" maxLength={24} value={currentCorner} onChangeText={setCorner} placeholder="Jamaica, Brazil, Uncle’s verandah…"/>
          {mode==="create"?<><Copy muted>Seats · 2–4 players</Copy><Row>{[2,3,4].map(n=><Button key={n} title={`${n}`} secondary={size!==n} testID={`capacity-${n}`} onPress={()=>setSize(n)}/>)}</Row></>:
            <Field label="Room code" autoCapitalize="characters" autoCorrect={false} maxLength={6} value={code} onChangeText={v=>setCode(v.toUpperCase())} testID="input-native-code"/>}
          <Copy muted>Preferred corner colour · only for a new seat</Copy>
          <Row>{COLORS.map((value,i)=><Button key={value} title={["Red","Green","Gold","Black","Purple","Orange","Pink","Teal","Lime","Violet"][i]!}
            secondary={preferred!==value} onPress={()=>setColor(value)}/>)}</Row>
          <Button title={mode==="create"?"Set up a room":"Join your friends"} icon="arrow-forward-outline" testID="submit-native-room" busy={busy}
            disabled={!currentName.trim()||!d.onlineReady||(mode==="join"&&!/^[A-Z0-9]{6}$/.test(code.trim()))} onPress={()=>void submit()}/>
          {!d.onlineReady&&<Copy muted>Connecting your secure device identity. Practice works without an online seat.</Copy>}
          {error&&<Notice error>{error}</Notice>}
        </Card>
        {d.prefs.rooms.length>0&&<Copy large>Come back to your table</Copy>}
        {d.prefs.rooms.map(value=><ContinueRoom key={value} code={value}/>)}
        <Copy muted>Guest play never needs an account. Sign in from Settings to keep eligible online records across devices.</Copy>
      </>
    )}
  </Page>;
}
