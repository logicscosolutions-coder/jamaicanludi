import { and, desc, eq, inArray, lt, or, sql } from "drizzle-orm";
import { quickEntriesTable as entries, quickMessagesTable as messages, quickRelationsTable as relations, quickReportsTable as reports, quickLimitsTable as limits } from "@workspace/db";
import { GameError, QUICK_PRESETS, QUICK_REPORT_REASONS } from "@workspace/ludi-engine";
import type { QuickMessageInput, QuickSafetyInput, QuickReportInput } from "@workspace/api-zod";
import { ownQuickSeat, quickTransaction } from "./quick-store";
import { QUICK_DAY_MS, quickActor } from "./quick-identity";
import type { RecordTx } from "./records";
import { takeQuickRate } from "./quick-rate";

type MessageRow = typeof messages.$inferSelect;
export const publicQuickMessage = (row: MessageRow) => ({
  id: row.id, playerId: row.playerId, alias: row.alias, avatarId: row.avatarId,
  presetId: row.presetId, createdAt: row.createdAt.toISOString(),
});

async function context(tx: RecordTx, identity: string, account: string | null, code: string, now: Date) {
  const owned = await ownQuickSeat(tx, identity, account, code);
  if (owned.game.status === "lobby" && owned.entry.leaseUntil.getTime() <= now.getTime()) {
    throw new GameError("Your waiting seat expired. Join Quick Match again when ready.", 403);
  }
  return owned;
}
async function chatView(tx: RecordTx, identity: string, account: string | null, code: string, now: Date) {
  const { entry } = await context(tx, identity, account, code, now);
  const peers = await tx.select().from(entries).where(eq(entries.roomCode, code));
  const keys = [...new Set([entry.actorKey, quickActor(identity, null)])];
  const settings = await tx.select().from(relations).where(inArray(relations.viewerKey, keys));
  const mutedKeys = new Set(settings.filter(r => r.muted || r.blocked).map(r => r.subjectKey));
  const blockedKeys = new Set(settings.filter(r => r.blocked).map(r => r.subjectKey));
  const history = await tx.select().from(messages).where(and(eq(messages.roomCode, code),
    sql`${messages.createdAt} > ${new Date(now.getTime() - QUICK_DAY_MS)}`))
    .orderBy(desc(messages.createdAt), desc(messages.id)).limit(100);
  return {
    messages: history.filter(m => m.senderKey === entry.actorKey || (!entry.muteAll && !mutedKeys.has(m.senderKey)))
      .slice(0, 40).reverse().map(publicQuickMessage),
    muteAll: entry.muteAll,
    mutedPlayerIds: peers.filter(p => mutedKeys.has(p.actorKey) || mutedKeys.has(quickActor(p.identity, null))).map(p => p.playerId),
    blockedPlayerIds: peers.filter(p => blockedKeys.has(p.actorKey) || blockedKeys.has(quickActor(p.identity, null))).map(p => p.playerId),
  };
}
export function readQuickChat(identity: string, account: string | null, code: string, now = new Date()) {
  return quickTransaction(account, tx => chatView(tx, identity, account, code, now));
}
export function sendQuickMessage(identity: string, account: string | null, code: string, input: QuickMessageInput, now = new Date()) {
  return quickTransaction(account, async tx => {
    const { entry, game } = await context(tx, identity, account, code, now);
    if (!QUICK_PRESETS.some(p => p.id === input.presetId)) throw new GameError("Choose a preset message.");
    const [retry] = await tx.select().from(messages).where(eq(messages.id, input.requestId));
    if (retry) {
      if (retry.roomCode !== code || retry.senderKey !== entry.actorKey || retry.presetId !== input.presetId) {
        throw new GameError("That send receipt was already used. Please choose a new message.", 409);
      }
      return publicQuickMessage(retry);
    }
    await takeQuickRate(tx, [entry.actorKey, quickActor(identity, null)], "lastMessageAt", 3000, now);
    const me = game.players.find(p => p.id === entry.playerId)!;
    const [saved] = await tx.insert(messages).values({ id: input.requestId, roomCode: code,
      senderKey: entry.actorKey, playerId: me.id, alias: me.name, avatarId: me.avatarId ?? "sun",
      presetId: input.presetId, createdAt: now }).returning();
    await tx.update(entries).set({ lastMessageAt: now }).where(eq(entries.identity, identity));
    await tx.execute(sql`delete from loodie_quick_messages where room_code=${code} and id not in
      (select id from loodie_quick_messages where room_code=${code} order by created_at desc,id desc limit 100)`);
    return publicQuickMessage(saved!);
  });
}

