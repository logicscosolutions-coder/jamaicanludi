import { test, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID, createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import type { Request } from "express";
import { eq, inArray } from "drizzle-orm";
import { db, pool, roomsTable, gameRoundsTable, roundResultsTable, seatAccountsTable, deletedAccountsTable } from "@workspace/db";
import { createGame, join, applyAction, type Game } from "@workspace/ludi-engine";
import { mobileIdentity, issueMobileCredential, isAppRequest } from "../src/lib/mobile-guest";
import { publicDownloadUrl, releaseConfig, storeUrl } from "../src/lib/release";
import { VERIFIED_PRODUCTION_ORIGIN, mobileRoomInviteMessage, mobileRoomInviteUrl } from "../../ludi-mobile/lib/invite";
import { deleteAccountData } from "../src/lib/account-deletion";
import { accountHash } from "../src/lib/account-guard";
import { linkSeat, myRecord, roomView } from "../src/lib/records";
import { mutateRoom } from "../src/lib/room-store";
import { milestoneDaysTable, milestoneAwardsTable } from "@workspace/db";

const codes:string[]=[], users:string[]=[];
after(async()=>{
  if(codes.length){
    await db.delete(gameRoundsTable).where(inArray(gameRoundsTable.roomCode,codes));
    await db.delete(roomsTable).where(inArray(roomsTable.code,codes));
  }
  if(users.length){
    await db.delete(deletedAccountsTable).where(inArray(deletedAccountsTable.accountHash,users.map(accountHash)));
    await db.delete(milestoneDaysTable).where(inArray(milestoneDaysTable.userId,users));
    await db.delete(milestoneAwardsTable).where(inArray(milestoneAwardsTable.userId,users));
  }
  await pool.end();
});
const request=(headers:Record<string,string>)=>({get:(name:string)=>headers[name.toLowerCase()]}) as Request;
test("native credentials are signed, stable, distinct from cookies and fail closed",()=>{
  const secret="unit-test-only-secret", token=issueMobileCredential(secret);
  assert.match(token,/^v1\.[a-f0-9]{64}\.[a-f0-9]{64}$/);
  const identity=mobileIdentity(token,secret);
  assert.equal(identity,mobileIdentity(token,secret));
  assert.notEqual(identity,createHash("sha256").update(token.split(".")[1]!).digest("hex"));
  assert.notEqual(identity,mobileIdentity(issueMobileCredential(secret),secret));
  assert.throws(()=>mobileIdentity(token,"wrong-test-secret"),/could not be verified/);
  assert.throws(()=>mobileIdentity(`${token.slice(0,-1)}${token.endsWith("0")?"1":"0"}`,secret));
  for(const bad of ["","true","v1.anything.invalid",`${token}.extra`])assert.throws(()=>mobileIdentity(bad,secret));
});
test("ordinary browser-origin protections remain strict",()=>{
  assert.equal(isAppRequest(request({host:"game.example",origin:"https://game.example"})),true);
  assert.equal(isAppRequest(request({host:"internal:8080","x-forwarded-host":"game.example",origin:"https://game.example"})),true);
  assert.equal(isAppRequest(request({host:"game.example",origin:"https://unrelated.example"})),false);
  assert.equal(isAppRequest(request({host:"game.example",origin:"https://game.example","sec-fetch-site":"cross-site"})),false);
  assert.equal(isAppRequest(request({"sec-fetch-site":"same-origin"})),true);
  assert.equal(isAppRequest(request({})),false);
  assert.equal(isAppRequest(request({"sec-fetch-site":"none"})),false);
  assert.throws(()=>isAppRequest(request({"x-ludi-guest":"true"})),/could not be verified/);
});
test("only real listing formats and permanent download targets are accepted",()=>{
  assert.equal(storeUrl("https://apps.apple.com/us/app/jamaican-ludi/id123456?utm_source=unit#x","ios"),"https://apps.apple.com/us/app/jamaican-ludi/id123456");
  assert.equal(storeUrl("https://play.google.com/store/apps/details?id=com.example.ludi&utm_source=unit","android"),"https://play.google.com/store/apps/details?id=com.example.ludi");
  for(const url of ["https://evil.example/app/id123","https://apps.apple.com.evil.example/app/id123","http://apps.apple.com/app/id123","https://user:pass@apps.apple.com/app/id123","https://apps.apple.com/app/not-a-listing"])
    assert.equal(storeUrl(url,"ios"),null);
  assert.equal(storeUrl("https://play.google.com/store/apps/details?id=notapackage","android"),null);
  assert.equal(storeUrl("https://play.google.com/store/search?q=ludi","android"),null);
  assert.equal(publicDownloadUrl("https://example.replit.app/download"),"https://example.replit.app/download");
  for(const url of ["https://temporary.replit.dev/download","exp://example/download","https://127.0.0.1/download","https://[::1]/download","https://example.com/","https://example.com/download?redirect=evil","https://example.com/download#x","https://user:pass@example.com/download"])
    assert.equal(publicDownloadUrl(url),null);
  assert.deepEqual(releaseConfig({}),{iosUrl:null,androidUrl:null,downloadUrl:null,supportEmail:null});
});
test("deleting an account anonymizes its results, revokes its seat and preserves another player's earned place",{timeout:30000},async()=>{
  const code=`release-test-${randomUUID()}`,a=`delete-test-${randomUUID()}`,b=`keep-test-${randomUUID()}`;
  codes.push(code);users.push(a,b);
  const game=createGame(code,"Private nickname",2,`${code}-a`,"Private corner");join(game,"Keep me",`${code}-b`);
  await db.insert(roomsTable).values({code,state:game});
  await db.transaction(async tx=>{await linkSeat(tx,game,`${code}-a`,a);await linkSeat(tx,game,`${code}-b`,b);});
  await mutateRoom(code,`${code}-a`,a,g=>applyAction(g,`${code}-a`,{type:"start"}));
  const [record]=await db.select().from(roomsTable).where(eq(roomsTable.code,code));
  const near=record.state as Game;
  near.turnIndex=1;near.players[1]!.pieces=[near.trackLength+5,near.trackLength+5,near.trackLength+5,near.trackLength+4];
  near.dice=[1,2];near.remainingDice=[0];near.extraTurn=false;
  await db.update(roomsTable).set({state:near}).where(eq(roomsTable.code,code));
  await mutateRoom(code,`${code}-b`,b,g=>applyAction(g,`${code}-b`,{type:"move",piece:3,dice:[0]}));
  const before=await myRecord(b);
  assert.equal(before.summary.normalWins,1);
  await deleteAccountData(a);await deleteAccountData(a);
  assert.equal((await myRecord(a)).summary.matchesPlayed,0);
  assert.deepEqual(await myRecord(b),before,"another person's earned record must remain identical");
  assert.equal((await db.select().from(seatAccountsTable).where(eq(seatAccountsTable.userId,a))).length,0);
  assert.equal((await db.select().from(roundResultsTable).where(eq(roundResultsTable.userId,a))).length,0);
  const [current]=await db.select().from(roomsTable).where(eq(roomsTable.code,code));
  assert.equal(JSON.stringify(current.state).includes("Private nickname"),false);
  assert.equal(JSON.stringify(current.state).includes("Private corner"),false);
  const view=await roomView(current.state as Game,`${code}-a`,a,current.recordRoundId);
  assert.equal(view.meId,null);assert.equal(view.legalMoves.length,0);
  await assert.rejects(()=>mutateRoom(code,`${code}-a`,a,g=>g),/account was deleted/);
});
test("deletion and an in-flight room write serialize without restoring a deleted identity",{timeout:30000},async()=>{
  const code=`release-race-${randomUUID()}`,user=`delete-race-${randomUUID()}`;codes.push(code);users.push(user);
  const game=createGame(code,"Remove this",2,`${code}-guest`);join(game,"Other person",`${code}-other`);
  await db.insert(roomsTable).values({code,state:game});
  await db.transaction(tx=>linkSeat(tx,game,`${code}-guest`,user));
  const outcomes=await Promise.allSettled([
    mutateRoom(code,`${code}-guest`,user,g=>applyAction(g,`${code}-guest`,{type:"corner",cornerName:"Must not survive"})),
    deleteAccountData(user),
  ]);
  assert.equal(outcomes[1]!.status,"fulfilled");
  const [row]=await db.select().from(roomsTable).where(eq(roomsTable.code,code));
  assert.equal(JSON.stringify(row.state).includes("Must not survive"),false);
  assert.equal((await db.select().from(seatAccountsTable).where(eq(seatAccountsTable.userId,user))).length,0);
});
test("universal link association and native link config target only private rooms on the verified host",()=>{
  const root=path.resolve(process.cwd(),"../..");
  const aasaPath=path.join(root,"artifacts/loodie/public/.well-known/apple-app-site-association");
  const assetlinksPath=path.join(root,"artifacts/loodie/public/.well-known/assetlinks.json");
  const appJsonPath=path.join(root,"artifacts/ludi-mobile/app.json");
  const aasa=JSON.parse(readFileSync(aasaPath,"utf8")) as {
    applinks:{details:Array<{appIDs:string[];components:Array<{"/":string}>}>};
  };
  assert.deepEqual(aasa.applinks.details[0]?.appIDs,["D8WXTKX3Y2.app.jamaicanludi"]);
  const paths=aasa.applinks.details[0]?.components.map(c=>c["/"])??[];
  assert.deepEqual(paths,["/room/??????","/room/??????/"]);
  // Android assetlinks.json must remain absent until a real Play App Signing SHA-256 fingerprint is available.
  assert.equal(existsSync(assetlinksPath),false);
  const appJson=JSON.parse(readFileSync(appJsonPath,"utf8")) as {
    expo:{scheme:string;ios:{bundleIdentifier:string;associatedDomains:string[]};android:{package:string;intentFilters:Array<{action:string;autoVerify:boolean;data:Array<{scheme:string;host:string;pathPrefix:string}>}>}};
  };
  assert.equal(appJson.expo.scheme,"jamaicanludi");
  assert.equal(appJson.expo.ios.bundleIdentifier,"com.logicsco.jamaicanludi");
  assert.deepEqual(appJson.expo.ios.associatedDomains,["applinks:playjamaicanludi.com"]);
  assert.equal(appJson.expo.android.package,"com.logicsco.jamaicanludi");
  assert.equal(appJson.expo.android.intentFilters[0]?.autoVerify,true);
  assert.deepEqual(appJson.expo.android.intentFilters[0]?.data,[{scheme:"https",host:"playjamaicanludi.com",pathPrefix:"/room/"}]);
});
test("mobile invite shares always include the verified production room URL independently of PUBLIC_DOWNLOAD_URL",()=>{
  assert.equal(releaseConfig({}).downloadUrl,null);
  assert.equal(VERIFIED_PRODUCTION_ORIGIN,"https://playjamaicanludi.com");
  assert.equal(mobileRoomInviteUrl("abc123"),"https://playjamaicanludi.com/room/ABC123");
  assert.equal(
    mobileRoomInviteMessage("abc123"),
    "Join my Jamaican Ludi table. Room code: ABC123 — https://playjamaicanludi.com/room/ABC123"
  );
  // Never emit links for Quick Match or invalid room codes.
  assert.equal(mobileRoomInviteUrl("Q0123456789ABCDEF"),null);
  assert.equal(mobileRoomInviteUrl(""),null);
  assert.equal(mobileRoomInviteUrl("ABC123/evil"),null);
  assert.equal(mobileRoomInviteMessage("Q0123456789ABCDEF"),"Join my Jamaican Ludi table. Room code: Q0123456789ABCDEF");
  // Verify the mobile room screen wires Invite friends through mobileRoomInviteMessage and keeps downloadUrl for the download page button.
  const root=path.resolve(process.cwd(),"../..");
  const roomScreen=readFileSync(path.join(root,"artifacts/ludi-mobile/app/room/[code].tsx"),"utf8");
  assert.match(roomScreen,/Share\.share\(\{message:mobileRoomInviteMessage\(code\)\}\)/);
  assert.equal(roomScreen.includes("exp://"),false);
  assert.equal(roomScreen.includes(".replit.dev"),false);
  assert.match(roomScreen,/!!release\.data\?\.downloadUrl&&<Button secondary title="Public download page"/);
});
