import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import express from "express";
import type { AddressInfo } from "node:net";
import { eq, inArray, sql } from "drizzle-orm";
import { db, pool, gameRoundsTable as rounds, roundResultsTable as results } from "@workspace/db";
import { GameError } from "@workspace/ludi-engine";
import type { PlayerRecord } from "@workspace/api-zod";
import router from "../src/routes/records";

// The real router and PostgreSQL queries run here; only verified auth is a
// fixture boundary, never a production header or request parameter.
const app = express();
app.use("/api", router);
app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  res.status(error instanceof GameError ? error.status : 500).json({ error: error instanceof Error ? error.message : "failed" });
});
const server = app.listen(0, "127.0.0.1");
const ids: string[] = [];
const owner = `history-owner-${randomUUID()}`;
const other = `history-other-${randomUUID()}`;
let base: string;
before(async () => {
  if (!server.listening) await new Promise<void>(resolve => server.once("listening", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/me/record`;
});
after(async () => {
  server.close();
  if (ids.length) await db.delete(rounds).where(inArray(rounds.id, ids));
  await pool.end();
});
const request = (account?: string, query = "") => fetch(`${base}${query}`, { headers: account ? { "x-fixture-account": account } : {} });
async function page(account: string, cursor?: string) {
  const response = await request(account, cursor ? `?cursor=${encodeURIComponent(cursor)}` : "");
  assert.equal(response.status, 200, await response.clone().text());
  assert.match(response.headers.get("cache-control")!, /private.*no-store/);
  assert.match(response.headers.get("vary")!, /Authorization/);
  return await response.json() as PlayerRecord;
}
async function seed(account: string, count: number) {
  const kinds = ["home", "forfeit-win", "last", "forfeited", "unfinished"] as const;
  const rows = Array.from({ length: count }, (_, i) => {
    const id = randomUUID(); ids.push(id);
    return { id, roomCode: `HISTORY-${id}`, playerCount: 4, hasCpu: i % 2 === 0,
      startedAt: new Date("2026-01-01T00:00:00Z"), finished: kinds[i % 5] !== "unfinished" };
  });
  await db.insert(rounds).values(rows);
  await db.insert(results).values(rows.map((row, i) => ({
    roundId: row.id, playerId: "seat", userId: account, displayName: "Synthetic player",
    color: "#e2493d", finishKind: kinds[i % 5], place: kinds[i % 5] === "home" ? 1 : null,
    securedAt: kinds[i % 5] === "unfinished" ? null : new Date("2026-01-02T00:00:00Z"),
  })));
  // Equal timestamps and sub-millisecond differences exercise the real DB
  // tuple ordering without losing precision through JavaScript dates.
  await db.update(rounds).set({ startedAt: sql`'2026-01-01 00:00:00.000123+00'::timestamptz` })
    .where(inArray(rounds.id, rows.map(row => row.id)));
  if (rows[4]) await db.update(rounds).set({ startedAt: sql`'2026-01-01 00:00:00.000124+00'::timestamptz` })
    .where(eq(rounds.id, rows[4].id));
  return rows;
}

test("private cursor history spans 65 results without changing totals or leaking accounts", async () => {
  const seeded = await seed(owner, 65);
  await seed(other, 2);
  const first = await page(owner);
  assert.equal(first.summary.matchesPlayed, 65);
  assert.equal(first.recentResults.length, 30);
  assert.ok(first.nextCursor);
  const expected = await db.select({ id: rounds.id }).from(rounds)
    .where(inArray(rounds.id, seeded.map(row => row.id)))
    .orderBy(sql`${rounds.startedAt} desc`, sql`${rounds.id} desc`);

  // Update a live result already loaded, and insert a brand-new round between
  // requests. Neither can shift the cursor's immutable ordering boundary.
  const live = first.recentResults.find(row => row.finishKind === "unfinished")!;
  await db.update(results).set({ finishKind: "home", place: 1, securedAt: new Date() }).where(eq(results.roundId, live.roundId));
  await db.update(rounds).set({ finished: true, endedAt: new Date() }).where(eq(rounds.id, live.roundId));
  const newId = randomUUID(); ids.push(newId);
  await db.insert(rounds).values({ id: newId, roomCode: "NEW-SYNTHETIC", playerCount: 2, hasCpu: false, startedAt: new Date() });
  await db.insert(results).values({ roundId: newId, playerId: "seat", userId: owner, displayName: "New synthetic", color: "#e2493d" });
  const second = await page(owner, first.nextCursor);
  assert.equal(second.recentResults.length, 30);
  assert.ok(second.nextCursor);
  const third = await page(owner, second.nextCursor);
  assert.equal(third.recentResults.length, 5);
  assert.equal(third.nextCursor, null);
  assert.deepEqual([...first.recentResults, ...second.recentResults, ...third.recentResults].map(row => row.roundId), expected.map(row => row.id));
  assert.equal(second.summary.matchesPlayed, 66);
  assert.deepEqual(second.summary, third.summary);
  assert.deepEqual(second.achievements, third.achievements);
  const fresh = await page(owner);
  assert.equal(fresh.recentResults[0].roundId, newId);
  assert.equal(fresh.summary.normalWins, first.summary.normalWins + 1);
  const all = [...fresh.recentResults, ...second.recentResults, ...third.recentResults];
  for (const kind of ["home", "forfeit-win", "last", "forfeited", "unfinished"]) assert.ok(all.some(row => row.finishKind === kind));
  assert.ok(all.some(row => row.hasCpu));
  assert.ok(all.some(row => !row.hasCpu));
  assert.ok(all.some(row => !row.tableFinished && row.finishKind === "unfinished"));

  // Cursors never act as authorization, even when copied or guessed.
  assert.equal((await request(other, `?cursor=${first.nextCursor}`)).status, 400);
  assert.equal((await request(undefined, `?cursor=${first.nextCursor}`)).status, 401);
  for (const query of ["?userId=" + owner, "?account=" + owner, "?cursor=bad", "?cursor=", "?cursor=" + "x".repeat(513)]) {
    assert.equal((await request(other, query)).status, 400);
  }
  const privateOther = await page(other);
  assert.equal(privateOther.summary.matchesPlayed, 2);
  assert.equal(privateOther.nextCursor, null);
  assert.ok(privateOther.recentResults.every(row => !seeded.some(seed => seed.id === row.roundId)));
  const empty = await page(`empty-${randomUUID()}`);
  assert.equal(empty.summary.matchesPlayed, 0);
  assert.deepEqual(empty.recentResults, []);
  assert.equal(empty.nextCursor, null);
  const lastCursor = Buffer.from(JSON.stringify({ v: 1, round: expected.at(-1)!.id })).toString("base64url");
  const end = await page(owner, lastCursor);
  assert.deepEqual(end.recentResults, []);
  assert.equal(end.nextCursor, null);
  const exactOwner = `exact-page-${randomUUID()}`;
  await seed(exactOwner, 30);
  const exact = await page(exactOwner);
  assert.equal(exact.recentResults.length, 30);
  assert.equal(exact.nextCursor, null, "a full final page does not offer an empty next page");
});
