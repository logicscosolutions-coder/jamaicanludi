import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { comparisonAccounts } from '../../../api-server/tests/support/comparison-accounts';
import { arrangeMilestoneMove, cleanupMilestoneData } from '../../../api-server/tests/support/milestone-ui';

interface Clerk {
  loaded: boolean;
  user: { id: string } | null;
  session: { getToken(): Promise<string | null> } | null;
  client: { signIn: { create(input: { strategy: 'ticket'; ticket: string }): Promise<{ createdSessionId: string | null }> } };
  setActive(input: { session: string }): Promise<void>;
  signOut(callback: () => void): Promise<void>;
}
type TestWindow = Window & { Clerk: Clerk; milestoneDocument?: string; milestoneNotices?: string[] };
// RN Web places testID on a wrapper; target the actual accessible input.
const toggle = (page: Page) => page.getByRole('switch', { name: 'At-table milestone messages', exact: true });

async function activate(page: Page, user: string, ticket: string) {
  await page.waitForFunction(() => (window as unknown as TestWindow).Clerk?.loaded);
  await page.evaluate(async ({ ticket }) => {
    const clerk = (window as unknown as TestWindow).Clerk;
    const result = await clerk.client.signIn.create({ strategy: 'ticket', ticket });
    if (!result.createdSessionId) throw new Error('No real Clerk session was created.');
    await clerk.setActive({ session: result.createdSessionId });
  }, { ticket });
  await expect.poll(() => page.evaluate(() => (window as unknown as TestWindow).Clerk.user?.id)).toBe(user);
}

async function ready(page: Page) {
  await page.waitForFunction(() => {
    const c = (window as unknown as TestWindow).Clerk;
    return c?.loaded && !!c.session;
  });
}

async function api<T>(page: Page, path: string, method = 'GET', body?: unknown): Promise<T> {
  await ready(page);
  return page.evaluate(async ({ path, method, body }) => {
    const token = await (window as unknown as TestWindow).Clerk.session!.getToken();
    if (!token) throw new Error('Setup requires a real authenticated session.');
    const response = await fetch(path, {
      method, credentials: 'include',
      headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (!response.ok) throw new Error(`${method} ${path}: ${response.status}`);
    return response.json();
  }, { path, method, body }) as Promise<T>;
}

async function openSettings(page: Page, mobile: boolean) {
  if (mobile) {
    if (!new URL(page.url()).pathname.endsWith('/settings')) await page.goto('/settings');
  } else {
    const opener = page.getByTestId('open-account-settings');
    await expect(opener).toBeVisible();
    if (!(await toggle(page).isVisible())) await opener.click();
  }
  await expect(toggle(page)).toBeVisible();
}

async function save(page: Page, enabled: boolean) {
  const response = page.waitForResponse(r => r.url().endsWith('/api/me/settings') && r.request().method() === 'PATCH', { timeout: 20000 });
  await toggle(page).click();
  const saved = await response;
  expect(saved.status()).toBe(200);
  expect(await saved.json()).toEqual({ milestoneMessagesEnabled: enabled });
  await expect(toggle(page)).toBeChecked({ checked: enabled });
}

async function switchAccount(page: Page, mobile: boolean, user: string, ticket: string) {
  const sentinel = await page.evaluate(() => {
    const id = crypto.randomUUID();
    (window as unknown as TestWindow).milestoneDocument = id;
    return id;
  });
  await page.evaluate(() => (window as unknown as TestWindow).Clerk.signOut(() => {}));
  await expect.poll(() => page.evaluate(() => (window as unknown as TestWindow).Clerk.user?.id ?? null)).toBeNull();
  await expect(toggle(page)).toHaveCount(0);
  await activate(page, user, ticket);
  await openSettings(page, mobile);
  expect(await page.evaluate(() => (window as unknown as TestWindow).milestoneDocument)).toBe(sentinel);
}

async function watchNotices(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as TestWindow;
    w.milestoneNotices = [];
    // Capture transient notices too, not just a snapshot after the fade-out timer.
    new MutationObserver(() => {
      const text = document.querySelector('[data-testid="milestone-notice"]')?.textContent;
      if (text) w.milestoneNotices!.push(text);
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
  });
}

async function noNotices(page: Page) {
  await expect(page.getByTestId('milestone-notice')).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as TestWindow).milestoneNotices)).toEqual([]);
}

