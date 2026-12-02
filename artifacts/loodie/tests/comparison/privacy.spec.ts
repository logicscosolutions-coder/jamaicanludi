import { expect, test, type Browser, type BrowserContext, type Page, type Route } from '@playwright/test';
import { comparisonAccounts } from '../../../api-server/tests/support/comparison-accounts';

// This suite uses the full apps, real Clerk sessions, real routes and real database.
// The only interception delays an already-authenticated, already-computed HTTP response.
interface BrowserClerk {
  loaded: boolean;
  user: { id: string } | null;
  session: { getToken(): Promise<string | null> } | null;
  client: { signIn: { create(input: { strategy: 'ticket'; ticket: string }): Promise<{ createdSessionId: string | null }> } };
  setActive(input: { session: string }): Promise<void>;
  signOut(callback: () => void): Promise<void>;
}
// Functions passed to page.evaluate are serialized, so refer to window directly there.
async function activate(page: Page, userId: string, ticket: string) {
  await page.waitForFunction(() => (window as unknown as { Clerk?: BrowserClerk }).Clerk?.loaded);
  await page.evaluate(async ({ userId, ticket }) => {
    const auth = (window as unknown as { Clerk: BrowserClerk }).Clerk;
    if (auth.user?.id === userId) return;
    const result = await auth.client.signIn.create({ strategy: 'ticket', ticket });
    if (!result.createdSessionId) throw new Error('Clerk did not create a real session.');
    await auth.setActive({ session: result.createdSessionId });
  }, { userId, ticket });
  await expect.poll(() => page.evaluate(() => (window as unknown as { Clerk: BrowserClerk }).Clerk.user?.id)).toBe(userId);
}

async function login(page: Page, userId: string, ticket: string) {
  await page.goto('/accomplishments');
  await activate(page, userId, ticket);
  await page.goto('/accomplishments');
  await page.waitForFunction(() => {
    const auth = (window as unknown as { Clerk?: BrowserClerk }).Clerk;
    return auth?.loaded && !!auth.session;
  });
}

async function signOutInPlace(page: Page, instance: string) {
  // Clerk's supported completion callback replaces default redirect navigation.
  // This revokes the real session while keeping the existing app/QueryClient alive.
  await page.evaluate(async () => {
    await (window as unknown as { Clerk: BrowserClerk }).Clerk.signOut(() => {});
  });
  await expect.poll(() => page.evaluate(() => (window as unknown as { Clerk: BrowserClerk }).Clerk.user?.id ?? null)).toBeNull();
  await sameDocument(page, instance);
}

async function sameDocument(page: Page, instance: string) {
  expect(await page.evaluate(() => (window as unknown as { comparisonDocumentInstance?: string }).comparisonDocumentInstance)).toBe(instance);
  await expect(page).toHaveURL(/\/accomplishments(?:\?|$)/);
}

