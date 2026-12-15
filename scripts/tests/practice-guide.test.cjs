const assert = require('node:assert/strict');
const { test } = require('node:test');
const { readFileSync, existsSync } = require('node:fs');
const { resolve, dirname } = require('node:path');
const { createRequire } = require('node:module');
const ts = require('typescript');

const root = resolve(__dirname, '../..');
const cache = new Map();
function load(file) {
  if (cache.has(file)) return cache.get(file);
  const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const mod = { exports: {} };
  cache.set(file, mod.exports);
  new Function('require', 'module', 'exports', outputText)((name) => {
    if (name === '@workspace/ludi-engine') return load(resolve(root, 'lib/ludi-engine/src/index.ts'));
    if (!name.startsWith('.')) throw new Error(`Unexpected dependency: ${name}`);
    const path = resolve(dirname(file), name);
    return load(existsSync(path) ? path : `${path}.ts`);
  }, mod, mod.exports);
  cache.set(file, mod.exports);
  return mod.exports;
}

const engine = load(resolve(root, 'lib/ludi-engine/src/index.ts'));
const { GUIDE, GUIDE_LESSONS, guidePosition, guideAction, guideRoom } =
  load(resolve(root, 'artifacts/loodie/src/lib/practice-guide.ts'));
const HUMAN = 'learner';
function baseGame() {
  const game = engine.createGame('PRACTICE', 'You', 4, HUMAN, '');
  for (let i = 1; i < 4; i++) engine.join(game, `Bot ${i}`, `bot-${i}`, '');
  engine.applyAction(game, HUMAN, { type: 'start' });
  return game;
}
function move(game, stage) {
  const moves = guideRoom(game, HUMAN, stage).legalMoves;
  assert.equal(moves.length, 1, `one highlighted move for ${stage}`);
  return guideAction(game, HUMAN, stage, { type: 'move', piece: moves[0].piece, dice: moves[0].dice });
}

test('each chooser lesson starts independently and leaves the ordinary game untouched', () => {
  assert.deepEqual(GUIDE_LESSONS.map(l => l.stage), ['capture', 'block', 'unlock']);
  const base = baseGame();
  const before = structuredClone(base);
  for (const { stage } of GUIDE_LESSONS) {
    const game = guidePosition(base, stage);
    assert.equal(game.paused, false);
    assert.equal(game.turnIndex, 0);
    const result = move(game, stage);
    assert.equal(result.stage, `${stage}-done`);
    if (stage === 'capture') assert.equal(result.game.players[1].pieces[0], -1);
    if (stage === 'block') assert.equal(result.game.players[0].pieces[0], result.game.players[0].pieces[1]);
    if (stage === 'unlock') {
      const home = guidePosition(result.game, GUIDE[result.stage].next);
      const finished = move(home, 'home');
      assert.equal(finished.stage, 'complete');
      assert.ok(finished.game.players[0].pieces[0] > game.trackLength);
    }
    assert.deepEqual(base, before);
  }
});

test('the full sequential guide still runs from the first roll through finishing', () => {
  let game = guidePosition(baseGame(), 'roll');
  let stage = 'roll';
  const visited = [];
  while (stage !== 'complete') {
    visited.push(stage);
    if (GUIDE[stage].next) {
      stage = GUIDE[stage].next;
      game = guidePosition(game, stage);
    } else {
      ({ game, stage } = stage === 'roll'
        ? guideAction(game, HUMAN, stage, { type: 'roll' })
        : move(game, stage));
    }
  }
  assert.deepEqual(visited, ['roll', 'enter', 'second', 'entry-done', 'capture', 'capture-done',
    'block', 'block-done', 'unlock', 'unlock-done', 'home']);
});

test('switching lessons resets paused and partially played examples', () => {
  const capture = move(guidePosition(baseGame(), 'capture'), 'capture');
  const paused = guideAction(capture.game, HUMAN, capture.stage, { type: 'pause' }).game;
  const block = guidePosition(paused, 'block');
  assert.equal(block.paused, false);
  assert.deepEqual(block.players[0].pieces, [8, 11, -1, -1]);
  assert.equal(move(block, 'block').stage, 'block-done');
});

