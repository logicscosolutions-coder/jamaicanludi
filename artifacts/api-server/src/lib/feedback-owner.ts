import type { Request } from "express";
import { clerkClient, getAuth } from "@clerk/express";
import { FeedbackError } from "./feedback";

type VerifiedUser = {
  primaryEmailAddressId: string | null;
  emailAddresses: { id: string; emailAddress: string; verification: { status: string } | null }[];
  banned?: boolean;
  locked?: boolean;
};
export function isVerifiedFeedbackOwner(user: VerifiedUser, configuredEmail: string | undefined): boolean {
  const expected = configuredEmail?.trim().toLowerCase();
  if (!expected || user.banned || user.locked) return false;
  const primary = user.emailAddresses.find(e => e.id === user.primaryEmailAddressId);
  return !!primary && primary.verification?.status === "verified" && primary.emailAddress.trim().toLowerCase() === expected;
}
export type FeedbackOwner = { canRead: boolean; configured: boolean; status: 401 | 403 };

/** Resolve the live Clerk user server-side, never from browser metadata/claims. */
export async function resolveFeedbackOwner(req: Request): Promise<FeedbackOwner> {
  const configuredEmail = process.env.FEEDBACK_OWNER_EMAIL?.trim();
  const configured = !!configuredEmail;
  const userId = getAuth(req).userId;
  if (!userId) return { canRead: false, configured, status: 401 };
  if (!configured) return { canRead: false, configured, status: 403 };
  try {
    const user = await clerkClient.users.getUser(userId);
    return { canRead: isVerifiedFeedbackOwner(user, configuredEmail), configured, status: 403 };
  } catch {
    throw new FeedbackError("Account verification is temporarily unavailable. The inbox remains locked; please try again.", 503);
  }
}
