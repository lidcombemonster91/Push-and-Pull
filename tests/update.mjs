// Deploy-update path: with GitHub Pages' HTTP caching (max-age=600), a phone that already has the app
// must switch to the new version on the next open, without reinstalling.
import { createRequire } from 'node:module'; import assert from 'node:assert/strict';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const site = fs.mkdtempSync(path.join(os.tmpdir(), 'pp-site-'));
for (const f of ['index.html', 'sw.js', 'manifest.webmanifest']) fs.copyFileSync(path.join(root, f), path.join(site, f));
for (const d of ['css', 'js', 'icons', 'fonts']) fs.cpSync(path.join(root, d), path.join(site, d), { recursive: true });
const T = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2' };
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (p.endsWith('/')) p += 'index.html';
  const f = path.join(site, p); if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': T[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'max-age=600' }); // like GitHub Pages
  res.end(fs.readFileSync(f));
});
await new Promise((r) => srv.listen(4211, r));
let n = 0; const ok = (m) => console.log(`  ✓ U${++n}. ${m}`);
const b = await chromium.launch(); const ctx = await b.newContext({ locale: 'ko-KR', viewport: { width: 390, height: 844 } }); const p = await ctx.newPage();
const build = () => p.evaluate(() => { const m = document.getElementById('build')?.textContent.match(/pp-[\w-]+/); return m && m[0]; });
await p.goto('http://localhost:4211/'); await p.waitForSelector('nav'); await p.evaluate(() => navigator.serviceWorker.ready);
await p.reload(); await p.waitForSelector('nav'); await p.click('[data-a=tab][data-id=settings]');
const v1 = await build(); assert.ok(v1); ok(`installed and controlled by the service worker (${v1})`);
await p.click('[data-a=tab][data-id=today]'); await p.click('[data-a=openStart]'); await p.click('[data-a=doStart]'); await p.waitForSelector('.panel');
await p.fill('[data-c=wInput]', '20'); await p.dispatchEvent('[data-c=wInput]', 'change'); await p.click('[data-a=complete]');
await p.evaluate(async () => { for (const n of ['other-app', 'pp-photos']) await (await caches.open(n)).put('other.txt', new Response('x')); }); // another app on the same origin (Codex H3-IR-06)
// "deploy" a new version: new build id in app.js + sw.js (HTTP cache still holds the old files for 10 minutes)
for (const [f, a, z] of [['js/app.js', `const BUILD = '${v1}'`, "const BUILD = 'pp-next'"], ['sw.js', `const VERSION = '${v1}'`, "const VERSION = 'pp-next'"]]) {
  const fp = path.join(site, f); const s = fs.readFileSync(fp, 'utf8'); assert.ok(s.includes(a), f); fs.writeFileSync(fp, s.replace(a, z));
}
// next time the user opens the app (one navigation), it should end up on the new version by itself
await p.goto('http://localhost:4211/'); await p.waitForFunction(() => window.__pp, null, { timeout: 15000 });
await p.waitForFunction(async () => { const r = await fetch('js/app.js'); return (await r.text()).includes("'pp-next'"); }, null, { timeout: 15000 });
// The new service worker takes over and the app reloads itself once, at a moment we can't predict.
// Instead of sleeping a fixed time, keep looking at the Settings build line until it says pp-next;
// a look cut off by that reload ("context destroyed") just means: look again.
const settingsBuild = async () => { try { await p.waitForFunction(() => window.__pp && document.querySelector('nav, main'), null, { timeout: 5000 }); await p.evaluate(() => { window.__pp.ui.inWorkout = false; window.__pp.ui.tab = 'settings'; window.__pp.render(); }); return await build(); } catch (_) { return null; } };
let seen = null; for (const end = Date.now() + 15000; Date.now() < end && (seen = await settingsBuild()) !== 'pp-next';) await p.waitForTimeout(200);
assert.equal(seen, 'pp-next'); ok('after a deploy, opening the app once switches to the new version (no reinstall)');
assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('pp:v1')).sessions[0].exercises[0].sets[0].done), true); ok('workout in progress survives the update');
assert.ok(await p.evaluate(async () => { const k = await caches.keys(); return k.includes('other-app') && k.includes('pp-photos'); })); ok("the new service worker keeps another app's cache on the same origin (H3-IR-06)");
await b.close(); srv.close(); fs.rmSync(site, { recursive: true, force: true });

