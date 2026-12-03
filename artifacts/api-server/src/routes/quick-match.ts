import { Router, type IRouter, type Request, type Response } from "express";
import { getAuth } from "@clerk/express";
import { and, desc, eq, sql } from "drizzle-orm";
import { db, quickReportsTable as reports } from "@workspace/db";
import {
  GetQuickMatchResponse, JoinQuickMatchBody, HeartbeatQuickMatchBody, CancelQuickMatchBody,
  GetQuickChatResponse, SendQuickChatBody, SendQuickChatResponse, UpdateQuickSafetyBody,
  ReportQuickPlayerBody, GetQuickReportsResponse, ReviewQuickReportBody,
  GetQuickChatParams, ReviewQuickReportParams,
} from "@workspace/api-zod";
import { GameError } from "@workspace/ludi-engine";
import { guestIdentity } from "../lib/seat-identity";
import { isAppRequest } from "../lib/mobile-guest";
import { cancelQuick, joinQuick, readQuick, quickTransaction } from "../lib/quick-store";
import { readQuickChat, sendQuickMessage, setQuickSafety, reportQuickPlayer, resetQuickSafety } from "../lib/quick-chat";
import { resolveFeedbackOwner } from "../lib/feedback-owner";

const router: IRouter = Router();
router.use(["/quick-match", "/admin/quick-match"], (req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  for (const header of ["Cookie", "Authorization", "X-Ludi-Guest"]) res.vary(header);
  if (req.method !== "GET" && !isAppRequest(req)) {
    res.status(403).json({ error: "Open Jamaican Ludi to use these controls." }); return;
  }
  next();
});
const actor = (req: Request, res: Response) => ({ identity: guestIdentity(req, res), account: getAuth(req).userId });
const code = (req: Request) => GetQuickChatParams.parse(req.params).code.toUpperCase();
router.get("/quick-match", async (req, res) => {
  const { identity, account } = actor(req, res);
  res.json(GetQuickMatchResponse.parse(await readQuick(identity, account)));
});
router.post("/quick-match/join", async (req, res) => {
  const input = JoinQuickMatchBody.strict().parse(req.body);
  const { identity, account } = actor(req, res);
  res.json(GetQuickMatchResponse.parse(await joinQuick(identity, account, input)));
});
router.post("/quick-match/heartbeat", async (req, res) => {
  HeartbeatQuickMatchBody.strict().parse(req.body);
  const { identity, account } = actor(req, res);
  res.json(GetQuickMatchResponse.parse(await readQuick(identity, account, true)));
});
router.post("/quick-match/cancel", async (req, res) => {
  const input = CancelQuickMatchBody.strict().parse(req.body);
  const { identity, account } = actor(req, res);
  res.json(await cancelQuick(identity, account, input.confirmForfeit));
});
router.delete("/quick-match/safety", async (req, res) => {
  const { identity, account } = actor(req, res);
  await resetQuickSafety(identity, account); res.sendStatus(204);
});
router.get("/quick-match/rooms/:code/chat", async (req, res) => {
  const { identity, account } = actor(req, res);
  res.json(GetQuickChatResponse.parse(await readQuickChat(identity, account, code(req))));
});
router.post("/quick-match/rooms/:code/chat", async (req, res) => {
  const input = SendQuickChatBody.strict().parse(req.body);
  const { identity, account } = actor(req, res);
  res.json(SendQuickChatResponse.parse(await sendQuickMessage(identity, account, code(req), input)));
});
router.put("/quick-match/rooms/:code/safety", async (req, res) => {
  const input = UpdateQuickSafetyBody.strict().parse(req.body);
  const { identity, account } = actor(req, res);
  res.json(GetQuickChatResponse.parse(await setQuickSafety(identity, account, code(req), input)));
});
router.post("/quick-match/rooms/:code/reports", async (req, res) => {
  const input = ReportQuickPlayerBody.strict().parse(req.body);
  const { identity, account } = actor(req, res);
  res.json(await reportQuickPlayer(identity, account, code(req), input));
});
router.get("/admin/quick-match/access", async (req, res) => {
  const access = await resolveFeedbackOwner(req); res.json({ canRead: access.canRead });
});
router.get("/admin/quick-match/reports", async (req, res) => {
  const access = await resolveFeedbackOwner(req);
  if (!access.canRead) { res.status(access.status).json({ error: "This safety inbox is private to the configured owner." }); return; }
  const rows = await db.select({ id: reports.id, reporterAlias: reports.reporterAlias,
    targetAlias: reports.targetAlias, reason: reports.reason, evidence: reports.evidence,
    createdAt: reports.createdAt, resolvedAt: reports.resolvedAt }).from(reports)
    .where(sql`${reports.createdAt}>now()-interval '30 days'`).orderBy(desc(reports.createdAt)).limit(50);
  res.json(GetQuickReportsResponse.parse({ reports: rows }));
});
router.patch("/admin/quick-match/reports/:id", async (req, res) => {
  const access = await resolveFeedbackOwner(req);
  if (!access.canRead) { res.status(access.status).json({ error: "This safety inbox is private to the configured owner." }); return; }
  ReviewQuickReportBody.strict().parse(req.body);
  const { id } = ReviewQuickReportParams.parse(req.params);
  await quickTransaction(getAuth(req).userId, async tx => {
    const [record] = await tx.update(reports).set({ resolvedAt: new Date() }).where(and(eq(reports.id, id),
      sql`${reports.createdAt}>now()-interval '30 days'`)).returning({ id: reports.id });
    if (!record) throw new GameError("This report is unavailable or its retention period ended.", 404);
  });
  res.json({ id, received: true });
});
export default router;
