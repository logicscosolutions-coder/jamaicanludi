import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { Request } from "express";
import { GameError } from "@workspace/ludi-engine";

const format = /^v1\.([a-f0-9]{64})\.([a-f0-9]{64})$/;
function sign(id: string, secret: string) {
  return createHmac("sha256", secret).update(`ludi-native-guest:v1:${id}`).digest("hex");
}
export function issueMobileCredential(secret = process.env.SESSION_SECRET): string {
  if (!secret) throw new GameError("Mobile guest access is not configured yet.", 503);
  const id = randomBytes(32).toString("hex");
  return `v1.${id}.${sign(id, secret)}`;
}
export function mobileIdentity(value: string, secret = process.env.SESSION_SECRET): string {
  const match = format.exec(value);
  if (!match || !secret || !timingSafeEqual(Buffer.from(match[2]!, "hex"), Buffer.from(sign(match[1]!, secret), "hex"))) {
    throw new GameError("This device credential could not be verified. Your existing seat has not been reassigned.", 403);
  }
  // A native token's unsigned payload cannot be replayed as a browser cookie.
  return createHash("sha256").update(`native:${match[1]}`).digest("hex");
}
export function nativeIdentity(req: Request): string | null {
  const value = req.get("x-ludi-guest");
  return value === undefined ? null : mobileIdentity(value);
}
export function isAppRequest(req: Request): boolean {
  const site = req.get("sec-fetch-site");
  if (site === "cross-site") return false;
  const origin = req.get("origin");
  if (!origin) {
    // Native credentials are securely stored, signed and never available to an
    // unrelated browser origin. CORS remains disabled; this is NOT a header flag.
    return site === "same-origin" || (!site && nativeIdentity(req) !== null);
  }
  try {
    const url = new URL(origin);
    const hosts = [req.get("host"), req.get("x-forwarded-host")?.split(",")[0]?.trim()];
    return ["http:", "https:"].includes(url.protocol) && url.origin === origin && hosts.includes(url.host);
  } catch { return false; }
}
