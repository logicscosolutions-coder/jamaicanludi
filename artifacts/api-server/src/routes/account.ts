import { Router, type IRouter } from "express";
import { getAuth, clerkClient } from "@clerk/express";
import { DeleteMyAccountBody, DeleteMyAccountResponse } from "@workspace/api-zod";
import { isAppRequest } from "../lib/mobile-guest";
import { deleteAccountData } from "../lib/account-deletion";

const router: IRouter = Router();
router.post("/me/delete-account", async (req, res): Promise<void> => {
  res.set("Cache-Control", "private, no-store");
  const auth = getAuth(req);
  if (!auth.userId) { res.status(401).json({ error: "Sign in to delete your own account." }); return; }
  if (!isAppRequest(req) || !auth.has({ reverification: "strict" })) {
    res.status(403).json({ error: "For security, sign out and sign in again, then confirm deletion from the app." }); return;
  }
  if (!DeleteMyAccountBody.safeParse(req.body).success || Object.keys(req.body ?? {}).some(k => k !== "confirm")) {
    res.status(400).json({ error: "Explicitly confirm DELETE MY ACCOUNT. No account identifiers are accepted." }); return;
  }
  await deleteAccountData(auth.userId);
  try { await clerkClient.users.deleteUser(auth.userId); }
  catch (err) {
    if ((err as { status?: number }).status !== 404) {
      req.log.error("Account data was removed; identity-provider deletion needs retry");
      res.status(503).json({ error: "Your game data was unlinked, but account deletion could not finish. Retry this action or contact public support; the account cannot create new game records meanwhile." }); return;
    }
  }
  res.json(DeleteMyAccountResponse.parse({ deleted: true }));
});
export default router;
