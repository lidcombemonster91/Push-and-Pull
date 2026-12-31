// H7 (pp-v35): start and end pictures in the form guide, kept for offline use in their own cache; new body shapes.
import { createRequire } from 'node:module'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'; import { fileURLToPath } from 'node:url';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const site = fs.mkdtempSync(path.join(os.tmpdir(), 'pp-form-'));
for (const f of ['index.html', 'sw.js', 'manifest.webmanifest', 'css', 'js', 'icons', 'fonts', 'img']) fs.cpSync(path.join(root, f), path.join(site, f), { recursive: true });
const T = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2' };
let noImg = false, down = false, stall = '';
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (p.endsWith('/')) p += 'index.html';
  const f = path.join(site, p);
  if (down) return req.socket.destroy();
  if (stall && p.endsWith(stall)) return; // weak signal: the answer never comes
  if ((noImg && p.startsWith('/img/')) || !f.startsWith(site) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': T[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'max-age=600' }); res.end(fs.readFileSync(f)); // like GitHub Pages
});
await new Promise((r) => srv.listen(4216, r)); const U = 'http://localhost:4216/';
const b = await chromium.launch(); let n = 0; const ok = (m) => console.log(`  ✓ G${++n}. ${m}`); const errs = [];
async function open(locale = 'ko-KR', ctx) {
  ctx ||= await b.newContext({ ...devices['iPhone 14'], locale });
  const p = await ctx.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(U); await p.waitForSelector('nav');
  const A = (a, id) => p.click(`[data-a="${a}"]${id != null ? `[data-id="${id}"]` : ''}`);
  const cached = () => p.evaluate(async () => { const out = {}; for (const k of await caches.keys()) if (k.startsWith('pp-img-')) out[k] = (await (await caches.open(k)).keys()).length; return out; });
  const until = async (f, what) => { for (const end = Date.now() + 15000; !(await f());) { assert.ok(Date.now() < end, what); await p.waitForTimeout(100); } };
  const guide = async (rid = 'r-push') => { await A('openStart', rid); await A('doStart'); await p.waitForSelector('.panel'); await p.click('[data-i=guide] summary'); };
  const loaded = (sel) => p.$$eval(sel, (els) => Promise.all(els.map(async (e) => { e.scrollIntoView(); await e.decode().catch(() => {}); return e.naturalWidth > 0; })));
  return { ctx, p, A, cached, until, guide, loaded };
}

// ---- first visit: no reload, pictures arrive in the background and work offline, never opened before
for (const locale of ['ko-KR', 'en-US']) {
  const { ctx, p, cached, until, guide, loaded } = await open(locale);
  await until(async () => (await cached())['pp-img-1'] === 42, 'pictures not stored on the first visit');
  down = true; await ctx.setOffline(true);
  await guide('r-legs'); assert.deepEqual(await loaded('.fimg img'), [true, true]);
  const alt = await p.$$eval('.fimg img', (els) => els.map((e) => e.alt));
  if (locale === 'ko-KR') assert.match(alt.join(), / 시작 자세,.* 끝 자세/); else { assert.doesNotMatch(await p.textContent('.fimg'), /[가-힣]/); assert.doesNotMatch(alt.join(), /[가-힣]/); }
  assert.deepEqual(await p.evaluate(() => [...document.querySelector('[data-i=guide] summary').parentElement.children].slice(1).map((e) => e.className)), ['fimg', 'mfig', 'guide']);
  down = false; await ctx.close();
}
ok('first visit, then offline: the two pictures, the muscle figure and the text, Korean and English');

// ---- body shapes fit and the selection outline is visible
{
  const { ctx, p, A } = await open();
  await A('tab', 'progress');
  const fit = await p.$$eval('#recCard svg', (svgs) => svgs.map((s) => { const v = s.viewBox.baseVal, x = s.getBBox(); return x.width > v.width * 0.5 && x.x >= 0 && x.y >= 0 && x.x + x.width <= v.width && x.y + x.height <= v.height; }));
  assert.deepEqual(fit, [true, true]);
  await p.locator('#recCard [data-id="가슴"] path').first().click();
  assert.deepEqual(await p.$eval('#recCard [data-id="가슴"] path', (e) => { const c = getComputedStyle(e); return [c.vectorEffect, c.strokeWidth]; }), ['non-scaling-stroke', '1.4px']);
  await ctx.close();
}
ok('recovery map: the whole body is inside the picture, the selected muscle has a visible outline');

