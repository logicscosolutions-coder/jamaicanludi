import { Router, type IRouter } from "express";
import { getAuth } from "@clerk/express";
import { myRecord } from "../lib/records";
import { myAccomplishments } from "../lib/accomplishments";
import {
  GetMyAccomplishmentsResponse, GetMyAccomplishmentRoomsResponse,
  GetRoomAccomplishmentsParams, GetRoomAccomplishmentsResponse,
  SetRoomAccomplishmentSharingBody, SetRoomAccomplishmentSharingResponse,
  GetMyRecordQueryParams, GetMyRecordResponse,
} from "@workspace/api-zod";
import { myAccomplishmentRooms, roomAccomplishments, setRoomSharing, revokeAllSharing } from "../lib/accomplishment-sharing";
import { getGameplayHistory } from "../lib/opponent-history";
import { isAppRequest } from "../lib/mobile-guest";

import { endIdleRoomsFor } from "../lib/idle-rooms";
const router: IRouter = Router();
router.use((req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  res.vary("Cookie");
  res.vary("Authorization");
  next();
});
router.delete("/me/accomplishment-sharing", async (req, res): Promise<void> => {
  const account = getAuth(req).userId;
  if (!account) { res.status(401).json({ error: "Sign in to stop sharing your accomplishments." }); return; }
  if (!isAppRequest(req)) { res.status(403).json({ error: "Change accomplishment sharing from this app." }); return; }
  // Identity always comes from authentication, never a body or query parameter.
  await revokeAllSharing(account);
  res.sendStatus(204);
});
router.get("/me/accomplishment-rooms", async (req, res): Promise<void> => {
  const account = getAuth(req).userId;
  if (!account) { res.status(401).json({ error: "Sign in to compare accomplishments." }); return; }
  res.json(GetMyAccomplishmentRoomsResponse.parse(await myAccomplishmentRooms(account)));
});
router.get("/rooms/:code/accomplishments", async (req, res): Promise<void> => {
  const account = getAuth(req).userId;
  if (!account) { res.status(401).json({ error: "Sign in to compare accomplishments." }); return; }
  const params = GetRoomAccomplishmentsParams.safeParse(req.params);
  if (!params.success) { res.status(400).json({ error: "Invalid table code." }); return; }
  res.json(GetRoomAccomplishmentsResponse.parse(await roomAccomplishments(params.data.code.toUpperCase(), account)));
});
router.put("/rooms/:code/accomplishment-sharing", async (req, res): Promise<void> => {
  const account = getAuth(req).userId;
  if (!account) { res.status(401).json({ error: "Sign in to choose sharing for your own account." }); return; }
  if (!isAppRequest(req)) { res.status(403).json({ error: "Change accomplishment sharing from this app." }); return; }
  const params = GetRoomAccomplishmentsParams.safeParse(req.params);
  const body = SetRoomAccomplishmentSharingBody.safeParse(req.body);
  if (!params.success || !body.success || Object.keys(req.body ?? {}).some(k => k !== "enabled")) {
    res.status(400).json({ error: "Send only an explicit enabled choice and a valid table code." }); return;
  }
  res.json(SetRoomAccomplishmentSharingResponse.parse(await setRoomSharing(params.data.code.toUpperCase(), account, body.data.enabled)));
});
router.get("/me/accomplishments", async (req, res): Promise<void> => {
  res.set("Cache-Control", "private, no-store");
  res.vary("Cookie");
  res.vary("Authorization");
  const account = getAuth(req).userId;
  if (!account) { res.status(401).json({ error: "Sign in to see your private accomplishments." }); return; }
  res.json(GetMyAccomplishmentsResponse.parse(await myAccomplishments(account)));
});
router.get("/me/record", async (req, res): Promise<void> => {
  res.set("Cache-Control", "private, no-store");
  res.vary("Cookie");
  const account = getAuth(req).userId;
  if (!account) { res.status(401).json({ error: "Sign in to see your private player record." }); return; }
  const query = GetMyRecordQueryParams.strict().safeParse(req.query);
  if (!query.success) { res.status(400).json({ error: "Send only a valid results cursor." }); return; }
  await endIdleRoomsFor(account);
  res.json(GetMyRecordResponse.parse(await myRecord(account, query.data.cursor)));
});
router.get("/me/gameplay-history", async (req, res): Promise<void> => {
  res.set("Cache-Control", "private, no-store");
  res.vary("Cookie");
  res.vary("Authorization");
  const account = getAuth(req).userId;
  if (!account) { res.status(401).json({ error: "Sign in to view your gameplay history and opponent stats." }); return; }
  const opponent = typeof req.query.opponent === "string" ? req.query.opponent.slice(0, 60) : undefined;
  res.json(await getGameplayHistory(account, opponent));
});
export default router;
