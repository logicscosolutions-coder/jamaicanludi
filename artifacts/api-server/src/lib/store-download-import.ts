import { db, storeDownloadDaysTable as downloads } from "@workspace/db";
import { eq, sql } from "drizzle-orm";
import { ImportStoreDownloadsBody, type StoreDownloadImport } from "@workspace/api-zod";
import { GameError } from "@workspace/ludi-engine";
import { reportRowsValid } from "./analytics-model";

export type ReportProvenance = { sourceReportId: string; reportDigest: string };

export async function importDownloads(input: StoreDownloadImport, provenance?: Map<string, ReportProvenance>) {
  // Scheduled jobs and HTTP imports share the same validation, lock and upsert.
  const checked = ImportStoreDownloadsBody.strict().safeParse(input);
  if (!checked.success || !input.confirmOfficialReport || !input.sourceLabel.trim() || !reportRowsValid(input.rows)) {
    throw new GameError("Invalid official store report.", 400);
  }
  let zone: string;
  try { zone = new Intl.DateTimeFormat("en", { timeZone: input.reportTimeZone }).resolvedOptions().timeZone; }
  catch { throw new GameError("Invalid report time zone.", 400); }
  if (provenance && input.rows.some(row => !provenance.has(row.date))) throw new GameError("Missing report provenance.", 400);
  const importedAt = new Date();
  await db.transaction(async tx => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${"ludi-store-downloads:" + input.platform}, 0))`);
    const zones = await tx.selectDistinct({ zone: downloads.reportTimeZone }).from(downloads).where(eq(downloads.platform, input.platform));
    if (zones.some(existing => new Intl.DateTimeFormat("en", { timeZone: existing.zone }).resolvedOptions().timeZone !== zone)) {
      throw new GameError("Keep the same report time zone for this store so daily totals remain comparable.", 400);
    }
    for (const row of [...input.rows].sort((a, b) => a.date.localeCompare(b.date))) {
      const report = provenance?.get(row.date);
      const values = {
        firstTimeDownloads: row.firstTimeDownloads, redownloads: row.redownloads,
        sourceLabel: input.sourceLabel.trim(), reportTimeZone: zone, importedAt,
        importMethod: report ? "apple_api" : "manual",
        sourceReportId: report?.sourceReportId ?? null, reportDigest: report?.reportDigest ?? null,
      };
      await tx.insert(downloads).values({ platform: input.platform, day: row.date, ...values })
        .onConflictDoUpdate({ target: [downloads.platform, downloads.day], set: values });
    }
  });
  return { importedDays: input.rows.length };
}
