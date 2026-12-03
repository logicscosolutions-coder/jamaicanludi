import { expect, test as base, type Page } from '@playwright/test';
import { createGame, publicGame } from '@workspace/ludi-engine';

// Literal storage keys/values deliberately test the persisted browser contract.
const preferenceKey = 'loodie:preferred-corner-color:v1';
const red = '#e2493d';
const green = '#22965d';
const gold = '#e8b936';
const preserved = {
  'loodie:practice:v1': '{"version":1,"regressionSentinel":"existing practice bytes"}',
  'loodie:rooms:v1': '{"version":1,"codes":["SAVED1"]}',
  'loodie:name': 'Returning player',
};
const select = (page: Page) => page.getByRole('combobox', { name: 'Preferred corner colour' });
const status = (page: Page) => page.getByTestId('text-color-preference-status');
const warning = (page: Page) => page.getByTestId('text-color-preference-error');

const test = base.extend<{ protectExistingData: void }>({
  protectExistingData: [async ({ context, baseURL }, use) => {
    if (!baseURL) throw new Error('A running web preview is required.');
    await context.addCookies([{ name: 'loodie_guest', value: 'preference-regression-guest',
      url: baseURL, httpOnly: true, sameSite: 'Lax' }]);
    const cookies = await context.cookies();
    // Seed once per isolated context, never again on reload or in the second tab.
    await context.addInitScript(({ preserved }) => {
      if (localStorage.getItem('preference-regression-seeded')) return;
      for (const [key, value] of Object.entries(preserved)) localStorage.setItem(key, value);
      localStorage.setItem('preference-regression-seeded', 'yes');
    }, { preserved });
    const game = createGame('PREFER', 'Invite host', 4, 'fixture-host');
    const room = { ...publicGame(game, 'unseated-visitor'), revision: 1 };
    const originalRoom = JSON.stringify(room);
    const writes: string[] = [];
    // No real room service is used. Fail closed on ALL attempted API writes,
    // including an accidental join, create, leave or colour action.
    await context.route('**/api/**', async route => {
      const request = route.request();
      if (request.method() !== 'GET') {
        writes.push(`${request.method()} ${new URL(request.url()).pathname}`);
        await route.abort('blockedbyclient');
      } else if (new URL(request.url()).pathname === '/api/rooms/PREFER') {
        await route.fulfill({ json: room });
      } else {
        await route.fulfill({ status: 404, json: { error: 'Isolated preference test' } });
      }
    });
    await use();
    expect(writes, 'Changing a browser preference must not mutate online membership').toEqual([]);
    expect(JSON.stringify(room), 'The invite host and assigned seats stay unchanged').toBe(originalRoom);
    // The auth SDK may create its own development cookies during page load.
    // Check the actual existing guest-seat identity, not unrelated SDK cookies.
    const guest = (await context.cookies()).filter(cookie => cookie.name === 'loodie_guest');
    expect(guest.length === 1 && JSON.stringify(guest) === JSON.stringify(cookies),
      'Preference controls must not replace or remove the guest-seat identity').toBe(true);
    for (const page of context.pages()) {
      if (!page.url().startsWith(baseURL)) continue;
      expect(await page.evaluate(keys => Object.fromEntries(
        keys.map(key => [key, localStorage.getItem(key)])), Object.keys(preserved)),
      'Preference operations must preserve practice, shortcuts and nickname byte-for-byte').toEqual(preserved);
    }
  }, { auto: true }],
});

async function expectPreference(page: Page, color: string, text: string) {
  await expect(select(page)).toHaveValue(color);
  await expect(status(page)).toContainText(text);
}

async function stored(page: Page) {
  return page.evaluate(key => localStorage.getItem(key), preferenceKey);
}

test('home saves immediately, survives reload and mode changes, and No preference removes only its key', async ({ page }) => {
  // The preference UI is local; unrelated SDK/assets must not hold navigation
  // open across these repeated reloads. The assertions wait for the real UI.
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expectPreference(page, '', 'No colour preference');
  await select(page).selectOption({ label: 'Green' });
  await expectPreference(page, green, 'request Green');
  expect(await stored(page)).toBe(green);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expectPreference(page, green, 'request Green');
  await page.getByTestId('tab-join').click();
  await expectPreference(page, green, 'request Green');
  await select(page).selectOption({ label: 'Gold' });
  expect(await stored(page)).toBe(gold);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expectPreference(page, gold, 'request Gold');
  await select(page).selectOption({ label: 'No preference' });
  await expectPreference(page, '', 'No colour preference');
  expect(await stored(page)).toBeNull();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expectPreference(page, '', 'No colour preference');
  await expect(warning(page)).toHaveCount(0);
});

