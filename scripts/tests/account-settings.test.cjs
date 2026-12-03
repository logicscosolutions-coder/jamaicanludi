const assert = require("node:assert/strict");
const { test } = require("node:test");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { createRequire } = require("node:module");
const ts = require("typescript");

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const root = resolve(__dirname, "../..");
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};

// Run production components, generated hooks, HTTP parser and QueryClient.
// Only the transport and native host environment are controlled boundaries.
function load(file, deps, localRequire) {
  const filename = resolve(root, file);
  const { outputText } = ts.transpileModule(readFileSync(filename, "utf8"), {
    fileName: filename,
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  });
  const module = { exports: {} };
  new Function("require", "module", "exports", outputText)((name) => {
    if (Object.hasOwn(deps, name)) return deps[name];
    if (["react", "react/jsx-runtime"].includes(name)) return localRequire(name);
    throw new Error(`Unmocked import ${name} in ${filename}`);
  }, module, module.exports);
  return module.exports;
}

for (const platform of ["web", "mobile"]) {
  const dir = `artifacts/${platform === "web" ? "loodie" : "ludi-mobile"}`;
  const localRequire = createRequire(resolve(root, dir, "package.json"));
  const React = localRequire("react");
  const { act, create } = localRequire("react-test-renderer");
  const query = localRequire("@tanstack/react-query");
  const transport = load("lib/api-client-react/src/custom-fetch.ts", {}, localRequire);
  const api = load("lib/api-client-react/src/generated/api.ts", {
    "@tanstack/react-query": query, "../custom-fetch": transport,
  }, localRequire);
  const native = Object.fromEntries([
    "ActivityIndicator", "Pressable", "Text", "TextInput", "View", "RefreshControl", "Switch",
  ].map(name => [name, name]));
  native.Platform = { OS: "ios" };
  native.StyleSheet = { create: value => value };
  const ui = platform === "mobile" ? load(`${dir}/components/ui.tsx`, {
    "react-native": native,
    "react-native-safe-area-context": { useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) },
    "expo-router": { useRouter: () => ({}) },
    "@expo/vector-icons": { Ionicons: "Ionicons" },
    "@/hooks/useColors": { useColors: () => ({}) },
    "./KeyboardAwareScrollViewCompat": { KeyboardAwareScrollViewCompat: "ScrollView" },
  }, localRequire) : null;
  const { AccountSettings } = load(`${dir}/${platform === "web" ? "src/" : ""}components/${platform === "web" ? "auth/" : ""}account-settings.tsx`, {
    "@tanstack/react-query": query,
    "@workspace/api-client-react": api,
    "@/lib/game": { errorMessage: error => error.message },
    "@/lib/device": { errorText: error => error.message },
    "react-native": native, "./ui": ui,
  }, localRequire);
  const text = node => typeof node === "string" ? node :
    (node?.children || []).map(text).join("");

  async function mount(t, { loadFails = false } = {}) {
    let account = "alice", renderer;
    const saved = { alice: true, bob: false };
    const gets = [], patches = [], delayedGets = new Map();
    const qc = new query.QueryClient({
      defaultOptions: { queries: { retryDelay: 0, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } },
    });
    // Each request captures identity at dispatch, just as an authenticated server
    // does. Delayed deliveries never consult the later active identity.
    t.mock.method(globalThis, "fetch", async (url, options) => {
      assert.equal(url, "/api/me/settings");
      const user = account;
      if (options.method === "GET") {
        gets.push({ user, signal: options.signal });
        if (delayedGets.has(user)) {
          const delivery = delayedGets.get(user);
          delayedGets.delete(user);
          delivery.value = saved[user];
          return delivery.promise;
        }
        if (loadFails) return Response.json({ message: "Settings unavailable" }, { status: 503 });
        return Response.json({ milestoneMessagesEnabled: saved[user] });
      }
      assert.equal(options.method, "PATCH");
      assert.equal(new Headers(options.headers).get("content-type"), "application/json");
      const body = JSON.parse(options.body);
      assert.deepEqual(Object.keys(body), ["milestoneMessagesEnabled"]);
      const request = { ...deferred(), user, body };
      patches.push(request);
      return request.promise;
    });
    const element = () => React.createElement(query.QueryClientProvider, { client: qc },
      React.createElement(AccountSettings, { userId: account }));
    await act(() => { renderer = create(element()); });
    t.after(async () => { await act(() => renderer.unmount()); qc.clear(); });
    const nodes = predicate => renderer.root.findAll(node => typeof node.type === "string" && predicate(node));
    const button = title => nodes(node => platform === "web"
      ? node.type === "button" && text(node) === title
      : node.type === "Pressable" && text(node) === title)[0];
    const toggle = () => nodes(node => platform === "web"
      ? node.props["data-testid"] === "milestone-messages-toggle"
      : node.props.testID === "milestone-messages-toggle")[0];
    const h = {
      saved, gets, patches, qc, button, toggle,
      get body() { return text(renderer.toJSON()); },
      alerts: () => nodes(node => (node.props.role || node.props.accessibilityRole) === "alert"),
      value: () => toggle()?.props[platform === "web" ? "checked" : "value"],
      async until(check) {
        for (let i = 0; i < 100; i++) {
          if (check()) return;
          await act(async () => { await new Promise(resolve => setTimeout(resolve, 5)); });
        }
        assert.ok(check(), `Condition did not settle: ${h.body}`);
      },
      async press(title, times = 1) {
        const control = button(title);
        assert.ok(control, `Missing ${title} button`);
        assert.ok(!control.props.disabled, `${title} must be usable`);
        await act(() => {
          for (let i = 0; i < times; i++) (control.props.onClick || control.props.onPress)();
        });
      },
      async change(value, times = 1) {
        const control = toggle();
        assert.ok(control && !control.props.disabled, "settings control must be usable");
        const onChange = () => platform === "web"
          ? control.props.onChange({ target: { checked: value } })
          : control.props.onValueChange(value);
        await act(() => { for (let i = 0; i < times; i++) onChange(); });
        await h.until(() => patches.length > 0);
      },
      async settle(index, outcome) {
        const p = patches[index];
        await act(() => {
          if (outcome !== "fail") saved[p.user] = p.body.milestoneMessagesEnabled;
          if (outcome === "lost") p.reject(new TypeError("Connection lost after commit"));
          else p.resolve(outcome === "fail"
            ? Response.json({ message: "Save unavailable" }, { status: 503 })
            : Response.json({ milestoneMessagesEnabled: saved[p.user] }));
        });
      },
      async switchTo(user) {
        account = user;
        await act(() => renderer.update(element()));
        await h.until(() => h.value() !== undefined);
      },
      async remount() {
        await act(() => renderer.unmount());
        await act(() => { renderer = create(element()); });
        await h.until(() => h.value() === saved[account]);
      },
      recoverLoad() { loadFails = false; },
      failLoad() { loadFails = true; },
      delayGet(user) {
        const delivery = deferred();
        delayedGets.set(user, delivery);
        return delivery;
      },
      key: user => [...api.getGetMySettingsQueryKey(), user],
    };
    if (loadFails) await h.until(() => h.alerts().length > 0);
    else await h.until(() => h.value() !== undefined);
    return h;
  }

  test(`${platform}: failed initial GET has accessible error and usable retry without writes`, async t => {
    const h = await mount(t, { loadFails: true });
    assert.match(text(h.alerts()[0]), /Settings could not load/);
    assert.equal(h.gets.length, 2, "initial GET uses only the configured single retry");
    assert.equal(h.toggle(), undefined, "no invented default preference on load failure");
    assert.doesNotMatch(h.body, /Saved\./);
    h.recoverLoad();
    await h.press("Retry settings");
    await h.until(() => h.value() === true);
    assert.equal(h.alerts().length, 0);
    assert.equal(h.patches.length, 0);
  });

  test(`${platform}: failed PATCH retains saved choice, announces error and retries the intended value once`, async t => {
    const h = await mount(t);
    await h.change(false, 3);
    assert.equal(h.patches.length, 1, "same-event rapid changes must be locked");
    await h.until(() => h.toggle().props.disabled);
    assert.match(h.body, /Saving…/);
    assert.doesNotMatch(h.body, /Saved\./);
    await h.settle(0, "fail");
    await h.until(() => h.alerts().length > 0);
    assert.equal(h.value(), true);
    assert.match(text(h.alerts()[0]), /Could not confirm the save/);
    assert.doesNotMatch(h.body, /Saved\./);
    await h.press("Retry save", 3);
    await h.until(() => h.patches.length === 2);
    assert.equal(h.patches.length, 2, "rapid retry clicks must create only one additional write");
    assert.equal(h.patches[1].body.milestoneMessagesEnabled, false);
    await h.settle(1, "success");
    await h.until(() => h.value() === false && h.body.includes("Saved."));
    assert.equal(h.alerts().length, 0);
    await h.remount();
    assert.equal(h.value(), false);
    assert.doesNotMatch(h.body, /Saved\./, "mounting is not a new save");
  });

  for (const recovery of ["reload", "retry", "remount"]) {
    test(`${platform}: committed PATCH with lost response reconciles by ${recovery} without false success`, async t => {
      const h = await mount(t);
      await h.change(false);
      await h.settle(0, "lost");
      await h.until(() => h.alerts().length > 0);
      assert.equal(h.saved.alice, false, "server committed the preference");
      assert.equal(h.value(), true, "unconfirmed response cannot optimistically claim success");
      assert.doesNotMatch(h.body, /Saved\./);
      if (recovery === "reload") {
        await h.press("Reload settings");
        await h.until(() => h.value() === false && h.alerts().length === 0);
        assert.equal(h.patches.length, 1, "reconciliation is read-only");
        assert.doesNotMatch(h.body, /Saved\./);
      } else if (recovery === "retry") {
        await h.press("Retry save");
        await h.until(() => h.patches.length === 2);
        assert.equal(h.patches[1].body.milestoneMessagesEnabled, false, "retry sets the value; it never toggles server state");
        await h.settle(1, "success");
        await h.until(() => h.value() === false && h.body.includes("Saved."));
      } else {
        await h.remount();
        assert.equal(h.value(), false);
        assert.doesNotMatch(h.body, /Saved\./);
      }
    });
  }

  test(`${platform}: failed reconciliation retains accessible errors and a usable read retry`, async t => {
    const h = await mount(t);
    await h.change(false);
    await h.settle(0, "lost");
    await h.until(() => h.alerts().length > 0);
    h.failLoad();
    await h.press("Reload settings");
    await h.until(() => h.alerts().some(node => text(node).includes("Settings could not load")));
    assert.equal(h.value(), true);
    assert.equal(h.toggle().props.disabled, true, "unknown saved state must not accept writes");
    assert.doesNotMatch(h.body, /Saved\./);
    h.recoverLoad();
    await h.press("Retry settings");
    await h.until(() => h.value() === false && h.alerts().length === 0);
    assert.equal(h.patches.length, 1);
    assert.doesNotMatch(h.body, /Saved\./);
  });

  test(`${platform}: delayed GET for former account cannot populate the current account cache`, async t => {
    const h = await mount(t);
    const delivery = h.delayGet("alice");
    let refetch;
    await act(() => { refetch = h.qc.refetchQueries({ queryKey: h.key("alice") }); });
    assert.equal(delivery.value, true, "GET captured the former account's value");
    await h.switchTo("bob");
    h.qc.removeQueries({ queryKey: h.key("alice") });
    await act(async () => {
      delivery.resolve(Response.json({ milestoneMessagesEnabled: delivery.value }));
      await refetch;
    });
    assert.equal(h.value(), false);
    assert.equal(h.qc.getQueryData(h.key("bob")).milestoneMessagesEnabled, false);
    assert.equal(h.qc.getQueryData(h.key("alice")), undefined);
    assert.equal(h.patches.length, 0);
    assert.doesNotMatch(h.body, /Saved\.|Could not confirm/);
  });

  for (const outcome of ["success", "fail", "lost"]) {
    test(`${platform}: late ${outcome} from former account neither repopulates its cleared cache nor affects new account`, async t => {
      const h = await mount(t);
      await h.change(false);
      await h.switchTo("bob");
      h.qc.removeQueries({ queryKey: h.key("alice") });
      assert.equal(h.value(), false);
      assert.doesNotMatch(h.body, /Saving…|Saved\.|Could not confirm/);
      await h.change(true, 3);
      await h.until(() => h.patches.length === 2);
      assert.deepEqual(h.patches.map(p => p.user), ["alice", "bob"]);
      await h.settle(1, "success");
      await h.until(() => h.value() === true && h.body.includes("Saved."));
      await h.settle(0, outcome);
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 10)); });
      assert.equal(h.qc.getQueryData(h.key("alice")), undefined, "old completion must not recreate evicted account data");
      assert.equal(h.qc.getQueryData(h.key("bob")).milestoneMessagesEnabled, true);
      assert.equal(h.value(), true);
      assert.equal(h.alerts().length, 0);
      await h.switchTo("alice");
      await h.until(() => h.value() === h.saved.alice);
      assert.doesNotMatch(h.body, /Saving…|Saved\.|Could not confirm/);
    });
  }
}
