import {
  db, analyticsPresenceTable as presence, analyticsPlayerDaysTable as activity,
  playerProfilesTable as profiles, gameRoundsTable as rounds,
  storeDownloadDaysTable as downloads, analyticsMetadataTable as metadata,
  roomsTable,
} from "@workspace/db";
import { and, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { clerkClient } from "@clerk/express";
import type { AdminAnalytics, AdminPlayer, AdminPlayerDirectory, StoreDownloadImport } from "@workspace/api-zod";
import { GameError } from "@workspace/ludi-engine";
import { jamaicaDay } from "./analytics-model";

const midnight = (day: string) => new Date(`${day}T05:00:00Z`);
const offsetDay = (days: number, now: Date) => jamaicaDay(new Date(now.getTime() - days * 86400_000));
const numeric = (value: unknown) => Number(value ?? 0);

export async function adminSummary(days: number): Promise<AdminAnalytics> {
  const now = new Date(), today = jamaicaDay(now), start = offsetDay(days - 1, now);
  await db.delete(presence).where(lt(presence.seenAt, new Date(now.getTime() - 120_000)));
  const [live] = await db.select({
    online: sql<number>`count(*)::int`,
    playing: sql<number>`count(*) filter (where ${presence.status} = 'playing')::int`,
    tables: sql<number>`count(distinct ${presence.roomCode}) filter (where ${presence.status} = 'playing')::int`,
  }).from(presence).where(gte(presence.seenAt, new Date(now.getTime() - 120_000)));
  const [adults] = await db.select({
    daily: sql<number>`count(distinct ${activity.userId}) filter (where ${activity.day} >= ${today})::int`,
    weekly: sql<number>`count(distinct ${activity.userId}) filter (where ${activity.day} >= ${offsetDay(6, now)})::int`,
    monthly: sql<number>`count(distinct ${activity.userId})::int`,
  }).from(activity).innerJoin(profiles, and(eq(activity.userId, profiles.userId), eq(profiles.usageConsent, true)))
    .where(gte(activity.day, offsetDay(29, now)));
  const starts = await db.select({
    date: sql<string>`to_char(${rounds.startedAt} at time zone 'America/Jamaica', 'YYYY-MM-DD')`,
    count: sql<number>`count(*)::int`,
  }).from(rounds).where(gte(rounds.startedAt, midnight(start))).groupBy(sql`1`);
  const finishes = await db.select({
    date: sql<string>`to_char(${rounds.endedAt} at time zone 'America/Jamaica', 'YYYY-MM-DD')`,
    count: sql<number>`count(*)::int`,
  }).from(rounds).where(and(eq(rounds.finished, true), gte(rounds.endedAt, midnight(start)))).groupBy(sql`1`);
  const [average] = await db.select({
    value: sql<number | null>`avg(extract(epoch from (${rounds.endedAt} - ${rounds.startedAt})) / 60.0)::float8`,
  }).from(rounds).where(and(eq(rounds.finished, true), gte(rounds.endedAt, midnight(start))));
  const [cohort] = await db.select({
    started: sql<number>`count(*)::int`,
    finished: sql<number>`count(*) filter (where ${rounds.finished})::int`,
  }).from(rounds).where(gte(rounds.startedAt, midnight(start)));
  const [inactive] = await db.select({ count: sql<number>`count(*)::int` }).from(rounds)
    .innerJoin(roomsTable, and(eq(roomsTable.code, rounds.roomCode), eq(roomsTable.recordRoundId, rounds.id)))
    .where(and(
      eq(rounds.finished, false), gte(rounds.startedAt, midnight(start)),
      lt(roomsTable.updatedAt, new Date(now.getTime() - 86400_000)),
    ));
  const returning = await db.select({ id: activity.userId }).from(activity)
    .innerJoin(profiles, and(eq(profiles.userId, activity.userId), eq(profiles.usageConsent, true)))
    .where(gte(activity.day, start)).groupBy(activity.userId).having(sql`count(*) >= 2`);
  const adultTrend = await db.select({
    date: activity.day, count: sql<number>`count(distinct ${activity.userId})::int`,
  }).from(activity).innerJoin(profiles, and(eq(activity.userId, profiles.userId), eq(profiles.usageConsent, true)))
    .where(gte(activity.day, start)).groupBy(activity.day);
  // Aggregation happens in Postgres; never download the whole profile directory.
  const grouped = async (field: typeof profiles.ageBand | typeof profiles.country | typeof profiles.gender) =>
    db.select({ label: field, count: sql<number>`count(*)::int` }).from(profiles).groupBy(field);
  const [ageGroups, countries, genders, storeRows, [tracking]] = await Promise.all([
    grouped(profiles.ageBand), grouped(profiles.country), grouped(profiles.gender),
    db.select({
      platform: downloads.platform,
      first: sql<number>`coalesce(sum(${downloads.firstTimeDownloads}) filter (where ${downloads.day} >= ${start}), 0)::float8`,
      repeat: sql<number>`coalesce(sum(${downloads.redownloads}) filter (where ${downloads.day} >= ${start}), 0)::float8`,
      updated: sql<Date>`max(${downloads.importedAt})`,
      from: sql<string>`min(${downloads.day})::text`,
      to: sql<string>`max(${downloads.day})::text`,
    }).from(downloads).groupBy(downloads.platform),
    db.select().from(metadata).where(eq(metadata.key, "tracking_since")),
  ]);
  let accountsTotal: number | null = null;
  try { accountsTotal = (await clerkClient.users.getUserList({ limit: 1 })).totalCount; }
  catch { /* Real unavailable state; never report provider failure as zero accounts. */ }
  const trend: AdminAnalytics["trend"] = [];
  for (let n = days - 1; n >= 0; n--) {
    const date = offsetDay(n, now);
    trend.push({
      date, gameStarts: numeric(starts.find(r => r.date === date)?.count),
      gameFinishes: numeric(finishes.find(r => r.date === date)?.count),
      adultPlayers: numeric(adultTrend.find(r => r.date === date)?.count),
    });
  }
  const privacyGroups = (rows: { label: string | null; count: number }[]) => {
    // Preserve counts while suppressing individual small demographic categories.
    const kept = rows.filter(r => numeric(r.count) >= 5).map(r => ({ label: r.label ?? "Not provided", count: numeric(r.count) }));
    const suppressed = rows.filter(r => numeric(r.count) < 5).reduce((sum, r) => sum + numeric(r.count), 0);
    if (suppressed) kept.push({ label: "Small groups (combined)", count: suppressed });
    return kept.sort((a, b) => b.count - a.count);
  };
  return {
    generatedAt: now.toISOString(), trackingSince: tracking?.enabledAt.toISOString() ?? now.toISOString(), days,
    onlineHumans: numeric(live?.online), playingHumans: numeric(live?.playing), activeTables: numeric(live?.tables),
    accountsTotal, dailyAdults: numeric(adults?.daily), weeklyAdults: numeric(adults?.weekly), monthlyAdults: numeric(adults?.monthly),
    returningAdults: returning.length,
    gamesStarted: starts.reduce((sum, row) => sum + numeric(row.count), 0),
    gamesFinished: finishes.reduce((sum, row) => sum + numeric(row.count), 0),
    completionRate: numeric(cohort?.started) ? Math.round(1000 * numeric(cohort?.finished) / numeric(cohort?.started)) / 10 : null,
    inactiveGames: numeric(inactive?.count),
    averageGameMinutes: average?.value == null ? null : Math.round(numeric(average.value) * 10) / 10,
    trend, ageGroups: privacyGroups(ageGroups), countries: privacyGroups(countries), genders: privacyGroups(genders),
    downloads: (["apple", "google"] as const).map(platform => {
      const row = storeRows.find(r => r.platform === platform);
      return {
        platform, status: row ? "imported" : "not_connected",
        firstTimeDownloads: row ? numeric(row.first) : null, redownloads: row ? numeric(row.repeat) : null,
        lastImportedAt: row?.updated ? new Date(row.updated).toISOString() : null,
        coveredFrom: row?.from ?? null, coveredTo: row?.to ?? null,
      };
    }),
  };
}

type DirectoryUser = { id: string; username: string | null; firstName: string | null; lastName: string | null; createdAt: number };
async function directoryEntries(users: DirectoryUser[]): Promise<AdminPlayer[]> {
  if (!users.length) return [];
  const ids = users.map(user => user.id);
  const [answers, usage] = await Promise.all([
    db.select().from(profiles).where(inArray(profiles.userId, ids)),
    db.select({
      id: activity.userId, moves: sql<number>`sum(${activity.moves})::int`,
      days: sql<number>`count(*)::int`, last: sql<Date>`max(${activity.lastPlayedAt})`,
    }).from(activity).innerJoin(profiles, and(eq(profiles.userId, activity.userId), eq(profiles.usageConsent, true)))
      .where(inArray(activity.userId, ids)).groupBy(activity.userId),
  ]);
  return users.map(user => {
    const profile = answers.find(p => p.userId === user.id);
    const day = profile?.usageConsent ? usage.find(d => d.id === user.id) : undefined;
    return {
      id: user.id, displayName: user.username || [user.firstName, user.lastName].filter(Boolean).join(" ") || "Registered player",
      registeredAt: new Date(user.createdAt).toISOString(), lastPlayedAt: day?.last ? new Date(day.last).toISOString() : null,
      trackedMoves: numeric(day?.moves), trackedDays: numeric(day?.days), usageConsent: profile?.usageConsent ?? false,
      ageBand: profile?.ageBand ?? null, country: profile?.country ?? null, gender: profile?.gender ?? null,
    };
  });
}
export async function adminPlayers(offset: number): Promise<AdminPlayerDirectory> {
  const frequent = await db.select({
    id: activity.userId, days: sql<number>`count(*)::int`, moves: sql<number>`sum(${activity.moves})::int`,
  }).from(activity).innerJoin(profiles, and(eq(profiles.userId, activity.userId), eq(profiles.usageConsent, true)))
    .groupBy(activity.userId).orderBy(sql`count(*) desc`, sql`sum(${activity.moves}) desc`, activity.userId).limit(10);
  try {
    const [page, frequentUsers] = await Promise.all([
      clerkClient.users.getUserList({ offset, limit: 20, orderBy: "-created_at" }),
      frequent.length ? clerkClient.users.getUserList({ userId: frequent.map(r => r.id), limit: 10 }) : Promise.resolve({ data: [] }),
    ]);
    const [players, ranked] = await Promise.all([directoryEntries(page.data), directoryEntries(frequentUsers.data)]);
    return {
      players, total: page.totalCount, offset, limit: 20,
      frequentPlayers: frequent.map(row => ranked.find(user => user.id === row.id)).filter((row): row is AdminPlayer => !!row),
    };
  } catch {
    throw new GameError("The account directory is temporarily unavailable. No account totals were estimated.", 503);
  }
}
export async function importDownloads(input: StoreDownloadImport) {
  const importedAt = new Date();
  await db.transaction(async tx => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${"ludi-store-downloads:" + input.platform}, 0))`);
    const [existing] = await tx.select({ zone: downloads.reportTimeZone }).from(downloads).where(eq(downloads.platform, input.platform)).limit(1);
    if (existing && existing.zone !== input.reportTimeZone) throw new GameError("Keep the same report time zone for this store so daily totals remain comparable.", 400);
    // Deterministic ordering avoids concurrent multi-day imports deadlocking.
    for (const row of [...input.rows].sort((a, b) => a.date.localeCompare(b.date))) {
      const values = {
        firstTimeDownloads: row.firstTimeDownloads, redownloads: row.redownloads,
        sourceLabel: input.sourceLabel.trim(), reportTimeZone: input.reportTimeZone, importedAt,
      };
      await tx.insert(downloads).values({ platform: input.platform, day: row.date, ...values })
        .onConflictDoUpdate({ target: [downloads.platform, downloads.day], set: values });
    }
  });
  return { importedDays: input.rows.length };
}
