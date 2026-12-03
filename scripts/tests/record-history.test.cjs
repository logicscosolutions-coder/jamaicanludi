const assert = require("node:assert/strict");
const { test } = require("node:test");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { createRequire } = require("node:module");
const ts = require("typescript");
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const root = resolve(__dirname, "../..");
const localRequire = createRequire(resolve(root, "artifacts/loodie/package.json"));
const React = localRequire("react");
const { act, create } = localRequire("react-test-renderer");
const query = localRequire("@tanstack/react-query");
function load(file, deps) {
  const filename = resolve(root, file);
  const { outputText } = ts.transpileModule(readFileSync(filename, "utf8"), {
    fileName: filename, compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  });
  const module = { exports: {} };
  new Function("require", "module", "exports", outputText)((name) => {
    if (Object.hasOwn(deps, name)) return deps[name];
    if (["react", "react/jsx-runtime"].includes(name)) return localRequire(name);
    throw new Error(`Unmocked import ${name}`);
  }, module, module.exports);
  return module.exports;
}
const transport = load("lib/api-client-react/src/custom-fetch.ts", {});
const api = load("lib/api-client-react/src/generated/api.ts", {
  "@tanstack/react-query": query, "../custom-fetch": transport,
});
const hooks = load("artifacts/loodie/src/hooks/use-record-history.ts", {
  "@tanstack/react-query": query, "@workspace/api-client-react": api,
});
const text = node => typeof node === "string" ? node : (node?.children || []).map(text).join("");
const deferred = () => {
  let resolve;
  const promise = new Promise(yes => { resolve = yes; });
  return { promise, resolve };
};
function result(i, owner = "alice") {
  return { roundId: `${owner}-${i}`, roomCode: "SYNTHETIC", startedAt: "2026-01-01", securedAt: i % 5 === 4 ? null : "2026-01-02",
    playerCount: 4, hasCpu: i % 2 === 1, tableFinished: i % 5 !== 4,
    place: i % 5 === 0 ? 1 : i % 5 === 2 ? 4 : null,
    finishKind: ["home", "forfeit-win", "last", "forfeited", "unfinished"][i % 5],
    displayName: `Private ${owner}`, color: "#e2493d" };
}
async function mount(t, { empty = false, firstFails = false } = {}) {
  let account = { kind: "signed-in", userId: "alice" }, renderer;
  let failOlder = false, delayed = null;
  const requests = [];
  const qc = new query.QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } });
  const { default: Page } = load("artifacts/loodie/src/pages/my-record.tsx", {
    "@workspace/api-client-react": api, "@/hooks/use-record-history": hooks,
    wouter: { Link: "a" }, "lucide-react": Object.fromEntries(["ArrowLeft", "Award", "Bot", "Lock", "RefreshCw", "Users"].map(k => [k, k])),
    "@/components/site-header": { SiteHeader: "Header" },
    "@/hooks/use-account": { useAccount: () => account },
    "@/components/auth/clerk-config": { signInHref: () => "/sign-in" },
    "@/lib/game": { colorOf: () => ({ fill: "red" }), errorMessage: e => e?.message || "Unavailable", errorStatus: e => e?.status },
  });
  t.mock.method(globalThis, "fetch", async (url, options) => {
    const owner = account.userId, parsed = new URL(url, "http://fixture");
    assert.equal(parsed.pathname, "/api/me/record");
    assert.ok([...parsed.searchParams.keys()].every(key => key === "cursor"), "identity is never sent as query input");
    const cursor = parsed.searchParams.get("cursor"), offset = Number(cursor || 0);
    requests.push({ owner, cursor, signal: options.signal });
    if (cursor && delayed) {
      const waiting = delayed; delayed = null;
      return waiting.promise;
    }
    if ((cursor && failOlder) || (!cursor && firstFails)) return Response.json({ error: "Please retry" }, { status: 503 });
    const count = empty ? 0 : owner === "alice" ? 65 : 1;
    return Response.json({
      summary: { matchesPlayed: count, normalWins: 13, podiumFinishes: 13, completedFinishes: 13, forfeitWins: 13, unfinishedMatches: 13 },
      achievements: [{ id: "test", title: "Lifetime badge", description: "All results", target: 100, progress: count, earnedAt: null }],
      recentResults: Array.from({ length: Math.min(30, Math.max(0, count - offset)) }, (_, i) => result(i + offset, owner)),
      nextCursor: offset + 30 < count ? String(offset + 30) : null,
    });
  });
  const render = () => React.createElement(query.QueryClientProvider, { client: qc }, React.createElement(Page));
  await act(async () => { renderer = create(render()); });
  t.after(async () => { await act(async () => { renderer.unmount(); }); qc.clear(); });
  const find = id => renderer.root.findAllByProps({ "data-testid": id })[0];
  const until = async predicate => {
    for (let i = 0; i < 100; i++) {
      if (predicate()) return;
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 5)); });
    }
    assert.fail("UI state did not settle");
  };
  return {
    qc, requests, find, until, text: () => text(renderer.toJSON()),
    click: async id => { await act(async () => { find(id).props.onClick(); }); },
    setOlderFailure: value => { failOlder = value; },
    setFirstFailure: value => { firstFails = value; },
    delay: () => { delayed = deferred(); return delayed; },
    switch: async userId => {
      account = userId ? { kind: "signed-in", userId } : { kind: "signed-out" };
      await act(async () => { renderer.update(render()); });
    },
  };
}

