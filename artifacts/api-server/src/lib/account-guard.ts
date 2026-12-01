import { createHash } from "node:crypto";
import { db, deletedAccountsTable } from "@workspace/db";
import { eq, sql } from "drizzle-orm";
import { GameError } from "@workspace/ludi-engine";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
export const accountHash = (id: string) => createHash("sha256").update(`deleted-ludi-account:${id}`).digest("hex");
export async function isDeletedAccount(account: string, store: Tx | typeof db = db) {
  const [row] = await store.select({ id: deletedAccountsTable.accountHash }).from(deletedAccountsTable)
    .where(eq(deletedAccountsTable.accountHash, accountHash(account)));
  return !!row;
}
/** Shared permits parallel room writes; deletion briefly takes the exclusive side. */
export async function roomWriteGuard(tx: Tx, account: string | null) {
  await tx.execute(sql`select pg_advisory_xact_lock_shared(648732901)`);
  if (account && await isDeletedAccount(account, tx)) throw new GameError("This account was deleted. Sign out to continue as a guest.", 410);
}
