const assert = require('node:assert/strict');
const { test } = require('node:test');
const { readFileSync, existsSync } = require('node:fs');
const { resolve, dirname } = require('node:path');
const { createRequire } = require('node:module');
const ts = require('typescript');
const root = resolve(__dirname, '../..');
const app = resolve(root, 'artifacts/loodie');
const localRequire = createRequire(resolve(app, 'package.json'));
const React = localRequire('react');
const { act, create } = localRequire('react-test-renderer');
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// Run production source and hooks, controlling only browser/network/UI edges.
function loader(overrides = {}) {
  const cache = new Map();
  return function load(file) {
    const path = resolve(root, file);
    if (cache.has(path)) return cache.get(path).exports;
    const source = readFileSync(path, 'utf8').replaceAll('import.meta.env.BASE_URL', '"/"');
    const { outputText } = ts.transpileModule(source, {
      fileName: path,
      compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
    });
    const module = { exports: {} };
    cache.set(path, module);
    new Function('require', 'module', 'exports', outputText)(name => {
      if (Object.hasOwn(overrides, name)) return overrides[name];
      let next;
      if (name.startsWith('@/')) next = resolve(app, 'src', name.slice(2));
      else if (name.startsWith('.')) next = resolve(dirname(path), name);
      else if (name === '@workspace/ludi-engine') next = resolve(root, 'lib/ludi-engine/src/index');
      if (next) {
        const target = [next, `${next}.ts`, `${next}.tsx`].find(p => existsSync(p));
        if (!target) throw Error(`Unresolved ${name} from ${file}`);
        return load(target);
      }
      return localRequire(name);
    }, module, module.exports);
    return module.exports;
  };
}

function browser(mode = 'record') {
  const events = [];
  const values = new Map();
  const store = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
  };
  globalThis.window = {
    localStorage: store, location: { search: '', origin: 'https://example.test' },
    addEventListener() {}, removeEventListener() {},
  };
  globalThis.localStorage = store;
  globalThis.document = {
    visibilityState: 'visible', hidden: false, title: '',
    addEventListener() {}, removeEventListener() {},
  };
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {
    clipboard: { writeText: async () => {} },
  } });
  if (mode !== 'missing') window.umami = { track: (name, data) => {
    if (mode === 'throw') throw Error('Tracker unavailable');
    if (mode === 'reject') return Promise.reject(Error('Tracker unavailable'));
    events.push({ name, data });
  } };
  return { events, store };
}
const name = file => `artifacts/loodie/src/${file}`;
const byTestId = (view, id) => view.root.findByProps({ 'data-testid': id });
const fixture = {
  code: 'SECRET', capacity: 2, status: 'lobby', hostId: 'private-host',
  players: [{ id: 'private-host', name: 'Private name', cornerName: 'Private corner', color: '#e2493d' }],
};
const seated = { ...fixture, meId: 'private-guest', players: [...fixture.players, { id: 'private-guest', name: 'Private guest' }] };