// ---- "업데이트 확인" button: one tap installs a newer server version; same version says "up to date"
{
  const site2 = fs.mkdtempSync(path.join(os.tmpdir(), 'pp-site2-'));
  for (const f of ['index.html', 'sw.js', 'manifest.webmanifest']) fs.copyFileSync(path.join(root, f), path.join(site2, f));
  for (const d of ['css', 'js', 'icons', 'fonts']) fs.cpSync(path.join(root, d), path.join(site2, d), { recursive: true });
  const srv2 = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (p.endsWith('/')) p += 'index.html';
    const f = path.join(site2, p); if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': T[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'max-age=600' }); res.end(fs.readFileSync(f));
  });
  await new Promise((r) => srv2.listen(4212, r));
  const b2 = await chromium.launch(); const c2 = await b2.newContext({ locale: 'ko-KR', viewport: { width: 390, height: 844 } }); const q = await c2.newPage();
  const bld = () => q.evaluate(() => document.getElementById('build')?.textContent.match(/pp-[\w-]+/)?.[0]);
  await q.goto('http://localhost:4212/'); await q.waitForSelector('nav'); await q.evaluate(() => navigator.serviceWorker.ready); await q.reload(); await q.waitForSelector('nav');
  await q.click('[data-a=tab][data-id=settings]'); const cur = await bld();
  await q.click('[data-a=checkUpdate]'); await q.waitForFunction(() => /최신 버전이에요/.test(document.getElementById('toast').textContent));
  ok(`button on the newest version says "최신 버전이에요 (${cur})"`);
  assert.equal(await q.evaluate(async () => { for (const k of await caches.keys()) if ((await (await caches.open(k)).keys()).some((r) => new URL(r.url).pathname.endsWith('/sw.js'))) return k; return null; }), null);
  ok('the version check is never kept in the offline cache, so the next check sees a new deploy (LB-05)');
  await q.click('[data-a=tab][data-id=today]'); await q.click('[data-a=openStart]'); await q.click('[data-a=doStart]'); await q.waitForSelector('.panel');
  await q.fill('[data-c=wInput]', '22'); await q.dispatchEvent('[data-c=wInput]', 'change'); await q.click('[data-a=complete]');
  for (const [f, a, z] of [['js/app.js', `const BUILD = '${cur}'`, "const BUILD = 'pp-button'"], ['sw.js', `const VERSION = '${cur}'`, "const VERSION = 'pp-button'"]]) {
    const fp = path.join(site2, f); fs.writeFileSync(fp, fs.readFileSync(fp, 'utf8').replace(a, z));
  }
  // another app on the same origin: its own service worker scope and cache must survive the button (Codex H3-IR-06)
  fs.mkdirSync(path.join(site2, 'other')); fs.writeFileSync(path.join(site2, 'other', 'sw.js'), '');
  await q.evaluate(async () => { await navigator.serviceWorker.register('other/sw.js', { scope: 'other/' }); for (const n of ['other-app', 'pp-photos']) await (await caches.open(n)).put('other.txt', new Response('x')); });
  await q.click('[data-a=exitWorkout]'); await q.click('[data-a=tab][data-id=settings]');
  await Promise.all([q.waitForNavigation(), q.click('[data-a=checkUpdate]')]); await q.waitForSelector('main'); await q.waitForFunction(() => window.__pp);
  await q.evaluate(() => { window.__pp.ui.inWorkout = false; window.__pp.ui.tab = 'settings'; window.__pp.render(); });
  assert.equal(await bld(), 'pp-button'); ok('newer version on the server: ONE tap installs it (even inside the 10-min HTTP cache window)');
  assert.equal(await q.evaluate(() => JSON.parse(localStorage.getItem('pp:v1')).sessions[0].exercises[0].sets[0].weight), 22); ok('workout data untouched by the update button');
  await q.evaluate(() => navigator.serviceWorker.ready); assert.ok(await q.evaluate(async () => (await caches.keys()).includes('pp-button'))); ok('offline cache rebuilt for the new version');
  assert.deepEqual(await q.evaluate(async () => [(await caches.keys()).includes('other-app') && (await caches.keys()).includes('pp-photos'), (await navigator.serviceWorker.getRegistrations()).some((r) => r.scope.endsWith('/other/'))]), [true, true]);
  ok("the update button leaves another app's cache and service worker alone (H3-IR-06)");
  // storage full: the button must not reload, unsaved data would be lost; the language switch neither (LB-04).
  // No service worker here, so the browser can't take over on its own and only the button could reload the page.
  {
    const c3 = await b2.newContext({ locale: 'ko-KR', viewport: { width: 390, height: 844 }, serviceWorkers: 'block' }); const r = await c3.newPage();
    await r.goto('http://localhost:4212/'); await r.waitForSelector('nav'); await r.click('[data-a=tab][data-id=settings]');
    for (const f of [['js/app.js', 'BUILD'], ['sw.js', 'VERSION']]) { const fp = path.join(site2, f[0]); fs.writeFileSync(fp, fs.readFileSync(fp, 'utf8').replace(`const ${f[1]} = 'pp-button'`, `const ${f[1]} = 'pp-button2'`)); }
    const full = () => r.evaluate(() => { window.__origSet ||= Storage.prototype.setItem; const orig = window.__origSet; Storage.prototype.setItem = function (k, v) { if (k === 'pp:v1') throw new DOMException('full', 'QuotaExceededError'); return orig.call(this, k, v); }; window.__noReload = true; });
    const roomy = () => r.evaluate(() => { Storage.prototype.setItem = window.__origSet; });
    // the first save works, then an edit made while the new files download can't be saved: still no reload (Codex V30-01)
    await r.route(/\/css\/app\.css$/, async (x) => { await new Promise((z) => setTimeout(z, 2500)); await x.continue(); });
    await r.click('[data-a=checkUpdate]'); await r.waitForFunction(() => /업데이트하는 중/.test(document.getElementById('toast').textContent));
    await full(); const goal = await r.evaluate(() => window.__pp.S.settings.weekGoal) === 5 ? 4 : 5;
    await r.click(`[data-a=setGoal][data-id="${goal}"]`); await r.waitForFunction(() => /저장 실패/.test(document.getElementById('toast').textContent));
    await roomy(); // space comes back before the downloads end: the final save would work, but the failed edit still stops the reload (Codex V30-R2-03)
    await r.waitForFunction(() => /업데이트를 멈췄어요/.test(document.getElementById('toast').textContent), null, { timeout: 10000 });
    await r.waitForTimeout(1000);
    assert.deepEqual(await r.evaluate(() => [window.__noReload, window.__pp.S.settings.weekGoal]), [true, goal]); ok('an edit that fails to save during the download → no reload, the edit stays on screen (Codex V30-01)');
    await r.unroute(/\/css\/app\.css$/);
    // a failed first save stops before any update work starts (Codex V30-R2-05)
    await full();
    await r.evaluate(() => { window.__dl = 0; const f = window.fetch; window.fetch = (u, o) => { if (o?.cache === 'reload') window.__dl++; return f(u, o); }; });
    await r.click('[data-a=checkUpdate]'); await r.waitForFunction(() => /업데이트를 멈췄어요/.test(document.getElementById('toast').textContent));
    await r.waitForTimeout(1500); assert.deepEqual(await r.evaluate(() => [window.__noReload, window.__dl]), [true, 0]); ok('storage full → the update button stops and says so, no download, no reload (LB-04)');
    const lang0 = await r.evaluate(() => [window.__pp.S.settings.lang]);
    await r.evaluate(() => { document.getElementById('toast').textContent = ''; });
    await r.click('[data-a=setLang][data-id=en]'); await r.waitForFunction(() => /저장 실패/.test(document.getElementById('toast').textContent)); await r.waitForTimeout(800);
    assert.deepEqual(await r.evaluate(() => [window.__noReload, [window.__pp.S.settings.lang], document.documentElement.lang]), [true, lang0, 'ko']); ok('storage full → the language switch keeps the page and the language (LB-04)');
    await c3.close();
  }
  { // the version check works but the worker's own update fails: say so, no reload into the old version (S33-CR-03)
    const c4 = await b2.newContext({ locale: 'ko-KR', viewport: { width: 390, height: 844 } }), r = await c4.newPage(); r.setDefaultTimeout(8000);
    await r.goto('http://localhost:4212/'); await r.waitForSelector('nav'); await r.evaluate(() => navigator.serviceWorker.ready); await r.reload(); await r.waitForSelector('nav');
    await r.evaluate(() => { window.__noReload = true; ServiceWorkerRegistration.prototype.update = () => Promise.reject(new TypeError('network')); const f = window.fetch; window.fetch = (u, o) => (String(u).startsWith('sw.js?check') ? Promise.resolve(new Response("const VERSION = 'pp-v999'")) : f(u, o)); });
    await r.click('[data-a=tab][data-id=settings]'); await r.click('[data-a=checkUpdate]');
    await r.waitForFunction(() => /업데이트를 끝내지 못했어요/.test(document.getElementById('toast').textContent)); await r.waitForTimeout(500);
    assert.equal(await r.evaluate(() => window.__noReload), true); assert.ok(!r.url().includes('v=')); ok('the worker cannot update: a message instead of a silent reload into the old version (S33-CR-03)');
    await c4.close();
  }
  await b2.close(); srv2.close(); fs.rmSync(site2, { recursive: true, force: true });
}
