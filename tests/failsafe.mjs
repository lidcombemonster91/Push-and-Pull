// Audit 2026-12-31 (pp-v34): unreadable saved data is never overwritten; a restore without its safety copy asks first.
import { createRequire } from 'node:module'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { serve } from './serve.mjs';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const srv = await serve(4215), U = 'http://localhost:4215/';
const b = await chromium.launch(); let n = 0; const ok = (m) => console.log(`  ✓ F${++n}. ${m}`); const errs = [];
async function open(locale = 'ko-KR') {
  const ctx = await b.newContext({ ...devices['iPhone 14'], locale }), p = await ctx.newPage(); p.setDefaultTimeout(8000);
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(U); await p.waitForSelector('nav');
  const raw = (k = 'pp:v1') => p.evaluate((k) => localStorage.getItem(k), k);
  const A = (a, id) => p.click(`[data-a="${a}"]${id != null ? `[data-id="${id}"]` : ''}`);
  const file = async (button) => { const [d] = await Promise.all([p.waitForEvent('download'), p.click(button)]); return fs.readFileSync(await d.path(), 'utf8'); };
  return { ctx, p, raw, A, file };
}
// the value is planted before the app's own code runs, once, so nothing in the old page can save over it
const plant = async (p, value, quota = 0) => {
  await p.evaluate(([value, quota]) => { sessionStorage.setItem('plant', JSON.stringify([value, quota])); }, [value, quota]);
  await p.addInitScript(() => {
    const [value, quota] = JSON.parse(sessionStorage.getItem('plant') || '[null,0]');
    const set = Storage.prototype.setItem;
    if (value != null) { sessionStorage.removeItem('plant'); localStorage.clear(); set.call(localStorage, 'pp:v1', value); if (quota) sessionStorage.setItem('quota', quota); }
    const q = +sessionStorage.getItem('quota');
    if (q) Storage.prototype.setItem = function (k, v) {
      let used = 0; if (this === localStorage) for (let i = 0; i < this.length; i++) { const x = this.key(i); if (x !== k) used += x.length + this.getItem(x).length; }
      if (this === localStorage && used + k.length + String(v).length > q) throw new DOMException('full', 'QuotaExceededError');
      return set.call(this, k, v);
    };
  });
  await p.reload(); await p.waitForSelector('#app > *');
};

// ---- A. unparsable data, storage more than half full
for (const locale of ['ko-KR', 'en-US']) {
  const { ctx, p, raw, file } = await open(locale);
  const broken = '{broken' + 'x'.repeat(400000);
  await plant(p, broken, 600000);
  assert.ok((await raw()) === broken, 'the unreadable original was overwritten');
  assert.equal(await p.locator('nav').count(), 0); assert.equal(await p.locator('#app button').count(), 1);
  if (locale === 'en-US') assert.doesNotMatch(await p.textContent('#app'), /[가-힣]/);
  assert.ok((await file('[data-a=exportRaw]')) === broken);
  assert.ok((await raw()) === broken);
  await ctx.close();
}
ok('broken data in a more than half full storage: kept as it is, only an export screen (Korean and English)');

// ---- B. data that reads as JSON but stops the app's own tidying
{
  const { ctx, p, raw, file } = await open();
  const d = JSON.parse(await raw());
  d.exercises.mine = { ...d.exercises['cable-fly'], id: 'mine', ko: '내 운동', custom: true };
  d.routines['r-push'].name = '내 루틴';
  d.sessions = [{ id: 's1', status: 'done', startedAt: 1, exercises: [{ sets: 5 }] }];
  delete d.meta.absV11; delete d.meta.homeV31; // pending one-time additions (this failure happens before any of them saves)
  const stored = JSON.stringify(d);
  await plant(p, stored);
  await p.waitForTimeout(600); // the timer tick
  assert.ok((await raw()) === stored, 'the original was overwritten');
  assert.ok((await file('[data-a=exportRaw]')) === stored);
  ok('data that fails while being read: nothing saved, custom exercise and routine name stay');
  // another tab writes readable data: this one opens it again and saves normally
  const good = await p.evaluate(() => { const d = JSON.parse(localStorage.getItem('pp:v1')); d.sessions = []; return JSON.stringify(d); });
  const q = await ctx.newPage(); await q.goto(U + 'manifest.webmanifest'); await q.evaluate((v) => localStorage.setItem('pp:v1', v), good);
  await p.waitForSelector('nav'); await p.click('[data-a=tab][data-id=settings]'); await p.click('[data-a=setGoal][data-id="5"]');
  assert.equal(JSON.parse(await raw()).settings.weekGoal, 5);
  ok('readable data arriving from another tab unlocks the app');
  await ctx.close();
}

// ---- C. restore safety copy
for (const locale of ['ko-KR', 'en-US']) {
  const { ctx, p, raw, A, file } = await open(locale);
  const backup = await p.evaluate(() => { const d = JSON.parse(localStorage.getItem('pp:v1')); d.settings.weekGoal = 6; return JSON.stringify({ app: 'push-and-pull', schema: d.schema, data: d }); });
  const restore = () => p.setInputFiles('#file', { name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(backup) });
  const goal = async () => JSON.parse(await raw()).settings.weekGoal;
  await p.evaluate(() => { const o = window.__o = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === 'pp:v1:before-restore') throw new DOMException('full', 'QuotaExceededError'); return o.call(this, k, v); }; });
  await A('tab', 'settings'); assert.equal(await p.locator('[data-a=exportBefore]').count(), 0);
  await restore(); await A('confirmOk');
  assert.equal(await goal(), 3, 'replaced without a safety copy and without asking');
  assert.match(await p.textContent('.sheetbox'), locale === 'ko-KR' ? /복사본/ : /copy/i);
  if (locale === 'en-US') assert.doesNotMatch(await p.textContent('.sheetbox'), /[가-힣]/);
  await p.click('.sheetbox [data-a=closeSheet]'); assert.equal(await goal(), 3);
  await restore(); await A('confirmOk'); await A('confirmOk'); assert.equal(await goal(), 6);
  // with room for the copy: one question, and Settings can export the data from before the restore
  await p.evaluate(() => { Storage.prototype.setItem = window.__o; window.__pp.A.setGoal(2); });
  await A('tab', 'settings'); await restore(); await A('confirmOk'); assert.equal(await goal(), 6);
  await A('tab', 'settings'); const before = await file('[data-a=exportBefore]');
  assert.equal(JSON.parse(before).data.settings.weekGoal, 2);
  if (locale === 'en-US') assert.doesNotMatch(await p.textContent('[data-a=exportBefore]'), /[가-힣]/);
  await p.setInputFiles('#file', { name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(before) }); await A('confirmOk'); assert.equal(await goal(), 2);
  await ctx.close();
}
ok('restore without room for the safety copy asks again; Settings exports the data from before the restore');

assert.deepEqual(errs, []); ok('no page errors');
await b.close(); srv.close();
