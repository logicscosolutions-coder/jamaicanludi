import { db, pushSeatsTable } from "@workspace/db";
import { and, eq, inArray, lt } from "drizzle-orm";
import { logger } from "./logger";

export type AlertGame = "ludi" | "draughts";
const TOKEN = /^Expo(nent)?PushToken\[[A-Za-z0-9_-]+\]$/;
export const isPushToken = (value: string) => TOKEN.test(value);

export async function saveAlertSeat(game: AlertGame, code: string, playerId: string, token: string) {
  // Waiting tables expire after seven idle days, so older rows are dead.
  await db.delete(pushSeatsTable).where(lt(pushSeatsTable.updatedAt, new Date(Date.now() - 8 * 86_400_000)));
  await db.insert(pushSeatsTable).values({ game, code, playerId, token })
    .onConflictDoUpdate({ target: [pushSeatsTable.game, pushSeatsTable.code, pushSeatsTable.playerId], set: { token, updatedAt: new Date() } });
}

async function send(game: AlertGame, code: string, playerIds: string[], body: string, last: boolean) {
  const table = and(eq(pushSeatsTable.game, game), eq(pushSeatsTable.code, code));
  const rows = playerIds.length
    ? await db.select().from(pushSeatsTable).where(and(table, inArray(pushSeatsTable.playerId, playerIds)))
    : [];
  if (last) await db.delete(pushSeatsTable).where(table);
  if (!rows.length) return;
  const path = game === "ludi" ? `/room/${code}` : `/draft?room=${code}`;
  const response = await fetch("https://exp.host/--/api/v2/push/send", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(rows.map(r => ({ to: r.token, title: "Jamaican Ludi", body, sound: "default", channelId: "tables", data: { path } }))),
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error(`Push service answered ${response.status}`);
  const { data } = await response.json() as { data?: Array<{ status: string; details?: { error?: string } }> };
  const gone = rows.filter((_, i) => data?.[i]?.details?.error === "DeviceNotRegistered").map(r => r.token);
  if (gone.length) await db.delete(pushSeatsTable).where(inArray(pushSeatsTable.token, gone));
}

interface Table { code: string; players: ReadonlyArray<{ id: string; name: string; isCpu?: boolean }>; departed?: readonly string[] }
const others = (table: Table, actor: string | null | undefined) => table.players
  .filter(p => p.id !== actor && !p.isCpu && !table.departed?.includes(p.id)).map(p => p.id);
// Never delays or fails the game action. Tokens and table codes stay out of logs.
const quietly = (work: Promise<void>) => void work.catch(() => logger.warn("Optional table alert was not sent"));

/** Only when the table first becomes startable, and again when it is full. */
export function alertJoined(game: AlertGame, table: Table, joinerId: string | null | undefined, capacity: number) {
  const count = table.players.length;
  if (count !== 2 && count < capacity) return;
  const name = table.players.find(p => p.id === joinerId)?.name ?? "A player";
  quietly(send(game, table.code, others(table, joinerId),
    `${name} joined. ${count >= capacity ? "The table is full and ready." : "You can start now."}`, false));
}

export function alertStarted(game: AlertGame, table: Table, starterId: string | null | undefined) {
  quietly(send(game, table.code, others(table, starterId), "The game has started.", true));
}