for (const mode of ['missing', 'throw', 'reject', 'record']) {
  test(`${mode}: practice saves and share/copy results survive analytics failures`, async () => {
    const { store, events } = browser(mode);
    const load = loader();
    const engine = load('lib/ludi-engine/src/index.ts');
    const saves = load(name('lib/saved-games.ts'));
    const sharing = load(name('lib/share-invite.ts'));
    const game = engine.createGame('PRACTICE', 'Private name', 2, saves.PRACTICE_HUMAN, 'Private corner');
    engine.join(game, 'Private CPU', 'demo-bot-1');
    game.players[1].isCpu = true;
    engine.applyAction(game, saves.PRACTICE_HUMAN, { type: 'start' });
    const saved = saves.savePractice(game, store);
    assert.equal(saved.paused, true);
    assert.equal(saves.readPractice(store).kind, 'saved');
    const original = store.getItem(saves.PRACTICE_KEY);
    const blocked = { ...store, setItem() { throw Error('Storage blocked'); } };
    assert.throws(() => saves.savePractice(game, blocked), /Storage blocked/);
    assert.equal(store.getItem(saves.PRACTICE_KEY), original);
    assert.equal(await sharing.shareInvite('SECRET', 'https://private.test/SECRET'), 'unsupported');
    assert.equal(await sharing.shareInvite('SECRET', 'https://private.test/SECRET', async () => {}), 'shared');
    assert.equal(await sharing.shareInvite('SECRET', 'https://private.test/SECRET', async () => {
      throw Object.assign(Error('Cancelled'), { name: 'AbortError' });
    }), 'cancelled');
    assert.equal(await sharing.shareInvite('SECRET', 'https://private.test/SECRET', async () => { throw Error('Failed'); }), 'failed');
    assert.equal(await sharing.copyInvite('https://private.test/SECRET', 'link'), true);
    assert.equal(await sharing.copyInvite('SECRET', 'code'), true);
    navigator.clipboard.writeText = async () => { throw Error('Denied'); };
    assert.equal(await sharing.copyInvite('https://private.test/SECRET', 'link'), false);
    assert.equal(await sharing.copyInvite('SECRET', 'code'), false);
    await new Promise(setImmediate); // flush rejected tracker promises
    if (mode === 'record') assert.deepEqual(events.map(e => [e.name, e.data.outcome]), [
      ['ludi_practice_save', 'success'], ['ludi_practice_save', 'storage_failure'],
      ['ludi_invite_share', 'unsupported'], ['ludi_invite_share', 'shared'],
      ['ludi_invite_share', 'cancelled'], ['ludi_invite_share', 'failed'],
      ['ludi_invite_copy', 'link_copied'], ['ludi_invite_copy', 'code_copied'],
      ['ludi_invite_copy', 'link_manual_fallback'], ['ludi_invite_copy', 'code_manual_fallback'],
    ]);
    assert.ok(events.every(e => Object.keys(e.data).join() === 'outcome'));
    assert.doesNotMatch(JSON.stringify(events), /SECRET|Private|private|https|cookie|members|snapshot/);
  });

  test(`${mode}: successful joins update the table; failed/unverified joins are not successes`, async () => {
    const { events } = browser(mode);
    const updates = [];
    let response = seated;
    let failure;
    const load = loader({
      '@tanstack/react-query': { useQueryClient: () => ({ setQueryData: (...args) => updates.push(args) }) },
      '@workspace/api-client-react': {
        useJoinRoom: () => ({ mutateAsync: async () => { if (failure) throw failure; return response; } }),
        getGetRoomQueryKey: code => [code],
      },
      '@/components/ludi-board': { LudiBoard: () => null },
      '@/components/paint': { ErrorNote: 'aside', Label: 'label', PaintButton: 'button', PaintInput: 'input' },
      '@/components/color-preference': { ColorPreference: () => null },
      '@/hooks/use-color-preference': { useColorPreference: () => ({ color: '#e2493d' }) },
      '@/hooks/use-account': { useAccount: () => ({ kind: 'signed-out' }) },
    });
    const { JoinForm } = load(name('components/room/join-form.tsx'));
    let view;
    await act(() => { view = create(React.createElement(JoinForm, { room: fixture })); });
    await act(() => byTestId(view, 'input-join-name').props.onChange({ target: { value: 'Private guest' } }));
    const submit = () => act(() => byTestId(view, 'form-join').props.onSubmit({ preventDefault() {} }));
    await submit();
    assert.equal(updates.length, 1);
    assert.equal(updates[0][1], seated);
    response = fixture;
    await submit();
    for (const message of ['This room is full.', 'This game has already started. Ask the host for a new game.', 'Unknown failure SECRET']) {
      failure = { data: { error: message } };
      await submit();
    }
    assert.equal(updates.length, 2);
    await act(() => view.unmount());
    await new Promise(setImmediate);
    if (mode === 'record') assert.deepEqual(events.map(e => e.data.outcome), ['success', 'unverified', 'full', 'started', 'failed']);
    assert.doesNotMatch(JSON.stringify(events), /SECRET|Private|Unknown/);
  });
}

test('fresh invite landings distinguish full/started/missing; polling and StrictMode do not inflate counts', async () => {
  const { events } = browser();
  const { useInvitationVisit } = loader()(name('hooks/use-invitation-visit.ts'));
  const fresh = { isFetchedAfterMount: true, isFetching: false, isError: false, error: null };
  function Probe({ code = 'SECRET', continuing = false, ...query }) {
    useInvitationVisit(code, continuing, query); return null;
  }
  for (const [data, outcome, error] of [
    [fixture, 'available'], [seated, null],
    [{ ...fixture, players: seated.players }, 'full'],
    [{ ...fixture, status: 'playing' }, 'started'],
    [{ ...fixture, status: 'finished' }, 'finished'],
    [undefined, 'not_found', { status: 404 }],
    [undefined, 'failed', { status: 500 }],
    [{ ...fixture, mode: 'quick' }, null],
  ]) {
    events.length = 0;
    const props = { ...fresh, data, error, isError: !!error };
    let view;
    await act(() => { view = create(React.createElement(React.StrictMode, null, React.createElement(Probe, { ...props, isFetchedAfterMount: false }))); });
    assert.equal(events.length, 0);
    for (let i = 0; i < 3; i++) await act(() => view.update(React.createElement(React.StrictMode, null, React.createElement(Probe, { ...props, data: data && { ...data } }))));
    assert.deepEqual(events, outcome ? [{ name: 'ludi_invite_landing', data: { outcome } }] : []);
    await act(() => view.unmount());
  }
});

