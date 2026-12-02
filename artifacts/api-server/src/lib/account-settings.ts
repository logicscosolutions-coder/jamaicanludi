import { db, accountSettingsTable as settings } from "@workspace/db";
import { eq } from "drizzle-orm";
import { roomWriteGuard } from "./account-guard";
import type { RecordTx } from "./records";

export async function mySettings(account: string, store: RecordTx | typeof db = db) {
  const [row] = await store.select().from(settings).where(eq(settings.userId, account));
  return { milestoneMessagesEnabled: row?.milestoneMessagesEnabled ?? true };
}

export async function updateSettings(account: string, milestoneMessagesEnabled: boolean) {
  return db.transaction(async tx => {
    // Share the deletion barrier so an in-flight settings write cannot restore deleted data.
    await roomWriteGuard(tx, account);
    const [row] = await tx.insert(settings).values({ userId: account, milestoneMessagesEnabled })
      .onConflictDoUpdate({ target: settings.userId, set: { milestoneMessagesEnabled } }).returning();
    return { milestoneMessagesEnabled: row.milestoneMessagesEnabled };
  });
}
