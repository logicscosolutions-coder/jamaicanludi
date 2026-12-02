import { Router, type IRouter } from "express";
import { getAuth } from "@clerk/express";
import { myRecord } from "../lib/records";
import { myAccomplishments } from "../lib/accomplishments";
import { GetMyAccomplishmentsResponse } from "@workspace/api-zod";

const router: IRouter = Router();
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
  res.json(await myRecord(account));
});
export default router;
