// What the app needs offline (sw.js SHELL) and what the deploy workflow copies must match the files the app really uses.
// Runs in `npm test`, so GitHub stops a deploy that would leave a file behind.
import test from 'node:test'; import assert from 'node:assert/strict';
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import os from 'node:os'; import { spawnSync } from 'node:child_process';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const sw = read('sw.js'), wf = fs.readdirSync(path.join(root, '.github/workflows')).map((f) => read('.github/workflows/' + f)).join('\n');
const shellOf = (txt) => JSON.parse(txt.match(/const SHELL = (\[[^\]]*\])/)[1].replace(/'/g, '"'));
const copiedOf = (txt) => txt.match(/cp -r (.+) _site\//)[1].trim().split(/\s+/);

/** Files the page loads itself: modules (followed from app.js), and what index.html and the CSS point to. */
function used() {
  const out = new Set(['index.html', 'manifest.webmanifest']), queue = ['js/app.js'];
  while (queue.length) {
    const f = queue.pop(); if (out.has(f)) continue; out.add(f);
    for (const m of read(f).matchAll(/(?:from|import)\s*\(?\s*['"](\.[^'"]+)['"]/g)) queue.push(path.posix.join(path.posix.dirname(f), m[1]));
  }
  const html = read('index.html');
  for (const m of html.matchAll(/(?:href|src)="(?!https?:|data:|#)([^"'$+]+\.[a-z0-9]+)"/g)) out.add(m[1].replace(/^\.\//, ''));
  for (const f of fs.readdirSync(path.join(root, 'css'))) {
    out.add('css/' + f); // the four theme files are written into the page by a script
    for (const m of read('css/' + f).matchAll(/(?:url\(|@import\s+)['"]?(?!data:|url)([^'")\s]+)['"]?/g)) out.add(path.posix.join('css', m[1]));
  }
  return [...out];
}
/** App folders at the top level: a new one (pictures, say) must be deployed even when only a string in the JS names it (S33-CR-05). */
const NOT_APP = ['docs', 'tests', 'node_modules'];
const folders = () => fs.readdirSync(root, { withFileTypes: true }).filter((e) => e.isDirectory() && !e.name.startsWith('.') && !NOT_APP.includes(e.name)).map((e) => e.name);
const problems = (shell, copied, files = used(), dirs = folders()) => [
  ...dirs.filter((f) => !copied.includes(f)).map((f) => `folder not deployed: ${f}`),
  ...shell.filter((f) => f !== './' && !fs.existsSync(path.join(root, f))).map((f) => `SHELL names a missing file: ${f}`),
  ...files.filter((f) => !shell.includes(f)).map((f) => `not in SHELL: ${f}`),
  ...[...new Set([...shell.filter((f) => f !== './'), ...files, 'sw.js'])].filter((f) => !copied.includes(f.split('/')[0])).map((f) => `not deployed: ${f}`),
];

test('every file the app uses is in SHELL and in the deploy copy list', () => {
  const files = used(); assert.ok(files.includes('js/logic.js') && files.includes('css/pink.css') && files.some((f) => f.startsWith('fonts/')), files.join());
  assert.deepEqual(problems(shellOf(sw), copiedOf(wf)), []);
  for (const i of JSON.parse(read('manifest.webmanifest')).icons) assert.ok(fs.existsSync(path.join(root, i.src)), i.src);
});
test('the check notices a file left out of SHELL, a folder left out of the deploy and a wrong name', () => {
  const s = shellOf(sw), c = copiedOf(wf);
  assert.deepEqual(problems(s.filter((f) => f !== 'js/session.js'), c), ['not in SHELL: js/session.js']);
  assert.ok(problems(s, c.filter((f) => f !== 'fonts')).some((x) => x.startsWith('not deployed: fonts/')));
  assert.deepEqual(problems(s, c, used(), [...folders(), 'img']), ['folder not deployed: img']);
  assert.deepEqual(problems([...s, 'js/nope.js'], c), ['SHELL names a missing file: js/nope.js']);
});
test('BUILD (app.js) and VERSION (sw.js) are the same pp-v number', () => {
  const v = sw.match(/const VERSION = '([^']+)'/)[1];
  assert.match(v, /^pp-v\d+$/); assert.equal(read('js/app.js').match(/const BUILD = '([^']+)'/)[1], v);
});

/** Audit 2026-12-31: the other tests import only some modules, so a typo in app.js would be deployed. */
const syntaxError = (f) => { const r = spawnSync(process.execPath, ['--check', f], { encoding: 'utf8' }); return r.status === 0 ? null : r.stderr; };
test('every app script and the service worker parse', () => {
  for (const f of ['sw.js', ...fs.readdirSync(path.join(root, 'js')).filter((f) => f.endsWith('.js')).map((f) => 'js/' + f)]) assert.equal(syntaxError(path.join(root, f)), null, f);
});
test('the syntax check notices a broken module', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pp-')); t.after(() => fs.rmSync(dir, { recursive: true }));
  fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}'); fs.writeFileSync(path.join(dir, 'x.js'), "import a from './a.js';\nexport const b = ;\n");
  assert.match(syntaxError(path.join(dir, 'x.js')), /SyntaxError/);
});
