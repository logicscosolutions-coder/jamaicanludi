import { Router, type IRouter } from "express";
import { getAuth } from "@clerk/express";
import {
  EnrollDraftLeaderboardBody,
  EnrollDraftLeaderboardResponse,
  GetDraftLeaderboardQueryParams,
  GetDraftLeaderboardResponse,
  GetMyDraftAccomplishmentsResponse,
  GetMyDraftLeaderboardResponse,
} from "@workspace/api-zod";
import { myDraftAccomplishments } from "../lib/draft-accomplishments";
import {
  draftLeaderboardPage,
  enrollDraftLeaderboard,
  myDraftLeaderboard,
  withdrawDraftLeaderboard,
} from "../lib/draft-leaderboard";
import { isAppRequest } from "../lib/mobile-guest";

const router: IRouter = Router();
router.use(["/draft/leaderboard", "/me/draft/leaderboard", "/me/draft/accomplishments"], (_req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  res.vary("Cookie");
  res.vary("Authorization");
  next();
});

router.get("/draft/leaderboard", async (req, res): Promise<void> => {
  const query = GetDraftLeaderboardQueryParams.strict().safeParse(req.query);
  if (!query.success) { res.status(400).json({ error: "Use a whole-number offset from 0 to 10000." }); return; }
  res.json(GetDraftLeaderboardResponse.parse(await draftLeaderboardPage(query.data.offset ?? 0)));
});

router.use(["/me/draft/leaderboard", "/me/draft/accomplishments"], (req, res, next) => {
  if (!getAuth(req).userId) { res.status(401).json({ error: "Sign in to view your private Draughts progress." }); return; }
  if (req.method !== "GET" && !isAppRequest(req)) {
    res.status(403).json({ error: "Change Draughts leaderboard sharing from this app." }); return;
  }
  next();
});

router.get("/me/draft/accomplishments", async (req, res): Promise<void> => {
  res.json(GetMyDraftAccomplishmentsResponse.parse(await myDraftAccomplishments(getAuth(req).userId!)));
});

router.get("/me/draft/leaderboard", async (req, res): Promise<void> => {
  res.json(GetMyDraftLeaderboardResponse.parse(await myDraftLeaderboard(getAuth(req).userId!)));
});

router.put("/me/draft/leaderboard", async (req, res): Promise<void> => {
  const body = EnrollDraftLeaderboardBody.strict().safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: "Send only an approved Draughts alias and both explicit consent choices." }); return; }
  res.json(EnrollDraftLeaderboardResponse.parse(await enrollDraftLeaderboard(getAuth(req).userId!, body.data)));
});

router.delete("/me/draft/leaderboard", async (req, res): Promise<void> => {
  await withdrawDraftLeaderboard(getAuth(req).userId!);
  res.sendStatus(204);
});

export default router;
