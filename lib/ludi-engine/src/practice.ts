import { z } from "zod";
import { applyAction, type Game } from "./index.ts";
export const PRACTICE_HUMAN = "demo-human";
const number=z.number().int().nonnegative();
const player=z.object({
  id:z.string().min(1).max(80),name:z.string().min(1).max(24),cornerName:z.string().max(24).optional(),
  color:z.string().regex(/^#[a-f0-9]{6}$/i),pieces:z.array(z.number().int().min(-1).max(135)).length(4),
  homeUnlocked:z.boolean(),killTaunt:z.string().max(36).optional(),heavenTaunt:z.string().max(36).optional(),isCpu:z.boolean().optional(),cpuDifficulty:z.enum(["easy","standard","hard"]).optional(),
}).strict();
const snapshot=z.object({
  code:z.literal("PRACTICE"),capacity:z.number().int().min(2).max(4),status:z.enum(["playing","finished"]),
  hostId:z.string(),players:z.array(player).min(2).max(4),turnIndex:number,
  dice:z.array(z.number().int().min(1).max(6)).max(2),remainingDice:z.array(z.number().int().min(0).max(1)).max(2),
  events:z.array(z.object({id:z.string().min(1).max(100),text:z.string().max(500),kind:z.enum(["kill","block","heaven","win","taunt"]).optional(),
    tauntId:z.string().optional(),actorId:z.string().optional(),targetId:z.string().optional(),piece:z.number().int().min(0).max(3).optional()}).strict()).max(40),
  trackLength:z.number().int(),winnerId:z.string().nullable(),finishOrder:z.array(z.string()).max(4).optional(),
  extraTurn:z.boolean(),openingRolls:z.array(z.number().int().min(1).max(6)).max(4),turnSeconds:z.union([z.literal(0),z.literal(60)]),
  homeEntranceBlock:z.boolean().optional(),firstPlaceWins:z.boolean().optional(),
  pausedRemainingMs:number.max(60_000).nullable(),cpuPausedRemainingMs:number.max(60_000).optional(),revision:number,turnSerial:number,
}).strict().superRefine((s,ctx)=>{
  const ids=new Set(s.players.map(p=>p.id)),order=s.finishOrder;
  const badOrder=order!==undefined&&(new Set(order).size!==order.length||order.some(id=>!ids.has(id))||
    (order[0]??null)!==s.winnerId||(s.status==="playing"&&(order.length>=s.players.length-1||order.includes(s.players[s.turnIndex]?.id??"")))||
     (s.status==="finished"&&order.length!==s.players.length&&!(s.firstPlaceWins===true&&order.length===1))||
    s.players.some(p=>p.pieces.every(v=>v===s.trackLength+5)&&!order.includes(p.id))||
    order.some((id,i)=>!(s.status==="finished"&&i===s.players.length-1)&&!s.players.find(p=>p.id===id)?.pieces.every(p=>p===s.trackLength+5)));
  if(s.players.length!==s.capacity||s.trackLength!==Math.max(4,s.capacity)*13||s.hostId!==s.players[0]?.id||
    s.turnIndex>=s.players.length||ids.size!==s.players.length||s.players[0]?.isCpu||s.players.slice(1).some(p=>!p.isCpu)||
    s.players.some(p=>p.pieces.some(v=>v>s.trackLength+5))||new Set(s.remainingDice).size!==s.remainingDice.length||
    s.remainingDice.some(i=>i>=s.dice.length)||(s.dice.length!==0&&s.dice.length!==2)||
    (s.winnerId!==null&&!ids.has(s.winnerId))||badOrder||(s.status==="playing"&&s.winnerId!==null&&!order?.length)||
    (s.status==="finished"&&(!s.winnerId||!s.players.find(p=>p.id===s.winnerId)?.pieces.every(p=>p===s.trackLength+5)))) {
    ctx.addIssue({code:"custom",message:"Inconsistent practice save"});
  }
});
const envelope=z.object({version:z.literal(1),savedAt:number,state:snapshot}).strict();
export function decodePractice(raw:string):{game:Game;savedAt:number} {
  if(raw.length>100_000)throw new Error("Practice save is too large.");
  const {state,savedAt}=envelope.parse(JSON.parse(raw));
  return {savedAt,game:{...state,members:Object.fromEntries(state.players.map((p,i)=>[p.id,i===0?PRACTICE_HUMAN:`demo-bot-${i}`])),
    departed:[],paused:state.status==="playing",pausedBy:state.status==="playing"?state.hostId:null,turnDeadline:null}};
}
export function encodePractice(source:Game,now=Date.now()):string {
  if(source.code!=="PRACTICE"||source.members[source.players[0]?.id??""]!==PRACTICE_HUMAN||
    source.players.slice(1).some((p,i)=>source.members[p.id]!==`demo-bot-${i+1}`))throw new Error("Only isolated practice can be saved on this device.");
  const g=structuredClone(source);
  if(g.status==="playing"&&!g.paused)applyAction(g,PRACTICE_HUMAN,{type:"pause"},now);
  const state={code:g.code,capacity:g.capacity,status:g.status,hostId:g.hostId,players:g.players,turnIndex:g.turnIndex,
    dice:g.dice,remainingDice:g.remainingDice,events:g.events,trackLength:g.trackLength,winnerId:g.winnerId,finishOrder:g.finishOrder,
    extraTurn:g.extraTurn,openingRolls:g.openingRolls,turnSeconds:g.turnSeconds??0,
     ...(g.homeEntranceBlock === undefined ? {} : { homeEntranceBlock: g.homeEntranceBlock }),
     ...(g.firstPlaceWins === undefined ? {} : { firstPlaceWins: g.firstPlaceWins }),
    pausedRemainingMs:g.pausedRemainingMs??null,
    cpuPausedRemainingMs:g.cpuPausedRemainingMs,revision:g.revision??0,turnSerial:g.turnSerial??0};
  return JSON.stringify(envelope.parse({version:1,savedAt:now,state}));
}
