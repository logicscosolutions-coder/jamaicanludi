import { useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, View, Text } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import type { ActionInput, Room, LegalMove, GameEvent } from "@workspace/api-client-react";
import { ordinal } from "@workspace/ludi-engine";
import { useColors } from "@/hooks/useColors";
import { Button, Card, Copy, Notice, Row } from "./ui";
import { NativeBoard } from "./native-board";

function Dice({ value, used, rolling }: { value?: number; used: boolean; rolling: boolean }) {
  const c=useColors(), spin=useRef(new Animated.Value(0)).current;
  useEffect(()=>{
    if(!rolling){spin.setValue(0);return;}
    const animation=Animated.loop(Animated.timing(spin,{toValue:1,duration:480,useNativeDriver:true}));
    animation.start();return()=>animation.stop();
  },[rolling,spin]);
  const pips=value===1?[[1,1]]:value===2?[[0,0],[2,2]]:value===3?[[0,0],[1,1],[2,2]]:
    value===4?[[0,0],[2,0],[0,2],[2,2]]:value===5?[[0,0],[2,0],[1,1],[0,2],[2,2]]:
    value===6?[[0,0],[2,0],[0,1],[2,1],[0,2],[2,2]]:[];
  return <Animated.View accessibilityLabel={value?`Die ${value}${used?", used":""}`:"Die, waiting for roll"}
    style={{width:46,height:46,borderRadius:11,backgroundColor:c.card,borderColor:c.border,borderWidth:1,
      opacity:used?.45:1,transform:[{rotate:spin.interpolate({inputRange:[0,1],outputRange:["0deg","360deg"]})}]}}>
    {pips.map(([x,y],i)=><View key={i} style={{position:"absolute",left:9+x!*11,top:9+y!*11,width:6,height:6,borderRadius:3,backgroundColor:c.ink}}/>)}
    {!value&&<Ionicons name="dice-outline" size={30} color={c.primary} style={{margin:7}}/>}
  </Animated.View>;
}
export function GameTable({room,act,busy,error,stale=false,milestoneNotice}:{room:Room;act:(action:ActionInput)=>Promise<unknown>;busy:boolean;error?:string|null;stale?:boolean;milestoneNotice?:ReactNode}) {
  const c=useColors(),[selected,setSelected]=useState<number|null>(null),[moment,setMoment]=useState<GameEvent|null>(null);
  const seen=useRef<Set<string>|null>(null),[now,setNow]=useState(Date.now());
  const momentTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
  useEffect(()=>()=>{if(momentTimer.current)clearTimeout(momentTimer.current);},[]);
  const offset=useRef((room.serverNow??Date.now())-Date.now());
  useEffect(()=>{offset.current=(room.serverNow??Date.now())-Date.now();},[room.serverNow]);
  useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),500);return()=>clearInterval(timer);},[]);
  useEffect(()=>{
    if(seen.current===null){seen.current=new Set(room.events.map(e=>e.id));return;}
    const incoming=room.events.filter(e=>!seen.current!.has(e.id));
    seen.current=new Set(room.events.map(e=>e.id));
    const event=incoming.find(e=>e.kind==="win")??incoming.find(e=>e.kind==="heaven")??incoming.find(e=>e.kind);
    if(!event)return;
    setMoment(event);
    void Haptics.notificationAsync(event.kind==="kill"?Haptics.NotificationFeedbackType.Warning:Haptics.NotificationFeedbackType.Success).catch(()=>{});
    if(momentTimer.current)clearTimeout(momentTimer.current);
    momentTimer.current=setTimeout(()=>setMoment(null),event.kind==="win"?5000:2800);
  },[room.events]);
  const turn=room.players[room.turnIndex],mine=turn?.id===room.meId;
  const disabled=busy||stale||!!room.paused||room.status!=="playing"||!mine;
  const move=async(m:LegalMove)=>{if(disabled)return;setSelected(null);void Haptics.selectionAsync().catch(()=>{});await act({type:"move",piece:m.piece,dice:m.dice});};
  const choose=(piece:number)=>{
    const options=room.legalMoves.filter(m=>m.piece===piece);
    if(options.length===1){void move(options[0]!);return;}
    setSelected(piece);
  };
  const seconds=room.turnDeadline===null||room.turnDeadline===undefined?null:Math.max(0,Math.ceil((room.turnDeadline-now-offset.current)/1000));
  const placed=room.finishOrder??[];
  return <View style={{gap:14}}>
    {room.status==="playing"&&<Card>
      <Row><View style={{width:12,height:12,borderRadius:6,backgroundColor:turn?.color??c.primary}}/>
        <View style={{flex:1}}><Copy large>{room.paused?"Table paused":mine?"Your turn":`${turn?.name??"Next player"}’s turn`}</Copy></View>
        {room.turnSeconds===60&&<Copy>{room.paused?"Paused":`${seconds??60}s`}</Copy>}
      </Row>
      <Row><Dice value={room.dice[0]} used={room.dice.length>0&&!room.remainingDice.includes(0)} rolling={busy&&room.remainingDice.length===0}/>
        <Dice value={room.dice[1]} used={room.dice.length>0&&!room.remainingDice.includes(1)} rolling={busy&&room.remainingDice.length===0}/>
        <View style={{flex:1}}><Button title="Roll dice" icon="dice-outline" testID="roll-dice" busy={busy}
          disabled={disabled||room.remainingDice.length>0} onPress={()=>{void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(()=>{});void act({type:"roll"});}}/></View>
      </Row>
      <Copy muted>{room.paused?"The host can resume when everyone is ready.":mine?room.remainingDice.length?"Tap a highlighted piece, then its gold destination.":"Roll your own six to born a piece.":"The dice and moves come from the game’s rules."}</Copy>
    </Card>}
    {moment&&<Card>
      <Row><Ionicons name={moment.kind==="win"?"trophy":moment.kind==="heaven"?"sparkles":"flash"} size={27} color={c.gold}/>
        <View style={{flex:1}}><Copy large>{moment.kind==="win"?"FIRST PLACE!":moment.kind==="heaven"?"HEAVEN!":moment.kind==="kill"?"KILL!":"BLOCK!"}</Copy><Copy>{moment.text}</Copy></View>
        <Button title="Close" secondary onPress={()=>setMoment(null)}/>
      </Row>
      {moment.kind==="win"&&<Copy muted>Big up the winner. Everyone else can keep playing for their place.</Copy>}
    </Card>}
    {error&&<Notice error>{error}</Notice>}
    {stale&&<Notice error>Connection interrupted. Moves are disabled until the table refreshes.</Notice>}
    <NativeBoard players={room.players} room={room} selected={selected} onSelect={choose} onMove={m=>void move(m)} disabled={disabled}/>
    {!disabled&&room.legalMoves.length>0&&<Row>
      {[...new Set(room.legalMoves.map(m=>m.piece))].map(piece=><Button key={piece} secondary={selected!==piece}
        title={`Piece ${piece+1}`} testID={`select-piece-${piece}`} onPress={()=>choose(piece)}/>)}
    </Row>}
    {!disabled&&selected!==null&&<Row>{room.legalMoves.filter(m=>m.piece===selected).map((m,i)=>
      <Button key={i} secondary title={`Use ${m.dice.map(d=>room.dice[d]).join(" + ")}`} onPress={()=>void move(m)}/>)}</Row>}
    {milestoneNotice}
    {room.status==="playing"&&room.hostId===room.meId&&<Button secondary icon={room.paused?"play-outline":"pause-outline"} title={room.paused?"Resume table":"Pause table"}
      disabled={busy||stale} onPress={()=>void act({type:room.paused?"resume":"pause"})}/>}
    <Card>
      <Copy large>{room.status==="finished"?"Final placings":"Around the table"}</Copy>
      {[...room.players].sort((a,b)=>{
        const ai=placed.indexOf(a.id),bi=placed.indexOf(b.id);return(ai<0?100:ai)-(bi<0?100:bi);
      }).map(p=><Row key={p.id}>
        <View style={{width:14,height:14,borderRadius:7,backgroundColor:p.color}}/>
        <View style={{flex:1}}><Copy>{p.name}{p.id===room.meId?" · You":""}{p.isCpu?" · CPU":""}</Copy>
          {!!p.cornerName&&<Copy muted>{p.cornerName}</Copy>}</View>
        <Text style={{fontFamily:"BricolageGrotesque_700Bold",fontSize:16,color:c.primary}}>
          {placed.includes(p.id)?ordinal(placed.indexOf(p.id)+1):room.forfeitedIds?.includes(p.id)?"Left":`${p.pieces.filter(v=>v===room.trackLength+5).length}/4 home`}
        </Text>
      </Row>)}
    </Card>
    {room.events[0]&&<Copy muted>{room.events[0].text}</Copy>}
  </View>;
}
