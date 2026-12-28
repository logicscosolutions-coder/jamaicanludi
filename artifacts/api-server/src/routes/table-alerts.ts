import { Router, type IRouter } from "express";
import { db, roomsTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { getAuth } from "@clerk/express";
import { SetTableAlertsBody } from "@workspace/api-zod";
import { nativeIdentity } from "../lib/mobile-guest";
import { roomView } from "../lib/records";
import { draftRoomKey, draftRoomView } from "../lib/draft-records";
import { isPushToken, saveAlertSeat } from "../lib/table-alerts";
import type { Game } from "../lib/game";
import type { DraftGame } from "@workspace/ludi-engine/draft";

const router: IRouter = Router();
router.put("/table-alerts", async (req, res): Promise<void> => {
  const body = SetTableAlertsBody.safeParse(req.body);
  if (!body.success || !isPushToken(body.data.token)) { res.status(400).json({ error: "Invalid alert request." }); return; }
  // Phone seats only: a signed device header, so a web page cannot subscribe for someone else.
  const identity = nativeIdentity(req);
  const { game, code, token } = body.data;
  const [record] = identity === null ? [] : await db.select().from(roomsTable)
    .where(eq(roomsTable.code, game === "ludi" ? code : draftRoomKey(code)));
  const account = getAuth(req).userId;
  const view = !record || identity === null ? null : game === "ludi"
    ? await roomView(record.state as Game, identity, account, record.recordRoundId)
    : await draftRoomView(record.state as DraftGame, identity, account, record.recordRoundId);
  if (!view?.meId || view.status !== "lobby") { res.status(403).json({ error: "Alerts are only for a waiting table where you have a seat." }); return; }
  await saveAlertSeat(game, code, view.meId, token);
  res.status(204).end();
});
export default router;
