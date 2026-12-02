import { Router, type IRouter } from "express";
import { getAuth } from "@clerk/express";
import { GetMySettingsResponse, UpdateMySettingsBody, UpdateMySettingsResponse } from "@workspace/api-zod";
import { isAppRequest } from "../lib/mobile-guest";
import { mySettings, updateSettings } from "../lib/account-settings";

const router: IRouter = Router();
router.use("/me/settings", (req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  res.vary("Cookie"); res.vary("Authorization");
  if (!getAuth(req).userId) { res.status(401).json({ error: "Sign in to manage your account settings." }); return; }
  next();
});
router.get("/me/settings", async (req, res): Promise<void> => {
  res.json(GetMySettingsResponse.parse(await mySettings(getAuth(req).userId!)));
});
router.patch("/me/settings", async (req, res): Promise<void> => {
  if (!isAppRequest(req)) { res.status(403).json({ error: "Change account settings from this app." }); return; }
  const body = UpdateMySettingsBody.safeParse(req.body);
  if (!body.success || Object.keys(req.body ?? {}).some(k => k !== "milestoneMessagesEnabled")) {
    res.status(400).json({ error: "Send only a true or false milestoneMessagesEnabled choice." }); return;
  }
  res.json(UpdateMySettingsResponse.parse(await updateSettings(getAuth(req).userId!, body.data.milestoneMessagesEnabled)));
});
export default router;
