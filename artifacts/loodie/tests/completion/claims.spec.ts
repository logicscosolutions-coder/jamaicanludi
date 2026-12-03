import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { build } from 'vite';
import { fileURLToPath } from 'node:url';
import type { Transition } from './harness';

const url = '/tests/completion/harness.html';
async function open(context: BrowserContext, path = url) {
  const page = await context.newPage();
  await page.goto(path);
  await page.waitForFunction(() => !!window.completionHarness);
  return page;
}
const attempts = (page: Page) => page.evaluate(() => window.completionHarness.attempts());
const report = (page: Page, transition: Transition) =>
  page.evaluate(t => window.completionHarness.report(t), transition);

const barriers = new WeakMap<BrowserContext, { size: number; waiting: (() => void)[] }>();
async function race(context: BrowserContext, pages: Page[], transition: Transition) {
  // Both documents reach a barrier before entering the actual storage code.
  // No claim implementation or IndexedDB operation is replaced.
  let barrier = barriers.get(context);
  if (!barrier) {
    barrier = { size: pages.length, waiting: [] };
    barriers.set(context, barrier);
    const current = barrier;
    await context.exposeBinding('completionRaceReady', () => new Promise<void>(resolve => {
      current.waiting.push(resolve);
      if (current.waiting.length === current.size) {
        const waiting = current.waiting.splice(0);
        waiting.forEach(release => release());
      }
    }));
  }
  barrier.size = pages.length;
  await Promise.all(pages.map(page => page.evaluate(async t => {
    await window.completionRaceReady();
    await window.completionHarness.report(t);
  }, transition)));
}

test('same-origin tabs claim each milestone once, retain claims on reload, and count fresh resets', async ({ context }) => {
  const pages = await Promise.all([open(context), open(context)]);
  expect(new URL(pages[0].url()).origin).toBe(new URL(pages[1].url()).origin);
  const round = await pages[0].evaluate(() => window.completionHarness.makeRound());
  expect(round.first.after.status).toBe('playing');
  expect(round.final.after.status).toBe('finished');
  for (const transition of [round.first, round.final]) await race(context, pages, transition);
  const expected = [
    { name: 'ludi_first_place', data: { player_count: 3, mode: 'practice', has_cpu: true, outcome: 'normal', table_type: 'practice' } },
    { name: 'ludi_first_place', data: { player_count: 3, mode: 'practice', table_type: 'practice', has_cpu: true, outcome: 'normal' } },
    { name: 'ludi_game_completed', data: { player_count: 3, mode: 'practice', has_cpu: true, outcome: 'normal', table_type: 'practice' } },
    { name: 'ludi_game_completed', data: { player_count: 3, mode: 'practice', table_type: 'practice', has_cpu: true, outcome: 'normal' } },
  ];
  const all = (await Promise.all(pages.map(attempts))).flat();
  expect(all.sort((a, b) => a.name.localeCompare(b.name))).toEqual(expected);
  const keys = await pages[0].evaluate(() => window.completionHarness.keys());
  expect(keys.sort()).toEqual(expected.map(e => `${round.first.after.players[0].id}:${e.name}`).sort());

  await Promise.all(pages.map(async page => {
    await page.reload();
    await page.waitForFunction(() => !!window.completionHarness);
  }));
  for (const transition of [round.first, round.final]) await race(context, pages, transition);
  // Restoring a completed save is not a new transition.
  await report(pages[0], { before: round.final.after, after: round.final.after });
  expect((await Promise.all(pages.map(attempts))).flat()).toEqual([]);
  expect(await pages[1].evaluate(() => window.completionHarness.keys())).toEqual(keys);

  // A normal reset uses fresh engine-generated IDs, not a fabricated claim key.
  const reset = await pages[1].evaluate(() => window.completionHarness.makeRound());
  expect(reset.first.after.players[0].id).not.toBe(round.first.after.players[0].id);
  for (const transition of [reset.first, reset.final]) await race(context, pages, transition);
  const resetAttempts = (await Promise.all(pages.map(attempts))).flat();
  expect(resetAttempts.sort((a, b) => a.name.localeCompare(b.name))).toEqual(expected);
  expect(await pages[0].evaluate(() => window.completionHarness.keys())).toHaveLength(4);
});