const webRequire = createRequire(resolve(root, 'artifacts/loodie/package.json'));
const React = webRequire('react');
const { act, create } = webRequire('react-test-renderer');
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const moments = load(resolve(root, 'artifacts/loodie/src/lib/game-moments.ts'));
const completedGame = () => makeRound().final.after;
function makeRound() {
  const game = engine.createGame('PRACTICE', 'You', 3, HUMAN, '');
  for (let i = 1; i < 3; i++) engine.join(game, `Bot ${i}`, `bot-${i}`, '');
  game.players.slice(1).forEach(player => { player.isCpu = true; });
  engine.applyAction(game, HUMAN, { type: 'start' });
  const finish = (before, seat) => {
    before = structuredClone(before);
    before.turnIndex = seat;
    const heaven = before.trackLength + 5;
    before.players[seat].homeUnlocked = true;
    before.players[seat].pieces = [heaven - 1, heaven, heaven, heaven];
    before.dice = [1, 2];
    before.remainingDice = [0];
    return {
      before,
      after: engine.applyAction(structuredClone(before), before.members[before.players[seat].id], { type: 'move', piece: 0, dice: [0] }),
    };
  };
  const first = finish(game, 0);
  return { first, final: finish(first.after, 1) };
}
function primeCompletion(room) {
  const game = room.__game;
  const human = game.players.find(player => player.id === room.meId);
  const cpus = game.players.filter(player => player.isCpu);
  const heaven = game.trackLength + 5;
  human.homeUnlocked = true;
  human.pieces.splice(0, 4, heaven - 1, heaven, heaven, heaven);
  cpus.slice(0, -1).forEach(player => player.pieces.splice(0, 4, heaven, heaven, heaven, heaven));
  const firstFinishers = cpus.slice(0, -1).map(player => player.id);
  game.finishOrder.splice(0, game.finishOrder.length, ...firstFinishers);
  game.winnerId = firstFinishers[0];
  game.dice.splice(0, game.dice.length, 1, 2);
  game.remainingDice.splice(0, game.remainingDice.length, 0);
  game.turnIndex = game.players.findIndex(player => player.id === human.id);
  game.status = 'playing';
  return { type: 'move', piece: 0, dice: [0] };
}

async function mountPage(t, {
  existing = false, storageFails = false, visualPreview = false, autoRestore = false,
  search, savedGame,
} = {}) {
  const oldWindow = globalThis.window;
  const oldDocument = globalThis.document;
  const locationSearch = search ?? (autoRestore ? '?continue=1' : visualPreview ? '?results=preview&players=4' : '');
  globalThis.window = {
    location: { search: locationSearch }, confirm: () => true, setTimeout, clearTimeout,
    addEventListener() {}, removeEventListener() {},
  };
  globalThis.document = { title: '', hidden: false, addEventListener() {}, removeEventListener() {} };
  let saved = savedGame ? structuredClone(savedGame) : existing ? baseGame() : null;
  let writes = 0;
  const reports = [];
  const GameView = props => React.createElement(
    'section', null, props.guidance,
    props.room.status === 'finished' ? props.finishedPanel : null,
  );
  const deps = {
    react: React,
    'react/jsx-runtime': webRequire('react/jsx-runtime'),
    wouter: { useLocation: () => ['/demo', () => {}], Link: () => null },
    'lucide-react': { ArrowLeft: () => null, RotateCcw: () => null, Users: () => null },
    '@workspace/ludi-engine': {
      ...engine,
      publicGame(game, guest) {
        const room = engine.publicGame(game, guest);
        Object.defineProperty(room, '__game', { value: game });
        return room;
      },
    },
    '@/components/site-header': { SiteHeader: () => null },
    '@/components/room/game-view': { GameView },
    '@/components/room/standings': { Standings: () => null },
    '@/components/room/result-header': { ResultHeader: () => null },
    '@/lib/game': { errorMessage: err => err.message },
    '@/lib/game-moments': moments,
    '@/lib/practice-guide': load(resolve(root, 'artifacts/loodie/src/lib/practice-guide.ts')),
    '@/lib/saved-games': {
      PRACTICE_HUMAN: HUMAN,
      PRACTICE_KEY: 'loodie:practice:v1',
      PracticeConflict: class PracticeConflict extends Error {},
      readPractice: () => saved ? { kind: 'saved', game: structuredClone(saved), raw: 'saved' } : { kind: 'none', raw: null },
      practiceSession: () => ({
        changed: () => false,
        adopt() {},
        async save(game) {
          if (storageFails) throw new Error('Storage blocked');
          writes++;
          saved = structuredClone(game);
          if (saved.status === 'playing') saved.paused = true;
          return structuredClone(saved);
        },
      }),
      savePractice: game => {
        if (storageFails) throw new Error('Storage blocked');
        writes++;
        saved = structuredClone(game);
        saved.paused = true;
        return structuredClone(saved);
      },
    },
    '@/lib/invitation-analytics': { reportInvitationEvent() {} },
    '@/lib/analytics': { reportPracticeCommit: (before, after) => { reports.push({ before, after }); } },
  };
  const file = resolve(root, 'artifacts/loodie/src/pages/demo.tsx');
  const source = readFileSync(file, 'utf8').replaceAll('import.meta.env.BASE_URL', '"/"');
  const { outputText } = ts.transpileModule(source, {
    fileName: file,
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  });
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', outputText)(name => {
    if (!Object.hasOwn(deps, name)) throw new Error(`Unexpected page dependency: ${name}`);
    return deps[name];
  }, mod, mod.exports);
  let renderer;
  await act(() => { renderer = create(React.createElement(mod.exports.default)); });
  t.after(async () => {
    await act(() => renderer.unmount());
    globalThis.window = oldWindow;
    globalThis.document = oldDocument;
  });
  return {
    get saved() { return saved; },
    get writes() { return writes; },
    get reports() { return reports.length; },
    get reportCalls() { return reports; },
    get view() { return renderer.root.findByType(GameView).props; },
    find(id) { return renderer.root.findByProps({ 'data-testid': id }); },
    async click(id) { await act(() => this.find(id).props.onClick()); },
  };
}

