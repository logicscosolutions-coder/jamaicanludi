const assert = require("node:assert/strict");
const { test } = require("node:test");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { createRequire } = require("node:module");
const ts = require("typescript");

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.document = undefined;
const root = resolve(__dirname, "../..");
const ui = names => Object.fromEntries(names.map(name => [name, name]));

// Render the real pages AND comparison controls with real React/Query state.
// Replace only platform/auth dependencies and the API boundary; no server
// authentication or origin checks are bypassed in application code.
function load(file, deps, localRequire) {
  const filename = resolve(root, file);
  const { outputText } = ts.transpileModule(readFileSync(filename, "utf8"), {
    fileName: filename,
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  });
  const module = { exports: {} };
  new Function("require", "module", "exports", outputText)(name => {
    if (Object.hasOwn(deps, name)) return deps[name];
    if (name === "react" || name === "react/jsx-runtime") return localRequire(name);
    throw new Error(`Unmocked import ${name} in ${filename}`);
  }, module, module.exports);
  return module.exports;
}

for (const platform of ["web", "mobile"]) {
  const web = platform === "web";
  const dir = web ? "artifacts/loodie" : "artifacts/ludi-mobile";
  const localRequire = createRequire(resolve(root, dir, "package.json"));
  const React = localRequire("react");
  const { act, create } = localRequire("react-test-renderer");
  const query = localRequire("@tanstack/react-query");

  async function mount(t, progress = "error") {
    const env = { userId: "alice", loaded: true, progress, rejectRevoke: false };
    const requests = [];
    let completeRevoke;
    const qc = new query.QueryClient({ defaultOptions: { mutations: { retry: false } } });
    t.mock.property(globalThis, "document", {
      title: "Ludi", visibilityState: "visible",
      addEventListener() {}, removeEventListener() {},
      head: { querySelector: () => null, append() {} },
      createElement: () => ({ getAttribute: () => null, setAttribute() {}, remove() {} }),
    });
    const a = {
      summary: { points: 0, earned: 0, total: 0, level: 1 },
      milestones: [], streaks: {}, totals: {},
      daily: { resetAt: "2026-12-04T05:00:00Z", week: [], goals: [] },
    };
    const api = {
      getGetMyAccomplishmentsQueryKey: () => ["/me/accomplishments"],
      useGetMyAccomplishments: () => ({
        isLoading: env.progress === "loading",
        isError: ["error", "expired"].includes(env.progress),
        error: { status: env.progress === "expired" ? 401 : 500, message: "Progress unavailable" },
        data: env.progress === "ready" ? a : undefined,
        refetch() {},
      }),
      getGetMyAccomplishmentRoomsQueryKey: () => ["/me/accomplishment-rooms"],
      useGetMyAccomplishmentRooms: () => ({ isError: true, error: { message: "Tables unavailable" } }),
      getGetRoomAccomplishmentsQueryKey: code => [`/rooms/${code}/accomplishments`],
      getSetRoomAccomplishmentSharingMutationKey: () => ["share"],
      useRevokeAllAccomplishmentSharing: () => query.useMutation({
        mutationFn: () => {
          requests.push(env.userId);
          return new Promise((resolve, reject) => {
            completeRevoke = () => env.rejectRevoke ? reject(new Error("Revoke unavailable")) : resolve();
          });
        },
      }),
    };
    const deps = {
      "@workspace/api-client-react": api,
      "@tanstack/react-query": query,
    };
    if (web) Object.assign(deps, {
      wouter: ui(["Link"]),
      "lucide-react": ui(["ArrowLeft", "Award", "Check", "Crown", "Flame", "Lock", "RefreshCw", "ScrollText", "EyeOff", "Share2", "Users"]),
      "@/components/site-header": ui(["SiteHeader"]),
      "@/hooks/use-account": { useAccount: () => !env.loaded ? { kind: "loading" } : env.userId ? { kind: "signed-in", userId: env.userId } : { kind: "signed-out" } },
      "@/components/auth/clerk-config": { signInHref: () => "/auth" },
      "@/lib/game": { errorMessage: e => e.message, errorStatus: e => e.status },
      "@/accomplishments.css": {},
    });
    else Object.assign(deps, {
      "react-native": { ...ui(["Pressable", "Text", "View"]), AppState: { currentState: "active", addEventListener: () => ({ remove() {} }) } },
      "@clerk/expo": { useAuth: () => ({ userId: env.userId, isSignedIn: !!env.userId, isLoaded: env.loaded }) },
      "expo-router": { useRouter: () => ({}) },
      "@expo/vector-icons": ui(["Ionicons"]),
      "@/components/ui": ui(["Button", "Card", "Copy", "Notice", "Page", "Row"]),
      "@/hooks/useColors": { useColors: () => ({}) },
      "@/lib/device": { errorText: e => e.message },
    });
    const { TableComparison } = load(`${dir}/${web ? "src/components/table-comparison" : "components/TableComparison"}.tsx`, deps, localRequire);
    deps[web ? "@/components/table-comparison" : "@/components/TableComparison"] = { TableComparison };
    const { default: Screen } = load(`${dir}/${web ? "src/pages" : "screens"}/accomplishments.tsx`, deps, localRequire);
    let renderer;
    const render = async () => act(() => {
      const tree = React.createElement(query.QueryClientProvider, { client: qc }, React.createElement(Screen));
      if (renderer) renderer.update(tree);
      else renderer = create(tree);
    });
    await render();
    t.after(async () => { await act(() => renderer.unmount()); qc.clear(); });
    const find = id => renderer.root.findAll(n => n.props[web ? "data-testid" : "testID"] === (web ? `button-cmp-${id}` : `cmp-${id}`));
    return {
      env, requests, render,
      panels: () => renderer.root.findAllByType(TableComparison),
      has: text => JSON.stringify(renderer.toJSON()).includes(text),
      click: async id => { await act(() => find(id)[0].props[web ? "onClick" : "onPress"]()); },
      hasButton: id => find(id).length === 1,
      async finish() {
        await act(async () => {
          completeRevoke();
          await new Promise(resolve => setTimeout(resolve, 10));
        });
      },
    };
  }

  for (const progress of ["loading", "error", "expired", "ready"]) {
    test(`${platform}: ${progress} progress never blocks confirmed revoke-all`, async t => {
      const h = await mount(t, progress);
      assert.equal(h.panels().length, 1, "exactly one privacy panel");
      await h.click("revoke-all");
      assert.deepEqual(h.requests, [], "opening confirmation does not revoke");
      await h.click("cancel-all");
      assert.deepEqual(h.requests, [], "cancelling does not revoke");
      await h.click("revoke-all");
      await h.click("confirm-all");
      assert.deepEqual(h.requests, ["alice"]);
      assert.equal(h.has("Removed your existing table sharing permissions."), false, "no premature success");
      await h.finish();
      assert.equal(h.has("Removed your existing table sharing permissions."), true);
    });
  }

  test(`${platform}: progress failure preserves confirmation and revoke failure can be retried`, async t => {
    const h = await mount(t, "loading");
    await h.click("revoke-all");
    h.env.progress = "error";
    await h.render();
    assert.equal(h.hasButton("confirm-all"), true, "progress transition did not remount controls");
    h.env.rejectRevoke = true;
    await h.click("confirm-all");
    await h.finish();
    assert.equal(h.has("Could not confirm that all sharing stopped."), true);
    assert.equal(h.has("Removed your existing table sharing permissions."), false);
    h.env.rejectRevoke = false;
    await h.click("confirm-all");
    await h.finish();
    assert.equal(h.has("Removed your existing table sharing permissions."), true);
  });

  test(`${platform}: account checks gate controls and account changes clear confirmation`, async t => {
    const h = await mount(t);
    await h.click("revoke-all");
    h.env.userId = "bob";
    await h.render();
    assert.equal(h.hasButton("revoke-all"), true);
    assert.equal(h.hasButton("confirm-all"), false);
    h.env.userId = null;
    await h.render();
    assert.equal(h.panels().length, 0);
    h.env.loaded = false;
    h.env.userId = "alice";
    await h.render();
    assert.equal(h.panels().length, 0);
    assert.deepEqual(h.requests, []);
  });
}
