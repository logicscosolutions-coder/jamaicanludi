import { useCallback, useEffect, useRef, useState } from "react";
import { Share, Linking } from "react-native";
import { useIsFocused, useLocalSearchParams, useRouter } from "expo-router";
import { useAuth } from "@clerk/expo";
import { useQueryClient } from "@tanstack/react-query";
import { useGetRoom, useRoomAction, useJoinRoom, useLinkRoomAccount, useGetRelease, getGetRoomQueryKey, useGetMySettings, getGetMySettingsQueryKey, type Room, type ActionInput } from "@workspace/api-client-react";
import { COLORS, isWithinPlayerLimit, MAX_PLAYERS } from "@workspace/ludi-engine";
import { Button, Card, Copy, Field, Notice, Page, Row } from "@/components/ui";
import { GameTable } from "@/components/game-table";
import { MilestoneNotice } from "@/components/milestone-notice";
import { useMilestoneAnnouncements } from "@/hooks/use-milestone-announcements";
import { useDevice, errorText } from "@/lib/device";
import { mobileRoomInviteMessage } from "@/lib/invite";
import { QuickRoomPanel } from "@/components/quick";
import { useAccountKey } from "@/lib/quick";
import { useRoomVisit } from "@/hooks/use-room-visit";
import { useLobbyArrivals } from "@/hooks/use-lobby-arrivals";
import { TableAlerts } from "@/components/table-alerts";