test('page defaults to ordinary practice; jumping, playing and switching preserve its save', async t => {
  const page = await mountPage(t);
  assert.equal(page.view.guidance, undefined);
  assert.equal(page.writes, 1);
  assert.equal(page.reports, 1, 'a fresh ordinary table reports its committed start');
  await page.click('button-lesson-capture');
  assert.equal(page.writes, 2);
  const saved = structuredClone(page.saved);
  assert.equal(page.find('text-guide-title').children.join(''), GUIDE.capture.title);
  const legal = page.view.room.legalMoves[0];
  await act(() => page.view.act({ type: 'move', piece: legal.piece, dice: legal.dice }));
  assert.equal(page.find('text-guide-title').children.join(''), GUIDE['capture-done'].title);
  await page.click('button-guide-next');
  assert.equal(page.find('text-guide-title').children.join(''), GUIDE.block.title);
  await page.click('button-lesson-unlock');
  assert.equal(page.find('text-guide-title').children.join(''), GUIDE.unlock.title);
  await page.click('button-restart-guide');
  assert.equal(page.find('text-guide-title').children.join(''), GUIDE.roll.title);
  assert.equal(page.writes, 2);
  assert.equal(page.reports, 1, 'guide interactions do not report starts or results');
  assert.deepEqual(page.saved, saved);
  await page.click('button-skip-guide');
  assert.equal(page.view.guidance, undefined);
  assert.equal(page.view.room.paused, true);
  assert.deepEqual(page.view.room.players, saved.players);
});

test('choosing from the saved-game prompt never replaces the save', async t => {
  const page = await mountPage(t, { existing: true });
  const saved = structuredClone(page.saved);
  await page.click('button-lesson-block');
  assert.equal(page.find('text-guide-title').children.join(''), GUIDE.block.title);
  assert.equal(page.writes, 0);
  assert.equal(page.reports, 0, 'choosing a guide from a restored save never reports a start');
  assert.deepEqual(page.saved, saved);
});

test('a failed ordinary save prevents lesson entry from discarding current practice', async t => {
  const page = await mountPage(t, { storageFails: true });
  const players = structuredClone(page.view.room.players);
  await page.click('button-lesson-unlock');
  assert.equal(page.view.guidance, undefined);
  assert.deepEqual(page.view.room.players, players);
  assert.ok(page.find('text-save-error').children.join('').includes('could not be saved'));
  assert.equal(page.reports, 0, 'failed initial and later saves report nothing');
});

