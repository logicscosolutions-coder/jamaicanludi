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

function loader() {
  const cache = new Map();
  return function load(path) {
    if (cache.has(path)) return cache.get(path).exports;
    const mod = { exports: {} };
    cache.set(path, mod);
    const { outputText } = ts.transpileModule(readFileSync(path, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    });
    new Function('require', 'module', 'exports', outputText)(name => {
      let next;
      if (name.startsWith('@/')) next = resolve(app, 'src', name.slice(2));
      else if (name.startsWith('.')) next = resolve(dirname(path), name);
      else if (name === '@workspace/ludi-engine') next = resolve(root, 'lib/ludi-engine/src/index');
      if (!next) return localRequire(name);
      return load([next, `${next}.ts`, `${next}.tsx`].find(existsSync));
    }, mod, mod.exports);
    return mod.exports;
  };
}
const file = path => resolve(app, 'src', path);
// Include the engine-to-presentation regression cases (earned first place,
// late joins, rematches, preview isolation and duplicate events).
loader()(file('lib/game-moments.test.ts'));

function audioFixture() {
  const calls = { notes: [], pulses: [], stopped: 0, created: 0 };
  const audio = {
    state: 'running', currentTime: 0, destination: {},
    resume: async () => {}, close: async () => {},
    createOscillator: () => ({
      frequency: {}, connect() {}, disconnect() {},
      start() { calls.notes.push(this.frequency.value); }, stop() { calls.stopped++; },
    }),
    createGain: () => ({
      gain: { setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} },
      connect() {}, disconnect() {},
    }),
  };
  const env = {
    createAudio: () => { calls.created++; return audio; },
    vibrate: p => calls.pulses.push(p), reducedMotion: () => false, hidden: () => false,
  };
  return { calls, audio, env };
}

test('preferences are separate, default off, strict and safe with denied storage', () => {
  const { readFeedbackPreferences } = loader()(file('lib/moment-feedback.ts'));
  assert.deepEqual(readFeedbackPreferences(), { sound: false, vibration: false });
  assert.deepEqual(readFeedbackPreferences({ getItem: () => '{"sound":true,"vibration":"true"}' }), { sound: true, vibration: false });
  for (const getItem of [() => '{', () => { throw Error('denied'); }]) {
    assert.deepEqual(readFeedbackPreferences({ getItem }), { sound: false, vibration: false });
  }
});

test('audio needs explicit unlock; options, mute, motion, visibility and autoplay are independent gates', () => {
  const { createMomentFeedback } = loader()(file('lib/moment-feedback.ts'));
  const { calls, audio, env } = audioFixture();
  const feedback = createMomentFeedback(env);
  const both = { sound: true, vibration: true };
  feedback.play('kill', both, false);
  assert.equal(calls.created, 0);
  assert.equal(calls.notes.length, 0);
  feedback.unlock();
  for (const kind of ['kill', 'block', 'heaven', 'win']) feedback.play(kind, both, false);
  assert.equal(calls.notes.length, 11);
  const notes = calls.notes.length;
  feedback.play('kill', both, true);
  env.reducedMotion = () => true;
  feedback.play('kill', both, false);
  env.reducedMotion = () => false;
  env.hidden = () => true;
  feedback.play('kill', both, false);
  env.hidden = () => false;
  audio.state = 'suspended';
  feedback.play('kill', both, false);
  assert.equal(calls.notes.length, notes);
  audio.state = 'running';
  feedback.play('kill', { sound: true, vibration: false }, false);
  assert.equal(calls.notes.length, notes + 2);
  feedback.dispose();
  const unavailable = createMomentFeedback({ ...env, createAudio: () => { throw Error('denied'); }, vibrate: () => { throw Error('unsupported'); } });
  assert.doesNotThrow(() => { unavailable.unlock(); unavailable.play('win', both, false); unavailable.dispose(); });
});

test('real moment hook ignores history, polls, preference changes and URL previews; explicit previews never mutate a room', async () => {
  const load = loader();
  const engine = load(resolve(root, 'lib/ludi-engine/src/index.ts'));
  const { useGameMoments } = load(file('hooks/use-game-moments.ts'));
  const { calls, env } = audioFixture();
  const values = new Map();
  const media = { matches: false, addEventListener() {}, removeEventListener() {} };
  globalThis.window = {
    matchMedia: () => media,
    AudioContext: function () { return env.createAudio(); },
    localStorage: { getItem: k => values.get(k) ?? null, setItem: (k, v) => values.set(k, v) },
  };
  globalThis.document = { hidden: false, visibilityState: 'visible', addEventListener() {}, removeEventListener() {} };
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { vibrate: env.vibrate } });
  const game = engine.createGame('FEEDBACK', 'Player', 2, 'host');
  engine.join(game, 'Friend', 'friend');
  engine.applyAction(game, 'host', { type: 'start' });
  let room = engine.publicGame(game, 'host');
  room.events = [{ id: 'historical', kind: 'kill', actorId: room.meId, text: 'Old' }];
  let state;
  function Fixture({ room, preview }) { state = useGameMoments(room, preview); return null; }
  let view;
  await act(async () => { view = create(React.createElement(Fixture, { room, preview: 'win' })); });
  assert.equal(calls.created, 0, 'URL preview never unlocks audio');
  await act(async () => { state.feedback.changePreference('sound', true); });
  await act(async () => { state.feedback.changePreference('vibration', true); });
  assert.equal(calls.notes.length, 0, 'opting in does not replay current preview');
  const before = structuredClone(room);
  await act(async () => { state.preview('kill'); });
  assert.equal(calls.notes.length, 2);
  assert.deepEqual(room, before);
  assert.equal(values.size, 1, 'only cosmetic preferences were stored');
  await act(async () => { state.dismiss(); });
  room = { ...room, events: [...room.events, { id: 'fresh', kind: 'block', actorId: room.meId, text: 'Block' }] };
  await act(async () => { view.update(React.createElement(Fixture, { room })); });
  assert.equal(calls.notes.length, 4);
  await act(async () => { view.update(React.createElement(Fixture, { room: structuredClone(room) })); });
  await act(async () => { state.feedback.changeMute(true); });
  await act(async () => { state.feedback.changeMute(false); });
  assert.equal(calls.notes.length, 4, 'polls and unmute do not replay');
  await act(async () => { view.unmount(); });
  await act(async () => { view = create(React.createElement(Fixture, { room })); });
  assert.equal(calls.notes.length, 4, 'reload/late join never replays history');
  await act(async () => { view.unmount(); });
});
