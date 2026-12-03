import { db, playerProfilesTable as profiles, analyticsPlayerDaysTable as days } from "@workspace/db";
import { eq } from "drizzle-orm";
import { roomWriteGuard } from "./account-guard";
import type { PlayerProfile, PlayerProfileInput } from "@workspace/api-zod";

export const emptyProfile: PlayerProfile = {
  ageBand: null, country: null, gender: null, profileConsent: false, usageConsent: false, updatedAt: null,
};
export async function readProfile(account: string): Promise<PlayerProfile> {
  const [row] = await db.select().from(profiles).where(eq(profiles.userId, account));
  return row ? {
    ageBand: row.ageBand, country: row.country, gender: row.gender,
    profileConsent: true, usageConsent: row.usageConsent, updatedAt: row.updatedAt.toISOString(),
  } : { ...emptyProfile };
}
export async function saveProfile(account: string, input: PlayerProfileInput): Promise<PlayerProfile> {
  return db.transaction(async tx => {
    await roomWriteGuard(tx, account);
    const now = new Date();
    await tx.insert(profiles).values({
      userId: account, ageBand: input.ageBand, country: input.country, gender: input.gender,
      usageConsent: input.usageConsent, consentAt: now, updatedAt: now,
    }).onConflictDoUpdate({
      target: profiles.userId,
      set: { ageBand: input.ageBand, country: input.country, gender: input.gender,
        usageConsent: input.usageConsent, consentAt: now, updatedAt: now },
    });
    if (!input.usageConsent) await tx.delete(days).where(eq(days.userId, account));
    return { ...input, updatedAt: now.toISOString() };
  });
}
export async function removeProfile(account: string): Promise<PlayerProfile> {
  await db.transaction(async tx => {
    await roomWriteGuard(tx, account);
    await tx.select().from(profiles).where(eq(profiles.userId, account)).for("update");
    await tx.delete(days).where(eq(days.userId, account));
    await tx.delete(profiles).where(eq(profiles.userId, account));
  });
  return { ...emptyProfile };
}