test('a fresh direct invite uses the saved preference before joining and persists its own changes', async ({ page, context }) => {
  // Seed before first navigation: this tab must not need a visit to Home.
  await context.addInitScript(({ key, color }) => {
    if (!localStorage.getItem('invite-preference-seeded')) {
      localStorage.setItem(key, color);
      localStorage.setItem('invite-preference-seeded', 'yes');
    }
  }, { key: preferenceKey, color: red });
  await page.goto('/room/PREFER', { waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('form-join')).toBeVisible();
  await expectPreference(page, red, 'taken by Invite host');
  await expect(page.getByTestId('list-seated')).toContainText('1 of 4 seated');
  await select(page).selectOption({ label: 'Green' });
  await expectPreference(page, green, 'request Green');
  expect(await stored(page)).toBe(green);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expectPreference(page, green, 'request Green');
  await select(page).selectOption({ label: 'No preference' });
  expect(await stored(page)).toBeNull();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expectPreference(page, '', 'No colour preference');
  await expect(page.getByTestId('button-join')).toBeEnabled();
  await expect(page.getByTestId('list-seated')).toContainText('1 of 4 seated');
});

test('real storage events update mounted home and invite controls in both directions without reloading', async ({ page, context }) => {
  await page.goto('/');
  const invite = await context.newPage();
  await invite.goto('/room/PREFER');
  await expect(select(page)).toHaveValue('');
  await expect(select(invite)).toHaveValue('');
  // A document sentinel proves updates did not rely on navigation/remounting.
  for (const tab of [page, invite]) await tab.evaluate(() => {
    document.documentElement.setAttribute('data-preference-document', 'original');
  });
  await select(page).selectOption({ label: 'Green' });
  await expectPreference(invite, green, 'request Green');
  await select(invite).selectOption({ label: 'Gold' });
  await expectPreference(page, gold, 'request Gold');
  await select(page).selectOption({ label: 'No preference' });
  await expectPreference(invite, '', 'No colour preference');
  expect(await stored(invite)).toBeNull();
  await select(invite).selectOption({ label: 'Green' });
  await expectPreference(page, green, 'request Green');
  await select(invite).selectOption({ label: 'No preference' });
  await expectPreference(page, '', 'No colour preference');
  for (const tab of [page, invite]) {
    await expect(tab.locator('html')).toHaveAttribute('data-preference-document', 'original');
    await expect(warning(tab)).toHaveCount(0);
  }
});

for (const path of ['/', '/room/PREFER']) {
  for (const operation of ['getItem', 'setItem', 'removeItem'] as const) {
    test(`${path}: ${operation} failure shows a warning and keeps entry usable`, async ({ page, context }) => {
      await context.addInitScript(({ key, operation, color }) => {
        if (!localStorage.getItem('failure-preference-seeded')) {
          localStorage.setItem(key, color);
          localStorage.setItem('failure-preference-seeded', 'yes');
        }
        // Fail ONLY the preference operation. Other saved data remains readable.
        const original = Storage.prototype[operation];
        Object.defineProperty(Storage.prototype, operation, { configurable: true,
          value: function (this: Storage, target: string, ...args: string[]) {
            if (this === window.localStorage && target === key) {
              throw new DOMException('Preference storage blocked for regression test', 'SecurityError');
            }
            return Reflect.apply(original, this, [target, ...args]);
          } });
      }, { key: preferenceKey, operation, color: red });
      await page.goto(path);
      if (operation === 'getItem') {
        await expectPreference(page, '', 'No colour preference');
        await expect(warning(page)).toHaveText('This browser cannot read your colour preference. You can still enter a table.');
        await expect(warning(page)).toBeVisible();
        await page.reload();
        await expect(warning(page)).toBeVisible();
      } else {
        await expect(select(page)).toHaveValue(red);
        const clearing = operation === 'removeItem';
        await select(page).selectOption({ label: clearing ? 'No preference' : 'Green' });
        await expectPreference(page, clearing ? '' : green, clearing ? 'No colour preference' : 'request Green');
        await expect(warning(page)).toHaveText('This browser could not save the preference. Your choice applies only to this visit; other saved data was not changed.');
        await expect(warning(page)).toBeVisible();
        await expect(warning(page)).toHaveAttribute('role', 'alert');
        expect(await stored(page), 'The failed write must leave the previous persisted value intact').toBe(red);
        await page.reload();
        await expectPreference(page, red, path === '/' ? 'request Red' : 'taken by Invite host');
        await expect(warning(page)).toHaveCount(0);
      }
      if (operation === 'getItem') await expect(warning(page)).toHaveAttribute('role', 'alert');
      await expect(select(page)).toBeEnabled();
      await expect(page.getByTestId(path === '/' ? 'button-submit-home' : 'button-join')).toBeEnabled();
    });
  }
}
