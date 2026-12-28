import { Router, type IRouter } from "express";
import healthRouter from "./health";
import tableAlertsRouter from "./table-alerts";
import roomsRouter from "./rooms";
import draftRoomsRouter from "./draft-rooms";
import draftRecordsRouter from "./draft-records";
import recordsRouter from "./records";
import feedbackRouter from "./feedback";
import releaseRouter from "./release";
import accountRouter from "./account";
import settingsRouter from "./settings";
import playerProfilesRouter from "./player-profiles";
import adminAnalyticsRouter from "./admin-analytics";
import leaderboardRouter from "./leaderboard";
import quickMatchRouter from "./quick-match";
import { getAuth } from "@clerk/express";
import { isDeletedAccount } from "../lib/account-guard";

const router: IRouter = Router();

router.use(healthRouter);
router.use(releaseRouter);
router.use(accountRouter);
router.use(async (req, res, next) => {
  const account = getAuth(req).userId;
  if (account && await isDeletedAccount(account)) {
    res.status(410).json({ error: "This account was deleted. Sign out to continue as a guest." }); return;
  }
  next();
});
router.use(roomsRouter);
router.use(draftRoomsRouter);
router.use(tableAlertsRouter);
router.use(draftRecordsRouter);
router.use(settingsRouter);
router.use(playerProfilesRouter);
router.use(adminAnalyticsRouter);
router.use(recordsRouter);
router.use(leaderboardRouter);
router.use(quickMatchRouter);
router.use(feedbackRouter);

export default router;
