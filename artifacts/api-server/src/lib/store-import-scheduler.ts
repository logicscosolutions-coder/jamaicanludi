import { db, pool, storeImportStateTable as states } from "@workspace/db";
import { eq } from "drizzle-orm";
import { GameError } from "@workspace/ludi-engine";
import {
  APPLE_REPORT_ZONE, appleConfiguration, appleReportDays, fetchAppleSalesReport, StoreReportError,
} from "./apple-sales-report";
import { importDownloads, type ReportProvenance } from "./store-download-import";
import { logger } from "./logger";

const HOUR = 3600_000;
const messages = {
  private_key_format: "The saved APPLE_PRIVATE_KEY is not a complete PEM block with BEGIN PRIVATE KEY and END PRIVATE KEY lines. Paste the entire .p8 file contents into that secret, not a filename, attachment, or key ID. Saved totals were preserved.",
  private_key_type: "The saved private key is readable but is not the P-256 signing key required by App Store Connect. Use the matching App Store Connect API .p8 key. Saved totals were preserved.",
  private_key: "Apple report setup needs the full .p8 private key in PEM format, including BEGIN PRIVATE KEY and END PRIVATE KEY lines. A filename, key ID or public key cannot sign report requests. Update APPLE_PRIVATE_KEY securely. Saved totals were preserved.",
  app_identifier: "Apple report setup needs the numeric Apple ID from App Store Connect App Information, not a bundle identifier or URL. Update APPLE_APP_ID securely. Saved totals were preserved.",
  vendor_identifier: "Apple report setup needs the numeric vendor number from App Store Connect Payments and Financial Reports. Update APPLE_VENDOR_NUMBER securely. Saved totals were preserved.",
  authorization: "Apple refused report access. Check the reporting key, its Sales and Reports permission, and vendor/app identifiers. Saved totals were preserved.",
  unavailable: "Some Apple reports are not available yet, or do not include this app. Missing days remain unknown; saved totals were preserved.",
  invalid: "Apple returned an unexpected report format or invalid counts. Saved totals were preserved.",
  network: "Apple reports could not be fetched. Saved totals were preserved; another attempt is scheduled.",
  request: "Apple rejected the report request. Verify that the vendor number belongs to the reporting account and that the key has Sales and Reports access. Saved totals were preserved.",
  timezone: "Apple uses America/Los_Angeles report days, but existing imports use a different time zone. Automatic replacement was refused. Manual imports remain available.",
} as const;

// Runs on every API instance; a dedicated database session owns a cross-instance lock.
// No public cron endpoint, store writes, or credential values in logs/responses.
export async function runStoreImports(options: { now?: Date; request?: typeof fetch } = {}) {
  const apple = appleConfiguration();
  if (!apple.enabled || !apple.configured) return { status: "not_connected", importedDays: 0 };
  const now = options.now ?? new Date();
  const client = await pool.connect();
  let locked = false;
  try {
    const lock = await client.query("select pg_try_advisory_lock(hashtextextended('ludi-apple-report-scheduler', 0)) as locked");
    locked = lock.rows[0]?.locked === true;
    if (!locked) return { status: "busy", importedDays: 0 };
    const [previous] = await db.select().from(states).where(eq(states.platform, "apple"));
    if (previous?.nextAttemptAt && previous.nextAttemptAt > now) return { status: "not_due", importedDays: 0 };
    // Persist a crash retry time before network IO; locks release on lost sessions.
    await db.insert(states).values({
      platform: "apple", status: "waiting", message: "Checking official Apple reports.",
      lastAttemptAt: now, nextAttemptAt: new Date(now.getTime() + HOUR),
    }).onConflictDoUpdate({ target: states.platform, set: {
      status: "waiting", message: "Checking official Apple reports.",
      lastAttemptAt: now, nextAttemptAt: new Date(now.getTime() + HOUR),
    } });
    let importedDays = 0, missing = false;
    try {
      const rows = [];
      const provenance = new Map<string, ReportProvenance>();
      for (const day of appleReportDays(now, previous?.lastSuccessAt ?? null)) {
        try {
          const report = await fetchAppleSalesReport(apple.config, day, options.request);
          rows.push(report.row);
          provenance.set(day, report);
        } catch (error) {
          if (error instanceof StoreReportError && error.code === "unavailable") { missing = true; continue; }
          throw error;
        }
      }
      // Stage and validate the whole fetched batch before touching any daily totals.
      if (rows.length) {
        ({ importedDays } = await importDownloads({
          platform: "apple", sourceLabel: "Apple Sales and Trends · DAILY SALES SUMMARY 1_0",
          reportTimeZone: APPLE_REPORT_ZONE, confirmOfficialReport: true, rows,
        }, provenance));
      }
      const status = missing ? "waiting" : "scheduled";
      await db.update(states).set({
        status, message: missing ? messages.unavailable : "Official Apple reports imported. Rechecking recent days every six hours for delayed reports and corrections.",
        nextAttemptAt: new Date(now.getTime() + (missing ? HOUR : 6 * HOUR)),
        // Incomplete sweeps do not advance recovery past a missing day.
        ...(!missing ? { lastSuccessAt: now } : {}),
      }).where(eq(states.platform, "apple"));
      logger.info({ importedDays, status }, "Apple download report check finished");
      return { status, importedDays };
    } catch (error) {
      const code = error instanceof StoreReportError ? error.code
        : error instanceof GameError && error.status === 400 ? "timezone" : "network";
      await db.update(states).set({
        status: "error", message: messages[code], nextAttemptAt: new Date(now.getTime() + HOUR),
      }).where(eq(states.platform, "apple"));
      logger.warn({ code, httpStatus: error instanceof StoreReportError ? error.httpStatus : undefined }, "Apple report check failed; saved download totals retained");
      return { status: "error", importedDays: 0 };
    }
  } finally {
    // Destroy a connection if unlocking fails: never return a locked session to the pool.
    try {
      if (locked) await client.query("select pg_advisory_unlock(hashtextextended('ludi-apple-report-scheduler', 0))");
      client.release();
    } catch { client.release(true); }
  }
}

export function startStoreImportScheduler() {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try { await runStoreImports(); }
    catch { logger.warn("Store report scheduler could not run; it will retry. Saved totals were retained."); }
    finally { running = false; }
  };
  const timer = setInterval(() => void tick(), 15 * 60_000);
  timer.unref();
  void tick();
  return () => clearInterval(timer);
}