export function setQuickSafety(identity: string, account: string | null, code: string, input: QuickSafetyInput, now = new Date()) {
  return quickTransaction(account, async tx => {
    const { entry } = await context(tx, identity, account, code, now);
    const changes = [input.muteAll, input.muted, input.blocked].filter(value => value !== undefined);
    if (changes.length !== 1) throw new GameError("Choose exactly one safety setting.");
    if (input.muteAll !== undefined) {
      if (input.targetPlayerId !== undefined) throw new GameError("Mute all does not target a player.");
      await tx.update(entries).set({ muteAll: input.muteAll }).where(eq(entries.identity, identity));
    } else {
      const [target] = await tx.select().from(entries).where(and(eq(entries.roomCode, code), eq(entries.playerId, input.targetPlayerId ?? "")));
      if (!target || target.playerId === entry.playerId) throw new GameError("Choose another current table participant.");
      const subjectKeys = [...new Set([target.actorKey, quickActor(target.identity, null)])];
      for (const subjectKey of subjectKeys) {
        const update = { ...(input.muted !== undefined ? { muted: input.muted } : {}),
          ...(input.blocked !== undefined ? { blocked: input.blocked } : {}), updatedAt: now };
        await tx.insert(relations).values({ viewerKey: entry.actorKey, subjectKey, ...update })
          .onConflictDoUpdate({ target: [relations.viewerKey, relations.subjectKey], set: update });
        const myKeys = [...new Set([entry.actorKey, quickActor(identity, null)])];
        // The same original browser owns its earlier guest preference too.
        // Explicit unmute/unblock must not leave a hidden guest rule in force.
        await tx.update(relations).set(update).where(and(inArray(relations.viewerKey, myKeys), eq(relations.subjectKey, subjectKey)));
        await tx.delete(relations).where(and(inArray(relations.viewerKey, myKeys), eq(relations.subjectKey, subjectKey),
          eq(relations.muted, false), eq(relations.blocked, false)));
      }
    }
    return chatView(tx, identity, account, code, now);
  });
}
export function resetQuickSafety(identity: string, account: string | null) {
  return quickTransaction(account, async tx => {
    const keys = [quickActor(identity, null), ...(account ? [quickActor(identity, account)] : [])];
    await tx.delete(relations).where(inArray(relations.viewerKey, keys));
    const [mine] = await tx.select().from(entries).where(eq(entries.identity, identity));
    if (mine && (!mine.userId || mine.userId === account)) {
      await tx.update(entries).set({ muteAll: false }).where(eq(entries.identity, identity));
    }
  });
}
export function reportQuickPlayer(identity: string, account: string | null, code: string, input: QuickReportInput, now = new Date()) {
  return quickTransaction(account, async tx => {
    const { entry, game } = await context(tx, identity, account, code, now);
    const [target] = await tx.select().from(entries).where(and(eq(entries.roomCode, code), eq(entries.playerId, input.targetPlayerId)));
    if (!target || target.playerId === entry.playerId || !QUICK_REPORT_REASONS.some(r => r.id === input.reason)) {
      throw new GameError("Choose another current player and a preset report reason.");
    }
    const [retry] = await tx.select().from(reports).where(eq(reports.id, input.requestId));
    if (retry) {
      if (retry.reporterKey !== entry.actorKey || retry.targetKey !== target.actorKey || retry.reason !== input.reason) {
        throw new GameError("That report receipt was already used.", 409);
      }
      return { id: retry.id, received: true as const };
    }
    const [daily] = await tx.select({ count: sql<number>`count(*)::int` }).from(reports)
      .where(and(eq(reports.reporterKey, entry.actorKey), sql`${reports.createdAt} > ${new Date(now.getTime() - QUICK_DAY_MS)}`));
    if ((entry.lastReportAt && now.getTime() - entry.lastReportAt.getTime() < 60_000) || (daily?.count ?? 0) >= 20) {
      throw new GameError("Please wait before sending another report.", 429);
    }
    await takeQuickRate(tx, [entry.actorKey, quickActor(identity, null)], "lastReportAt", 60_000, now);
    const evidence = await tx.select().from(messages).where(and(eq(messages.roomCode, code), eq(messages.senderKey, target.actorKey),
      sql`${messages.createdAt} > ${new Date(now.getTime() - QUICK_DAY_MS)}`))
      .orderBy(desc(messages.createdAt)).limit(5);
    await tx.insert(reports).values({ id: input.requestId, reporterKey: entry.actorKey, targetKey: target.actorKey,
      reporterAlias: game.players.find(p => p.id === entry.playerId)!.name,
      targetAlias: game.players.find(p => p.id === target.playerId)!.name, reason: input.reason,
      evidence: evidence.reverse().map(publicQuickMessage), createdAt: now });
    await tx.update(entries).set({ lastReportAt: now }).where(eq(entries.identity, identity));
    return { id: input.requestId, received: true as const };
  });
}

/** Run inside the existing exclusive account-deletion barrier. */
export async function removeQuickAccountData(tx: RecordTx, account: string) {
  const key = quickActor("", account);
  await tx.delete(messages).where(eq(messages.senderKey, key));
  await tx.delete(reports).where(or(eq(reports.reporterKey, key), eq(reports.targetKey, key)));
  await tx.delete(relations).where(or(eq(relations.viewerKey, key), eq(relations.subjectKey, key)));
  await tx.delete(entries).where(eq(entries.userId, account));
  await tx.delete(limits).where(eq(limits.actorKey, key));
}
