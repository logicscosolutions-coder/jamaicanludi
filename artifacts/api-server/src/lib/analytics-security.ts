import type { RequestHandler } from "express";

export const privateAnalyticsHeaders: RequestHandler = (_req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  res.set("X-Robots-Tag", "noindex, nofollow");
  res.vary("Cookie"); res.vary("Authorization");
  next();
};
export const sameOriginWrite: RequestHandler = (req, res, next) => {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) { next(); return; }
  const origin = req.get("origin");
  let valid = req.get("sec-fetch-site") !== "cross-site";
  if (origin) {
    const hosts = [req.get("host"), req.get("x-forwarded-host")?.split(",")[0]?.trim()];
    try { valid = valid && hosts.includes(new URL(origin).host); } catch { valid = false; }
  }
  if (!valid) { res.status(403).json({ error: "Open Jamaican Ludi to submit this change." }); return; }
  next();
};