for (const mode of ['record', 'missing', 'throw', 'reject']) {
  test(`${mode}: practice restores and Save & return still work, while failed storage prevents returning`, async () => {
    const { events, store } = browser(mode);
    const navigations = [];
    let currentRoom;
    const load = loader({
      wouter: { Link: 'a', useLocation: () => ['/', path => navigations.push(path)] },
      '@/components/site-header': { SiteHeader: ({ right }) => right },
      '@/components/room/game-view': { GameView: ({ room }) => { currentRoom = room; return null; } },
      '@/components/room/standings': { Standings: () => null },
      '@/components/room/result-header': { ResultHeader: () => null },
      '@/lib/game-moments': { practiceVisualPreview: () => ({ isolated: false }) },
      '@/lib/practice-guide': { GUIDE_LESSONS: [] },
    });
    const engine = load('lib/ludi-engine/src/index.ts');
    const saves = load(name('lib/saved-games.ts'));
    const game = engine.createGame('PRACTICE', 'Private name', 2, saves.PRACTICE_HUMAN);
    engine.join(game, 'Private CPU', 'demo-bot-1');
    game.players[1].isCpu = true;
    engine.applyAction(game, saves.PRACTICE_HUMAN, { type: 'start' });
    saves.savePractice(game, store);
    const initial = saves.readPractice(store).game;
    events.length = 0;
    const Demo = load(name('pages/demo.tsx')).default;
    // Ordinary reads and the initial choice screen must not count as restores.
    let view;
    await act(() => { view = create(React.createElement(Demo)); });
    assert.equal(events.length, 0);
    await act(() => byTestId(view, 'button-continue-practice').props.onClick());
    assert.equal(currentRoom.paused, true);
    assert.deepEqual(currentRoom.players, engine.publicGame(initial, saves.PRACTICE_HUMAN).players);
    await act(() => byTestId(view, 'button-save-practice').props.onClick());
    assert.deepEqual(navigations, ['/']);
    const lastSave = store.getItem(saves.PRACTICE_KEY);
    store.setItem = () => { throw Error('Quota exceeded'); };
    await act(() => byTestId(view, 'button-save-practice').props.onClick());
    assert.equal(navigations.length, 1);
    assert.equal(store.getItem(saves.PRACTICE_KEY), lastSave);
    assert.ok(byTestId(view, 'text-save-error'));
    await act(() => view.unmount());
    if (mode === 'record') assert.deepEqual(events.map(e => [e.name, e.data.outcome]), [
      ['ludi_practice_restore', 'success'],
      ['ludi_practice_save', 'success'], ['ludi_save_return', 'success'],
      ['ludi_practice_save', 'storage_failure'], ['ludi_save_return', 'storage_failure'],
    ]);
    events.length = 0;
    window.location.search = '?continue=1';
    await act(() => { view = create(React.createElement(React.StrictMode, null, React.createElement(Demo))); });
    assert.equal(currentRoom.paused, true);
    if (mode === 'record') assert.deepEqual(events, [{ name: 'ludi_practice_restore', data: { outcome: 'success' } }]);
    await act(() => view.unmount());
    await new Promise(setImmediate);
  });

  test(`${mode}: online continues require a freshly verified seat, not stale cached membership`, async () => {
    const { events } = browser(mode);
    const { useInvitationVisit } = loader()(name('hooks/use-invitation-visit.ts'));
    const fresh = { isFetchedAfterMount: true, isFetching: false, isError: false, error: null };
    function Probe(props) { useInvitationVisit('SECRET', true, props); return null; }
    for (const [query, outcome] of [
      [{ ...fresh, data: seated }, 'success'],
      [{ ...fresh, data: fixture }, 'seat_unavailable'],
      [{ ...fresh, data: seated, isError: true, error: { status: 500 } }, 'failed'],
      [{ ...fresh, isError: true, error: { status: 404 } }, 'not_found'],
    ]) {
      events.length = 0;
      let view;
      await act(() => { view = create(React.createElement(Probe, { ...fresh, data: seated, isFetchedAfterMount: false, isFetching: true })); });
      assert.equal(events.length, 0);
      await act(() => view.update(React.createElement(Probe, query)));
      await act(() => view.update(React.createElement(Probe, query)));
      if (mode === 'record') assert.deepEqual(events, [{ name: 'ludi_online_continue', data: { outcome } }]);
      await act(() => view.unmount());
    }
    await new Promise(setImmediate);
  });
}
