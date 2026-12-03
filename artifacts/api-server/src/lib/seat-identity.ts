import type { Request, Response } from "express";
import { createHash, randomBytes } from "node:crypto";
import { nativeIdentity } from "./mobile-guest";

/** Preserve existing browser/native seat credentials; never return or log them. */
export function guestIdentity(req: Request, res: Response) {
  const native = nativeIdentity(req);
  if (native !== null) return native;
  let id = req.cookies?.loodie_guest;
  if (typeof id !== "string" || !/^[a-f0-9]{64}$/.test(id)) {
    id = randomBytes(32).toString("hex");
    res.cookie("loodie_guest", id, {
      httpOnly: true, secure: req.secure || req.get("x-forwarded-proto") === "https",
      sameSite: "lax", maxAge: 30 * 24 * 60 * 60 * 1000, path: "/api",
    });
  }
  return createHash("sha256").update(id).digest("hex");
}