async function freshSettings(page: Page, enabled: boolean) {
  // A newly started request, not an older response computed before the save.
  const request = await page.waitForRequest(r => r.url().endsWith('/api/me/settings') && r.method() === 'GET', { timeout: 20000 });
  const response = await request.response();
  expect(response?.status()).toBe(200);
  expect(await response!.json()).toEqual({ milestoneMessagesEnabled: enabled });
}

async function move(page: Page, mobile: boolean, code: string, award?: string) {
  const reply = page.waitForResponse(r => r.url().endsWith(`/api/rooms/${code}/action`) &&
    r.request().postDataJSON()?.type === 'move', { timeout: 20000 });
  if (mobile) {
    // The prepared board has exactly one legal move: Piece 1 plays it directly.
    await page.getByTestId('select-piece-0').click();
  } else {
    await page.getByTestId('panel-move-list').locator('summary').click();
    await page.getByTestId('button-move-0-0').click();
  }
  const response = await reply;
  expect(response.status()).toBe(200);
  const payload = await response.json();
  expect(payload.milestoneAnnouncements.map((a: { id: string }) => a.id)).toEqual(award ? [award] : []);
}

test('muting follows the account across clients; badges survive and only future awards announce', async ({ browser }, info) => {
  const { web, mobile, writerMobile } = info.project.metadata as { web: string; mobile: string; writerMobile: boolean };
  const accounts = await comparisonAccounts();
  const contexts: BrowserContext[] = [];
  let code: string | undefined;
  async function session(browser: Browser, url: string, user: string) {
    const context = await browser.newContext({ baseURL: url, viewport: { width: 400, height: 800 } });
    contexts.push(context);
    const page = await context.newPage();
    await page.goto('/');
    await activate(page, user, await accounts.ticket(user));
    return page;
  }
  try {
    const writer = await session(browser, writerMobile ? mobile : web, accounts.sharer);
    const reader = await session(browser, writerMobile ? web : mobile, accounts.sharer);
    const opponent = await session(browser, web, accounts.viewer);
    await openSettings(writer, writerMobile);
    await openSettings(reader, !writerMobile);
    await expect(toggle(writer)).toBeChecked();
    await expect(toggle(reader)).toBeChecked();
    await save(writer, false);
    // Reader stays mounted; its normal account polling must show the change.
    await expect(toggle(reader)).not.toBeChecked();
    for (const [page, isMobile] of [[writer, writerMobile], [reader, !writerMobile]] as const) {
      await page.reload();
      await ready(page);
      await openSettings(page, isMobile);
      await expect(toggle(page)).not.toBeChecked();
      await switchAccount(page, isMobile, accounts.unlinked, await accounts.ticket(accounts.unlinked));
      await expect(toggle(page)).toBeChecked();
      await switchAccount(page, isMobile, accounts.sharer, await accounts.ticket(accounts.sharer));
      await expect(toggle(page)).not.toBeChecked();
    }

    const created = await api<{ code: string }>(reader, '/api/rooms', 'POST', { name: 'Milestone learner', capacity: 2 });
    code = created.code;
    await api(opponent, `/api/rooms/${code}/join`, 'POST', { name: 'Milestone opponent' });
    await api(reader, `/api/rooms/${code}/action`, 'POST', { type: 'start' });
    await arrangeMilestoneMove(code, accounts.sharer, 'kill');
    await reader.goto(`/room/${code}`);
    await ready(reader);
    await freshSettings(reader, false);
    await watchNotices(reader);
    await move(reader, !writerMobile, code);
    await noNotices(reader);
    const earned = await api<{ milestones: { id: string; earnedAt: string | null }[]; summary: { points: number } }>(reader, '/api/me/accomplishments');
    expect(earned.milestones.find(m => m.id === 'kills-1')?.earnedAt).toBeTruthy();
    expect(earned.summary.points).toBeGreaterThan(0);

    // Keep both settings screens and both room screens open while two real
    // authenticated sessions issue conflicting, successful writes.
    const readerSettings = await reader.context().newPage();
    await readerSettings.goto('/');
    await ready(readerSettings);
    await expect.poll(() => readerSettings.evaluate(() => (window as unknown as TestWindow).Clerk.user?.id)).toBe(accounts.sharer);
    await openSettings(readerSettings, !writerMobile);
    await expect(toggle(writer)).not.toBeChecked();
    await expect(toggle(readerSettings)).not.toBeChecked();

    const writerRoom = await writer.context().newPage();
    await writerRoom.goto(`/room/${code}`);
    await ready(writerRoom);
    await expect.poll(() => writerRoom.evaluate(() => (window as unknown as TestWindow).Clerk.user?.id)).toBe(accounts.sharer);
    await freshSettings(writerRoom, false);
    await freshSettings(reader, false);
    await watchNotices(writerRoom);
    await watchNotices(reader);
    await noNotices(writerRoom);
    await noNotices(reader);

    const [mutedWrite, enabledWrite] = await Promise.all([
      api<{ milestoneMessagesEnabled: boolean }>(writer, '/api/me/settings', 'PATCH', { milestoneMessagesEnabled: false }),
      api<{ milestoneMessagesEnabled: boolean }>(readerSettings, '/api/me/settings', 'PATCH', { milestoneMessagesEnabled: true }),
    ]);
    expect(mutedWrite).toEqual({ milestoneMessagesEnabled: false });
    expect(enabledWrite).toEqual({ milestoneMessagesEnabled: true });
    const committed = await api<{ milestoneMessagesEnabled: boolean }>(reader, '/api/me/settings');
    const finalEnabled = committed.milestoneMessagesEnabled;

    await Promise.all([
      freshSettings(writer, finalEnabled),
      freshSettings(readerSettings, finalEnabled),
      freshSettings(writerRoom, finalEnabled),
      freshSettings(reader, finalEnabled),
    ]);
    await expect(toggle(writer)).toBeChecked({ checked: finalEnabled });
    await expect(toggle(readerSettings)).toBeChecked({ checked: finalEnabled });
    await noNotices(writerRoom);
    await noNotices(reader);
    expect(await api(reader, '/api/me/accomplishments')).toEqual(earned);
    await Promise.all([readerSettings.close(), writerRoom.close()]);

    // The race's winner is intentionally nondeterministic. Restore the muted
    // baseline expected by the rest of this regression before continuing.
    if (finalEnabled) await save(writer, false);
    expect(await api(reader, '/api/me/settings')).toEqual({ milestoneMessagesEnabled: false });
    await noNotices(reader);

    await reader.goto('/accomplishments');
    await expect(reader.getByTestId('milestone-kills-1')).toContainText('Earned');
    await reader.reload();
    await expect(reader.getByTestId('milestone-kills-1')).toContainText('Earned');
    await reader.goto(`/room/${code}`);
    await ready(reader);
    await freshSettings(reader, false);
    await watchNotices(reader);
    await noNotices(reader);
    await save(writer, true);
    // The room (not a settings page) must receive the other device's save.
    await freshSettings(reader, true);
    await noNotices(reader);
    expect(await api(reader, '/api/me/accomplishments')).toEqual(earned);
    // Repeating the muted milestone cannot announce it after re-enabling.
    await arrangeMilestoneMove(code, accounts.sharer, 'kill');
    await reader.reload();
    await ready(reader);
    await freshSettings(reader, true);
    await watchNotices(reader);
    await move(reader, !writerMobile, code);
    await noNotices(reader);
    await arrangeMilestoneMove(code, accounts.sharer, 'heaven');
    await reader.reload();
    await ready(reader);
    await freshSettings(reader, true);
    await watchNotices(reader);
    await move(reader, !writerMobile, code, 'heaven-1');
    await expect(reader.getByTestId('milestone-notice')).toContainText('Heaven');
    await expect(reader.getByTestId('milestone-notice')).not.toContainText('Back to base!');
    await reader.getByTestId('dismiss-milestone').click();
    await reader.reload();
    await ready(reader);
    await freshSettings(reader, true);
    await watchNotices(reader);
    await noNotices(reader);
    await reader.goto('/accomplishments');
    for (const id of ['kills-1', 'heaven-1']) await expect(reader.getByTestId(`milestone-${id}`)).toContainText('Earned');
  } finally {
    await Promise.all(contexts.map(context => context.close()));
    try { await cleanupMilestoneData([accounts.sharer, accounts.viewer, accounts.unlinked], code); }
    finally { await accounts.cleanup(); }
  }
});
