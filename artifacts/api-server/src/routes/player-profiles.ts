import { Router, type IRouter } from "express";
import { getAuth } from "@clerk/express";
import { GetMyProfileResponse, UpdateMyProfileBody, UpdateMyProfileResponse } from "@workspace/api-zod";
import { readProfile, removeProfile, saveProfile } from "../lib/player-profiles";
import { validCountry } from "../lib/analytics-model";
import { privateAnalyticsHeaders, sameOriginWrite } from "../lib/analytics-security";

const router: IRouter = Router();
router.use("/me/profile", privateAnalyticsHeaders, sameOriginWrite);
router.use("/me/profile", (req, res, next) => {
  if (!getAuth(req).userId) { res.status(401).json({ error: "Sign in to manage your optional profile." }); return; }
  next();
});
router.get("/me/profile", async (req, res): Promise<void> => {
  res.json(GetMyProfileResponse.parse(await readProfile(getAuth(req).userId!)));
});
router.put("/me/profile", async (req, res): Promise<void> => {
  const body = UpdateMyProfileBody.strict().safeParse(req.body);
  if (!body.success || !body.data.profileConsent || !validCountry(body.data.country)) {
    res.status(400).json({ error: "Choose an adult age range, valid optional profile answers and explicit sharing consent. Skip this step to keep playing without a profile." }); return;
  }
  res.json(UpdateMyProfileResponse.parse(await saveProfile(getAuth(req).userId!, body.data)));
});
router.delete("/me/profile", async (req, res): Promise<void> => {
  res.json(GetMyProfileResponse.parse(await removeProfile(getAuth(req).userId!)));
});
export default router;
