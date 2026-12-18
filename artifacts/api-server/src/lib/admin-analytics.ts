import {
  db, analyticsPresenceTable as presence, analyticsPlayerDaysTable as activity,
  playerProfilesTable as profiles, gameRoundsTable as rounds,
  draftGameRoundsTable as draftRounds,
  storeDownloadDaysTable as downloads, analyticsMetadataTable as metadata,
  roomsTable, storeImportStateTable,
} from "@workspace/db";
import { and, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { clerkClient } from "@clerk/express";
import type { AdminAnalytics, AdminPlayer, AdminPlayerDirectory } from "@workspace/api-zod";
import { GameError } from "@workspace/ludi-engine";
import { jamaicaDay } from "./analytics-model";
import { appleConfiguration } from "./apple-sales-report";
export { importDownloads } from "./store-download-import";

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
  const [
    starts, finishes, [average], [cohort], [inactive],
    draftStarts, draftFinishes, [draftAverage], [draftCohort], [draftInactive],
  ] = await Promise.all([
    db.select({
      date: sql<string>`to_char(${rounds.startedAt} at time zone 'America/Jamaica', 'YYYY-MM-DD')`,
      count: sql<number>`count(*)::int`,
    }).from(rounds).where(gte(rounds.startedAt, midnight(start))).groupBy(sql`1`),
    db.select({
      date: sql<string>`to_char(${rounds.endedAt} at time zone 'America/Jamaica', 'YYYY-MM-DD')`,
      count: sql<number>`count(*)::int`,
    }).from(rounds).where(and(eq(rounds.finished, true), gte(rounds.endedAt, midnight(start)))).groupBy(sql`1`),
    db.select({
      value: sql<number | null>`avg(extract(epoch from (${rounds.endedAt} - ${rounds.startedAt})) / 60.0)::float8`,
      count: sql<number>`count(*)::int`,
    }).from(rounds).where(and(eq(rounds.finished, true), gte(rounds.endedAt, midnight(start)))),
    db.select({
      started: sql<number>`count(*)::int`,
      finished: sql<number>`count(*) filter (where ${rounds.finished})::int`,
    }).from(rounds).where(gte(rounds.startedAt, midnight(start))),
    db.select({ count: sql<number>`count(*)::int` }).from(rounds)
      .innerJoin(roomsTable, and(eq(roomsTable.code, rounds.roomCode), eq(roomsTable.recordRoundId, rounds.id)))
      .where(and(
        eq(rounds.finished, false), gte(rounds.startedAt, midnight(start)),
        lt(roomsTable.updatedAt, new Date(now.getTime() - 86400_000)),
      )),
    db.select({
      date: sql<string>`to_char(${draftRounds.startedAt} at time zone 'America/Jamaica', 'YYYY-MM-DD')`,
      count: sql<number>`count(*)::int`,
    }).from(draftRounds).where(gte(draftRounds.startedAt, midnight(start))).groupBy(sql`1`),
    db.select({
      date: sql<string>`to_char(${draftRounds.endedAt} at time zone 'America/Jamaica', 'YYYY-MM-DD')`,
      count: sql<number>`count(*)::int`,
    }).from(draftRounds).where(and(eq(draftRounds.finished, true), gte(draftRounds.endedAt, midnight(start)))).groupBy(sql`1`),
    db.select({
      value: sql<number | null>`avg(extract(epoch from (${draftRounds.endedAt} - ${draftRounds.startedAt})) / 60.0)::float8`,
      count: sql<number>`count(*)::int`,
    }).from(draftRounds).where(and(eq(draftRounds.finished, true), gte(draftRounds.endedAt, midnight(start)))),
    db.select({
      started: sql<number>`count(*)::int`,
      finished: sql<number>`count(*) filter (where ${draftRounds.finished})::int`,
    }).from(draftRounds).where(gte(draftRounds.startedAt, midnight(start))),
    db.select({ count: sql<number>`count(*)::int` }).from(draftRounds)
      .where(and(
        eq(draftRounds.finished, false), gte(draftRounds.startedAt, midnight(start)),
        lt(draftRounds.startedAt, new Date(now.getTime() - 86400_000)),
      )),
  ]);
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
  const [ageGroups, countries, genders, storeRows, [tracking], importStates, latestReports] = await Promise.all([
    grouped(profiles.ageBand), grouped(profiles.country), grouped(profiles.gender),
    db.select({
      platform: downloads.platform,
      first: sql<number>`coalesce(sum(${downloads.firstTimeDownloads}) filter (where ${downloads.day} >= ${start}), 0)::float8`,
      repeat: sql<number>`coalesce(sum(${downloads.redownloads}) filter (where ${downloads.day} >= ${start}), 0)::float8`,
      updated: sql<Date>`max(${downloads.importedAt})`,
      from: sql<string>`min(${downloads.day})::text`,
      to: sql<string>`max(${downloads.day})::text`,
      coveredDays: sql<number>`count(*) filter (where ${downloads.day} >= ${start})::int`,
    }).from(downloads).groupBy(downloads.platform),
    db.select().from(metadata).where(eq(metadata.key, "tracking_since")),
    db.select().from(storeImportStateTable),
    db.selectDistinctOn([downloads.platform]).from(downloads).orderBy(downloads.platform, sql`${downloads.importedAt} desc`, sql`${downloads.day} desc`),
  ]);
  let accountsTotal: number | null = null;
  try { accountsTotal = (await clerkClient.users.getUserList({ limit: 1 })).totalCount; }
  catch { /* Real unavailable state; never report provider failure as zero accounts. */ }
  const trend: AdminAnalytics["trend"] = [];
  for (let n = days - 1; n >= 0; n--) {
    const date = offsetDay(n, now);
    const ludiStarts = numeric(starts.find(r => r.date === date)?.count);
    const ludiFinishes = numeric(finishes.find(r => r.date === date)?.count);
    const draughtsStarts = numeric(draftStarts.find(r => r.date === date)?.count);
    const draughtsFinishes = numeric(draftFinishes.find(r => r.date === date)?.count);
    trend.push({
      date,
      gameStarts: ludiStarts + draughtsStarts,
      gameFinishes: ludiFinishes + draughtsFinishes,
      ludiStarts,
      ludiFinishes,
      draughtsStarts,
      draughtsFinishes,
      adultPlayers: numeric(adultTrend.find(r => r.date === date)?.count),
    });
  }
  const ludiStartedTotal = starts.reduce((sum, row) => sum + numeric(row.count), 0);
  const ludiFinishedTotal = finishes.reduce((sum, row) => sum + numeric(row.count), 0);
  const draughtsStartedTotal = draftStarts.reduce((sum, row) => sum + numeric(row.count), 0);
  const draughtsFinishedTotal = draftFinishes.reduce((sum, row) => sum + numeric(row.count), 0);

  const ludiAvgCount = numeric(average?.count);
  const draughtsAvgCount = numeric(draftAverage?.count);
  const combinedAvgCount = ludiAvgCount + draughtsAvgCount;
  const combinedAvgMinutes = combinedAvgCount > 0
    ? Math.round((((average?.value ?? 0) * ludiAvgCount + (draftAverage?.value ?? 0) * draughtsAvgCount) / combinedAvgCount) * 10) / 10
    : null;

  const combinedCohortStarted = numeric(cohort?.started) + numeric(draftCohort?.started);
  const combinedCohortFinished = numeric(cohort?.finished) + numeric(draftCohort?.finished);

  const byGame = {
    ludi: {
      gamesStarted: ludiStartedTotal,
      gamesFinished: ludiFinishedTotal,
      completionRate: numeric(cohort?.started) ? Math.round(1000 * numeric(cohort?.finished) / numeric(cohort?.started)) / 10 : null,
      inactiveGames: numeric(inactive?.count),
      averageGameMinutes: average?.value == null ? null : Math.round(numeric(average.value) * 10) / 10,
    },
    draughts: {
      gamesStarted: draughtsStartedTotal,
      gamesFinished: draughtsFinishedTotal,
      completionRate: numeric(draftCohort?.started) ? Math.round(1000 * numeric(draftCohort?.finished) / numeric(draftCohort?.started)) / 10 : null,
      inactiveGames: numeric(draftInactive?.count),
      averageGameMinutes: draftAverage?.value == null ? null : Math.round(numeric(draftAverage.value) * 10) / 10,
    },
  };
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
    gamesStarted: ludiStartedTotal + draughtsStartedTotal,
    gamesFinished: ludiFinishedTotal + draughtsFinishedTotal,
    completionRate: combinedCohortStarted ? Math.round(1000 * combinedCohortFinished / combinedCohortStarted) / 10 : null,
    inactiveGames: numeric(inactive?.count) + numeric(draftInactive?.count),
    averageGameMinutes: combinedAvgMinutes,
    byGame,
    trend, ageGroups: privacyGroups(ageGroups), countries: privacyGroups(countries), genders: privacyGroups(genders),
    downloads: (["apple", "google"] as const).map(platform => {
      const row = storeRows.find(r => r.platform === platform);
      const state = importStates.find(r => r.platform === platform);
      const report = latestReports.find(r => r.platform === platform);
      const apple = appleConfiguration();
      const connectionStatus = platform === "google" ? "manual_only" as const
        : !apple.configured ? "not_connected" as const : !apple.enabled ? "disabled" as const
        : (state?.status as "scheduled" | "waiting" | "error" | undefined) ?? "waiting";
      const connectionMessage = platform === "google"
        ? "Manual reports only. Google's automatic install reports do not separate comparable first-time downloads and redownloads."
        : !apple.configured ? "Not connected: Apple report credentials and app/vendor identifiers are required. Manual imports remain available."
        : !apple.enabled ? "Automatic Apple imports are disabled. Manual imports remain available."
        : state?.message ?? "Configured; waiting for the first scheduled report check.";
      return {
        platform, status: row ? "imported" : "not_connected",
        connectionStatus, connectionMessage,
        lastAttemptAt: state?.lastAttemptAt?.toISOString() ?? null,
        nextAttemptAt: platform === "apple" && apple.enabled && apple.configured ? state?.nextAttemptAt?.toISOString() ?? null : null,
        reportTimeZone: report?.reportTimeZone ?? null, sourceLabel: report?.sourceLabel ?? null,
        sourceReportId: report?.sourceReportId ?? null, importMethod: report?.importMethod ?? null,
        coveredDays: numeric(row?.coveredDays),
        firstTimeDownloads: row?.coveredDays ? numeric(row.first) : null, redownloads: row?.coveredDays ? numeric(row.repeat) : null,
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
