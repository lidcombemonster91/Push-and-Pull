// Leftover bugs found in the H3 code inspection (fixed 2026-12-09): an active session with no exercises (H3-IR-04),
// broken exercise alternatives in a backup or in stored data (H3-IR-02), a reset that can't remove its recovery copies (H3-IR-07).
// Also: entries that are not exercises (R2-06), object cursor (R2-07), reset when keys can't be listed (R2-11), plate display (R2-10).
// The service worker cache scope (H3-IR-06) is checked in update.mjs; plates and CSV in logic.test.mjs.
import { createRequire } from 'node:module'; import assert from 'node:assert/strict';
import { serve } from './serve.mjs';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const srv = await serve(4203); const U = 'http://localhost:4203/';
const b = await chromium.launch(); let n = 0; const ok = (m) => console.log(`  ✓ L${++n}. ${m}`); const errs = [];

async function open() {
  const ctx = await b.newContext({ ...devices['iPhone 14'], locale: 'ko-KR' });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  await p.goto(U); await p.waitForSelector('nav');
  const A = (a, id) => p.click(`[data-a="${a}"]${id != null ? `[data-id="${id}"]` : ''}`);
  const S = () => p.evaluate(() => JSON.parse(localStorage.getItem('pp:v1')));
  const seed = async (src) => {
    await p.evaluate((src) => { const d = JSON.parse(localStorage.getItem('pp:v1')); new Function('d', src)(d); localStorage.setItem('pp:v1', JSON.stringify(d)); }, src);
    await p.reload(); await p.waitForSelector('nav, main.wo');
  };
  const restore = async (data) => {
    await p.click('[data-a="tab"][data-id="settings"]');
    await p.setInputFiles('#file', { name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'push-and-pull', schema: 1, data })) });
  };
  const toast = () => p.textContent('#toast');
  return { ctx, p, A, S, seed, restore, toast };
}
const emptyActive = `d.sessions.push({ id: 'x', status: 'active', startedAt: Date.now(), routineName: 'R', curEx: 0, pain: [], exercises: [] }); d.activeId = 'x';`;

// ---- 1. an active session with no exercises (H3-IR-04)
{
  const { ctx, p, S, seed, restore } = await open();
  await seed(emptyActive);
  assert.equal(await p.locator('nav').count(), 1);
  assert.equal(await p.evaluate(() => window.__pp.S.activeId), null);
  assert.equal(await p.evaluate(() => window.__pp.S.sessions.some((s) => s.id === 'x')), false);
  ok('stored data pointing at an empty active session opens the Today screen, the empty session is dropped');
  const d = await S(); d.sessions.push({ id: 'y', status: 'active', startedAt: Date.now(), routineName: 'R', curEx: 0, pain: [], exercises: [] }); d.activeId = 'y';
  await restore(d); await p.waitForSelector('[data-a=confirmOk]'); await p.click('[data-a=confirmOk]');
  assert.equal(await p.locator('nav').count(), 1);
  assert.deepEqual([(await S()).activeId, (await S()).sessions.some((s) => s.id === 'y')], [null, false]);
  ok('a backup with an empty active session restores without breaking the screen');
  await seed(`${emptyActive.replaceAll("'x'", "'z'")} d.timer = { endAt: Date.now() + 60000, duration: 60, paused: false, remaining: 60, label: 'x', fired: false };`);
  assert.equal(await p.evaluate(() => window.__pp.S.timer), null); // in memory: loading never saves by itself, and every load drops it again
  ok('the dropped workout takes its rest timer with it (LB-08)');
  const two = `{ id: 'w', status: 'active', startedAt: Date.now(), routineName: 'R', pain: [], exercises: ['a', 'b'].map((k) => ({ id: 'w' + k, exerciseId: 'pull-up', skipped: false, snap: { name: 'Pull-up', ko: '풀업', mode: 'bodyweight', primary: ['등'], secondary: [], repMin: 5, repMax: 10, rir: 2, rest: 120, inc: 2.5 }, sets: [{ id: 'w' + k + 's', type: 'work', weight: 0, reps: null, rir: null, done: false }] })) }`;
  for (const cur of ['0.5', 'undefined', '7', '-3', '({ toString: null })']) {
    await seed(`d.sessions = d.sessions.filter((s) => s.status !== 'active'); d.sessions.push(${two}); d.sessions.at(-1).curEx = ${cur}; d.activeId = 'w';`);
    await p.waitForSelector('main.wo');
    assert.ok([0, 1].includes(await p.evaluate(() => window.__pp.S.sessions.find((s) => s.id === 'w').curEx)), cur);
  }
  ok('an active workout with a fractional, missing, out-of-range or object cursor opens on a real exercise (LB-09, R2-07)');
  await p.evaluate(() => { window.__pp.ui.inWorkout = false; window.__pp.render(); });
  const d2 = await S(); d2.sessions.find((s) => s.id === 'w').curEx = 0.5;
  await restore(d2); await p.waitForSelector('[data-a=confirmOk]'); await p.click('[data-a=confirmOk]'); await p.waitForSelector('main.wo');
  assert.equal((await S()).sessions.find((s) => s.id === 'w').curEx, 0);
  ok('the same from a restored backup (LB-09)');
  await ctx.close();
}

