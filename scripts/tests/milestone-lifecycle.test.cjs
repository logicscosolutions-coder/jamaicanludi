const assert = require("node:assert/strict");
const { test } = require("node:test");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { createRequire } = require("node:module");
const ts = require("typescript");

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.document = undefined;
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

  async function mountRoom(t) {
    const env = { user: "alice", code: "ROOMAA", active: true, enabled: true, focused: true };
    let renderer;
    const pending = [];
    const listeners = new Set();
    const document = {
      visibilityState: "visible",
      addEventListener: (event, callback) => { assert.equal(event, "visibilitychange"); listeners.add(callback); },
      removeEventListener: (event, callback) => listeners.delete(callback),
    };
    t.mock.property(globalThis, "document", document);
    const room = {
      code: env.code, status: "playing", players: [{ id: "me", name: "Player", color: "red" }],
      meId: "me", hostId: "friend", revision: 1, paused: true, finishOrder: [],
      milestoneAnnouncements: [award("poll-history")],
    };
    const writes = [];
    const qc = { setQueryData: (...args) => writes.push(args), removeQueries() {} };
    const mutateAsync = args => {
      const request = deferred();
      pending.push({ ...request, args });
      return request.promise;
    };
    const api = {
      getGetMySettingsQueryKey: () => ["settings"],
      useGetMySettings: () => ({ data: { milestoneMessagesEnabled: env.enabled } }),
      getGetRoomQueryKey: code => ["room", code],
      useGetRoom: () => ({ data: room }),
      useRoomAction: () => ({ mutateAsync, isPending: false }),
      useJoinRoom: () => ({}), useLinkRoomAccount: () => ({}),
      useGetRelease: () => ({ data: null }),
    };
    const deps = {
      "@workspace/api-client-react": api,
      "@tanstack/react-query": { useQueryClient: () => qc },
      "@/hooks/use-milestone-announcements": { useMilestoneAnnouncements },
      "@/lib/quick": { useAccountKey: () => env.user ? `u:${env.user}` : "guest" },
    };
    const ui = names => Object.fromEntries(names.map(name => [name, name]));
    if (platform === "web") Object.assign(deps, {
      wouter: { useParams: () => ({ code: env.code }), useLocation: () => [null, () => {}], Link: "Link" },
      "lucide-react": ui(["Home", "RefreshCw"]),
      "@/hooks/use-account": { useAccount: () => env.user ? { kind: "signed-in", userId: env.user } : { kind: "signed-out" } },
      "@/hooks/use-cpu-turns": { useCpuTurns: () => null },
      "@/lib/game": { errorMessage: e => e.message, errorStatus: () => 500 },
      "@/lib/room-time": { newestRoom: (old, next) => next },
      "@/lib/saved-games": { rememberRoom() {}, forgetRoom() {} },
      "@/lib/analytics": { reportCompletions() {} },
      "@/components/site-header": ui(["SiteHeader"]),
      "@/components/paint": ui(["PaintButton"]),
      "@/components/room/join-form": ui(["JoinForm"]),
      "@/components/room/lobby": ui(["Lobby"]),
      "@/components/room/game-view": ui(["GameView"]),
      "@/components/room/return-controls": ui(["ReturnControls"]),
      "@/components/color-preference": ui(["FixedGameColorPreference"]),
      "@/components/room/recording-status": ui(["RecordingStatus"]),
      "@/components/open-mobile-room": ui(["OpenMobileRoom"]),
      "@/components/room/milestone-notice": ui(["MilestoneNotice"]),
      // These fixtures exercise private-room delivery, not the public-table UI.
      "@/components/quick/quick-table": ui(["QuickTable"]),
      "@/components/quick/quick-finished": ui(["QuickFinishedPanel"]),
      "@/quick.css": {},
    });
    else Object.assign(deps, {
      "react-native": { Share: {}, Linking: {} },
      "expo-router": { useLocalSearchParams: () => ({ code: env.code }), useRouter: () => ({}), useIsFocused: () => env.focused },
      "@clerk/expo": { useAuth: () => ({ userId: env.user, isSignedIn: !!env.user }) },
      "@workspace/ludi-engine": { COLORS: [] },
      "@/components/ui": ui(["Button", "Card", "Copy", "Field", "Notice", "Page", "Row"]),
      "@/components/game-table": ui(["GameTable"]),
      "@/components/milestone-notice": ui(["MilestoneNotice"]),
      "@/components/quick": ui(["QuickRoomPanel"]),
      "@/lib/device": {
        useDevice: () => ({ active: env.active, onlineReady: true, prefs: { name: "" }, remember: async () => {} }),
        errorText: e => e.message,
      },
    });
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
      env, pending, writes,
      awards: () => game().props.milestoneNotice.props.awards,
      dismiss: async () => { await act(() => game().props.milestoneNotice.props.dismiss()); },
      render,
      start(type = "move") {
        let promise;
        act(() => { promise = game().props.act({ type, piece: 0, dice: [0] }); });
        return promise;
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
