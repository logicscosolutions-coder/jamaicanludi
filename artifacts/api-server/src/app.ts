import express, { type Express } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import router from "./routes";
import { logger } from "./lib/logger";
import cookieParser from "cookie-parser";
import { GameError } from "./lib/game";
import { clerkMiddleware } from "@clerk/express";
import { publishableKeyFromHost } from "@clerk/shared/keys";
import { CLERK_PROXY_PATH, clerkProxyMiddleware, getClerkProxyHost } from "./middlewares/clerkProxyMiddleware";
import { createRateLimiter } from "./middlewares/rate-limit";

const app: Express = express();

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
app.set("trust proxy", 1);
app.use(CLERK_PROXY_PATH, clerkProxyMiddleware());
app.use(cors({ origin: false }));
app.use(cookieParser());
app.use(express.json({ limit: "16kb" }));
app.use(express.urlencoded({ extended: true }));
app.use(
  clerkMiddleware((req) => ({
    publishableKey: publishableKeyFromHost(
      getClerkProxyHost(req) ?? "",
      process.env.CLERK_PUBLISHABLE_KEY,
    ),
  })),
);

const roomCreateLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 30,
  message: "You are creating rooms very quickly. Wait a moment and try again.",
});

const roomActionLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 240,
  message: "Too many table actions right now. Wait a moment and try again.",
});

if (process.env.NODE_ENV === "production") {
  app.post("/api/rooms", roomCreateLimiter);
  app.post("/api/draft/rooms", roomCreateLimiter);
  app.post("/api/rooms/:code/join", roomActionLimiter);
  app.post("/api/rooms/:code/action", roomActionLimiter);
  app.post("/api/rooms/:code/reclaim", roomActionLimiter);
  app.post("/api/draft/rooms/:code/join", roomActionLimiter);
  app.post("/api/draft/rooms/:code/action", roomActionLimiter);
}

app.use("/api", router);
app.use((err: unknown, req: express.Request, res: express.Response, _next: express.NextFunction) => {
  if (req.path === "/api/feedback" || req.path.startsWith("/api/feedback/")) {
    // Body-parser errors happen before the feedback router. Never log their
    // `body`/SQL parameters, which may contain a player's private comment.
    const status = (err as { status?: number } | null)?.status;
    if (status === 400 || status === 413) {
      res.status(status).json({ error: status === 413 ? "That feedback request is too large." : "Please send valid feedback with a thumb and an optional short comment." });
    } else {
      req.log.error("Private feedback request failed");
      res.status(503).json({ error: "Feedback is unavailable right now. Please retry later." });
    }
    return;
  }
  if (err instanceof GameError) { res.status(err.status).json({ error: err.message }); return; }
  if (req.path.startsWith("/api/quick-match") || req.path.startsWith("/api/admin/quick-match") || req.path.startsWith("/api/rooms")) {
    if (err instanceof Error && err.name === "ZodError") {
      res.status(400).json({ error: "Choose the offered controls and send a valid request." }); return;
    }
    // Database failures can embed private seat hashes and report evidence.
    req.log.error("Game or private safety request failed");
    res.status(503).json({ error: "This part of the game is unavailable. Please retry." }); return;
  }
  req.log.error({ err }, "Request failed");
  res.status(500).json({ error: "Something went wrong. Please try again." });
});

export default app;
