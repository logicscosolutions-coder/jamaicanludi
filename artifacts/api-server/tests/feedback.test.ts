import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import express from "express";
import { eq, inArray, like, or } from "drizzle-orm";
import { db, pool, feedbackTable, feedbackLimitsTable } from "@workspace/db";
import { createFeedbackRouter } from "../src/routes/feedback";
import { isVerifiedFeedbackOwner } from "../src/lib/feedback-owner";
import { saveFeedback, feedbackInbox } from "../src/lib/feedback";

const run = `feedback-test-${randomUUID()}`;
const app = express();
app.use(express.json({ limit: "16kb" }));
app.use(createFeedbackRouter({
  owner: async req => {
    const account = req.get("x-fixture-account");
    return { canRead: account === "verified-owner", configured: account !== "not-configured", status: account ? 403 : 401 };
  },
  hashes: req => ({
    submitter: `${run}:${req.get("x-fixture-client") ?? "guest"}`,
    network: `${run}:${req.get("x-fixture-network") ?? req.get("x-fixture-client") ?? "guest"}`,
  }),
}));
const server = app.listen(0, "127.0.0.1");
let base: string;
before(async () => {
  if (!server.listening) await new Promise<void>(resolve => server.once("listening", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No test HTTP address.");
  base = `http://127.0.0.1:${address.port}`;
});
const post = (data: unknown, client: string, extra: Record<string, string> = {}) => fetch(`${base}/feedback`, {
  method: "POST", headers: { Origin: base, "Content-Type": "application/json", "x-fixture-client": client, ...extra },
  body: JSON.stringify(data),
});
const input = (comment = "") => ({ submissionId: randomUUID(), rating: "up" as const, comment });

after(async () => {
  await db.delete(feedbackTable).where(like(feedbackTable.submitterHash, `${run}%`));
  await db.delete(feedbackLimitsTable).where(or(
    like(feedbackLimitsTable.key, `network:${run}%`), like(feedbackLimitsTable.key, `submitter:${run}%`),
  ));
  await new Promise<void>((resolve, reject) => server.close(e => e ? reject(e) : resolve()));
  await pool.end();
});

test("only the configured, verified primary Clerk email can be creator", () => {
  const owner = { primaryEmailAddressId: "primary", emailAddresses: [
    { id: "primary", emailAddress: "creator@example.test", verification: { status: "verified" } },
  ] };
  assert.equal(isVerifiedFeedbackOwner(owner, " CREATOR@example.test "), true);
  assert.equal(isVerifiedFeedbackOwner(owner, undefined), false);
  assert.equal(isVerifiedFeedbackOwner(owner, ""), false);
  assert.equal(isVerifiedFeedbackOwner(owner, "someone-else@example.test"), false);
  assert.equal(isVerifiedFeedbackOwner({ ...owner, banned: true }, "creator@example.test"), false);
  assert.equal(isVerifiedFeedbackOwner({ ...owner, locked: true }, "creator@example.test"), false);
  assert.equal(isVerifiedFeedbackOwner({ ...owner, primaryEmailAddressId: "other" }, "creator@example.test"), false);
  assert.equal(isVerifiedFeedbackOwner({ ...owner, emailAddresses: [
    { ...owner.emailAddresses[0], verification: { status: "unverified" } },
  ] }, "creator@example.test"), false);
});

test("guest and signed-in feedback persist in PostgreSQL without exposing comments or identity in receipts", async () => {
  for (const [client, extra] of [["guest-save", {}], ["account-save", { "x-fixture-account": "ordinary-player" }]] as const) {
    const body = input(`  ${run} <script>private & plain text</script>  `);
    const response = await post(body, client, extra);
    assert.equal(response.status, 201);
    const receipt = await response.json();
    assert.deepEqual(Object.keys(receipt).sort(), ["saved", "submittedAt"]);
    assert.equal(receipt.saved, true);
    // Independent SQL read, not a process-memory receipt or React cache.
    const stored = await pool.query("SELECT rating, comment FROM loodie_feedback WHERE submission_id=$1", [body.submissionId]);
    assert.equal(stored.rows[0].comment, body.comment.trim());
    assert.equal(stored.rows[0].rating, "up");
    assert.match(response.headers.get("cache-control")!, /no-store/);
  }
});

test("concurrent retries, a lost cookie and a fresh service call cannot duplicate a submission", async () => {
  const body = input(`${run} retry`);
  const responses = await Promise.all(Array.from({ length: 8 }, () => post(body, "retry")));
  assert.ok(responses.every(r => r.status === 201));
  const receipts = await Promise.all(responses.map(r => r.json()));
  assert.ok(receipts.every(r => r.submittedAt === receipts[0].submittedAt));
  const lostCookie = await post(body, "replacement-cookie");
  assert.equal(lostCookie.status, 201);
  assert.equal((await lostCookie.json()).submittedAt, receipts[0].submittedAt);
  const rows = await db.select().from(feedbackTable).where(eq(feedbackTable.submissionId, body.submissionId));
  assert.equal(rows.length, 1);
  assert.equal((await post({ ...body, comment: "changed" }, "retry")).status, 409);
  const replay = await saveFeedback(`${run}:new-process`, `${run}:new-network`, body);
  assert.equal(replay.submittedAt, receipts[0].submittedAt);
});

test("validation and app-origin checks reject malformed, oversized and privilege-spoofed input", async () => {
  for (const bad of [{}, { ...input(), rating: "five stars" }, { ...input(), comment: "x".repeat(1001) },
    { ...input(), submissionId: "not-a-uuid" }, { ...input(), owner: true }, { ...input(), userId: "owner" }]) {
    assert.equal((await post(bad, "invalid")).status, 400);
  }
  assert.equal((await post(input(), "foreign", { Origin: "https://elsewhere.example" })).status, 403);
  assert.equal((await post(input(), "foreign", { "Sec-Fetch-Site": "cross-site" })).status, 403);
  assert.equal((await fetch(`${base}/feedback`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input()) })).status, 403);
});

