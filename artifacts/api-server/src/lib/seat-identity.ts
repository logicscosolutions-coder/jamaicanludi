import type { Request, Response } from "express";
import { createHash, randomBytes } from "node:crypto";
import { nativeIdentity } from "./mobile-guest";

/** Preserve existing browser/native seat credentials; never return or log them. */
export function guestIdentity(req: Request, res: Response) {
  const native = nativeIdentity(req);
  if (native !== null) return native;
  let id = req.cookies?.loodie_guest;
  const isNew = typeof id !== "string" || !/^[a-f0-9]{64}$/.test(id);
  if (isNew) {
    id = randomBytes(32).toString("hex");
  }
  // Keep the guest seat cookie alive for 90 days across visits on the same browser.
  res.cookie("loodie_guest", id, {
    httpOnly: true,
    secure: req.secure || req.get("x-forwarded-proto") === "https",
    sameSite: "lax",
    maxAge: 90 * 24 * 60 * 60 * 1000,
    path: "/",
  });
  return createHash("sha256").update(id).digest("hex");
}
