import { test } from "node:test";
import assert from "node:assert/strict";
import { createGame, join, applyAction, publicGame } from "../src/index.ts";
import { encodePractice, decodePractice, PRACTICE_HUMAN as HUMAN } from "../src/practice.ts";
import { getLayout, piecePoint, seatSector, heavenTriangle } from "../src/geometry.ts";

test("native practice saves only allowlisted game data and restores paused for 2–4 players",()=>{
  for(let count=2;count<=4;count++){
    const game=createGame("PRACTICE","You",count,HUMAN,"Jamaica");
    for(let i=1;i<count;i++){join(game,`CPU ${i}`,`demo-bot-${i}`);game.players[i]!.isCpu=true;}
    applyAction(game,HUMAN,{type:"timer",turnSeconds:60});applyAction(game,HUMAN,{type:"start"});
    applyAction(game,HUMAN,{type:"roll"});
    const raw=encodePractice(game),restored=decodePractice(raw).game;
    assert.equal(raw.includes("members"),false);assert.equal(raw.includes(HUMAN),false);
    assert.equal(restored.paused,true);assert.equal(restored.turnDeadline,null);
     assert.equal(restored.homeEntranceBlock,true);assert.equal(restored.firstPlaceWins,false);
    assert.deepEqual(restored.players,game.players);assert.deepEqual(restored.dice,game.dice);
    assert.deepEqual(restored.remainingDice,game.remainingDice);assert.equal(restored.players.length,count);
    assert.deepEqual(publicGame(restored,HUMAN).meId,game.players[0]!.id);
    const malicious=JSON.parse(raw);malicious.state.members={leak:"credential"};
    assert.throws(()=>decodePractice(JSON.stringify(malicious)));
  }
});
test("first-place-only practice results save and restore progress-ranked places",()=>{
  const game=createGame("PRACTICE","You",2,HUMAN);
  join(game,"CPU","demo-bot-1");game.players[1]!.isCpu=true;
  game.firstPlaceWins=true;
  applyAction(game,HUMAN,{type:"start"});
  const heaven=game.trackLength+5;
  game.players[0]!.homeUnlocked=true;game.players[0]!.pieces=[heaven-1,heaven,heaven,heaven];
  game.dice=[1,6];game.remainingDice=[0,1];game.extraTurn=true;
  const finished=applyAction(game,HUMAN,{type:"move",piece:0,dice:[0]});
  assert.equal(finished.status,"finished");assert.deepEqual(finished.finishOrder,[game.players[0]!.id,game.players[1]!.id]);
  const raw=encodePractice(finished),restored=decodePractice(raw).game;
  assert.equal(restored.firstPlaceWins,true);assert.equal(restored.homeEntranceBlock,true);
  assert.deepEqual(restored.finishOrder,[game.players[0]!.id,game.players[1]!.id]);
  const legacySingle=JSON.parse(raw);legacySingle.state.finishOrder=[game.players[0]!.id];
  assert.deepEqual(decodePractice(JSON.stringify(legacySingle)).game.finishOrder,[game.players[0]!.id]);
  legacySingle.state.firstPlaceWins=false;
  assert.throws(()=>decodePractice(JSON.stringify(legacySingle)),/Inconsistent practice save/);
});
test("legacy practice snapshots above four players are rejected",()=>{
  const game=createGame("PRACTICE","You",2,HUMAN);
  join(game,"CPU","demo-bot-1");game.players[1]!.isCpu=true;
  applyAction(game,HUMAN,{type:"start"});
  const legacy=JSON.parse(encodePractice(game));
  legacy.state.capacity=5;
  assert.throws(()=>decodePractice(JSON.stringify(legacy)));
});
test("online games and malformed snapshots cannot replace isolated practice",()=>{
  const online=createGame("ABC123","Real player",4,"online-guest");
  assert.throws(()=>encodePractice(online),/isolated practice/);
  assert.throws(()=>decodePractice("{}"));assert.throws(()=>decodePractice("x".repeat(100_001)));
});
test("native corners, birth squares and Heaven stay aligned for supported and legacy layouts",()=>{
  for(let count=2;count<=10;count++){
    const layout=getLayout(count);
    assert.equal(layout.trackLength,Math.max(4,count)*13);
    for(let seat=0;seat<count;seat++){
      const sector=seatSector(seat,count),base=piecePoint(layout,seat,count,0,-1),birth=piecePoint(layout,seat,count,0,1);
      assert.notDeepEqual(base,birth);
      assert.deepEqual(birth,layout.track[(sector*13+1)%layout.trackLength]);
      assert.deepEqual(piecePoint(layout,seat,count,0,layout.trackLength),layout.lanes[sector]![0]);
      assert.deepEqual(piecePoint(layout,seat,count,0,layout.trackLength+5),heavenTriangle(layout,sector).finish);
    }
  }
});