// ---- 2. broken exercise alternatives (H3-IR-02)
{
  const { ctx, p, S, seed, restore, toast } = await open();
  const before = await S();
  const bad = JSON.parse(JSON.stringify(before)); bad.exercises['cable-crunch'].alts = 'hanging-leg-raise'; delete bad.meta.exV19b;
  await restore(bad); await p.waitForFunction(() => /손상/.test(document.getElementById('toast').textContent));
  assert.equal(await p.locator('[data-a=confirmOk]').count(), 0);
  assert.deepEqual((await S()).exercises['cable-crunch'].alts, before.exercises['cable-crunch'].alts);
  ok('a backup whose alternatives are not a list is refused before anything is replaced');
  await seed(`d.exercises['junk'] = 'x'; d.exercises['cable-crunch'].alts = 5; d.exercises['crunch-x'] = { ...d.exercises['cable-crunch'], id: 'crunch-x', alts: 'oops' }; delete d.meta.exV19b;`);
  const st = await S();
  assert.equal(st.meta.exV19b, true); assert.ok(Array.isArray(st.exercises['cable-crunch'].alts)); assert.deepEqual(st.exercises['crunch-x'].alts, []);
  assert.equal(await p.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith('pp:v1:corrupt-'))), false);
  assert.ok(st.exercises['crunch-x'] && st.routines['r-abs']);
  ok('stored data with broken alternatives (and a stray non-object entry): the migration finishes, the library is kept (LB-03)');
  assert.equal('junk' in st.exercises, false);
  await seed(`d.exercises['bad-x'] = { id: 'bad-x', name: 'Bad' }; d.exercises['cable-crunch'] = 7;`);
  const st2 = await p.evaluate(() => JSON.parse(JSON.stringify(window.__pp.S))); // in memory: loading never saves by itself
  assert.deepEqual(['junk', 'bad-x', 'cable-crunch'].map((k) => k in st2.exercises), [false, false, false]);
  assert.ok(st2.exercises['crunch-x'] && st2.routines['r-abs']);
  await p.evaluate(() => window.__pp.A.openLib()); await p.waitForSelector('#pickList .row'); // the library opens
  await p.evaluate(() => { window.__pp.ui.sheet = null; window.__pp.render(); });
  assert.equal(await p.evaluate(() => window.__pp.L.validateBackup({ app: 'push-and-pull', schema: 1, data: JSON.parse(JSON.stringify(window.__pp.S)) })), null); // the export can be restored
  ok('entries that are not exercises (a string, one with no name or muscles, a number on a built-in id) are dropped, the rest stays (R2-06)');
  await ctx.close();
}

// ---- 3. reset that can't remove its recovery copies (H3-IR-07)
{
  const { ctx, p, A, S, seed, toast } = await open();
  await p.evaluate(() => { localStorage.setItem('pp:v1:before-restore', '{}'); const o = window.__rm = Storage.prototype.removeItem; Storage.prototype.removeItem = function (k) { if (k === 'pp:v1:before-restore') return; return o.call(this, k); }; });
  await p.click('[data-a="tab"][data-id="settings"]'); await A('resetAll'); await p.click('[data-a=confirmOk]'); await p.click('[data-a=confirmOk]');
  assert.match(await toast(), /복사본을 다 지우지 못했어요/); assert.deepEqual((await S()).sessions, []);
  ok('reset that leaves a recovery copy behind says so (data itself is erased)');
  await p.evaluate(() => { localStorage.setItem('pp:v1:corrupt-1', '{}'); Storage.prototype.removeItem = window.__rm; });
  await p.click('[data-a="tab"][data-id="settings"]'); await A('resetAll'); await p.click('[data-a=confirmOk]'); await p.click('[data-a=confirmOk]');
  assert.match(await toast(), /초기화했습니다/);
  assert.deepEqual(await p.evaluate(() => [localStorage.getItem('pp:v1:before-restore'), localStorage.getItem('pp:v1:corrupt-1')]), [null, null]);
  ok('a normal reset still reports success and removes the copies');
  await seed(`d.bodyLog = [{ date: '2026-01-02', kg: 81.5 }]; d.settings.barWeight = 15;`);
  await p.evaluate(() => { localStorage.setItem('pp:v1:corrupt-2', '{}'); window.__key = Storage.prototype.key; Storage.prototype.key = () => { throw new Error('list'); }; });
  await p.click('[data-a="tab"][data-id="settings"]'); await A('resetAll'); await p.click('[data-a=confirmOk]'); await p.click('[data-a=confirmOk]');
  assert.match(await toast(), /복사본을 다 지우지 못했어요/);
  await p.evaluate(() => { Storage.prototype.key = window.__key; });
  const after = await S(); assert.deepEqual([after.bodyLog, after.settings.barWeight === 15], [[], false]);
  ok('reset when the stored keys cannot be listed: the records are erased and the user is warned (LB-10, R2-11)');
  await ctx.close();
}

// ---- 4. plate calculator shows plates such as 1.125 kg as they are (R2-10)
{
  const { ctx, p, seed } = await open();
  await seed(`d.settings.plates = [1.125]; d.settings.barWeight = 20; d.sessions.push({ id: 'pl', status: 'active', startedAt: Date.now(), routineName: 'R', curEx: 0, pain: [], exercises: [{ id: 'pe', exerciseId: 'barbell-row', skipped: false, snap: { name: 'Row', ko: '로우', mode: 'total', primary: ['등'], secondary: [], repMin: 5, repMax: 10, rir: 2, rest: 120, inc: 2.5 }, sets: [{ id: 'ps', type: 'work', weight: 20, reps: null, rir: null, done: false }] }] }); d.activeId = 'pl';`);
  await p.waitForSelector('main.wo'); await p.click('[data-a=openPlate]'); await p.fill('#plW', '22.25');
  const out = await p.textContent('#plOut');
  assert.match(out, /1\.125 × 1/); assert.match(out, /1\.125kg · 총/); assert.doesNotMatch(out, /1\.13/);
  ok('the loading list and per-side total keep 1.125 kg (not 1.13)');
  await ctx.close();
}

assert.deepEqual(errs, [], 'page errors: ' + errs.join(' | '));
ok('no page errors');
await b.close(); srv.close();
