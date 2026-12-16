import type { Request, Response, NextFunction, RequestHandler } from "express";

interface Bucket {
  count: number;
  resetAt: number;
}

interface RateLimitOptions {
  windowMs: number;
  max: number;
  message?: string;
}

const MAX_TRACKED_KEYS = 10_000;

/**
 * Lightweight, memory-bounded fixed-window rate limiter for Express routes.
 * Keyed by client IP (`req.ip` with `trust proxy` enabled) and automatically pruned.
 */
export function createRateLimiter({ windowMs, max, message }: RateLimitOptions): RequestHandler {
  const buckets = new Map<string, Bucket>();
  let lastPrune = 0;

  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    if (now - lastPrune >= windowMs || buckets.size > MAX_TRACKED_KEYS) {
      lastPrune = now;
      for (const [k, b] of buckets) {
        if (b.resetAt <= now) buckets.delete(k);
      }
      if (buckets.size > MAX_TRACKED_KEYS) buckets.clear();
    }

    const key = req.ip || req.socket.remoteAddress || "unknown";
    let bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + windowMs };
      buckets.set(key, bucket);
    }

    bucket.count += 1;
    if (bucket.count > max) {
      const retryAfterSec = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      res.set("Retry-After", String(retryAfterSec));
      res.status(429).json({
        error: message ?? "Too many requests right now. Wait a moment and try again.",
      });
      return;
    }

    next();
  };
}
