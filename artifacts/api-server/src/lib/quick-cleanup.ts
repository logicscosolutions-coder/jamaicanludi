import { sql } from "drizzle-orm";
import { quickTransaction, reconcileQuick } from "./quick-store";
import { logger } from "./logger";

/** Bounded, idempotent retention cleanup, safe with multiple API instances. */
export async function purgeQuick() {
  await quickTransaction(null, async tx => {
    await tx.execute(sql`delete from loodie_quick_messages where id in
      (select id from loodie_quick_messages where created_at < now() - interval '24 hours' limit 1000)`);
    await tx.execute(sql`delete from loodie_quick_reports where id in
      (select id from loodie_quick_reports where created_at < now() - interval '30 days' limit 500)`);
    await tx.execute(sql`delete from loodie_quick_relations where (viewer_key,subject_key) in
      (select viewer_key,subject_key from loodie_quick_relations
       where (muted=false and blocked=false) or updated_at < now() - interval '180 days' limit 1000)`);
    await tx.execute(sql`delete from loodie_quick_limits where actor_key in
      (select actor_key from loodie_quick_limits where updated_at < now() - interval '24 hours' limit 1000)`);
    await tx.execute(sql`delete from loodie_rooms where code in
      (select code from loodie_rooms where state->>'mode'='quick' and state->>'status'='finished'
       and updated_at < now() - interval '24 hours' limit 100)`);
  });
}
export function startQuickMaintenance() {
  let busy = false, count = 0;
  const timer = setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      await quickTransaction(null, tx => reconcileQuick(tx));
      if (++count % 60 === 0) await purgeQuick();
    } catch {
      // Never log SQL parameters, membership hashes or report evidence.
      if (count++ % 60 === 0) logger.warn("Quick Match maintenance is unavailable; public starts fail closed.");
    } finally { busy = false; }
  }, 1000);
  timer.unref();
  return () => clearInterval(timer);
}
