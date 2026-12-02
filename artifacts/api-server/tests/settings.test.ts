import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import type { AddressInfo } from "node:net";
import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { db, pool, accountSettingsTable, deletedAccountsTable } from "@workspace/db";
import { GameError } from "@workspace/ludi-engine";
import router from "../src/routes";
import { accountHash } from "../src/lib/account-guard";
import { deleteAccountData } from "../src/lib/account-deletion";
import { updateSettings } from "../src/lib/account-settings";
import { GetMySettingsResponse } from "@workspace/api-zod";
import { issueMobileCredential } from "../src/lib/mobile-guest";

// Only identity resolution is stubbed by the test build; routes and storage are real.
const app = express();
app.use(express.json());
app.use("/api", router);
app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  res.status(err instanceof GameError ? err.status : 500).json({ error: err instanceof Error ? err.message : "Request failed" });
});
const server = app.listen(0, "127.0.0.1");
let base: string;
before(async () => {
  if (!server.listening) await new Promise<void>(resolve => server.once("listening", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
const owners = Array.from({ length: 3 }, () => `settings-test-${randomUUID()}`);
const api = (owner?: string, body?: unknown, headers: Record<string, string> = {}) =>
  fetch(`${base}/api/me/settings`, {
    method: body === undefined ? "GET" : "PATCH",
    headers: { Origin: base, ...(owner ? { "x-fixture-account": owner } : {}),
      ...(body === undefined ? {} : { "Content-Type": "application/json" }), ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
after(async () => {
  await new Promise<void>((resolve, reject) => server.close(err => err ? reject(err) : resolve()));
  await db.delete(accountSettingsTable).where(inArray(accountSettingsTable.userId, owners));
  await db.delete(deletedAccountsTable).where(inArray(deletedAccountsTable.accountHash, owners.map(accountHash)));
  await pool.end();
});

test("settings require sign-in, default on, persist privately and are isolated by account", async () => {
  assert.equal((await api()).status, 401);
  assert.equal((await api(undefined, { milestoneMessagesEnabled: false })).status, 401);
  const initial = await api(owners[0]);
  assert.equal(initial.status, 200);
  assert.match(initial.headers.get("cache-control")!, /private, no-store/);
  assert.match(initial.headers.get("vary")!, /Authorization/);
  assert.match(initial.headers.get("vary")!, /Cookie/);
  assert.deepEqual(GetMySettingsResponse.parse(await initial.json()), { milestoneMessagesEnabled: true });
  assert.equal((await db.select().from(accountSettingsTable).where(eq(accountSettingsTable.userId, owners[0]))).length, 0);
  assert.deepEqual(await (await api(owners[0], { milestoneMessagesEnabled: false })).json(), { milestoneMessagesEnabled: false });
  assert.deepEqual(await (await api(owners[0])).json(), { milestoneMessagesEnabled: false }, "a new request/device reads the saved setting");
  assert.deepEqual(await (await api(owners[1])).json(), { milestoneMessagesEnabled: true });
});

test("settings reject cross-site writes, missing choices, non-booleans and account spoofing", async () => {
  for (const body of [{}, { milestoneMessagesEnabled: "false" }, { milestoneMessagesEnabled: null },
    { milestoneMessagesEnabled: 0 }, { milestoneMessagesEnabled: true, userId: owners[1] }]) {
    assert.equal((await api(owners[0], body)).status, 400);
  }
  assert.equal((await api(owners[0], { milestoneMessagesEnabled: true }, { Origin: "https://elsewhere.invalid" })).status, 403);
  assert.equal((await api(owners[0], { milestoneMessagesEnabled: true }, { "sec-fetch-site": "cross-site" })).status, 403);
  assert.deepEqual(await (await api(owners[0])).json(), { milestoneMessagesEnabled: false });
  assert.deepEqual(await (await api(owners[0], { milestoneMessagesEnabled: true })).json(), { milestoneMessagesEnabled: true });
});

test("deletion removes preferences and concurrent/stale writes cannot recreate them", async () => {
  const owner = owners[2];
  await updateSettings(owner, false);
  await Promise.allSettled([deleteAccountData(owner), updateSettings(owner, true)]);
  assert.equal((await db.select().from(accountSettingsTable).where(eq(accountSettingsTable.userId, owner))).length, 0);
  assert.equal((await api(owner)).status, 410);
  assert.equal((await api(owner, { milestoneMessagesEnabled: false })).status, 410);
  await assert.rejects(updateSettings(owner, false), (e: unknown) => e instanceof GameError && e.status === 410);
});

test("native app requests save the same preference without a browser origin", async () => {
  const response = await api(owners[1], { milestoneMessagesEnabled: false },
    { Origin: "", "X-Ludi-Guest": issueMobileCredential() });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { milestoneMessagesEnabled: false });
  assert.deepEqual(await (await api(owners[1])).json(), { milestoneMessagesEnabled: false });
});