test("older results preserve lifetime figures, table types, outcomes, retry and end states", async t => {
  const h = await mount(t);
  await h.until(() => h.find("state-record-ready"));
  assert.match(h.text(), /30 results loaded/);
  assert.match(h.text(), /65 of 100 so far/);
  for (const label of ["1st place", "Won by forfeit", "last remaining", "Forfeited", "Unfinished"]) assert.ok(h.text().includes(label), label);
  await h.click("tab-results-cpu");
  assert.ok(h.find("row-result-alice-1"));
  assert.equal(h.find("row-result-alice-0"), undefined);
  h.setOlderFailure(true);
  await h.click("button-load-older-results");
  await h.until(() => h.find("state-results-error"));
  assert.match(h.text(), /30 results loaded/);
  assert.ok(h.find("row-result-alice-1"), "failure retains existing results");
  h.setOlderFailure(false);
  await h.click("button-results-retry");
  await h.until(() => h.text().includes("60 results loaded"));
  assert.equal(h.find("state-results-error"), undefined);
  assert.match(text(h.find("stat-matchesPlayed")), /65/);
  assert.match(h.text(), /65 of 100 so far/);
  await h.click("button-load-older-results");
  await h.until(() => h.find("state-results-end"));
  assert.match(h.text(), /65 results loaded/);
  assert.equal(h.find("button-load-older-results"), undefined);
  await h.click("tab-results-human");
  assert.ok(h.find("row-result-alice-64"));
  assert.equal(h.requests.filter(r => r.cursor === "60").length, 1);
});

test("loading older results disables repeat requests and account switch aborts and clears old pages", async t => {
  const h = await mount(t);
  await h.until(() => h.find("state-record-ready"));
  const late = h.delay();
  await h.click("button-load-older-results");
  await h.until(() => h.find("button-load-older-results").props.disabled);
  assert.match(text(h.find("button-load-older-results")), /Loading older/);
  const pending = h.requests.at(-1);
  await h.switch("bob");
  await h.until(() => h.find("row-result-bob-0"));
  assert.equal(pending.signal.aborted, true);
  assert.ok(h.qc.getQueryCache().getAll().every(q => !q.queryKey.includes("alice")));
  await act(async () => { late.resolve(Response.json({ recentResults: [result(31)], nextCursor: null })); });
  assert.ok(!h.text().includes("Private alice"));
  assert.equal(h.find("row-result-alice-31"), undefined);
  await h.switch(null);
  assert.ok(h.find("state-record-signed-out"));
  assert.ok(h.qc.getQueryCache().getAll().every(q => !q.queryKey.includes("bob")));
  assert.ok(!h.text().includes("Private bob"));
});

test("empty accounts have a clear empty state and no load button", async t => {
  const h = await mount(t, { empty: true });
  await h.until(() => h.find("state-results-empty"));
  assert.match(h.text(), /No verified rounds yet/);
  assert.match(h.text(), /No older results yet/);
  assert.equal(h.find("button-load-older-results"), undefined);
});

test("initial failure can be retried without changing accounts", async t => {
  const h = await mount(t, { firstFails: true });
  await h.until(() => h.find("state-record-error"));
  h.setFirstFailure(false);
  await h.click("button-record-retry");
  await h.until(() => h.find("state-record-ready"));
  assert.match(h.text(), /30 results loaded/);
});