async function api<T>(page: Page, path: string, method = 'GET', body?: unknown): Promise<T> {
  return page.evaluate(async ({ path, method, body }) => {
    const auth = (window as unknown as { Clerk: BrowserClerk }).Clerk;
    const token = await auth.session?.getToken();
    if (!token) throw new Error('Authenticated setup requires a real Clerk session.');
    // Expo's browser origin differs from the API host. Its configured API domain
    // is supplied by the test runner, not hardcoded in application code.
    const response = await fetch(path, {
      method, credentials: 'include',
      headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (!response.ok) throw new Error(`Comparison setup request failed: ${method} ${new URL(path).pathname} (${response.status})`);
    return response.json();
  }, { path, method, body }) as Promise<T>;
}

function controls(page: Page, mobile: boolean, code: string) {
  return {
    room: page.getByTestId(`${mobile ? 'cmp-room-' : 'button-cmp-room-'}${code}`),
    panel: page.getByTestId(`${mobile ? 'cmp-panel-' : 'panel-cmp-'}${code}`),
    enable: page.getByTestId(mobile ? 'cmp-enable' : 'button-cmp-enable'),
    revoke: page.getByTestId(mobile ? 'cmp-revoke' : 'button-cmp-revoke'),
    players: page.getByTestId(mobile ? /^cmp-player-\d+$/ : /^row-cmp-player-\d+$/),
    status: page.getByTestId(mobile ? 'cmp-sharing-status' : 'status-cmp-sharing'),
  };
}

async function select(page: Page, mobile: boolean, code: string) {
  const ui = controls(page, mobile, code);
  // Mobile's private accomplishment query can delay mounting this section until
  // its next 15s poll after an identity switch. Do not mistake that for a leak.
  await expect(ui.room).toBeVisible({ timeout: 25000 });
  await ui.room.click();
  await expect(ui.panel).toBeVisible();
  return ui;
}

async function lifecycle(page: Page, hidden: boolean) {
  // Exercise the document listener on web and React Native Web's real AppState
  // listener on Expo. This is not a claim of iOS/Android process-suspension coverage.
  await page.evaluate(hidden => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: hidden ? 'hidden' : 'visible' });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
}

async function nextFreshResponse(page: Page, suffix: string) {
  // Match a newly STARTED request, never an older in-flight response that could
  // have read consent before the mutation completed.
  const request = await page.waitForRequest(r => r.method() === 'GET' && r.url().endsWith(suffix));
  const response = await request.response();
  expect(response?.status()).toBe(200);
  return response!.json();
}

async function holdResponse(page: Page, code: string) {
  let release!: () => void, arrived!: () => void, failed!: (error: unknown) => void, finished!: () => void;
  const gate = new Promise<void>(r => { release = r; });
  const ready = new Promise<void>((resolve, reject) => { arrived = resolve; failed = reject; });
  const done = new Promise<void>(r => { finished = r; });
  const pattern = `**/api/rooms/${code}/accomplishments`;
  let held = false;
  let deliveryError: unknown;
  const handler = async (route: Route) => {
    if (held) return route.continue();
    held = true;
    try {
      // Playwright's API replay is outside the browser's Clerk cookie/handshake
      // processing. Authenticate the replay with this same session's real token,
      // exactly as the native API client does; never replace auth with fixtures.
      const token = await page.evaluate(() => (window as unknown as { Clerk: BrowserClerk }).Clerk.session?.getToken());
      if (!token) throw new Error('Cannot delay a comparison without a real authenticated session.');
      const response = await route.fetch({ headers: { ...route.request().headers(), authorization: `Bearer ${token}` } });
      expect(response.status()).toBe(200);
      const payload = await response.json();
      expect(payload.players.length).toBeGreaterThan(0);
      arrived();
      await gate;
      try { await route.fulfill({ response }); }
      catch (error) {
        // Cancelling an unmounted query is the desired behavior.
        if (!/closed|cancel|abort|Invalid InterceptionId/i.test(String(error))) throw error;
      }
    } catch (error) { deliveryError = error; failed(error); }
    finally { finished(); }
  };
  await page.route(pattern, handler);
  return {
    ready,
    release: async () => {
      release(); await done; await page.unroute(pattern, handler);
      if (deliveryError) throw deliveryError;
    },
    unblock: () => release(),
  };
}

async function fixture(browser: Browser, baseURL: string, mobile: boolean) {
  const accounts = await comparisonAccounts();
  const contexts: BrowserContext[] = [];
  const create = async (id: string) => {
    const context = await browser.newContext({ baseURL, viewport: { width: 400, height: 720 } });
    contexts.push(context);
    const page = await context.newPage();
    await login(page, id, await accounts.ticket(id));
    return page;
  };
  let a: Page | undefined, b: Page | undefined, code: string | undefined;
  // API setup runs from the web origin even for Expo, preserving origin checks
  // and normal HttpOnly guest cookies. The mobile apps use the same real accounts.
  const apiOrigin = process.env.LUDI_TEST_BASE_URL ?? `https://${process.env.REPLIT_DEV_DOMAIN}`;
  let setupA: Page | undefined, setupB: Page | undefined;
  const setupPage = async (id: string) => {
    const context = await browser.newContext({ baseURL: apiOrigin });
    contexts.push(context);
    const page = await context.newPage();
    await login(page, id, await accounts.ticket(id));
    return page;
  };
  const cleanup = async () => {
    try {
      if (code) {
        // Dedicated setup sessions survive sign-out/account-switch test actions.
        for (const page of [setupB, setupA]) if (page) {
          await api(page, `/api/rooms/${code}/accomplishment-sharing`, 'PUT', { enabled: false });
        }
        if (setupB) await api(setupB, `/api/rooms/${code}/action`, 'POST', { type: 'leave' });
        if (setupA) await api(setupA, `/api/rooms/${code}/action`, 'POST', { type: 'leave' });
      }
    } finally {
      await Promise.all(contexts.map(c => c.close()));
      await accounts.cleanup();
    }
  };
  try {
    setupA = await setupPage(accounts.sharer);
    setupB = await setupPage(accounts.viewer);
    const created = await api<{ code: string }>(setupA, '/api/rooms', 'POST', { name: 'Privacy sharer', capacity: 2 });
    code = created.code;
    await api(setupB, `/api/rooms/${code}/join`, 'POST', { name: 'Privacy viewer' });
    a = await create(accounts.sharer);
    b = await create(accounts.viewer);
    const sharer = await select(a, mobile, code), viewer = await select(b, mobile, code);
    await sharer.enable.click();
    await expect(sharer.revoke).toBeVisible();
    await expect(viewer.players).toHaveCount(1);
    await expect(viewer.players.first()).toContainText('Privacy sharer');
    await expect(viewer.status).toHaveText('You are not sharing at this table');
    return { a, b, code, sharer, viewer, accounts, setupA, cleanup };
  } catch (error) { await cleanup(); throw error; }
}

test('another device revokes while open; resume discards a delayed pre-revocation summary', async ({ browser, baseURL }, info) => {
  const mobile = info.project.name === 'comparison-mobile';
  const f = await fixture(browser, baseURL!, mobile);
  let held: Awaited<ReturnType<typeof holdResponse>> | undefined;
  try {
    // A's account is open on a second device: consent changes there, B stays open.
    const saved = f.a.waitForResponse(r => r.request().method() === 'PUT' && r.url().endsWith(`/api/rooms/${f.code}/accomplishment-sharing`) && r.status() === 200);
    await f.sharer.revoke.click();
    await saved;
    expect((await nextFreshResponse(f.b, `/api/rooms/${f.code}/accomplishments`)).players).toEqual([]);
    await expect(f.viewer.players).toHaveCount(0);
    await f.sharer.enable.click();
    await expect(f.viewer.players).toHaveCount(1);
    held = await holdResponse(f.b, f.code);
    await held.ready;
    await lifecycle(f.b, true);
    await expect(f.viewer.panel).toHaveCount(0);
    await f.sharer.revoke.click();
    await held.release();
    held = undefined;
    await lifecycle(f.b, false);
    await expect(f.viewer.panel).toBeVisible();
    await expect(f.viewer.players).toHaveCount(0);
    // A subsequent successful refresh must still contain no revoked player.
    expect((await nextFreshResponse(f.b, `/api/rooms/${f.code}/accomplishments`)).players).toEqual([]);
    await expect(f.viewer.players).toHaveCount(0);
  } finally { held?.unblock(); await f.cleanup(); }
});

test('delayed summaries never repopulate after sign-out or a different account signs in', async ({ browser, baseURL }, info) => {
  const mobile = info.project.name === 'comparison-mobile';
  const f = await fixture(browser, baseURL!, mobile);
  let held: Awaited<ReturnType<typeof holdResponse>> | undefined;
  try {
    const instance = await f.b.evaluate(() => {
      const id = crypto.randomUUID();
      (window as unknown as { comparisonDocumentInstance: string }).comparisonDocumentInstance = id;
      return id;
    });
    held = await holdResponse(f.b, f.code);
    await held.ready;
    await signOutInPlace(f.b, instance);
    await expect(f.viewer.panel).toHaveCount(0);
    await held.release();
    held = undefined;
    await sameDocument(f.b, instance);
    await expect(f.viewer.players).toHaveCount(0);
    await expect(f.viewer.room).toHaveCount(0);
    // Reopen B, then keep a second old response in flight across a real switch
    // to an account with NO table membership. No navigation resets QueryClient.
    await activate(f.b, f.accounts.viewer, await f.accounts.ticket(f.accounts.viewer));
    await sameDocument(f.b, instance);
    await select(f.b, mobile, f.code);
    await expect(f.viewer.players).toHaveCount(1);
    held = await holdResponse(f.b, f.code);
    await held.ready;
    await signOutInPlace(f.b, instance);
    await activate(f.b, f.accounts.unlinked, await f.accounts.ticket(f.accounts.unlinked));
    await sameDocument(f.b, instance);
    await expect(f.viewer.panel).toHaveCount(0);
    const nextRooms = nextFreshResponse(f.b, '/api/me/accomplishment-rooms');
    await held.release();
    held = undefined;
    await sameDocument(f.b, instance);
    expect((await nextRooms).codes).toEqual([]);
    await expect(f.viewer.room).toHaveCount(0);
    await expect(f.viewer.panel).toHaveCount(0);
    await expect(f.viewer.players).toHaveCount(0);
    // An independent request also confirms that the new account is an outsider.
    const status = await f.b.evaluate(async path => {
      const token = await (window as unknown as { Clerk: BrowserClerk }).Clerk.session!.getToken();
      return (await fetch(path, { headers: { Authorization: `Bearer ${token}` } })).status;
    }, `/api/rooms/${f.code}/accomplishments`);
    expect(status).toBe(403);
  } finally { held?.unblock(); await f.cleanup(); }
});
