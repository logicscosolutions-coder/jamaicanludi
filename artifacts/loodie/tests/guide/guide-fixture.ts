import { expect, test as base, type Locator, type Page } from '@playwright/test';

export const PRACTICE_KEY = 'loodie:practice:v1';

declare global {
  interface Window {
    guideTestEntropy: { values: number[]; calls: number };
  }
}

export const test = base.extend<{ isolatedPractice: void }>({
  isolatedPractice: [async ({ page }, use) => {
    const mutations: string[] = [];
    // Block before sending, but still fail: a stray mutation must never reach a real table.
    await page.route('**/api/**', async route => {
      const request = route.request();
      if (/\/api\/(?:rooms|quick-match)(?:\/|$)/.test(new URL(request.url()).pathname)
        && !['GET', 'HEAD', 'OPTIONS'].includes(request.method())) {
        mutations.push(`${request.method()} ${new URL(request.url()).pathname}`);
        await route.abort('blockedbyclient');
      } else await route.continue();
    });
    // Only replace explicitly queued single-word entropy samples. The app still rolls
    // through the production engine; UUIDs and all unrelated randomness remain real.
    await page.addInitScript(() => {
      const original = crypto.getRandomValues.bind(crypto);
      window.guideTestEntropy = { values: [], calls: 0 };
      crypto.getRandomValues = function <T extends ArrayBufferView>(array: T): T {
        if (array instanceof Uint32Array && array.length === 1 && window.guideTestEntropy.values.length) {
          array[0] = window.guideTestEntropy.values.shift()!;
          window.guideTestEntropy.calls++;
          return array;
        }
        return original(array);
      };
    });
    try {
      await page.goto('/demo');
      await expect(page.getByTestId('button-start-guide')).toBeVisible();
      await use();
    } finally {
      expect(mutations, 'local lessons and practice must never mutate an online room').toEqual([]);
    }
  }, { auto: true }],
});

export async function press(page: Page, target: Locator) {
  if (await page.evaluate(() => navigator.maxTouchPoints > 0)) await target.tap();
  else await target.click();
}

export const savedPractice = (page: Page) => page.evaluate(key => localStorage.getItem(key), PRACTICE_KEY);

export async function title(page: Page, text: string) {
  await expect(page.getByTestId('text-guide-title')).toHaveText(text);
  await expect(page.getByTestId('text-game-error')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    'lesson must not overflow the phone horizontally').toBe(true);
}

export async function startGuide(page: Page) {
  await press(page, page.getByTestId('button-start-guide'));
  await title(page, 'Roll a six to leave base');
  await expect(page.getByTestId('panel-dice')).toHaveCSS('position', 'static');
  await expect(page.getByTestId('die-0')).toHaveCount(0);
  await expect(page.locator('[data-testid^="destination-"]')).toHaveCount(0);
}

export async function rollGuide(page: Page) {
  await press(page, page.getByTestId('button-roll'));
  await title(page, 'Bring a piece onto the board');
  await expect(page.getByTestId('die-0')).toHaveAttribute('data-value', '6');
  await expect(page.getByTestId('die-1')).toHaveAttribute('data-value', '3');
}

export async function selectPiece(page: Page) {
  const piece = page.getByTestId('token-0-0');
  await expect(piece).toHaveAccessibleName('You, piece 1, select a move');
  await press(page, piece);
  await expect(page.getByTestId('button-clear-piece')).toBeVisible();
}

export async function move(page: Page, destination: number, nextTitle: string) {
  const piece = page.getByTestId('token-0-0');
  const before = await piece.evaluate(el => getComputedStyle(el).transform);
  await selectPiece(page);
  const target = page.getByTestId(`destination-${destination}`);
  await expect(page.locator('[data-testid^="destination-"]')).toHaveCount(1);
  await expect(target).toHaveAttribute('role', 'button');
  await expect(target).toHaveAccessibleName(/piece 1/i);
  // Exercise the real SVG hit region, not dispatchEvent or a forced click.
  // Put it near the top of a short phone viewport where sticky guide controls
  // used to cover destinations. elementFromPoint also catches invisible overlays.
  await target.evaluate(el => el.scrollIntoView({ block: 'start' }));
  await page.evaluate(() => window.scrollBy(0, -24));
  await expect.poll(() => target.evaluate(el => {
    const box = el.getBoundingClientRect();
    const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
    return hit !== null && el.contains(hit);
  }), { message: 'destination centre must be tappable, not hidden under guide controls' }).toBe(true);
  await press(page, target);
  await title(page, nextTitle);
  await expect.poll(() => piece.evaluate(el => getComputedStyle(el).transform)).not.toBe(before);
  await expect(page.locator('[data-testid^="destination-"]')).toHaveCount(0);
  await expect(page.getByTestId('button-clear-piece')).toHaveCount(0);
}

export async function next(page: Page, nextTitle: string) {
  await press(page, page.getByTestId('button-guide-next'));
  await title(page, nextTitle);
}

export type Intermediate = 'second' | 'capture' | 'home';

export async function reach(page: Page, stage: Intermediate) {
  await rollGuide(page);
  await move(page, 1, 'Use the other die');
  if (stage === 'second') return;
  await move(page, 4, 'Both dice used');
  await next(page, 'Capture a single opponent');
  if (stage === 'capture') return;
  await move(page, 11, 'Captured!');
  await next(page, 'Two pieces make a block');
  await move(page, 11, 'Your block is protecting this square');
  await next(page, 'Follow your arrow toward Heaven');
  await move(page, 53, 'Straight through the arrow');
  await next(page, 'Bring a piece home');
}

export async function resumeRandomPractice(page: Page) {
  await expect(page.getByTestId('panel-practice-guide')).toHaveCount(0);
  await expect(page.getByTestId('banner-demo')).toContainText('Random dice and computers');
  await expect(page.getByTestId('button-resume')).toBeVisible();
  await press(page, page.getByTestId('button-resume'));
  // Known entropy gives 2 and 5, different from the guide's fixed 6 and 3.
  // This proves the engine consumes its random source again without flaky
  // assertions about two genuinely random rolls happening to be different.
  await page.evaluate(() => { window.guideTestEntropy = { values: [1, 4], calls: 0 }; });
  await press(page, page.getByTestId('button-roll'));
  await expect(page.getByTestId('die-0')).toHaveAttribute('data-value', '2');
  await expect(page.getByTestId('die-1')).toHaveAttribute('data-value', '5');
  await press(page, page.getByTestId('button-pause')); // Stop the next CPU before it rolls.
  expect(await page.evaluate(() => window.guideTestEntropy)).toEqual({ values: [], calls: 2 });
  const saved = JSON.parse((await savedPractice(page))!);
  expect(saved.state.dice).toEqual([2, 5]);
  expect(saved.state.players.every((p: { pieces: number[] }) => p.pieces.every(n => n === -1))).toBe(true);
}
