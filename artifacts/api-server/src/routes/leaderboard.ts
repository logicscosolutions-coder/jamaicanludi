import { Router, type IRouter } from "express";
import { getAuth } from "@clerk/express";
import {
  GetLeaderboardQueryParams, GetLeaderboardResponse, GetMyLeaderboardResponse,
  EnrollLeaderboardBody, EnrollLeaderboardResponse,
} from "@workspace/api-zod";
import { leaderboardPage, myLeaderboard, enrollLeaderboard, withdrawLeaderboard } from "../lib/leaderboard";
import { isAppRequest } from "../lib/mobile-guest";

const router: IRouter = Router();
router.use(["/leaderboard", "/me/leaderboard"], (_req, res, next) => {
  // Withdrawal must not leave copies in browser, CDN or shared proxy caches.
  res.set("Cache-Control", "private, no-store");
  res.vary("Cookie");
  res.vary("Authorization");
  next();
});
router.get("/leaderboard", async (req, res): Promise<void> => {
  const query = GetLeaderboardQueryParams.strict().safeParse(req.query);
  if (!query.success) { res.status(400).json({ error: "Use a whole-number offset from 0 to 10000." }); return; }
  res.json(GetLeaderboardResponse.parse(await leaderboardPage(query.data.offset ?? 0)));
});
router.use("/me/leaderboard", (req, res, next) => {
  if (!getAuth(req).userId) { res.status(401).json({ error: "Sign in to manage your public leaderboard choice." }); return; }
  if (req.method !== "GET" && !isAppRequest(req)) {
    res.status(403).json({ error: "Change public leaderboard sharing from this app." }); return;
  }
  next();
});
router.get("/me/leaderboard", async (req, res): Promise<void> => {
  res.json(GetMyLeaderboardResponse.parse(await myLeaderboard(getAuth(req).userId!)));
});
router.put("/me/leaderboard", async (req, res): Promise<void> => {
  const body = EnrollLeaderboardBody.strict().safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: "Send only an approved alias and both explicit consent choices." }); return; }
  res.json(EnrollLeaderboardResponse.parse(await enrollLeaderboard(getAuth(req).userId!, body.data)));
});
router.delete("/me/leaderboard", async (req, res): Promise<void> => {
  await withdrawLeaderboard(getAuth(req).userId!);
  res.sendStatus(204);
});
export default router;