// ---- library editor, own exercises, blocked pictures, empty picture cache
{
  const { ctx, p, A, cached, until } = await open();
  await A('tab', 'routines'); await A('openLib'); await A('editEx', 'cable-fly');
  assert.equal(await p.locator('.sheetbox [data-i=libguide]').getAttribute('open'), null);
  await p.fill('#xKo', '내가 고친 이름');
  await p.click('.sheetbox [data-i=libguide] summary'); assert.equal(await p.locator('.sheetbox .fimg img').count(), 2); assert.equal(await p.locator('.sheetbox .mfig').count(), 1);
  assert.equal(await p.inputValue('#xKo'), '내가 고친 이름');
  await p.waitForFunction(() => window.__pp.ui.sheet.guide); // the toggle event comes a moment after the click
  await p.selectOption('#xMode', 'time'); assert.equal(await p.locator('.sheetbox [data-i=libguide][open]').count(), 1); assert.equal(await p.inputValue('#xKo'), '내가 고친 이름');
  await p.evaluate(() => window.__pp.A.newExercise()); assert.equal(await p.locator('[data-i=libguide]').count(), 0);
  await p.evaluate(() => { const S = window.__pp.S; S.exercises.mine = { ...S.exercises['cable-fly'], id: 'mine', custom: true }; window.__pp.A.editEx('mine'); });
  await p.click('.sheetbox [data-i=libguide] summary'); assert.equal(await p.locator('.sheetbox .fimg').count(), 0); assert.ok((await p.textContent('.sheetbox [data-i=libguide]')).length > 30);
  await until(async () => (await cached())['pp-img-1'] === 42, 'fill');
  await ctx.close();
}
ok('library editor: the guide opens with pictures and keeps typed values; new exercise has none; own exercise is text only');
{
  noImg = true;
  const { ctx, p, cached, guide } = await open();
  await guide(); await p.waitForSelector('.fimg[hidden]', { state: 'attached' });
  assert.ok(await p.locator('[data-i=guide] dl.guide').isVisible()); assert.equal((await cached())['pp-img-1'] || 0, 0, 'a failed answer was stored');
  down = true; await ctx.setOffline(true); await p.reload(); await p.waitForSelector('main.wo');
  ok('pictures blocked: the text stays, failures are not stored, and the app starts offline with an empty picture cache');
  down = false; noImg = false; await ctx.close();
}

// ---- a changed picture at the same address: new cache number brings the new bytes
{
  const { ctx, p, cached, until } = await open();
  await until(async () => (await cached())['pp-img-1'] === 42, 'fill');
  await p.reload(); await p.waitForSelector('nav'); // an installed app: the takeover reloads it, and it sends the list again
  const f = 'img/form/cable-fly-1.svg', old = fs.readFileSync(path.join(site, f), 'utf8');
  fs.writeFileSync(path.join(site, f), old + '<!-- new -->');
  const sw = path.join(site, 'sw.js'); fs.writeFileSync(sw, fs.readFileSync(sw, 'utf8').replace("'pp-img-1'", "'pp-img-2'").replace(/const VERSION = 'pp-v(\d+)'/, "const VERSION = 'pp-v$10'"));
  await p.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update());
  await until(async () => { const c = await cached().catch(() => ({})); return c['pp-img-2'] === 42 && !c['pp-img-1']; }, 'new picture cache');
  down = true; await ctx.setOffline(true);
  assert.match(await p.evaluate((f) => fetch(f).then((r) => r.text()), f), /<!-- new -->/);
  down = false; await ctx.close();
}
ok('raising the picture cache number drops the old cache and stores the new bytes, not the HTTP-cached ones');

// ---- one picture that never arrives must not hold back the next app version
{
  stall = '/img/form/incline-db-press-2.svg';
  const { ctx, p, until } = await open();
  await until(() => p.evaluate(async () => !!(await caches.match('img/form/incline-db-press-1.svg'))), 'filling');
  const sw = path.join(site, 'sw.js'); fs.writeFileSync(sw, fs.readFileSync(sw, 'utf8').replace(/const VERSION = 'pp-v\d+'/, "const VERSION = 'pp-v999'"));
  await p.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update());
  await until(() => p.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); return !r.installing && !r.waiting && (await caches.keys()).includes('pp-v999'); }).catch(() => false), 'the new version stays waiting behind a picture download');
  stall = ''; await ctx.close();
}
ok('a stalled picture download does not hold back an app update');

assert.deepEqual(errs, []); ok('no page errors');
await b.close(); srv.close(); fs.rmSync(site, { recursive: true });
