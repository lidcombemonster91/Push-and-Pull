// Theme checks (REV-D4 recommendations).
// Bundle 1 — first screen & offline: for each of the 4 themes, the very first render is already in that theme
// does not paint before the theme CSS arrives, even when it is late, and after install the app opens offline with the right <link>s and theme-color.
import { createRequire } from 'node:module'; import assert from 'node:assert/strict';
import { serve } from './serve.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const srv = await serve(4189); const U = 'http://localhost:4189/';
const b = await chromium.launch();
let n = 0; const ok = (m) => console.log(`  ✓ T${++n}. ${m}`);
const errs = [];
const THEMES = ['apple', 'iron', 'light', 'pink'];
const ON = { apple: ['apple'], iron: ['iron'], light: ['apple', 'light'], pink: ['apple', 'light', 'pink'] };
const COLOR = { apple: '#121417', iron: '#121417', light: '#f2f2f7', pink: '#fff0f6' };

// What the page looks like: enough to tell the 4 themes apart.
const look = () => {
  const cs = (el) => (el ? getComputedStyle(el) : null);
  const body = cs(document.body), h1 = cs(document.querySelector('h1')), nav = cs(document.querySelector('nav'));
  return [body.backgroundColor, body.color, h1?.fontFamily, h1?.color, nav?.backgroundColor].join(' | ');
};
const state = () => ({
  links: [...document.querySelectorAll('link[id^="th-"]')].filter((l) => l.media === 'all').map((l) => l.id.slice(3)),
  color: document.querySelector('meta[name="theme-color"]').content,
  scheme: document.querySelector('meta[name="color-scheme"]').content,
  data: document.documentElement.dataset.theme,
});
async function withTheme(ctx, t) { // a page whose saved theme is t
  const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(U); await p.waitForSelector('nav');
  await p.evaluate((t) => { const S = JSON.parse(localStorage.getItem('pp:v1')); S.settings.theme = t; localStorage.setItem('pp:v1', JSON.stringify(S)); }, t);
  return p;
}

