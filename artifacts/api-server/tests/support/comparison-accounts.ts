import { randomUUID } from "node:crypto";
import { createClerkClient } from "@clerk/express";

/** Real, disposable development identities. Never replace the application's auth middleware. */
export async function comparisonAccounts() {
  const publishableKey = process.env.CLERK_PUBLISHABLE_KEY ?? process.env.VITE_CLERK_PUBLISHABLE_KEY;
  if (!publishableKey?.startsWith("pk_test_")) {
    throw new Error("Comparison UI tests require a development Clerk instance, never production.");
  }
  const clerk = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY, publishableKey });
  const ids: string[] = [];
  const cleanup = async () => {
    const results = await Promise.allSettled(ids.map(id => clerk.users.deleteUser(id)));
    if (results.some(r => r.status === "rejected")) throw new Error("Could not remove all comparison test accounts.");
  };
  try {
    for (const name of ["Sharer", "Viewer", "Unlinked"]) {
      const user = await clerk.users.createUser({
        firstName: "Privacy", lastName: name,
        emailAddress: [`ludi-privacy-${randomUUID()}+clerk_test@example.com`],
        skipPasswordRequirement: true,
      });
      ids.push(user.id);
    }
    return {
      sharer: ids[0], viewer: ids[1], unlinked: ids[2],
      // Tickets stay in runner memory and are consumed by Clerk's real browser SDK.
      ticket: async (userId: string) => (await clerk.signInTokens.createSignInToken({ userId, expiresInSeconds: 600 })).token,
      cleanup,
    };
  } catch (error) {
    await cleanup();
    throw error;
  }
}
