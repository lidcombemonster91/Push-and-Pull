// Safety work before H7 (pp-v33): app files never mix versions offline, storage use is shown before it is full,
// PR marks follow edits of completed sets (H5-R2-09), a backup whose running workout has no pain list opens (V30-P).
import { createRequire } from 'node:module'; import assert from 'node:assert/strict';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { serve } from './serve.mjs';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const b = await chromium.launch(); let n = 0; const ok = (m) => console.log(`  ✓ S${++n}. ${m}`); const errs = [];

// ---- 1. a deploy that only half arrives (gym signal): some files are already new, the rest fail
{
  const T = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2' };
  let half = false, dead = false; const newLogic = () => fs.readFileSync(path.join(root, 'js/logic.js'), 'utf8').replace('export const usableTime =', 'export const usableTimeNew ='); // the new app.js would match it, the old one does not
  const srv = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (p.endsWith('/')) p += 'index.html';
    const f = path.join(root, p), logic = p === '/js/logic.js';
    if (dead || (half && !logic)) return req.socket.destroy();
    if (!f.startsWith(root) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': T[path.extname(f)] || 'application/octet-stream' }); res.end(half && logic ? newLogic() : fs.readFileSync(f));
  });
  await new Promise((r) => srv.listen(4213, r));
  assert.notEqual(newLogic(), fs.readFileSync(path.join(root, 'js/logic.js'), 'utf8'));
  const ctx = await b.newContext({ locale: 'ko-KR', viewport: { width: 390, height: 844 } }), p = await ctx.newPage(); p.setDefaultTimeout(8000);
  const U = 'http://localhost:4213/';
  await p.goto(U); await p.waitForSelector('nav'); await p.evaluate(() => navigator.serviceWorker.ready); await p.reload(); await p.waitForSelector('nav');
  assert.ok(await p.evaluate(() => !!navigator.serviceWorker.controller));
  half = true;
  for (let i = 1; i <= 3; i++) { await p.goto(U); await p.waitForSelector('nav', { timeout: 5000 }).catch(() => assert.fail(`blank app on open ${i}`)); await p.waitForTimeout(500); }
  ok('half a deploy reached the phone: the app still opens three times, on its complete old files');

  // the phone cleared the cache: the app refills it as a whole and works offline again
  half = false; await p.evaluate(async () => { for (const k of await caches.keys()) await caches.delete(k); });
  await p.goto(U); await p.waitForSelector('nav');
  const full = () => p.evaluate(async () => { const txt = await (await fetch('sw.js')).text(), v = txt.match(/VERSION = '([^']+)'/)[1], shell = JSON.parse(txt.match(/const SHELL = (\[[^\]]*\])/)[1].replace(/'/g, '"')); const c = await caches.open(v); return (await Promise.all(shell.map((u) => c.match(u)))).every(Boolean); });
  for (const end = Date.now() + 8000; !(await full());) { assert.ok(Date.now() < end, 'cache not refilled'); await p.waitForTimeout(100); }
  dead = true; await p.goto(U); await p.waitForSelector('nav');
  ok('cache cleared by the phone: refilled on the next open, then opens offline');
  await ctx.close(); srv.close();
}

const srv = await serve(4214); const U = 'http://localhost:4214/';
async function open(locale = 'ko-KR') {
  const ctx = await b.newContext({ ...devices['iPhone 14'], locale }), p = await ctx.newPage(); p.setDefaultTimeout(8000);
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  await p.goto(U); await p.waitForSelector('nav');
  const A = (a, id) => p.click(`[data-a="${a}"]${id != null ? `[data-id="${id}"]` : ''}`);
  const seed = async (src, arg) => {
    await p.evaluate(([src, arg]) => { const d = JSON.parse(localStorage.getItem('pp:v1')); new Function('d', 'arg', src)(d, arg); localStorage.setItem('pp:v1', JSON.stringify(d)); }, [src, arg]);
    await p.reload(); await p.waitForSelector('nav, main.wo');
  };
  return { ctx, p, A, seed };
}

// ---- 2. storage use
for (const locale of ['ko-KR', 'en-US']) {
  const { ctx, p, A } = await open(locale);
  // fill with a neighbour key (another app on this address shares the same limit) up to a given share of 5 MB
  const fill = (pct) => p.evaluate((pct) => {
    localStorage.removeItem('other-app'); let used = 0; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); used += (k.length + localStorage.getItem(k).length) * 2; }
    localStorage.setItem('other-app', 'x'.repeat(Math.round((5 * 1024 * 1024 * pct / 100 - used) / 2) - 'other-app'.length)); window.__pp.ui.tab = 'today'; window.__pp.render();
  }, pct);
  assert.equal(await p.locator('#full').count(), 0);
  await fill(79); assert.equal(await p.locator('#full').count(), 0);
  await A('tab', 'settings'); assert.match(await p.textContent('#usage'), /79%/); await A('tab', 'today');
  await fill(81); assert.match(await p.textContent('#full'), /81%/);
  if (locale === 'en-US') { assert.doesNotMatch(await p.textContent('#full'), /[가-힣]/); await A('tab', 'settings'); assert.doesNotMatch(await p.textContent('#usage'), /[가-힣]/); }
  assert.ok(await p.evaluate(() => localStorage.getItem('pp:v1') && localStorage.getItem('other-app'))); // nothing is deleted by itself
  await ctx.close();
}
{ // the copy kept before a restore is named, so nobody deletes workouts because of it (S33-CR-04)
  const { ctx, p } = await open();
  await p.evaluate(() => { localStorage.setItem('pp:v1:before-restore', 'x'.repeat(Math.round(5 * 1024 * 1024 * 0.42))); window.__pp.render(); });
  assert.match(await p.textContent('#full'), /복사본.*8[0-9]%/); await ctx.close();
}
ok('storage: Settings shows the share, Today warns at 81% and not at 79%, Korean and English');

