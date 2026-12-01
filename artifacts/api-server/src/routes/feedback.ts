import { Router, type IRouter, type Request, type Response, type NextFunction } from "express";
import { randomBytes, createHmac } from "node:crypto";
import { SubmitFeedbackBody, GetFeedbackInboxQueryParams } from "@workspace/api-zod";
import { FeedbackError, saveFeedback, feedbackInbox } from "../lib/feedback";
import { resolveFeedbackOwner, type FeedbackOwner } from "../lib/feedback-owner";

function anonymousHashes(req: Request, res: Response) {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new FeedbackError("Feedback is not available right now. Please try again later.", 503);
  let token = req.cookies?.loodie_feedback;
  if (typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token)) {
    token = randomBytes(32).toString("hex");
    res.cookie("loodie_feedback", token, {
      httpOnly: true, secure: req.secure, sameSite: "strict",
      maxAge: 30 * 86_400_000, path: "/api/feedback",
    });
  }
  const hash = (value: string) => createHmac("sha256", secret).update(`feedback:${value}`).digest("hex");
  return { submitter: hash(`submitter:${token}`), network: hash(`network:${req.ip ?? req.socket.remoteAddress ?? "unknown"}`) };
}

function appOrigin(req: Request) {
  if (req.get("sec-fetch-site") === "cross-site") return false;
  const origin = req.get("origin");
  if (!origin) return req.get("sec-fetch-site") === "same-origin";
  try {
    const url = new URL(origin);
    const hosts = [req.get("host"), req.get("x-forwarded-host")?.split(",")[0]?.trim()];
    return ["http:", "https:"].includes(url.protocol) && url.origin === origin && hosts.includes(url.host);
  } catch { return false; }
}

// Test injection is server-side only; production always uses Clerk and HTTP-only hashes.
export function createFeedbackRouter(deps: {
  owner?: (req: Request) => Promise<FeedbackOwner>;
  hashes?: typeof anonymousHashes;
} = {}): IRouter {
  const router: IRouter = Router();
  const owner = deps.owner ?? resolveFeedbackOwner;
  router.use("/feedback", (_req, res, next) => {
    res.set("Cache-Control", "private, no-store"); res.vary("Cookie"); next();
  });
  router.post("/feedback", async (req, res): Promise<void> => {
    if (!appOrigin(req)) { res.status(403).json({ error: "Please send feedback from Jamaican Ludi." }); return; }
    const parsed = SubmitFeedbackBody.safeParse(req.body);
    if (!parsed.success || Object.keys(req.body ?? {}).some(k => !["submissionId", "rating", "comment"].includes(k))) {
      res.status(400).json({ error: "Choose thumbs up or down and keep your comment to 1,000 characters." }); return;
    }
    const hashes = (deps.hashes ?? anonymousHashes)(req, res);
    res.status(201).json(await saveFeedback(hashes.submitter, hashes.network, parsed.data));
  });
  router.get("/feedback/access", async (req, res): Promise<void> => {
    const access = await owner(req);
    res.json({ canRead: access.canRead, configured: access.configured });
  });
  router.get("/feedback/inbox", async (req, res): Promise<void> => {
    const access = await owner(req);
    if (!access.canRead) {
      res.status(access.status).json({ error: access.status === 401
        ? "Sign in with the creator account to open the private inbox."
        : access.configured ? "This inbox is private to the configured creator account."
          : "The creator inbox is locked until FEEDBACK_OWNER_EMAIL is configured on the server." }); return;
    }
    const params = GetFeedbackInboxQueryParams.safeParse(req.query);
    if (!params.success) { res.status(400).json({ error: "That inbox page is not valid. Return to the newest feedback." }); return; }
    res.json(await feedbackInbox(params.data.before));
  });
  // Never log a Drizzle error object: it may contain the private submitted text.
  router.use("/feedback", (err: unknown, req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof FeedbackError) {
      if (err.retryAfter) res.set("Retry-After", String(err.retryAfter));
      res.status(err.status).json({ error: err.message }); return;
    }
    req.log?.error("Private feedback request failed");
    res.status(503).json({ error: "Feedback could not be loaded or saved. Please retry; sending the same message again will not duplicate it." });
  });
  return router;
}
export default createFeedbackRouter();
