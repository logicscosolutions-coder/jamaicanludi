import { db, leaderboardEnrollmentsTable as enrollments, roundResultsTable as results } from "@workspace/db";
import { and, eq, sql } from "drizzle-orm";
import { GameError } from "@workspace/ludi-engine";
import type { LeaderboardEnrollment, LeaderboardEnrollmentInput, LeaderboardEntry, LeaderboardPage } from "@workspace/api-zod";
import { GetLeaderboardResponse } from "@workspace/api-zod";
import type { RecordTx } from "./records";
import { roomWriteGuard } from "./account-guard";
import { publicName } from "./public-name";
import { LEADERBOARD_CONSENT_VERSION, LEADERBOARD_PAGE_SIZE, nextLeaderboardOffset } from "./leaderboard-model";

// The existing frozen-at-start result ledger is the only score authority.
// Zero-win adults may enroll. Guest/CPU rows have no user attribution;
// practice never reaches this ledger, and forfeits/departures are not 'home'.
const ranked = () => sql`with scores as (
  select e.user_id, e.alias, count(r.round_id)::int as wins
  from ${enrollments} e left join ${results} r
    on r.user_id = e.user_id and r.finish_kind = 'home' and r.place = 1
  where e.adult_confirmed = true
  group by e.user_id, e.alias
), ranked as (
  select user_id, alias, wins, rank() over (order by wins desc)::int as rank from scores
)`;

const publicEntry = (row: Record<string, unknown>): LeaderboardEntry =>
  GetLeaderboardResponse.shape.entries.element.parse({ alias: row.alias, rank: row.rank, wins: row.wins });

export async function leaderboardPage(offset: number): Promise<LeaderboardPage> {
  return db.transaction(async tx => {
    const totalResult = await tx.execute(sql`select count(*)::int as total from ${enrollments} where adult_confirmed = true`);
    const total = Number(totalResult.rows[0]?.total ?? 0);
    const rows = await tx.execute(ranked().append(sql`
      select alias, rank, wins from ranked order by wins desc, alias asc
      limit ${LEADERBOARD_PAGE_SIZE} offset ${offset}`));
    return {
      entries: rows.rows.map(publicEntry), total, offset,
      nextOffset: nextLeaderboardOffset(offset, total),
    };
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
}

async function readEnrollment(tx: RecordTx, account: string): Promise<LeaderboardEnrollment> {
  const [enrolled] = await tx.select().from(enrollments).where(eq(enrollments.userId, account));
  const [score] = await tx.select({ wins: sql<number>`count(*)::int` }).from(results)
    .where(and(eq(results.userId, account), eq(results.finishKind, "home"), eq(results.place, 1)));
  const position = enrolled
    ? await tx.execute(ranked().append(sql`select alias, rank, wins from ranked where user_id = ${account}`))
    : null;
  return {
    enrolled: !!enrolled, alias: enrolled?.alias ?? null,
    aliasChoices: [], eligibleWins: score?.wins ?? 0,
    position: position?.rows[0] ? publicEntry(position.rows[0]) : null,
  };
}

export async function myLeaderboard(account: string) {
  return db.transaction(tx => readEnrollment(tx, account), { isolationLevel: "repeatable read", accessMode: "read only" });
}

export async function enrollLeaderboard(account: string, input: LeaderboardEnrollmentInput) {
  if (input.adultConfirmed !== true || input.publicSharingConsent !== true || !input.alias) {
    throw new GameError("Enter a name and explicitly confirm adulthood and public sharing.", 400);
  }
  const alias = publicName(input.alias);
  try {
    return await db.transaction(async tx => {
      await roomWriteGuard(tx, account);
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${account}, 74321869))`);
      // One owner per name, ignoring capitals.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(lower(${alias}), 74321871))`);
      const taken = await tx.execute(sql`select 1 from ${enrollments} where lower(alias) = lower(${alias}) and user_id <> ${account} limit 1`);
      if (taken.rows.length) throw new GameError("Someone already uses that name. Choose another.", 409);
      const values = {
        userId: account, alias, adultConfirmed: true,
        consentVersion: LEADERBOARD_CONSENT_VERSION, consentAt: new Date(),
      };
      await tx.insert(enrollments).values(values).onConflictDoUpdate({
        target: enrollments.userId,
        set: { alias: values.alias, adultConfirmed: true, consentVersion: values.consentVersion, consentAt: values.consentAt },
      });
      return readEnrollment(tx, account);
    });
  } catch (error) {
    const pgError = error as { code?: string; cause?: { code?: string } };
    if ((pgError.code ?? pgError.cause?.code) === "23505") {
      throw new GameError("Someone already uses that name. Choose another.", 409);
    }
    throw error;
  }
}

export async function withdrawLeaderboard(account: string) {
  await db.transaction(async tx => {
    await roomWriteGuard(tx, account);
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${account}, 74321869))`);
    await tx.delete(enrollments).where(eq(enrollments.userId, account));
  });
}