test("durable limits bound each submitter and rotating-cookie abuse on one network", async () => {
  for (let i = 0; i < 3; i++) assert.equal((await post(input(), "rate-limited")).status, 201);
  const blocked = await post(input(), "rate-limited");
  assert.equal(blocked.status, 429);
  assert.ok(Number(blocked.headers.get("retry-after")) > 0);
  for (let i = 0; i < 20; i++) assert.equal((await post(input(), `network-user-${i}`, { "x-fixture-network": "one-network" })).status, 201);
  assert.equal((await post(input(), "new-cookie-21", { "x-fixture-network": "one-network" })).status, 429);
  const counters = await pool.query("SELECT count FROM loodie_feedback_limits WHERE key=$1", [`network:${run}:one-network`]);
  assert.equal(counters.rows[0].count, 20);
});

test("every inbox read denies signed-out, ordinary and unconfigured accounts; only creator gets allowlisted fields", async () => {
  for (const [account, status] of [[undefined, 401], ["ordinary-player", 403], ["not-configured", 403]] as const) {
    const headers = account ? { "x-fixture-account": account } : {};
    const denied = await fetch(`${base}/feedback/inbox?owner=true`, { headers });
    assert.equal(denied.status, status);
    assert.deepEqual(Object.keys(await denied.json()), ["error"]);
    const access = await (await fetch(`${base}/feedback/access`, { headers })).json();
    assert.equal(access.canRead, false);
  }
  const owner = await fetch(`${base}/feedback/inbox`, { headers: { "x-fixture-account": "verified-owner" } });
  assert.equal(owner.status, 200);
  const page = await owner.json();
  assert.ok(page.items.length > 0);
  for (const row of page.items) assert.deepEqual(Object.keys(row).sort(), ["comment", "id", "rating", "submittedAt"]);
  const invalidPage = await fetch(`${base}/feedback/inbox?before=bad`, { headers: { "x-fixture-account": "verified-owner" } });
  assert.equal(invalidPage.status, 400);
});

test("newest-first pagination includes all synthetic notes, including equal timestamps", async () => {
  const stamp = Date.now() + 120_000;
  const notes = Array.from({ length: 42 }, (_, i) => ({
    id: randomUUID(), submissionId: randomUUID(), submitterHash: `${run}:paging`,
    rating: "down" as const, comment: `${run} page ${i}`, submittedAt: new Date(stamp + Math.floor(i / 2)),
  }));
  await db.insert(feedbackTable).values(notes);
  const ordered = [...notes].sort((a, b) => b.submittedAt.getTime() - a.submittedAt.getTime() || (a.id > b.id ? -1 : 1));
  const first = await feedbackInbox();
  assert.deepEqual(first.items.map(i => i.id), ordered.slice(0, 30).map(i => i.id));
  assert.equal(first.nextCursor, ordered[29].id);
  const second = await feedbackInbox(first.nextCursor!);
  assert.deepEqual(second.items.slice(0, 12).map(i => i.id), ordered.slice(30).map(i => i.id));
  const found = [...first.items, ...second.items.slice(0, 12)].map(i => i.id);
  assert.equal(new Set(found).size, 42);
  assert.equal((await db.select().from(feedbackTable).where(inArray(feedbackTable.id, found))).length, 42);
});
