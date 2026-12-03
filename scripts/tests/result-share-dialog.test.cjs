const assert = require('node:assert/strict');
const { test } = require('node:test');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { createRequire } = require('node:module');
const ts = require('typescript');

const root = resolve(__dirname, '../..');
const localRequire = createRequire(resolve(root, 'artifacts/loodie/package.json'));
const React = localRequire('react');
const { act, create } = localRequire('react-test-renderer');
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

function loadDialog(deps) {
  const filename = resolve(root, 'artifacts/loodie/src/components/room/result-share-dialog.tsx');
  const { outputText } = ts.transpileModule(readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  });
  const module = { exports: {} };
  new Function('require', 'module', 'exports', outputText)((name) => {
    if (name in deps) return deps[name];
    if (name === 'react' || name === 'react/jsx-runtime') return localRequire(name);
    if (name.endsWith('.css')) return {};
    throw new Error(`Unmocked dependency: ${name}`);
  }, module, module.exports);
  return module.exports.ResultShareDialog;
}

test('name review, pending renders, frozen results, cancellation, fallback and reopen use real React state', async t => {
  const builds = [], shared = [], downloads = [], revoked = [];
  let shareOutcome = 'cancelled';
  const ui = ({ children, ...props }) => React.createElement('div', props, children);
  const Dialog = loadDialog({
    'lucide-react': Object.fromEntries(['AlertTriangle', 'Download', 'Loader2', 'Share2', 'ShieldCheck'].map(name => [name, () => null])),
    '@workspace/ludi-engine': { ordinal: n => `${n}th` },
    '@/components/ui/dialog': { Dialog: ui, DialogContent: ui, DialogDescription: ui, DialogTitle: ui },
    '@/components/paint': { PaintButton: props => React.createElement('button', props) },
    './result-model': {
      resultModel: room => ({ rows: room.rows }),
      shareResultRows: (room, names) => room.rows.map((r, i) => ({
        name: names.has(r.id) ? r.name : `Player ${i + 1}`, fill: r.fill,
        colorLabel: 'Red', place: i + 1, outcome: i === 0 ? 'All four home' : 'Last remaining',
      })),
    },
    './result-card': {
      resultCardFile: rows => new Promise((resolve, reject) => builds.push({ rows, resolve, reject })),
      shareResultFile: async file => { shared.push(file); if (shareOutcome === 'error') throw new Error('blocked'); return shareOutcome; },
      downloadResultFile: file => { downloads.push(file); },
    },
  });
  t.mock.method(URL, 'createObjectURL', file => `blob:${file.name}`);
  t.mock.method(URL, 'revokeObjectURL', url => revoked.push(url));
  const room = { rows: [
    { id: 'private-a', name: 'A'.repeat(150), fill: '#e2493d' },
    { id: 'private-b', name: 'Friend', fill: '#22965d' },
  ] };
  let renderer;
  await act(() => { renderer = create(React.createElement(Dialog, { room, open: true, onOpenChange() {} })); });
  t.after(async () => { await act(() => renderer.unmount()); });
  const byId = id => renderer.root.findByProps({ 'data-testid': id });
  const inputs = () => renderer.root.findAllByType('input');
  const click = async id => { await act(async () => byId(id).props.onClick()); };
  assert.ok(inputs().every(input => input.props.checked === false));
  assert.deepEqual(builds[0].rows.map(r => r.name), ['Player 1', 'Player 2']);
  assert.equal(shared.length + downloads.length, 0, 'opening cannot export');
  assert.equal(byId('button-share-result').props.disabled, true);
  const anonymous = new File(['anonymous'], 'anonymous.png');
  await act(async () => builds[0].resolve(anonymous));
  assert.equal(byId('button-share-result').props.disabled, false);
  await click('button-share-result');
  assert.match(byId('status-share-result').children.join(''), /cancelled/i);
  assert.deepEqual(shared, [anonymous]);
  assert.equal(downloads.length, 0, 'cancellation cannot trigger download');

  // Two overlapping builds: an old image may not re-enable export or leak a
  // name after that checkbox has already been cleared.
  await act(() => inputs()[0].props.onChange());
  assert.equal(byId('button-share-result').props.disabled, true);
  assert.equal(builds[1].rows[0].name, room.rows[0].name);
  await act(() => inputs()[0].props.onChange());
  await act(async () => builds[1].resolve(new File(['named'], 'obsolete.png')));
  assert.equal(byId('button-share-result').props.disabled, true);
  assert.deepEqual(revoked, ['blob:anonymous.png']);
  await act(async () => builds[2].resolve(new File(['anonymous'], 'current.png')));
  await click('button-download-result');
  assert.equal(downloads[0].name, 'current.png');
  shareOutcome = 'unavailable';
  await click('button-share-result');
  assert.equal(byId('status-share-result').props.role, 'alert');
  assert.match(byId('status-share-result').children.join(''), /Download/i);
  assert.equal(downloads.length, 1, 'fallback is explicit, never automatic');
  shareOutcome = 'error';
  await click('button-share-result');
  assert.equal(byId('status-share-result').props.role, 'alert');
  assert.equal(downloads.length, 1);

  await act(() => renderer.update(React.createElement(Dialog, {
    room: { rows: [{ id: 'new', name: 'New match' }] }, open: true, onOpenChange() {},
  })));
  assert.equal(inputs().length, 2, 'rematch must not replace reviewed result');
  await act(() => renderer.update(React.createElement(Dialog, { key: 'reopened', room, open: true, onOpenChange() {} })));
  assert.ok(inputs().every(input => input.props.checked === false));
  assert.deepEqual(builds.at(-1).rows.map(r => r.name), ['Player 1', 'Player 2']);
  await act(async () => builds.at(-1).reject(new Error('canvas unavailable')));
  assert.equal(byId('button-download-result').props.disabled, true);
  assert.ok(renderer.root.findAll(node => node.props.role === 'alert').length > 0);
});
