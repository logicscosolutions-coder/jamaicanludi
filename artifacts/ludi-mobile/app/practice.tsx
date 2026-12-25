import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { useRouter } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { createGame, join, applyAction, publicGame, MAX_PLAYERS, type Game } from "@workspace/ludi-engine";
import { decodePractice, encodePractice, PRACTICE_HUMAN as HUMAN } from "@workspace/ludi-engine/practice";
import type { ActionInput } from "@workspace/api-client-react";
import { GameTable } from "@/components/game-table";
import { Button, Card, Copy, Field, Notice, Page, Row } from "@/components/ui";
import { errorText } from "@/lib/device";

const KEY="ludi.native.practice.v1";
function build(count:number,corner="",seconds:0|60=0,difficulty:"easy"|"standard"|"hard"="standard",homeEntranceBlock=true,firstPlaceWins=false):Game {
  const game=createGame("PRACTICE","You",count,HUMAN,corner);
  for(let i=1;i<count;i++){join(game,["Shanice","Andre","Keisha","Devon","Talia"][i-1]!,`demo-bot-${i}`);game.players[i]!.isCpu=true;game.players[i]!.cpuDifficulty=difficulty;}
  game.homeEntranceBlock=homeEntranceBlock;game.firstPlaceWins=firstPlaceWins;
  applyAction(game,HUMAN,{type:"timer",turnSeconds:seconds});
  applyAction(game,HUMAN,{type:"start"});return game;
}
export default function PracticeScreen() {
  const router=useRouter(),[game,setGame]=useState<Game|null>(null),ref=useRef<Game|null>(null);
  const [error,setError]=useState<string|null>(null),[choice,setChoice]=useState<"loading"|"saved"|"invalid"|"none">("loading");
  const [replace,setReplace]=useState<number|null>(null),[corner,setCorner]=useState("");
  const [seconds,setSeconds]=useState<0|60>(0),[difficulty,setDifficulty]=useState<"easy"|"standard"|"hard">("standard");
  const [homeEntranceBlock,setHomeEntranceBlock]=useState(true),[firstPlaceWins,setFirstPlaceWins]=useState(false);
  const writes=useRef<Promise<void>>(Promise.resolve()),[saved,setSaved]=useState(false);
  const persist=useCallback((next:Game)=>{
    const raw=encodePractice(next);
    const task=writes.current.catch(()=>{}).then(()=>AsyncStorage.setItem(KEY,raw));
    writes.current=task;
    task.then(()=>setSaved(true)).catch(()=>{setSaved(false);setError("Practice could not be saved. Your last successful save remains. Keep this screen open and retry Save & return.");});
    return task;
  },[]);
  useEffect(()=>{
    let live=true;
    AsyncStorage.getItem(KEY).then(raw=>{
      if(!live)return;
      if(raw===null){setChoice("none");return;}
       const result=decodePractice(raw);ref.current=result.game;setGame(result.game);setCorner(result.game.players[0]?.cornerName??"");
       setHomeEntranceBlock(result.game.homeEntranceBlock??false);setFirstPlaceWins(result.game.firstPlaceWins??false);setChoice("saved");setSaved(true);
     }).catch(()=>{if(live){setChoice("invalid");setError("This saved practice is unreadable or uses more than four players. It was not deleted. Only a confirmed new table will replace it.");}});
    return()=>{live=false;};
  },[]);
  const act=useCallback(async(action:ActionInput,identity=HUMAN)=>{
    if(!ref.current)return null;
    try{setError(null);const next=applyAction(structuredClone(ref.current),identity,action);ref.current=next;setGame(next);void persist(next).catch(()=>{});return publicGame(next,HUMAN);}
    catch(err){setError(errorText(err));return null;}
  },[persist]);
  useEffect(()=>{
    const sub=AppState.addEventListener("change",state=>{
      const current=ref.current;
      if(state!=="active"&&current?.status==="playing"&&!current.paused)void act({type:"pause"});
    });return()=>sub.remove();
  },[act]);
  useEffect(()=>{
    if(choice!=="none"||!game||game.status!=="playing"||game.paused)return;
    const timer=setInterval(()=>{
      const current=ref.current;
      if(AppState.currentState!=="active"||!current||current.paused||current.status!=="playing")return;
      const cpu=current.players[current.turnIndex];
      if((cpu?.isCpu&&(current.cpuNextActionAt===undefined||Date.now()>=current.cpuNextActionAt))||
        (current.turnDeadline!==null&&current.turnDeadline!==undefined&&Date.now()>=current.turnDeadline))void act({type:"game_tick"});
    },500);
    return()=>clearInterval(timer);
  },[game,choice,act]);
  const start=async(count:number)=>{
    const next=build(count,corner,seconds,difficulty,homeEntranceBlock,firstPlaceWins);
    try{await persist(next);ref.current=next;setGame(next);setChoice("none");setReplace(null);setError(null);}
    catch{/* Existing snapshot and current table are preserved. */}
  };
  const saveReturn=async()=>{
    if(!ref.current){router.back();return;}
    if(ref.current.status==="playing"&&!ref.current.paused)await act({type:"pause"});
    try{await persist(ref.current);router.replace("/");}catch{/* Explicit save error stays visible. */}
  };
  return <Page title="Your practice table" back>
    <Copy muted>Solo practice stays on this device. It never updates online rooms or your account record. Backgrounding pauses this table until you tap Resume.</Copy>
    {choice==="loading"?<Notice>Checking saved practice…</Notice>:choice==="saved"?<Card><Copy large>Your saved table is waiting</Copy>
      <Copy>Positions, dice and placings are kept. Continue paused, then Resume.</Copy>
      <Button title="Continue saved practice" onPress={()=>setChoice("none")}/>
      <Button title="Start over" secondary onPress={()=>setReplace(4)}/></Card>:null}
    {error&&<Notice error>{error}</Notice>}
    {choice!=="loading"&&(!game||choice==="invalid")&&replace===null&&<Button title="Set up new practice" onPress={()=>setReplace(4)}/>}
    {replace!==null&&<Card><Copy large>{game||choice==="invalid"?"Replace saved practice?":"Choose your table"}</Copy>
      <Copy>Starting a new table replaces practice positions and dice on this device. Online games are untouched.</Copy>
      <Row>{[2,3,4].map(n=><Button key={n} title={`${n} players`} secondary={replace!==n} onPress={()=>setReplace(n)}/>)}</Row>
      <Field label="Your corner name · optional" value={corner} onChangeText={setCorner} maxLength={24}/>
      <Copy muted>Computer difficulty</Copy>
      <Row>{(["easy","standard","hard"] as const).map(level=><Button key={level} title={level} secondary={difficulty!==level} onPress={()=>setDifficulty(level)}/>)}</Row>
       <Row><Button title={`Home Entrance Block · ${homeEntranceBlock?"On":"Off"}`} secondary={!homeEntranceBlock} onPress={()=>setHomeEntranceBlock(value=>!value)}/>
         <Button title={`First place only · ${firstPlaceWins?"On":"Off"}`} secondary={!firstPlaceWins} onPress={()=>setFirstPlaceWins(value=>!value)}/></Row>
       <Copy muted>Home Entrance Block is on for new games. First-place-only ends the game at the first Heaven finish; it is off by default.</Copy>
      <Row><Button title="Untimed" secondary={seconds!==0} onPress={()=>setSeconds(0)}/>
        <Button title="60-second turns" secondary={seconds!==60} onPress={()=>setSeconds(60)}/></Row>
      <Button title="Start new practice" onPress={()=>void start(replace)}/>
      <Button title="Cancel" secondary onPress={()=>setReplace(null)}/></Card>}
    {game&&choice==="none"&&<>{game.status==="finished"&&<Button title="Play again" icon="refresh-outline" onPress={()=>void start(game.players.length)}/>}<GameTable room={publicGame(game,HUMAN)} act={act} busy={false} error={error}/>
      <Copy muted>{saved?"A paused return point is saved on this device.":"Saving practice…"}</Copy>
      <Button title="Save & return" icon="save-outline" onPress={()=>void saveReturn()}/>
       <Button secondary title="Reset practice table" onPress={()=>setReplace(Math.min(game.players.length,MAX_PLAYERS))}/></>}
     <Card><Copy large>The table rules</Copy><Copy>Everyone begins in base. Roll your own six to born a piece one block up. Kill a single opponent; two together make a block. Home Entrance Block is on by default: stack two pieces on your entrance to unlock the home lane. Follow your own arrow toward Heaven and land with an exact count. First-place-only is optional and off by default; otherwise, the others keep playing.</Copy></Card>
  </Page>;
}