test('simultaneous first-place and completion receipts cannot be duplicated by racing tabs', async ({ context }) => {
  const pages = await Promise.all([open(context), open(context), open(context)]);
  // Repeated distinct rounds exercise both first-open creation and existing stores.
  for (let i = 0; i < 8; i++) {
    const { first } = await pages[0].evaluate(() => window.completionHarness.makeRound(2));
    await race(context, pages, first);
  }
  const all = (await Promise.all(pages.map(attempts))).flat();
  for (const name of ['ludi_first_place', 'ludi_game_completed'])
    expect(all.filter(a => a.name === name)).toHaveLength(8);
  expect(await pages[0].evaluate(() => window.completionHarness.keys())).toHaveLength(16);
});

test('browser-denied IndexedDB suppresses reporting without changing the committed game', async ({ context }) => {
  // Real browser storage policy: a sandbox without allow-same-origin has an
  // opaque origin and IndexedDB throws SecurityError. Inline the real modules:
  // Chromium blocks opaque-origin requests to loopback before ordinary CORS.
  const bundle = await build({
    configFile: false, logLevel: 'error',
    build: {
      write: false, minify: false,
      lib: { entry: fileURLToPath(new URL('./harness.ts', import.meta.url)), name: 'CompletionFixture', formats: ['iife'] },
    },
  });
  const outputs = Array.isArray(bundle) ? bundle : 'output' in bundle ? [bundle] : [];
  const scripts = outputs.flatMap(output => output.output).filter(output => output.type === 'chunk');
  const script = scripts[0];
  if (scripts.length !== 1 || !script || script.type !== 'chunk') throw new Error('Expected one fixture JavaScript bundle');
  await context.route('**/storage-denied', async route => {
    await route.fulfill({
      contentType: 'text/html',
      headers: { 'content-security-policy': 'sandbox allow-scripts' },
      body: `<!doctype html><title>Storage-denied completion fixture</title><script>${script.code}</script>`,
    });
  });
  const page = await open(context, '/storage-denied');
  const result = await page.evaluate(async () => {
    let denied = false;
    try { window.indexedDB.open('storage-denial-probe', 1); }
    catch (error) { denied = (error as DOMException).name === 'SecurityError'; }
    const transition = window.completionHarness.makeRound(2).first;
    const snapshot = JSON.stringify(transition);
    const claimed = await window.completionHarness.claim('blocked-storage');
    await window.completionHarness.report(transition);
    return { denied, claimed, unchanged: JSON.stringify(transition) === snapshot, attempts: window.completionHarness.attempts() };
  });
  expect(result).toEqual({ denied: true, claimed: false, unchanged: true, attempts: [] });
});

test('an aborted real write transaction fails closed instead of reporting an uncommitted claim', async ({ context }) => {
  const page = await open(context);
  const result = await page.evaluate(async () => {
    const original = IDBObjectStore.prototype.add;
    IDBObjectStore.prototype.add = function (...args: Parameters<typeof original>) {
      const request = original.apply(this, args);
      this.transaction.abort();
      return request;
    };
    const transition = window.completionHarness.makeRound(2).first;
    const snapshot = JSON.stringify(transition);
    try {
      await window.completionHarness.report(transition);
      return { attempts: window.completionHarness.attempts(), unchanged: JSON.stringify(transition) === snapshot };
    } finally { IDBObjectStore.prototype.add = original; }
  });
  expect(result).toEqual({ attempts: [], unchanged: true });
  expect(await page.evaluate(() => window.completionHarness.keys())).toEqual([]);
});

for (const mode of ['throw', 'reject', 'missing'] as const) {
  test(`a ${mode} tracker never retries a durable claim after reload`, async ({ context }) => {
    const page = await open(context);
    const transition = await page.evaluate(mode => {
      window.completionHarness.installTracker(mode);
      return window.completionHarness.makeRound(2).first;
    }, mode);
    await report(page, transition);
    expect(await attempts(page)).toHaveLength(mode === 'missing' ? 0 : 2);
    expect(await page.evaluate(() => window.completionHarness.keys())).toHaveLength(2);
    await page.reload();
    await page.waitForFunction(() => !!window.completionHarness);
    await report(page, transition);
    expect(await attempts(page)).toEqual([]);
  });
}
