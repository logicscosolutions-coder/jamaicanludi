const assert = require("node:assert/strict");
const { test } = require("node:test");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { createRequire } = require("node:module");
const ts = require("typescript");

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.document = undefined;
globalThis.window = undefined;
globalThis.localStorage = undefined;
const root = resolve(__dirname, "../..");
const award = (id = "first-move", earnedAt = "2026-12-02T12:00:00Z") => ({
  id, earnedAt, title: id,
});
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};

// Execute the actual TS/TSX source with real React hooks. Only external screen
// dependencies (auth, network, native UI) are replaced; unknown imports fail.
function load(file, deps, localRequire) {
  const filename = resolve(root, file);
  const { outputText } = ts.transpileModule(readFileSync(filename, "utf8"), {
    fileName: filename,
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  });
  const module = { exports: {} };
  new Function("require", "module", "exports", outputText)((name) => {
    if (Object.hasOwn(deps, name)) return deps[name];
    if (name === "react" || name === "react/jsx-runtime") return localRequire(name);
    throw new Error(`Unmocked import ${name} in ${filename}`);
  }, module, module.exports);
  return module.exports;
}

for (const platform of ["web", "mobile"]) {
  const dir = platform === "web" ? "artifacts/loodie" : "artifacts/ludi-mobile";
  const localRequire = createRequire(resolve(root, dir, "package.json"));
  const React = localRequire("react");
  const { act, create } = localRequire("react-test-renderer");
  const hookPath = `${dir}/${platform === "web" ? "src/" : ""}hooks/use-milestone-announcements.ts`;
  const { useMilestoneAnnouncements } = load(hookPath, {}, localRequire);

  async function mountHook(t, scope = "alice:ROOMAA", active = true, enabled = true, focused = true) {
    let result, renderer;
    function Probe(props) {
      result = useMilestoneAnnouncements(props.scope, props.active, props.enabled, props.focused);
      return null;
    }
    await act(() => { renderer = create(React.createElement(Probe, { scope, active, enabled, focused })); });
    t.after(async () => { await act(() => renderer.unmount()); });
    return {
      get result() { return result; },
      async render(scope, active = true, enabled = true, focused = true) {
        await act(() => renderer.update(React.createElement(Probe, { scope, active, enabled, focused })));
      },
      async receive(awards) { await act(() => result.receive(awards)); },
      async dismiss() { await act(() => result.dismiss()); },
      async unmount() { await act(() => renderer.unmount()); },
    };
  }

  test(`${platform}: duplicates use both ID and timestamp; dismissal never replays`, async t => {
    const h = await mountHook(t);
    await h.receive(undefined);
    await h.receive([]);
    assert.deepEqual(h.result.awards, []);
    const first = award();
    await h.receive([first, { ...first }]);
    await h.receive([{ ...first }]);
    assert.deepEqual(h.result.awards, [first]);
    const later = award(first.id, "2026-12-03T12:00:00Z");
    const other = award("first-kill");
    await h.receive([later, other]);
    assert.deepEqual(h.result.awards, [first, later, other]);
    await h.dismiss();
    await h.render("alice:ROOMAA", false);
    await h.render("alice:ROOMAA", true);
    await h.receive([first, later, other]);
    assert.deepEqual(h.result.awards, []);
  });

  test(`${platform}: expiry is 6500ms and repeated delivery does not extend it`, async t => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const h = await mountHook(t);
    await h.receive([award()]);
    await act(() => t.mock.timers.tick(4000));
    await h.receive([award()]);
    await act(() => t.mock.timers.tick(2499));
    assert.equal(h.result.awards.length, 1);
    await act(() => t.mock.timers.tick(1));
    assert.deepEqual(h.result.awards, []);
    await h.receive([award()]);
    assert.deepEqual(h.result.awards, []);
  });

  test(`${platform}: a former account's pending response never reaches another account`, async t => {
    const h = await mountHook(t);
    const oldReceive = h.result.receive;
    await h.receive([award("already-visible")]);
    await h.render("bob:ROOMAA");
    assert.deepEqual(h.result.awards, []);
    await act(() => oldReceive([award("alice-private")]));
    assert.deepEqual(h.result.awards, []);
    await h.receive([award("bob-private")]);
    assert.deepEqual(h.result.awards.map(a => a.id), ["bob-private"]);
    await h.render(null);
    await act(() => oldReceive([award("signed-out")]));
    assert.deepEqual(h.result.awards, []);
  });

  for (const boundary of ["account", "room", "background"]) {
    test(`${platform}: pending callbacks stay invalid after ${boundary} changes away and back`, async t => {
      const h = await mountHook(t);
      const receive = h.result.receive;
      await h.render(boundary === "account" ? "bob:ROOMAA" :
        boundary === "room" ? "alice:ROOMBB" : "alice:ROOMAA", boundary !== "background");
      await h.render("alice:ROOMAA");
      await act(() => receive([award("late")]));
      assert.deepEqual(h.result.awards, []);
      await h.receive([award("new-request")]);
      assert.equal(h.result.awards[0].id, "new-request");
    });
  }

  test(`${platform}: background clears visible notices and consumes deliveries without replay`, async t => {
    const h = await mountHook(t);
    await h.receive([award("visible")]);
    const pending = h.result.receive;
    await h.render("alice:ROOMAA", false);
    assert.deepEqual(h.result.awards, []);
    await act(() => pending([award("hidden")]));
    await h.receive([award("hidden")]);
    await h.render("alice:ROOMAA");
    await h.receive([award("visible"), award("hidden")]);
    assert.deepEqual(h.result.awards, []);
  });

  test(`${platform}: muting clears notices and invalidates pending responses even after re-enabling`, async t => {
    const h = await mountHook(t);
    await h.receive([award("visible")]);
    const pending = h.result.receive;
    await h.render("alice:ROOMAA", true, false);
    assert.deepEqual(h.result.awards, []);
    await h.receive([award("muted")]);
    await h.render("alice:ROOMAA");
    await act(() => pending([award("late")]));
    await h.receive([award("visible"), award("muted"), award("late")]);
    assert.deepEqual(h.result.awards, []);
    await h.receive([award("fresh")]);
    assert.deepEqual(h.result.awards.map(a => a.id), ["fresh"]);
  });

  test(`${platform}: expiry from an earlier scope cannot dismiss the next account's notice`, async t => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const h = await mountHook(t);
    await h.receive([award("alice")]);
    await act(() => t.mock.timers.tick(6000));
    await h.render("bob:ROOMAA");
    await h.receive([award("bob")]);
    await act(() => t.mock.timers.tick(500));
    assert.deepEqual(h.result.awards.map(a => a.id), ["bob"]);
    await act(() => t.mock.timers.tick(6000));
    assert.deepEqual(h.result.awards, []);
  });

  test(`${platform}: unmount cleans up expiry and late responses cannot affect a new mount`, async t => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const clear = t.mock.method(globalThis, "clearTimeout");
    const old = await mountHook(t);
    await old.receive([award("old")]);
    const receive = old.result.receive;
    await old.unmount();
    assert.equal(clear.mock.callCount(), 1, "notice timer was cleared on unmount");
    const next = await mountHook(t, "bob:ROOMAA");
    await act(() => receive([award("alice-private")]));
    await next.receive([award("bob")]);
    assert.deepEqual(next.result.awards.map(a => a.id), ["bob"]);
    await act(() => t.mock.timers.tick(6500));
    assert.deepEqual(next.result.awards, []);
  });

  if (platform === "mobile") {
    for (const returnBeforeResponse of [false, true]) {
      test(`mobile hook: blur discards notices and pending callbacks${returnBeforeResponse ? " after return" : " while covered"}`, async t => {
        const h = await mountHook(t);
        await h.receive([award("visible")]);
        const pending = h.result.receive;
        await h.render("alice:ROOMAA", true, true, false);
        assert.deepEqual(h.result.awards, [], "blur clears the visible notice while device stays active");
        const covered = h.result.receive;
        if (returnBeforeResponse) await h.render("alice:ROOMAA");
        await act(() => pending([award("late")]));
        await act(() => covered([award("covered")]));
        assert.deepEqual(h.result.awards, []);
        await h.render("alice:ROOMAA");
        await h.receive([award("visible"), award("late"), award("covered")]);
        assert.deepEqual(h.result.awards, [], "return cannot replay any discarded notice");
        await h.receive([award("fresh")]);
        assert.deepEqual(h.result.awards.map(a => a.id), ["fresh"]);
      });
    }
  }

  async function mountRoom(t, options = {}) {
    const env = { user: "alice", code: "ROOMAA", active: true, enabled: true, focused: true, ...options };
    let renderer;
    const pending = [];
    let mutationObservers = 0;
    const listeners = new Set();
    const document = {
      visibilityState: "visible",
      addEventListener: (event, callback) => { assert.equal(event, "visibilitychange"); listeners.add(callback); },
      removeEventListener: (event, callback) => listeners.delete(callback),
    };
    t.mock.property(globalThis, "document", document);
    if (platform === "web") t.mock.property(globalThis, "window", { confirm: () => true });
    const room = {
      code: env.code, status: env.surface ? "lobby" : "playing", players: [{ id: "me", name: "Player", color: "red" }],
      meId: env.surface === "join" ? null : "me", hostId: "friend", revision: 1, paused: true, finishOrder: [],
      capacity: 4, recordingStatus: "guest", mode: env.quick ? "quick" : "private",
      milestoneAnnouncements: [award("poll-history")],
    };
    const writes = [];
    const navigations = [], forgotten = [], remembered = [], completions = [], removals = [];
    const qc = { setQueryData: (...args) => writes.push(args), removeQueries: args => removals.push(args) };
    const mutateAsync = args => {
      const request = deferred();
      pending.push({ ...request, args });
      return request.promise;
    };
    const api = {
      getGetMySettingsQueryKey: () => ["settings"],
      useGetMySettings: () => ({ data: { milestoneMessagesEnabled: env.enabled } }),
      getGetRoomQueryKey: code => ["room", code],
      useGetRoom: () => ({ data: { ...room, code: env.code } }),
      useRoomAction: () => {
        const [observer] = React.useState(() => mutationObservers++);
        return { mutateAsync, isPending: observer === 1 ? !!env.backgroundBusy : !!env.playerBusy };
      },
      useJoinRoom: () => ({ mutateAsync, isPending: false }),
      useLinkRoomAccount: () => ({
        mutateAsync, isPending: false,
        mutate(args, callbacks) { mutateAsync(args).then(callbacks.onSuccess, callbacks.onError); },
      }),
      useGetRelease: () => ({ data: env.release ? { downloadUrl: "https://example.test/download" } : null }),
    };
    const deps = {
      "@workspace/api-client-react": api,
      "@tanstack/react-query": { useQueryClient: () => qc },
      "@/hooks/use-milestone-announcements": { useMilestoneAnnouncements },
      "@/hooks/use-lobby-arrivals": { useLobbyArrivals: () => ({ banner: null, recentIds: new Set(), tabAlert: null, dismiss: () => {} }) },
      "@/components/table-alerts": { TableAlerts: () => null },
      "@/lib/quick": { useAccountKey: () => env.user ? `u:${env.user}` : "guest" },
    };
    const accountDeps = {
      useAccount: () => env.user ? { kind: "signed-in", userId: env.user } : { kind: "signed-out" },
    };
    const focusEffect = callback => React.useEffect(() => {
      if (env.focused) return callback();
    }, [callback, env.focused]);
    const authDeps = { useAuth: () => ({ userId: env.user, isSignedIn: !!env.user }) };
    const { useRoomVisit } = load(`${dir}/${platform === "web" ? "src/" : ""}hooks/use-room-visit.ts`, {
      "@/hooks/use-account": accountDeps, "@clerk/expo": authDeps,
      "expo-router": { useFocusEffect: focusEffect },
    }, localRequire);
    deps["@/hooks/use-room-visit"] = { useRoomVisit };
    const ui = names => Object.fromEntries(names.map(name => [name, name]));
    if (platform === "web") Object.assign(deps, {
      wouter: { useParams: () => ({ code: env.code }), useLocation: () => [null, path => navigations.push(path)], useSearch: () => "", Link: "Link" },
      "lucide-react": ui(["Home", "RefreshCw"]),
      "@/hooks/use-account": accountDeps,
      "@/hooks/use-cpu-turns": { useCpuTurns: () => null },
      "@/lib/game": { errorMessage: e => e.message, errorStatus: () => 500 },
      "@/lib/room-time": { newestRoom: (old, next) => next },
      "@/lib/saved-games": {
        rememberRoom: code => remembered.push(code), forgetRoom: code => forgotten.push(code), playerName: () => "Player",
      },
      "@/lib/analytics": { reportCompletions: value => completions.push(value) },
      "@/lib/invitation-analytics": { reportInvitationEvent() {}, joinFailureOutcome: () => "failed" },
      "@/hooks/use-invitation-visit": { useInvitationVisit() {} },
      "@/components/site-header": ui(["SiteHeader"]),
      "@/components/paint": ui(["PaintButton"]),
      "@/components/room/join-form": ui(["JoinForm"]),
      "@/components/room/lobby": ui(["Lobby"]),
      "@/components/room/game-view": ui(["GameView"]),
      "@/components/room/return-controls": ui(["ReturnControls"]),
      "@/components/color-preference": ui(["FixedGameColorPreference"]),
      "@/components/player-symbol": ui(["PlayerSymbolsControl"]),
      "@/components/room/recording-status": ui(["RecordingStatus"]),
      "@/components/open-mobile-room": ui(["OpenMobileRoom"]),
      "@/components/room/milestone-notice": ui(["MilestoneNotice"]),
      // These fixtures exercise private-room delivery, not the public-table UI.
      "@/components/quick/quick-table": ui(["QuickTable"]),
      "@/components/quick/quick-finished": ui(["QuickFinishedPanel"]),
      "@/quick.css": {},
    });
    else Object.assign(deps, {
      "react-native": { Share: { share: mutateAsync }, Linking: { openURL: mutateAsync } },
      "expo-router": { useLocalSearchParams: () => ({ code: env.code }), useRouter: () => ({ replace: path => navigations.push(path) }), useIsFocused: () => env.focused },
      "@clerk/expo": authDeps,
      "@workspace/ludi-engine": { COLORS: [] },
      "@/components/ui": ui(["Button", "Card", "Copy", "Field", "Notice", "Page", "Row"]),
      "@/components/game-table": ui(["GameTable"]),
      "@/components/milestone-notice": ui(["MilestoneNotice"]),
      "@/components/quick": ui(["QuickRoomPanel"]),
      "@/lib/device": {
        useDevice: () => ({ active: env.active, onlineReady: true, prefs: { name: "Player" },
          remember: async code => { remembered.push(code); if (env.deferStorage) await mutateAsync({ kind: "storage" }); },
          forget: async code => { forgotten.push(code); } }),
        errorText: e => e.message,
      },
      "@/lib/invite": load(`${dir}/lib/invite.ts`, {}, localRequire),
    });
    if (platform === "web" && env.surface) {
      if (env.surface === "join") {
        t.mock.property(globalThis, "localStorage", { setItem() {} });
        deps["@/components/room/join-form"] = load(`${dir}/src/components/room/join-form.tsx`, {
          ...deps,
          "lucide-react": ui(["ArrowRight", "Loader2"]),
          "@workspace/ludi-engine": { COLORS: [] },
          "@/components/ludi-board": ui(["LudiBoard"]),
          "@/components/paint": ui(["ErrorNote", "Label", "PaintButton", "PaintInput"]),
          "@/lib/game": { colorOf: () => ({ fill: "red" }), errorMessage: e => e.message },
          "@/components/color-preference": ui(["ColorPreference"]),
          "@/hooks/use-color-preference": { useColorPreference: () => ({ color: "red" }) },
          "@/lib/color-preference": { reportColorPreferenceEntry() {} },
        }, localRequire);
      } else {
        deps["@/components/room/recording-status"] = load(`${dir}/src/components/room/recording-status.tsx`, {
          ...deps, "lucide-react": ui(["Link2", "Loader2"]),
          "@/components/auth/clerk-config": { signInHref: () => "/sign-in" },
        }, localRequire);
      }
    }
    const { default: Screen } = load(`${dir}/${platform === "web" ? "src/pages/room.tsx" : "app/room/[code].tsx"}`, deps, localRequire);
    const render = async () => {
      await act(() => {
        if (renderer) renderer.update(React.createElement(Screen));
        else renderer = create(React.createElement(Screen));
      });
    };
    await render();
    t.after(async () => {
      await act(() => renderer.unmount());
      assert.equal(listeners.size, 0, "visibility listener is removed");
    });
    const game = () => renderer.root.findByType(platform === "web" ? "GameView" : "GameTable");
    return {
      env, pending, writes, navigations, forgotten, remembered, completions, removals,
      room, renderer: () => renderer,
      failureVisible: () => renderer.toJSON() !== null && renderer.root.findAll(node =>
        node.props.error === "Delayed failure" || node.children.includes("Delayed failure")).length > 0,
      async unmount() { await act(() => renderer.unmount()); },
      awards: () => game().props.milestoneNotice.props.awards,
      dismiss: async () => { await act(() => game().props.milestoneNotice.props.dismiss()); },
      render,
      start(type = "move") {
        let promise;
        act(() => { promise = game().props.act({ type, piece: 0, dice: [0] }); });
        return promise;
      },
      async interact(operation) {
        let promise;
        await act(() => {
          if (operation === "leave") {
            if (platform === "web") {
              promise = game().props.onLeave();
            } else {
              renderer.root.findAllByType("Button").find(n => n.props.title === "Permanently leave table")?.props.onPress();
            }
          } else if (platform === "web") {
            if (operation === "join") promise = renderer.root.findByType("form").props.onSubmit({ preventDefault() {} });
            else renderer.root.findByProps({ "data-testid": "button-link-seat" }).props.onClick();
          } else {
            const title = {
              join: "Join table", link: "Link my own seat to my account", share: "Invite friends",
              save: "Save & return", download: "Public download page",
            }[operation];
            renderer.root.findAllByType("Button").find(n => n.props.title === title).props.onPress();
          }
        });
        if (operation === "leave" && platform === "mobile") await act(() => {
          renderer.root.findAllByType("Button").find(n => n.props.title === "Forfeit and leave").props.onPress();
        });
        return { promise };
      },
      async settle({ promise }, fail = false, index = pending.length - 1) {
        await act(async () => {
          if (fail) pending[index].reject(new Error("Delayed failure"));
          else pending[index].resolve({ ...room, completionEvents: [{ id: "completion" }] });
          await promise;
        });
      },
      async finish(promise, awards = [award()], index = pending.length - 1) {
        await act(async () => {
          pending[index].resolve({ ...room, milestoneAnnouncements: awards });
          await promise;
        });
      },
      async active(value) {
        env.active = value;
        document.visibilityState = value ? "visible" : "hidden";
        await act(() => { for (const callback of listeners) callback(); });
        await render();
      },
    };
  }

  const visitBoundaries = ["account", "account-return", "sign-out", "room", "room-return", "unmount",
    ...(platform === "mobile" ? ["blur", "blur-return"] : [])];
  async function leaveVisit(h, boundary) {
    if (boundary === "unmount") { await h.unmount(); return; }
    if (boundary.startsWith("account")) h.env.user = "bob";
    if (boundary === "sign-out") h.env.user = null;
    if (boundary.startsWith("room")) h.env.code = "ROOMBB";
    if (boundary.startsWith("blur")) h.env.focused = false;
    await h.render();
    if (boundary.endsWith("return")) {
      h.env.user = "alice"; h.env.code = "ROOMAA"; h.env.focused = true;
      await h.render();
    }
  }
  for (const operation of ["move", "leave", "join", "link"]) {
    for (const boundary of visitBoundaries) {
      for (const fail of [false, true]) {
        test(`${platform} ${operation}: delayed ${fail ? "failure" : "success"} after ${boundary} has no visit side effects`, async t => {
          const h = await mountRoom(t, { surface: ["join", "link"].includes(operation) ? operation : undefined });
          const request = operation === "move" ? { promise: h.start() } : await h.interact(operation);
          assert.equal(h.pending.length, 1, "the real handler starts a request");
          await leaveVisit(h, boundary);
          const before = {
            writes: h.writes.length, removals: h.removals.length,
            navigations: h.navigations.length, forgotten: h.forgotten.length, remembered: h.remembered.length,
          };
          await h.settle(request, fail);
          for (const [name, count] of Object.entries(before)) assert.equal(h[name].length, count, name);
          assert.ok(!h.failureVisible(), "old errors are not displayed");
          if (operation === "move") assert.equal(await request.promise, null, "stale actions cannot signal success to callers");
          if (platform === "web" && !fail && ["move", "leave"].includes(operation)) {
            assert.deepEqual(h.completions.at(-1), [{ id: "completion" }], "completion receipts are still reported");
          }
        });
      }
    }
    test(`${platform} ${operation}: current success and failure still reach the initiating visit`, async t => {
      const h = await mountRoom(t, { surface: ["join", "link"].includes(operation) ? operation : undefined });
      const start = () => operation === "move" ? { promise: h.start() } : h.interact(operation);
      await h.settle(await start(), true);
      assert.ok(h.failureVisible(), "current error is visible");
      await h.settle(await start());
      assert.equal(h.writes.length, 1, "current response updates the cache");
      if (operation === "leave") {
        assert.deepEqual(h.navigations, ["/"]);
        assert.deepEqual(h.forgotten, ["ROOMAA"]);
      }
    });
  }

  if (platform === "mobile") test("mobile: old action completion cannot unlock a newer visit's action", async t => {
    const h = await mountRoom(t);
    const old = h.start();
    await leaveVisit(h, "account-return");
    const current = h.start();
    assert.equal(h.pending.length, 2, "the old lock does not block a new visit");
    await h.finish(old, [], 0);
    const blocked = h.start();
    assert.equal(await blocked, null);
    assert.equal(h.pending.length, 2, "old finally does not release the new lock");
    await h.finish(current, [], 1);
    await h.finish(h.start(), []);
    assert.equal(h.pending.length, 3);
  });

  if (platform === "mobile") for (const operation of ["share", "save", "download"]) {
    for (const boundary of ["account-return", "room-return", "blur-return", "unmount"]) {
      for (const fail of [false, true]) {
        test(`mobile ${operation}: delayed ${fail ? "failure" : "success"} after ${boundary} stays with the old visit`, async t => {
          const h = await mountRoom(t, { release: true });
          h.env.deferStorage = true;
          const request = await h.interact(operation);
          h.env.deferStorage = false;
          assert.equal(h.pending.length, 1);
          await leaveVisit(h, boundary);
          await h.settle(request, fail);
          assert.deepEqual(h.navigations, [], "old save completion cannot navigate");
          if (boundary !== "unmount") assert.equal(h.renderer().root.findAll(node =>
            typeof node.children[0] === "string" &&
            /Delayed failure|share sheet could not open|Could not open the public page/.test(node.children[0])).length, 0);
        });
      }
    }
  }

  if (platform === "web") for (const boundary of ["account-return", "room-return", "unmount", "current"]) {
    for (const fail of [false, true]) {
      test(`web clocks: delayed ${fail ? "failure" : "success"} after ${boundary} preserves receipt reporting and visit safety`, async t => {
        t.mock.timers.enable({ apis: ["setTimeout"] });
        const env = { user: "alice", code: "ROOMAA" }, pending = [], writes = [], completions = [];
        const accountDeps = { useAccount: () => ({ kind: "signed-in", userId: env.user }) };
        const visitDeps = load(`${dir}/src/hooks/use-room-visit.ts`, { "@/hooks/use-account": accountDeps }, localRequire);
        const mutateAsync = () => { const request = deferred(); pending.push(request); return request.promise; };
        const qc = { setQueryData: (...args) => writes.push(args) };
        const { useCpuTurns } = load(`${dir}/src/hooks/use-cpu-turns.ts`, {
          "@tanstack/react-query": { useQueryClient: () => qc },
          "@workspace/api-client-react": { useRoomAction: () => ({ mutateAsync }), getGetRoomQueryKey: code => ["room", code] },
          "@/hooks/use-room-visit": visitDeps,
          "@/lib/game": { errorMessage: e => e.message },
          "@/lib/room-time": { newestRoom: (old, next) => next },
          "@/lib/analytics": { reportCompletions: events => completions.push(events) },
        }, localRequire);
        const room = { meId: "me", players: [{ id: "me", isCpu: false }], status: "playing", turnSeconds: 60, turnIndex: 0 };
        let renderer, error;
        function Probe() { error = useCpuTurns(env.code, room); return null; }
        const render = () => act(() => {
          if (renderer) renderer.update(React.createElement(Probe));
          else renderer = create(React.createElement(Probe));
        });
        await render();
        t.after(() => act(() => renderer.unmount()));
        await act(() => t.mock.timers.tick(450));
        assert.equal(pending.length, 1);
        if (boundary === "unmount") await act(() => renderer.unmount());
        else if (boundary !== "current") {
          env.user = boundary.startsWith("account") ? "bob" : "alice";
          env.code = boundary.startsWith("room") ? "ROOMBB" : "ROOMAA";
          await render();
          env.user = "alice"; env.code = "ROOMAA"; await render();
        }
        await act(async () => {
          if (fail) pending[0].reject(new Error("Delayed failure"));
          else pending[0].resolve({ ...room, completionEvents: [{ id: "receipt" }] });
        });
        assert.equal(writes.length, boundary === "current" && !fail ? 1 : 0);
        assert.equal(error?.includes("Delayed failure") ?? false, boundary === "current" && fail);
        assert.equal(completions.length, fail ? 0 : 1, "receipts are independent of visit lifetime");
      });
    }
  }

  for (const boundary of ["account", "sign-out", "room", "background", "muting", ...(platform === "mobile" ? ["blur"] : [])]) {
    for (const returnBeforeResponse of [false, true]) {
      test(`${platform} room: delayed move after ${boundary}${returnBeforeResponse ? " and return" : ""} is suppressed`, async t => {
        const h = await mountRoom(t);
        assert.deepEqual(h.awards(), [], "poll data is never announced");
        const promise = h.start();
        if (boundary === "account") h.env.user = "bob";
        if (boundary === "sign-out") h.env.user = null;
        if (boundary === "room") h.env.code = "ROOMBB";
        if (boundary === "background") await h.active(false);
        if (boundary === "muting") h.env.enabled = false;
        if (boundary === "blur") h.env.focused = false;
        await h.render();
        if (returnBeforeResponse) {
          h.env.user = "alice"; h.env.code = "ROOMAA";
          h.env.enabled = true;
          h.env.focused = true;
          await h.active(true);
        }
        await h.finish(promise);
        assert.deepEqual(h.awards(), []);
        h.env.user = "alice"; h.env.code = "ROOMAA";
        h.env.enabled = true;
        h.env.focused = true;
        await h.active(true);
        assert.deepEqual(h.awards(), [], "foreground does not replay a delayed delivery");
        if (boundary === "background" || boundary === "blur") {
          await h.finish(h.start());
          assert.deepEqual(h.awards(), [], "a suppressed response stays consumed on duplicate delivery");
        }
        const fresh = h.start();
        await h.finish(fresh, [award("fresh")]);
        assert.deepEqual(h.awards().map(a => a.id), ["fresh"], "new moves still announce");
      });
    }
  }

  if (platform === "mobile") {
    test("mobile room: untimed human turns do not repeatedly submit loading actions", async t => {
      t.mock.timers.enable({ apis: ["setInterval"] });
      const h = await mountRoom(t);
      h.room.paused = false;
      h.room.turnSeconds = 0;
      h.room.turnIndex = 0;
      await h.render();
      await act(() => t.mock.timers.tick(4500));
      assert.equal(h.pending.length, 0);
      assert.equal(h.renderer().root.findByType("GameTable").props.busy, false);
    });

    for (const mode of ["clock", "cpu"]) {
      test(`mobile room: ${mode} updates stay background-only and do not block a player's request`, async t => {
        t.mock.timers.enable({ apis: ["setInterval"] });
        const h = await mountRoom(t);
        h.room.paused = false;
        h.room.turnSeconds = mode === "clock" ? 60 : 0;
        h.room.turnIndex = 0;
        h.room.players[0].isCpu = mode === "cpu";
        await h.render();
        await act(() => t.mock.timers.tick(900));
        assert.equal(h.pending.length, 1);
        assert.equal(h.pending[0].args.data.type, "game_tick");
        h.env.backgroundBusy = true;
        await h.render();
        const table = h.renderer().root.findByType("GameTable");
        assert.equal(table.props.busy, false, "an automatic update does not roll dice or disable buttons");
        await act(() => t.mock.timers.tick(2700));
        assert.equal(h.pending.length, 1, "only one automatic request can be in flight");
        const foreground = h.start("roll");
        assert.equal(h.pending.length, 2, "automatic requests do not swallow player input");
        h.env.playerBusy = true;
        await h.render();
        assert.equal(h.renderer().root.findByType("GameTable").props.busy, true, "real player actions retain loading feedback");
        await h.finish(foreground, [], 1);
        h.env.focused = false;
        await h.render();
        const writes = h.writes.length;
        await h.finish(Promise.resolve(), [], 0);
        assert.equal(h.writes.length, writes, "a background response after leaving the screen is ignored");
        await act(() => t.mock.timers.tick(2700));
        assert.equal(h.pending.length, 2, "covered screens stop automatic updates");
      });
    }

    test("mobile room: an older automatic failure cannot replace newer player feedback", async t => {
      const h = await mountRoom(t);
      const automatic = h.start("game_tick");
      const player = h.start("roll");
      await h.finish(player, [], 1);
      await act(async () => {
        h.pending[0].reject(new Error("Delayed failure"));
        await automatic;
      });
      assert.equal(h.failureVisible(), false);
    });

    test("mobile room: recovered clock errors clear without clearing a player's error", async t => {
      const h = await mountRoom(t);
      const automatic = h.start("game_tick");
      await act(async () => { h.pending[0].reject(new Error("Delayed failure")); await automatic; });
      assert.equal(h.failureVisible(), true);
      await h.finish(h.start("game_tick"), []);
      assert.equal(h.failureVisible(), false);
      const player = h.start("roll");
      await act(async () => { h.pending[2].reject(new Error("Delayed failure")); await player; });
      await h.finish(h.start("game_tick"), []);
      assert.equal(h.failureVisible(), true, "a successful clock check is not a successful retry of a player's action");
    });

    test("mobile room: covering a retained table clears its visible notice without backgrounding", async t => {
      const h = await mountRoom(t);
      await h.finish(h.start(), [award("visible")]);
      assert.equal(h.awards().length, 1);
      h.env.focused = false;
      await h.render();
      assert.equal(h.env.active, true);
      assert.deepEqual(h.awards(), []);
      h.env.focused = true;
      await h.render();
      assert.deepEqual(h.awards(), []);
      await h.finish(h.start(), [award("visible")]);
      assert.deepEqual(h.awards(), [], "old visible notice remains consumed");
      await h.finish(h.start(), [award("new-move")]);
      assert.deepEqual(h.awards().map(a => a.id), ["new-move"]);
    });
  }

  test(`${platform} room: move-only delivery, stripped cache, dismissal and expiry`, async t => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const h = await mountRoom(t);
    await h.finish(h.start("game_tick"));
    assert.deepEqual(h.awards(), [], "computer/timer actions cannot announce");
    await h.finish(h.start());
    assert.equal(h.awards().length, 1);
    const [, updater] = h.writes.at(-1);
    assert.equal(updater(undefined).milestoneAnnouncements, undefined);
    await h.dismiss();
    await h.active(false); await h.active(true);
    await h.finish(h.start());
    assert.deepEqual(h.awards(), [], "dismissal survives duplicate move delivery");
    await h.finish(h.start(), [award("expiry")]);
    await act(() => t.mock.timers.tick(6500));
    assert.deepEqual(h.awards(), []);
    await h.active(false); await h.active(true);
    await h.finish(h.start(), [award("expiry")]);
    assert.deepEqual(h.awards(), [], "expiry survives background and duplicate delivery");
  });
}
