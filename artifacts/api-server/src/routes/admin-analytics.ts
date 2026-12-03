import { Router, type IRouter } from "express";
import {
  GetAdminAnalyticsAccessResponse, GetAdminAnalyticsResponse, ListAdminPlayersResponse,
  ImportStoreDownloadsBody, ImportStoreDownloadsResponse,
} from "@workspace/api-zod";
import { resolveFeedbackOwner } from "../lib/feedback-owner";
import { privateAnalyticsHeaders, sameOriginWrite } from "../lib/analytics-security";
import { adminPlayers, adminSummary, importDownloads } from "../lib/admin-analytics";
import { reportRowsValid } from "../lib/analytics-model";

const router: IRouter = Router();
router.use("/admin/analytics", privateAnalyticsHeaders, sameOriginWrite);
router.get("/admin/analytics/access", async (req, res): Promise<void> => {
  const access = await resolveFeedbackOwner(req);
  res.json(GetAdminAnalyticsAccessResponse.parse({ canRead: access.canRead, configured: access.configured }));
});
router.use("/admin/analytics", async (req, res, next) => {
  const access = await resolveFeedbackOwner(req);
  if (!access.canRead) { res.status(access.status).json({ error: "Verified administrator access is required." }); return; }
  next();
});
router.get("/admin/analytics", async (req, res): Promise<void> => {
  const days = Number(req.query.days ?? 30);
  if (![7, 30, 90].includes(days)) { res.status(400).json({ error: "Choose 7, 30 or 90 days." }); return; }
  res.json(GetAdminAnalyticsResponse.parse(await adminSummary(days)));
});
router.get("/admin/analytics/players", async (req, res): Promise<void> => {
  const offset = Number(req.query.offset ?? 0);
  if (!Number.isInteger(offset) || offset < 0 || offset > 100000) { res.status(400).json({ error: "Invalid account page." }); return; }
  res.json(ListAdminPlayersResponse.parse(await adminPlayers(offset)));
});
router.post("/admin/analytics/downloads", async (req, res): Promise<void> => {
  const body = ImportStoreDownloadsBody.strict().safeParse(req.body);
  if (!body.success || !body.data.confirmOfficialReport || !body.data.sourceLabel.trim() || !reportRowsValid(body.data.rows)) {
    res.status(400).json({ error: "Supply up to 90 unique, valid report dates and nonnegative whole-number download totals from an official store report." }); return;
  }
  try { new Intl.DateTimeFormat("en", { timeZone: body.data.reportTimeZone }).format(); }
  catch { res.status(400).json({ error: "Enter a valid IANA report time zone, such as UTC or America/Jamaica." }); return; }
  res.json(ImportStoreDownloadsResponse.parse(await importDownloads(body.data)));
});
export default router;