test('fresh starts and reset/size changes report once per new table', async t => {
  const page = await mountPage(t);
  assert.equal(page.reports, 1);
  await page.click('button-demo-reset');
  assert.equal(page.reports, 2);
  await page.click('button-demo-size-3');
  assert.equal(page.reports, 3);
  await page.click('button-demo-size-3');
  assert.equal(page.reports, 3, 'reselecting the current size is not a start');
});

test('manual restores do not report starts', async t => {
  const manual = await mountPage(t, { existing: true });
  assert.equal(manual.reports, 0);
  await manual.click('button-continue-practice');
  assert.equal(manual.reports, 0);
});

test('automatic restores do not report starts', async t => {
  const automatic = await mountPage(t, { existing: true, autoRestore: true });
  assert.equal(automatic.reports, 0);
  assert.equal(automatic.writes, 0);
});

test('visual previews never save or report starts even after actions', async t => {
  const page = await mountPage(t, { visualPreview: true });
  assert.equal(page.reports, 0);
  await act(() => page.view.act({ type: 'pause' }));
  await act(() => page.view.act({ type: 'resume' }));
  assert.equal(page.reports, 0);
  assert.equal(page.writes, 0);
});

test('finishing a guided lesson does not report an ordinary completion', async t => {
  const page = await mountPage(t);
  const initialReports = page.reports;
  await page.click('button-start-guide');
  let stage = 'roll';
  const following = {
    enter: 'second', second: 'entry-done', capture: 'capture-done',
    block: 'block-done', unlock: 'unlock-done', home: 'complete',
  };
  while (stage !== 'complete') {
    if (GUIDE[stage].next) {
      stage = GUIDE[stage].next;
      await page.click('button-guide-next');
    } else if (stage === 'roll') {
      await act(() => page.view.act({ type: 'roll' }));
      stage = 'enter';
    } else {
      const move = page.view.room.legalMoves[0];
      assert.ok(move, `guide stage ${stage} exposes its lesson move`);
      await act(() => page.view.act({ type: 'move', piece: move.piece, dice: move.dice }));
      stage = following[stage];
    }
  }
  assert.equal(page.reports, initialReports, 'guide completion is not an ordinary saved completion');
});

for (const [label, search, previewProp] of [
  ['results', '?results=preview&players=4', 'initialResultsPreview'],
  ['effect', '?effect=win', 'initialMomentPreview'],
]) {
  test(`visual ${label} preview completion does not report`, async t => {
    const page = await mountPage(t, { search });
    assert.equal(page.reports, 0);
    assert.ok(page.view[previewProp], `the ${label} preview reaches GameView`);
    const action = primeCompletion(page.view.room);
    await act(() => page.view.act(action));
    assert.equal(page.view.room.status, 'finished');
    assert.equal(page.reports, 0, 'visual completion is not counted');
    assert.equal(page.writes, 0, 'visual completion does not touch practice persistence');
  });
}

test('rendering a restored finished save does not report a new completion', async t => {
  const page = await mountPage(t, { savedGame: completedGame() });
  assert.equal(page.reports, 0);
  await page.click('button-continue-practice');
  assert.equal(page.view.room.status, 'finished');
  assert.ok(page.find('panel-demo-finished'));
  assert.equal(page.reports, 0, 'restoring an already-finished save is not a completion transition');
});

test('an ordinary completion reports only after its save succeeds', async t => {
  const page = await mountPage(t);
  const before = page.reports;
  const action = primeCompletion(page.view.room);
  await act(() => page.view.act(action));
  assert.equal(page.view.room.status, 'finished');
  assert.equal(page.saved.status, 'finished', 'the completed practice state was persisted');
  assert.equal(page.reports, before + 1);
  assert.equal(page.reportCalls.at(-1).after.status, 'finished');
});

test('a rejected ordinary completion save does not report', async t => {
  const page = await mountPage(t, { storageFails: true });
  const action = primeCompletion(page.view.room);
  await act(() => page.view.act(action));
  assert.equal(page.reports, 0);
  assert.ok(page.find('text-save-error'));
});