const newer=(a:Room|undefined,b:Room)=>a&&(a.revision??0)>(b.revision??0)?a:b;
function saveReturnRecordMessage(room:Room) {
  switch(room.recordingStatus){
    case "signed_out":
      return room.status==="lobby"
        ?"Sign-in is only needed for account records, not Save & return. Sign in and link this seat before the host starts; guest return stays available on this device."
        :"This round started as a guest, so it will not appear in an account record. Save & return still works on this device; link your seat before the next round.";
    case "guest":
      return room.status==="lobby"
        ?"This seat is not linked yet. Link it before the host starts to record the coming round. Save & return works without linking."
        :"This round started before the seat was linked, so it will not count toward account records. Save & return still works on this device; link it before the next round.";
    case "linked":
      return "Your seat is linked. This round will be added to your account record when play starts.";
    case "recording":
      return room.status==="finished"
        ?"This round was linked to your account, and eligible progress was recorded as you played."
        :"This round is linked to your account, and eligible progress is being recorded as you play.";
    case "next_round":
      return "This round started before linking, so it will not be in your account record. Link your seat before the next round.";
    case "different_account":
      return "This seat belongs to a different account. Sign in with its original account to keep recording.";
    default:
      return null;
  }
}
export default function RoomScreen() {
  const params=useLocalSearchParams<{code?:string|string[]}>();
  const rawCode=Array.isArray(params.code)?params.code[0]:params.code;
  const code=(rawCode??"").trim().toUpperCase();
  const d=useDevice(),router=useRouter(),qc=useQueryClient(),{userId,isSignedIn}=useAuth();
  const focused=useIsFocused();
  const key=[...getGetRoomQueryKey(code),userId??"guest"];
  const {capture,error,setError}=useRoomVisit(code);
  // Private codes are six characters; Quick Match codes are server-assigned Q + 16 hex. Seat authorization stays server-side.
  const quickCode=/^Q[0-9A-F]{16}$/.test(code),validCode=quickCode||/^[A-Z0-9]{6}$/.test(code);
  const query=useGetRoom(code,{query:{queryKey:key,enabled:d.onlineReady&&validCode,refetchInterval:d.active&&focused?1000:false,
    retry:1,structuralSharing:(a,b)=>newer(a as Room|undefined,b as Room)}});
  // Background clocks/CPU work must not animate dice or disable player controls.
  const mutation=useRoomAction(),clockMutation=useRoomAction(),joining=useJoinRoom(),linking=useLinkRoomAccount(),release=useGetRelease();
  const [name,setName]=useState(d.prefs.name),[corner,setCorner]=useState<string|null>(null);
  const [killTaunt,setKillTaunt]=useState<string|null>(null),[heavenTaunt,setHeavenTaunt]=useState<string|null>(null);
  const lock=useRef<(()=>boolean)|null>(null),clockLock=useRef<(()=>boolean)|null>(null),playerRequest=useRef(0),clockFailed=useRef(false),room=query.data,joined=!!room?.meId;
  const settings=useGetMySettings({query:{queryKey:[...getGetMySettingsQueryKey(),userId??null],enabled:!!isSignedIn&&d.onlineReady,
    retry:1,refetchOnMount:"always",refetchInterval:d.active?10000:false}});
  const milestones=useMilestoneAnnouncements(userId?`${userId}:${code}`:null,d.active,settings.data?.milestoneMessagesEnabled===true,focused);
  const arrivals=useLobbyArrivals(joined?room:undefined,d.active&&focused);
  const act=useCallback(async(data:ActionInput)=>{
    const isCurrent=capture();
    const background=data.type==="game_tick"||data.type==="cpu_tick";
    const requestLock=background?clockLock:lock;
    if(!isCurrent()||requestLock.current?.()||(background&&lock.current?.()))return null;
    requestLock.current=isCurrent;
    if(!background){playerRequest.current++;clockFailed.current=false;setError(null);}
    const playerGeneration=playerRequest.current;
    try{const next=await (background?clockMutation:mutation).mutateAsync({code,data});
      if(data.type==="move")milestones.receive(next.milestoneAnnouncements);
      if(!isCurrent())return null;
       if(background&&playerGeneration===playerRequest.current&&clockFailed.current){clockFailed.current=false;setError(null,isCurrent);}
      qc.setQueryData<Room>(key,old=>newer(old,{...next,milestoneAnnouncements:undefined}));
      return next;}
    catch(err){if(!background||playerGeneration===playerRequest.current){if(background)clockFailed.current=true;setError(errorText(err),isCurrent);}return null;}
    finally{if(requestLock.current===isCurrent)requestLock.current=null;}
  },[code,qc,JSON.stringify(key),mutation.mutateAsync,clockMutation.mutateAsync,milestones.receive,capture,setError]);
  useEffect(()=>{if(joined&&!quickCode&&room?.mode!=="quick")void d.remember(code).catch(()=>{});},[joined,code,quickCode,room?.mode]);
  const accountKey=useAccountKey(),quick=room?.mode==="quick";
  useEffect(()=>{if(quick&&room?.status==="lobby")router.replace("/quick-match");},[quick,room?.status]);
  const ticking=room?.status==="playing"&&!room.paused&&(room.turnSeconds===60||room.players[room.turnIndex]?.isCpu===true);
  useEffect(()=>{
    if(!joined||!d.active||!focused||!ticking)return;
    const timer=setInterval(()=>{if(!lock.current?.())void act({type:"game_tick"});},900);
    return()=>clearInterval(timer);
  },[joined,d.active,focused,ticking,act]);
  const join=async()=>{
    if(joining.isPending||!name.trim())return;
    const isCurrent=capture();
    try{setError(null);const next=await joining.mutateAsync({code,data:{name:name.trim(),cornerName:corner?.trim()||undefined}});
      if(!isCurrent())return;
      qc.setQueryData<Room>(key,old=>newer(old,{...next,milestoneAnnouncements:undefined}));
      if(!quickCode&&next.mode!=="quick")void d.remember(code).catch(()=>{});
    }catch(err){setError(errorText(err),isCurrent);}
  };
  const link=async()=>{
    const isCurrent=capture();setError(null);
    try{const next=await linking.mutateAsync({code,data:{confirm:true}});
      if(isCurrent())qc.setQueryData<Room>(key,old=>newer(old,{...next,milestoneAnnouncements:undefined}));
    }catch(err){setError(errorText(err),isCurrent);}
  };
  const share=async()=>{
    const isCurrent=capture();
    try{await Share.share({message:mobileRoomInviteMessage(code)});}
    catch{setError("The share sheet could not open. You can still send your friend the room code.",isCurrent);}
  };
  const saveReturn=async()=>{
    const isCurrent=capture();
    try{await d.remember(code);if(isCurrent())router.replace("/");}
    catch(err){setError(errorText(err),isCurrent);}
  };
  const leave=async()=>{
    const isCurrent=capture(),next=await act({type:"leave"});
    if(next&&isCurrent()){void d.forget(code).catch(()=>{});router.replace("/");}
  };
  const openDownload=async()=>{
    const isCurrent=capture();
    try{await Linking.openURL(release.data!.downloadUrl!);}
    catch{setError("Could not open the public page.",isCurrent);}
  };
  if(!room)return <Page title={quickCode?"Quick Match table":`Room ${code}`} back><Notice>{d.onlineReady?query.isLoading?"Finding your table…":query.isError?errorText(query.error):quickCode?"This Quick Match table could not be opened.":"Enter a valid six-character room code.":"Restoring your secure device connection…"}</Notice>
    <Button title="Retry" secondary onPress={()=>{d.retry();void query.refetch();}}/></Page>;
  if(room.mode!=="quick"&&!isWithinPlayerLimit(room.capacity,room.players.length))return <Page title="Older table unavailable" back>
    <Notice error>Jamaican Ludi now supports up to {MAX_PLAYERS} players. This saved room and its results have not been deleted.</Notice>
    <Button title="Back home" icon="home-outline" onPress={()=>router.replace("/")}/></Page>;
  if(quick){
    // Public tables: no invites, codes, CPU, colour, corner, timer, pause or rematch. The internal host has no privileges.
    const publicView:Room={...room,hostId:""};
    return <Page title="Quick Match table" back onRefresh={()=>void query.refetch()} refreshing={query.isFetching&&!query.data}>
      {d.error&&<Notice error>{d.error}</Notice>}
      {!joined&&<Notice>This public table is for its four seated players.</Notice>}
      {room.status==="lobby"?<Notice>Taking you to your Quick Match seat…</Notice>:<GameTable room={publicView} act={act} busy={mutation.isPending} error={error} stale={query.isError}
        milestoneNotice={<MilestoneNotice awards={milestones.awards} dismiss={milestones.dismiss}/>}/>}
      {accountKey&&<QuickRoomPanel key={`${accountKey}:${code}`} room={room} accountKey={accountKey} active={d.active}/>}
      {room.status==="finished"&&<Button title="Back home" icon="home-outline" onPress={()=>router.replace("/")}/>}
      {joined&&<LeaveControl onLeave={leave} busy={mutation.isPending} finished={room.status==="finished"} placed={!!room.finishOrder?.includes(room.meId??"")}/>}
    </Page>;
  }
  const saveReturnMessage=saveReturnRecordMessage(room);
  const host=room.hostId===room.meId,hostPlayer=room.players.find(p=>p.id===room.hostId),me=room.players.find(p=>p.id===room.meId),busy=mutation.isPending||query.isError,canStart=room.players.length>=2&&isWithinPlayerLimit(room.capacity,room.players.length);
  return <Page title={`Table ${code}`} back onRefresh={()=>void query.refetch()} refreshing={query.isFetching&&!query.data}>
    {room.players.some(p=>p.wins)&&<Card><Copy large>Table score</Copy>
      <Copy>{[...room.players].sort((a,b)=>(b.wins??0)-(a.wins??0)).map(p=>`${p.name} ${p.wins??0}`).join("  ·  ")}</Copy></Card>}
    {room.status==="finished"&&<Card>
      <Copy large>Game finished</Copy>
      <Copy muted>{host?"Your result is recorded. Start a rematch, or head back home anytime without forfeiting.":`Your result is recorded. Head back home anytime without forfeiting, or wait for ${hostPlayer?.name??"the host"} to start a rematch.`}</Copy>
      {host&&<Button title="Run it back" icon="refresh-outline" disabled={busy} onPress={()=>void act({type:"rematch"})}/>}
      <Button title="Back home" icon="home-outline" secondary={host} onPress={()=>void saveReturn()}/>
    </Card>}
    {arrivals.banner&&<Card>
      <Notice>{arrivals.banner.headline} — {room.players.length}/{room.capacity} seated{host&&canStart?". Ready to start whenever you are.":hostPlayer?`. Waiting for ${hostPlayer.name} to start.`:"."}</Notice>
      <Row>
        {host&&canStart&&<Button title={`Start with ${room.players.length} players`} disabled={busy} onPress={()=>void act({type:"start"})}/>}
        <Button title="Dismiss" secondary onPress={arrivals.dismiss}/>
      </Row>
    </Card>}
    {joined&&<Row><Button title="Invite friends" icon="share-outline" secondary onPress={()=>void share()}/>
      <Button title="Save & return" secondary onPress={()=>void saveReturn()}/></Row>}
    {joined&&saveReturnMessage&&<Notice>{saveReturnMessage}</Notice>}
    {joined&&room.status==="lobby"&&<TableAlerts key={code} game="ludi" code={code}/>}
    {joined&&room.status==="lobby"&&room.recordingStatus==="signed_out"&&<Button secondary title="Sign in to record this round" onPress={()=>router.push("/auth")}/>}
    {joined&&room.status==="lobby"&&isSignedIn&&room.recordingStatus==="guest"&&<Button secondary title="Link my own seat to my account" busy={linking.isPending} onPress={()=>void link()}/>}
    {d.error&&<Notice error>{d.error}</Notice>}
    {!joined&&room.status==="lobby"?<Card><Copy large>{hostPlayer?`Join ${hostPlayer.name}'s table`:"Join this table"}</Copy>
      <Copy muted>{room.players.length}/{room.capacity} seated. A link or an account does not transfer an existing browser seat.</Copy>
      <Field label="Your name" value={name} onChangeText={setName} maxLength={24}/>
      <Field label="Corner name · optional" value={corner??""} onChangeText={setCorner} maxLength={24}/>
      <Button title="Join table" onPress={()=>void join()} disabled={!name.trim()} busy={joining.isPending}/></Card>:null}
    {!joined&&room.status!=="lobby"&&<Notice>This game has already started. You can watch; new seats wait for the next lobby.</Notice>}
    {room.status==="lobby"?<Card><Copy large>{room.players.length}/{room.capacity} seated</Copy>
      {joined&&<Notice>{host?(canStart?`${room.players.length} players ready. Tap Start game whenever you are ready.`:"Waiting for friends to join… They will appear here automatically."):`You’re seated. Waiting for ${hostPlayer?.name??"the host"} to start the game.`}</Notice>}
       {(room.capacity>MAX_PLAYERS||room.players.length>MAX_PLAYERS)&&<Notice error>This older table is no longer playable. Its saved data has not been deleted.</Notice>}
      {room.players.map(p=><Row key={p.id}><Copy>{p.name}{p.id===room.meId?" · You":""}{p.isCpu?" · CPU":""}{arrivals.recentIds.has(p.id)?" · Just joined":""}</Copy>
        {host&&p.isCpu&&<><Button secondary title="Remove CPU" disabled={busy} onPress={()=>void act({type:"remove_cpu",playerId:p.id})}/>
          {(["easy","standard","hard"] as const).map(value=><Button key={value} title={value} secondary={p.cpuDifficulty!==value}
            disabled={busy} onPress={()=>void act({type:"set_cpu_difficulty",playerId:p.id,cpuDifficulty:value})}/>)}</>}</Row>)}
      {host&&<Button title={canStart?`Start with ${room.players.length} players`:"Start game"} disabled={busy||!canStart} onPress={()=>void act({type:"start"})}/>}
      {joined&&<><Field label="Your corner name" value={corner??me?.cornerName??""} onChangeText={setCorner} maxLength={24}/>
        <Button secondary title="Save corner name" disabled={busy} onPress={()=>void act({type:"corner",cornerName:corner??me?.cornerName??""})}/>
        <Field label="Kill catchphrase · optional" value={killTaunt??me?.killTaunt??""} onChangeText={setKillTaunt} maxLength={36} placeholder="e.g. Back to base!"/>
        <Field label="Heaven catchphrase · optional" value={heavenTaunt??me?.heavenTaunt??""} onChangeText={setHeavenTaunt} maxLength={36} placeholder="e.g. Gone a Heaven!"/>
        <Button secondary title="Save catchphrases" disabled={busy} onPress={()=>void act({type:"taunt_phrase",killTaunt:(killTaunt??me?.killTaunt??"").trim(),heavenTaunt:(heavenTaunt??me?.heavenTaunt??"").trim()})}/>
        <Row>{COLORS.map((color,i)=><Button key={color} title={["Red","Green","Gold","Black","Purple","Orange","Pink","Teal","Lime","Violet"][i]??`Colour ${i+1}`}
          secondary={me?.color!==color} disabled={busy||room.players.some(p=>p.id!==me?.id&&p.color===color)} onPress={()=>void act({type:"color",color})}/>)}</Row></>}
      {host&&<><Button secondary title="Add computer" icon="hardware-chip-outline" disabled={busy||room.players.length>=4} onPress={()=>void act({type:"add_cpu"})}/>
        <Copy muted>Computers are optional and keep online tables to four participants. Remove them before inviting a larger human group.</Copy>
        <Row><Button title="No turn timer" secondary={room.turnSeconds===60} disabled={busy} onPress={()=>void act({type:"timer",turnSeconds:0})}/>
          <Button title="60-second turns" secondary={room.turnSeconds!==60} disabled={busy} onPress={()=>void act({type:"timer",turnSeconds:60})}/></Row>
        <Row><Button title="Standard home entry" secondary={room.homeEntranceBlock===true} disabled={busy||room.status!=="lobby"} onPress={()=>void act({type:"home_entrance_block",homeEntranceBlock:false})}/>
          <Button title="Home Entrance Block" secondary={room.homeEntranceBlock!==true} disabled={busy||room.status!=="lobby"} onPress={()=>void act({type:"home_entrance_block",homeEntranceBlock:true})}/></Row>
        <Copy muted>{room.homeEntranceBlock?"On by default: stack 2 of your pieces on your home entrance square to unlock your home lane. Exact roll still applies for Heaven.":"Off: any piece can enter your home lane straight after a lap."}</Copy>
        <Row><Button title="Play for all places" secondary={room.firstPlaceWins===true} disabled={busy||room.status!=="lobby"} onPress={()=>void act({type:"first_place_wins",firstPlaceWins:false})}/>
          <Button title="First place ends game" secondary={room.firstPlaceWins!==true} disabled={busy||room.status!=="lobby"} onPress={()=>void act({type:"first_place_wins",firstPlaceWins:true})}/></Row>
        <Copy muted>{room.firstPlaceWins?"The first player to bring all four pieces to Heaven wins. No later places are awarded.":"Off by default: after first place, play continues for the remaining places."}</Copy></>}
      {!host&&room.homeEntranceBlock&&<Notice>Home Entrance Block rule is on: stack 2 of your pieces on your home entrance square before entering your home lane.</Notice>}
      {!host&&room.firstPlaceWins&&<Notice>First place ends the game. Other places will not be awarded.</Notice>}
    </Card>:<GameTable room={room} act={act} busy={mutation.isPending} error={error} stale={query.isError}
      milestoneNotice={<MilestoneNotice awards={milestones.awards} dismiss={milestones.dismiss}/>}/>}
    {joined&&room.status!=="lobby"&&<Card>
      <Field label="Your corner name" value={corner??me?.cornerName??""} onChangeText={setCorner} maxLength={24}/>
      <Button secondary title="Save corner name" disabled={busy} onPress={()=>void act({type:"corner",cornerName:corner??me?.cornerName??""})}/>
    </Card>}
    {room.status==="lobby"&&error&&<Notice error>{error}</Notice>}
    {joined&&<LeaveControl onLeave={leave} busy={mutation.isPending} finished={room.status==="finished"} placed={!!room.finishOrder?.includes(room.meId??"")}/>}
    <Button secondary title="Private feedback" onPress={()=>router.push("/feedback")}/>
    {!!release.data?.downloadUrl&&<Button secondary title="Public download page" onPress={()=>void openDownload()}/>}
  </Page>;
}
function LeaveControl({onLeave,busy,finished=false,placed=false}:{onLeave:()=>Promise<void>;busy:boolean;finished?:boolean;placed?:boolean}) {
  const [confirm,setConfirm]=useState(false);
  if (finished) {
    return confirm?<Card><Copy>Leave this finished table? Your recorded result stays saved, and you won’t be seated if the host starts a rematch.</Copy>
      <Row><Button title="Stay" secondary onPress={()=>setConfirm(false)}/><Button title="Leave table" busy={busy} onPress={()=>void onLeave()}/></Row></Card>:
      <Button title="Leave table" secondary onPress={()=>setConfirm(true)}/>;
  }
  return confirm?<Card><Copy>{placed?"Leave this table? Your earned placing stays, but you give up your seat for the next game.":"Permanently leave? You forfeit this seat. A link or account cannot reclaim it. Earned placings stay; this is not Save & return."}</Copy>
    <Row><Button title="Keep my seat" secondary onPress={()=>setConfirm(false)}/><Button title={placed?"Leave table":"Forfeit and leave"} danger busy={busy} onPress={()=>void onLeave()}/></Row></Card>:
    <Button title="Permanently leave table" secondary onPress={()=>setConfirm(true)}/>;
}
