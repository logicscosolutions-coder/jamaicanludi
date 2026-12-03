import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, randomUUID, verify } from "node:crypto";
import { gzipSync } from "node:zlib";
import { db, pool, storeDownloadDaysTable as downloads, storeImportStateTable as states } from "@workspace/db";
import { eq } from "drizzle-orm";
import {
  appleToken, appleReportDays, parseAppleSalesReport, fetchAppleSalesReport, StoreReportError,
  APPLE_REPORT_ZONE,
} from "../src/lib/apple-sales-report";
import { importDownloads } from "../src/lib/store-download-import";
import { runStoreImports } from "../src/lib/store-import-scheduler";

const schema = `store_import_test_${randomUUID().replaceAll("-", "")}`;
const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
const config = {
  issuerId: "fixture-issuer", keyId: "fixture-key",
  privateKey: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
  vendorNumber: "123456", appId: "987654",
};
const now = new Date("2001-01-08T18:00:00Z");
const day = "2001-01-07";
const text = (date = day, first = 12) => {
  const [y, m, d] = date.split("-");
  const prefix = `APPLE\t${config.appId}\t`;
  const suffix = `\t${m}/${d}/${y}\t${m}/${d}/${y}`;
  return "Provider\tApple Identifier\tProduct Type Identifier\tUnits\tBegin Date\tEnd Date\n"
    + `${prefix}1F\t${first}${suffix}\n${prefix}3F\t4${suffix}\n`
    + `${prefix}7F\t800${suffix}\n${prefix}IA1\t90${suffix}\n`
    + `APPLE\t111111\t1F\t1000${suffix}\n${prefix}1F\t-2${suffix}\n`;
};
const request = (status = 200, first = 12): typeof fetch => async (input, init) => {
  assert.equal(init?.method, "GET");
  assert.equal(new URL(String(input)).origin, "https://api.appstoreconnect.apple.com");
  assert.equal(init?.redirect, "error");
  const date = new URL(String(input)).searchParams.get("filter[reportDate]")!;
  return new Response(status === 200 ? gzipSync(text(date, first)) : null, { status });
};
const reset = async () => {
  await db.delete(states);
  await db.delete(downloads);
};
before(async () => {
  // Use an isolated schema: regression tests must not overwrite owner reports.
  const client = await pool.connect();
  await client.query(`CREATE SCHEMA "${schema}"`);
  await client.query(`CREATE TABLE "${schema}".loodie_store_download_days (LIKE public.loodie_store_download_days INCLUDING ALL)`);
  await client.query(`CREATE TABLE "${schema}".loodie_store_import_state (LIKE public.loodie_store_import_state INCLUDING ALL)`);
  await client.query(`SET search_path TO "${schema}"`);
  // PostgreSQL sets search_path before new connections become ready.
  pool.options.options = `-c search_path=${schema}`;
  client.release();
  Object.assign(process.env, {
    APPLE_ISSUER_ID: config.issuerId, APPLE_KEY_ID: config.keyId, APPLE_PRIVATE_KEY: config.privateKey,
    APPLE_VENDOR_NUMBER: config.vendorNumber, APPLE_APP_ID: config.appId, STORE_IMPORTS_ENABLED: "true",
  });
});
after(async () => {
  await pool.query(`DROP SCHEMA "${schema}" CASCADE`);
  await pool.end();
});
test("Apple JWT is short-lived ES256 with a verifiable signature", () => {
  const token = appleToken(config, now);
  const [header, payload, signature] = token.split(".");
  assert.deepEqual(JSON.parse(Buffer.from(header!, "base64url").toString()), { alg: "ES256", kid: config.keyId, typ: "JWT" });
  const claims = JSON.parse(Buffer.from(payload!, "base64url").toString());
  assert.equal(claims.exp - claims.iat, 600);
  assert.equal(claims.aud, "appstoreconnect-v1");
  assert.equal(verify("sha256", Buffer.from(`${header}.${payload}`), { key: publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(signature!, "base64url")), true);
  assert.throws(() => appleToken({ ...config, privateKey: "secret-marker-invalid-key" }), error => error instanceof StoreReportError && error.code === "private_key_format" && !error.message.includes("secret-marker"));
  for (const pem of [
    config.privateKey.replaceAll("\n", "\\n"),
    config.privateKey.replaceAll("\n", "\\r\\n"),
    config.privateKey.replaceAll("\n", " "),
    config.privateKey.replaceAll("\n", ""),
  ]) {
    const normalizedToken = appleToken({ ...config, privateKey: pem }, now);
    const [h, p, s] = normalizedToken.split(".");
    assert.equal(verify("sha256", Buffer.from(`${h}.${p}`), { key: publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(s!, "base64url")), true);
  }
  assert.throws(() => appleToken({ ...config, privateKey: `unexpected content\n${config.privateKey}` }), error => error instanceof StoreReportError && error.code === "private_key_format");
  assert.throws(() => appleToken({ ...config, privateKey: "-----BEGIN PRIVATE KEY-----\nAAAA\n-----END PRIVATE KEY-----" }), error => error instanceof StoreReportError && error.code === "private_key");
  const wrongCurveKey = generateKeyPairSync("ec", { namedCurve: "secp384r1" }).privateKey.export({ type: "pkcs8", format: "pem" }).toString();
  assert.throws(() => appleToken({ ...config, privateKey: wrongCurveKey }), error => error instanceof StoreReportError && error.code === "private_key_type");
});
test("Sales parsing separates downloads, excludes updates/IAPs/other apps/refunds", () => {
  assert.deepEqual(parseAppleSalesReport(text(), config.appId, day), { date: day, firstTimeDownloads: 12, redownloads: 4 });
  for (const invalid of [
    "", text().replace("\t12\t", "\t\t"), text().replace("\t12\t", "\t1.2\t"),
    text().replace("\t12\t", "\t100000001\t"), text().replaceAll("01/07/2001", "01/06/2001"),
    text().replaceAll(config.appId, "123123"),
    text().split("\n")[0]!,
    text().split("\n").filter(line => !line.includes("\t1F\t") && !line.includes("\t3F\t")).join("\n"),
  ]) assert.throws(() => parseAppleSalesReport(invalid, config.appId, day), StoreReportError);
  assert.equal(parseAppleSalesReport(text(day, 0), config.appId, day).firstTimeDownloads, 0);
  const trailingEmptyColumns = text().trimEnd().split("\n").map((line, i) => `${line}\t${i === 0 ? "Order Type" : ""}`).join("\r\n") + "\r\n";
  assert.equal(parseAppleSalesReport(trailingEmptyColumns, config.appId, day).firstTimeDownloads, 12);
});
test("Pacific report days remain stable across DST/year changes and recover missed runs", () => {
  assert.equal(appleReportDays(new Date("2026-01-01T01:00:00Z"), null)[0], "2025-12-30");
  assert.equal(appleReportDays(new Date("2026-03-09T06:30:00Z"), null)[0], "2026-03-07");
  assert.equal(appleReportDays(now, new Date("2000-01-01")).length, 90);
});
test("Read-only fetch rejects auth, unavailable, server errors and corrupt reports", async () => {
  for (const [field, code] of [["appId", "app_identifier"], ["vendorNumber", "vendor_identifier"]] as const) {
    await assert.rejects(fetchAppleSalesReport({ ...config, [field]: "not-a-numeric-identifier" }, day,
      async () => { throw new Error("Invalid configuration must not reach Apple"); }),
    error => error instanceof StoreReportError && error.code === code);
  }
  for (const [status, code] of [[400, "request"], [401, "authorization"], [403, "authorization"], [404, "unavailable"], [429, "network"], [503, "network"]] as const) {
    await assert.rejects(fetchAppleSalesReport(config, day, request(status)), error => error instanceof StoreReportError && error.code === code && error.httpStatus === status);
  }
  await assert.rejects(fetchAppleSalesReport(config, day, async () => new Response("not gzip")), StoreReportError);
  const parsed = await fetchAppleSalesReport(config, day, request());
  const decoded = await fetchAppleSalesReport(config, day, async () => new Response(text(), { headers: { "Content-Encoding": "gzip" } }));
  assert.deepEqual(decoded.row, parsed.row);
  assert.match(parsed.reportDigest, /^[0-9a-f]{64}$/);
  assert.match(parsed.sourceReportId, /sales:summary:1_0:123456:987654:2001-01-07/);
});
test("Repeated jobs replace platform/day totals, persist provenance, and honor durable due time", async () => {
  await reset();
  assert.equal((await runStoreImports({ now, request: request() })).importedDays, 7);
  assert.equal((await db.select().from(downloads)).length, 7);
  assert.equal((await runStoreImports({ now, request: async () => { throw new Error("Must not fetch"); } })).status, "not_due");
  await db.update(states).set({ nextAttemptAt: null });
  assert.equal((await runStoreImports({ now, request: request(200, 9) })).importedDays, 7);
  const rows = await db.select().from(downloads);
  assert.equal(rows.length, 7);
  assert.equal(rows.reduce((n, row) => n + row.firstTimeDownloads, 0), 63);
  assert(rows.every(row => row.importMethod === "apple_api" && row.reportDigest && row.sourceReportId && row.reportTimeZone === APPLE_REPORT_ZONE));
});
test("Failed, empty, partial-corrupt or unauthorized batches never replace real totals with zero", async () => {
  const baseline = await db.select().from(downloads).orderBy(downloads.day);
  for (const broken of [
    request(403), request(404), request(503),
    (async () => new Response(gzipSync(text().split("\n")[0]!))) as typeof fetch,
    (async (url, init) => String(url).includes(day) ? request(200, 0)(url, init) : new Response("bad gzip")) as typeof fetch,
  ]) {
    await db.update(states).set({ nextAttemptAt: null });
    await runStoreImports({ now, request: broken });
    assert.deepEqual(await db.select().from(downloads).orderBy(downloads.day), baseline);
  }
});
test("Missing days stay unknown while independently valid reports can be imported", async () => {
  await reset();
  const mixed: typeof fetch = (url, init) => String(url).includes(day) ? request()(url, init) : request(404)(url, init);
  assert.deepEqual(await runStoreImports({ now, request: mixed }), { status: "waiting", importedDays: 1 });
  assert.equal((await db.select().from(downloads)).length, 1);
});
test("Time-zone mismatches roll back; manual replacement clears automatic provenance", async () => {
  await reset();
  const input = {
    platform: "apple" as const, sourceLabel: "Official manual fixture", reportTimeZone: "UTC", confirmOfficialReport: true as const,
    rows: [{ date: day, firstTimeDownloads: 32, redownloads: 6 }],
  };
  await importDownloads(input);
  assert.equal((await runStoreImports({ now, request: request() })).status, "error");
  assert.equal((await db.select().from(downloads))[0]!.firstTimeDownloads, 32);
  await reset();
  await runStoreImports({ now, request: request() });
  await importDownloads({ ...input, reportTimeZone: APPLE_REPORT_ZONE });
  const [manual] = await db.select().from(downloads).where(eq(downloads.day, day));
  assert.equal(manual!.firstTimeDownloads, 32);
  assert.equal(manual!.sourceReportId, null);
  assert.equal(manual!.reportDigest, null);
  assert.equal(manual!.importMethod, "manual");
});
test("Concurrent workers are locked across database sessions, and disabled jobs do no work", async () => {
  await reset();
  const client = await pool.connect();
  await client.query("select pg_advisory_lock(hashtextextended('ludi-apple-report-scheduler', 0))");
  try { assert.equal((await runStoreImports({ now, request: request() })).status, "busy"); }
  finally {
    await client.query("select pg_advisory_unlock(hashtextextended('ludi-apple-report-scheduler', 0))");
    client.release();
  }
  process.env.STORE_IMPORTS_ENABLED = "false";
  assert.equal((await runStoreImports({ now, request: request() })).status, "not_connected");
  assert.equal((await db.select().from(downloads)).length, 0);
});