// ---- steady look of each theme (CSS loaded normally)
const steady = {};
{
  const ctx = await b.newContext({ locale: 'ko-KR', viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  for (const t of THEMES) { const p = await withTheme(ctx, t); await p.reload(); await p.waitForSelector('nav'); await p.waitForLoadState('load'); steady[t] = await p.evaluate(look); await p.close(); }
  await ctx.close();
}
assert.equal(new Set(Object.values(steady)).size, 4, JSON.stringify(steady, null, 1)); ok('the 4 themes look different from each other (probe is meaningful)');

// ---- slow theme CSS: nothing may be painted before the saved theme's CSS has arrived (REV-D4-001).
// Service worker blocked so page.route really delays the CSS (a controlling worker would answer from its cache).
for (const t of THEMES) {
  const ctx = await b.newContext({ locale: 'ko-KR', viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  const p = await withTheme(ctx, t);
  await p.route(/\/css\/(apple|iron|light|pink)\.css$/, async (r) => { await new Promise((z) => setTimeout(z, 1200)); await r.continue(); });
  await p.reload(); await p.waitForSelector('nav'); await p.waitForLoadState('load');
  const tm = await p.evaluate((on) => ({
    paint: performance.getEntriesByType('paint').find((e) => e.name === 'first-paint')?.startTime,
    css: Math.max(...performance.getEntriesByType('resource').filter((e) => on.some((k) => e.name.endsWith(`/css/${k}.css`))).map((e) => e.responseEnd)),
  }), ON[t]);
  assert.ok(tm.css >= 1000, `${t}: CSS was really delayed (${tm.css}ms)`);
  assert.ok(tm.paint >= tm.css, `${t}: first paint ${tm.paint}ms before theme CSS ${tm.css}ms`);
  assert.equal(await p.evaluate(look), steady[t], `${t}: look after load`);
  const s = await p.evaluate(state);
  assert.deepEqual([s.links, s.color, s.scheme, s.data], [ON[t], COLOR[t], t === 'light' || t === 'pink' ? 'light' : 'dark', t]);
  ok(`${t}: theme CSS 1.2s late → first paint waits for it (${Math.round(tm.paint)}ms ≥ ${Math.round(tm.css)}ms); links ${ON[t].join('+')}, theme-color ${COLOR[t]}`);
  await ctx.close();
}

// ---- offline after install
{
  const ctx = await b.newContext({ locale: 'ko-KR', viewport: { width: 390, height: 844 }, serviceWorkers: 'allow' });
  const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(U); await p.waitForSelector('nav'); await p.evaluate(() => navigator.serviceWorker.ready);
  await p.reload(); await p.waitForSelector('nav');
  assert.ok(await p.evaluate(() => !!navigator.serviceWorker.controller)); ok('installed: page is controlled by the service worker');
  await ctx.setOffline(true);
  for (const t of THEMES) {
    await p.evaluate((t) => { const S = JSON.parse(localStorage.getItem('pp:v1')); S.settings.theme = t; localStorage.setItem('pp:v1', JSON.stringify(S)); }, t);
    await p.reload(); await p.waitForSelector('nav'); await p.waitForLoadState('load');
    const s = await p.evaluate(state);
    assert.deepEqual([s.links, s.color, s.data], [ON[t], COLOR[t], t]);
    assert.equal(await p.evaluate(look), steady[t], `${t}: offline look`);
    ok(`offline: ${t} opens with links ${ON[t].join('+')} and theme-color ${COLOR[t]}`);
  }
  await ctx.close();
}

// ---- Bundle 2 — saving & input kept
// two tabs: tab A is typing when tab B changes the theme → A's theme follows at once, typed text and cursor stay
{
  const ctx = await b.newContext({ locale: 'ko-KR', viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  const a = await withTheme(ctx, 'apple'), c = await ctx.newPage(); c.on('pageerror', (e) => errs.push(e.message));
  await a.reload(); await a.waitForSelector('nav'); await c.goto(U); await c.waitForSelector('nav');
  for (const p of [a, c]) await p.click('[data-a=tab][data-id=settings]');
  await a.click('[data-c=sBw]'); await a.keyboard.type('72.5'); await a.keyboard.press('ArrowLeft'); await a.keyboard.press('ArrowLeft');
  for (const t of ['light', 'pink', 'iron', 'apple']) {
    await c.click(`[data-a=setTheme][data-id=${t}]`);
    await a.waitForFunction((t) => document.documentElement.dataset.theme === t, t);
    const s = await a.evaluate(state);
    assert.deepEqual([s.links, s.color], [ON[t], COLOR[t]], `tab A follows ${t}`);
    assert.deepEqual(await a.evaluate(() => { const el = document.activeElement; return [el.dataset.c, el.value, el.selectionStart]; }), ['sBw', '72.5', 2], `typing kept (${t})`);
  }
  ok('other tab changes theme 4 times → this tab follows each time, typed "72.5" and cursor position kept');
  await a.keyboard.press('Enter'); await a.click('h1');
  assert.equal(await a.evaluate(() => JSON.parse(localStorage.getItem('pp:v1')).settings.bodyweight), 72.5); ok('the typed value still saves afterwards');
  await ctx.close();
}

// backups: restore through the real file picker + confirm
{
  const ctx = await b.newContext({ locale: 'ko-KR', viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  const p = await withTheme(ctx, 'iron'); await p.reload(); await p.waitForSelector('nav');
  const backup = async (theme) => p.evaluate((theme) => {
    const S = JSON.parse(localStorage.getItem('pp:v1')); const d = JSON.parse(JSON.stringify(S));
    if (theme === undefined) delete d.settings.theme; else d.settings.theme = theme;
    return JSON.stringify({ app: 'push-and-pull', schema: S.schema, exportedAt: new Date().toISOString(), data: d });
  }, theme);
  const restore = async (text, valid = true) => {
    await p.click('[data-a=tab][data-id=settings]');
    await p.setInputFiles('#file', { name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(text) });
    if (valid) { await p.click('[data-a=confirmOk]'); await p.waitForSelector('#toast:has-text("복원했습니다")'); }
    else await p.waitForSelector('#toast:has-text("JSON")');
  };
  const theme = () => p.evaluate(() => [document.documentElement.dataset.theme, JSON.parse(localStorage.getItem('pp:v1')).settings.theme]);

  await restore(await backup(undefined));
  assert.deepEqual(await theme(), ['iron', 'iron']); ok('old backup without a theme: this phone keeps its theme (iron)');
  await restore(await backup('pink'));
  assert.deepEqual(await theme(), ['pink', 'pink']); assert.deepEqual((await p.evaluate(state)).links, ON.pink); ok('backup with a theme (pink) applies it at once');
  await p.reload(); await p.waitForSelector('nav'); assert.equal((await theme())[0], 'pink'); ok('…and it is still pink after reopening');
  await restore(await backup('neon'));
  assert.equal((await theme())[0], 'apple'); assert.deepEqual((await p.evaluate(state)).links, ON.apple);
  await p.reload(); await p.waitForSelector('nav'); assert.equal((await theme())[0], 'apple'); ok('backup with an unknown theme value shows the default theme, also after reopening');
  await p.evaluate(() => { const S = JSON.parse(localStorage.getItem('pp:v1')); S.settings.theme = 'light'; localStorage.setItem('pp:v1', JSON.stringify(S)); });
  await p.reload(); await p.waitForSelector('nav');
  const before = await p.evaluate(() => localStorage.getItem('pp:v1'));
  await restore('{"app": "push-and-pull", "data": {', false);
  assert.equal(await p.locator('[data-a=confirmOk]').count(), 0);
  assert.equal(await p.evaluate(() => localStorage.getItem('pp:v1')), before); assert.equal((await theme())[0], 'light'); ok('broken JSON file: rejected, data and theme (light) untouched');
  await ctx.close();
}

assert.deepEqual(errs, []); ok('no page errors');
await b.close(); srv.close();