// ---- 3. PR marks follow edits
{
  const { ctx, p, A, seed } = await open();
  const sets = (w) => [1, 2, 3].map((i) => ({ id: 'h' + i, type: 'work', weight: w, reps: 10, rir: 2, done: true, doneAt: 1e12 }));
  await seed(`const e = d.exercises['cable-fly']; d.routines['r-t'] = { ...d.routines['r-push'], id: 'r-t', name: 'T', items: [{ id: 'i1', exerciseId: 'cable-fly', sets: 3, repMin: 10, repMax: 15, rest: 0, rir: 2 }] }; d.routineOrder.push('r-t');
    d.sessions.push({ id: 'old', status: 'done', routineName: 'T', startedAt: 1e12, endedAt: 1e12 + 36e5, pain: [], exercises: [{ id: 'oe', exerciseId: 'cable-fly', skipped: false, snap: { ...e }, sets: arg }] });`, sets(20));
  await p.evaluate(() => window.__pp.A.openStart('r-t')); await A('doStart'); await p.waitForSelector('.panel');
  const row = async () => (await p.$$eval('.srow .ck', (els) => els.map((e) => e.textContent.trim()))).join('|');
  const type = async (c, v) => { await p.fill(`[data-c=${c}]`, v); await p.dispatchEvent(`[data-c=${c}]`, 'change'); };
  await type('wInput', '30'); await A('complete'); await type('wInput', '30'); await A('complete');
  assert.equal(await row(), 'PR||');
  await A('selSet', 0); await p.evaluate(() => { document.getElementById('toast').textContent = ''; }); await type('wInput', '15');
  assert.equal(await row(), '|PR|'); assert.equal(await p.textContent('#toast'), '');
  assert.deepEqual(await p.evaluate(() => JSON.parse(localStorage.getItem('pp:v1')).sessions.at(-1).exercises[0].sets.map((s) => !!s.pr)), [false, true, false]);
  await type('wInput', '32.5'); assert.equal(await row(), 'PR||');
  const seenRows = []; for (let i = 0; i < 30 && (await row()) !== '|PR|'; i++) { await A('wStep', -1); seenRows.push(await row()); } // the ± buttons too
  assert.ok(seenRows.includes('PR|PR|'), 'between history (20) and the second set (30) both are records: ' + seenRows);
  assert.equal(await row(), '|PR|');
  // tap the check mark of another row while the weight field still holds an unsaved edit that changes that mark (S33-CR-02)
  await A('selSet', 0); await type('wInput', '32.5'); assert.equal(await row(), 'PR||');
  const ck = await p.locator('.srow .ck').nth(1).boundingBox(); await p.fill('[data-c=wInput]', '15');
  await p.mouse.click(ck.x + ck.width / 2, ck.y + ck.height / 2);
  assert.equal(await row(), '|PR|'); assert.equal(await p.evaluate(() => [...document.querySelectorAll('.srow')].findIndex((e) => e.classList.contains('sel'))), 1);
  await A('selSet', 0); await type('rInput', ''); assert.equal(await row(), '|PR|'); await type('rInput', '10');
  await A('selSet', 1); await A('uncomplete'); assert.equal(await row(), '||');
  ok('PR mark leaves a lowered set, moves to the set that now holds it, returns when raised; no second cheer; stored');
  await ctx.close();
}

// ---- 4. backup without a pain list in the running workout
{
  const { ctx, p, A } = await open();
  await A('openStart', 'r-push'); await A('doStart'); await p.waitForSelector('.panel');
  const make = (pain) => p.evaluate((pain) => { const d = JSON.parse(localStorage.getItem('pp:v1')); for (const s of d.sessions) if (pain === undefined) delete s.pain; else s.pain = pain; return JSON.stringify({ app: 'push-and-pull', schema: d.schema, data: d }); }, pain);
  const none = await make(undefined), bad = await make('무릎');
  await A('exitWorkout'); await A('tab', 'settings');
  const restore = (txt) => p.setInputFiles('#file', { name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(txt) });
  await restore(bad); await p.waitForFunction(() => document.getElementById('toast').textContent); assert.equal(await p.locator('[data-a=confirmOk]').count(), 0);
  await restore(none); await A('confirmOk'); await p.waitForSelector('.panel');
  await p.click('summary:has-text("메모")'); await A('openPain'); await A('pickPart', await p.getAttribute('[data-a=pickPart]', 'data-id')); await A('addPain');
  assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('pp:v1')).sessions.at(-1).pain.length), 1);
  ok('backup without a pain list: the workout opens and pain can be added; a wrong pain value is still refused');
  await ctx.close();
}

assert.deepEqual(errs, []); ok('no page errors');
await b.close(); srv.close();
