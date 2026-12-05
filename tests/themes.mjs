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

assert.deepEqual(errs, []); ok('no page errors');
await b.close(); srv.close();
