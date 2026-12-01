import { Router, type IRouter } from "express";
import { GetReleaseResponse, CreateMobileGuestResponse } from "@workspace/api-zod";
import { releaseConfig } from "../lib/release";
import { issueMobileCredential } from "../lib/mobile-guest";

const router: IRouter = Router();
router.get("/release", (_req, res) => {
  res.set("Cache-Control", "no-store");
  res.json(GetReleaseResponse.parse(releaseConfig()));
});
router.post("/mobile/guest", (req, res) => {
  // Never allow another web origin to mint/read native credentials through CORS.
  if (req.get("origin") || req.get("sec-fetch-site")) {
    res.status(403).json({ error: "Native guest setup is only available to the mobile app." }); return;
  }
  res.set("Cache-Control", "private, no-store");
  res.status(201).json(CreateMobileGuestResponse.parse({ credential: issueMobileCredential() }));
});
export default router;
