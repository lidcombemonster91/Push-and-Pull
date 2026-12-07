// H2 drop / failure sets in the browser: the set-number type menu, drop flow and rest timer, addSet / RIR / applySug
// rules, the menu across another tab's changes, and the load / restore clean-up (normalizeSets).
import { createRequire } from 'node:module'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { serve } from './serve.mjs';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const srv = await serve(4199); const U = 'http://localhost:4199/';
const b = await chromium.launch(); let n = 0; const ok = (m) => console.log(`  ✓ D${++n}. ${m}`); const errs = [];
const HANGUL = /[가-힣ㄱ-ㆎ]/;

async function open(locale = 'ko-KR') {
  const ctx = await b.newContext({ ...devices['iPhone 14'], locale });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  await p.goto(U); await p.waitForSelector('nav');
  const A = (a, id) => p.click(`[data-a="${a}"]${id != null ? `[data-id="${id}"]` : ''}`);
  const S = () => p.evaluate(() => JSON.parse(localStorage.getItem('pp:v1')));
  const act = async () => (await S()).sessions.find((x) => x.status === 'active');
  return { ctx, p, A, S, act };
}
// One machine exercise with the given set types (weights 40 / reps 10 filled in), started as the active workout.
async function start(p, types, extra = {}) {
  await p.evaluate(({ types, extra }) => {
    const S = window.__pp.S;
    S.routines['r-h2'] = { id: 'r-h2', name: 'H2', desc: '', builtin: false, updatedAt: Date.now(), items: [{ id: 'h0', exerciseId: 'machine-chest-press', sets: types.length, repMin: 8, repMax: 12, rir: 2, rest: 90 }] };
    S.routineOrder.push('r-h2'); Object.assign(S, extra); localStorage.setItem('pp:v1', JSON.stringify(S));
  }, { types, extra });
  await p.reload(); await p.waitForSelector('nav');
  await p.click('[data-a="openStart"][data-id="r-h2"]'); await p.click('[data-a="doStart"]'); await p.waitForSelector('.panel');
  await p.evaluate((types) => {
    const { S, render } = window.__pp, ex = S.sessions.find((x) => x.status === 'active').exercises[0];
    ex.sets.forEach((s, i) => { s.type = types[i]; s.weight = 40; s.reps = 10; if (types[i] === 'failure') s.rir = 0; });
    localStorage.setItem('pp:v1', JSON.stringify(S)); render();
  }, types);
}
const labels = (p) => p.locator('.srow .sn').allTextContents();
const sheetOpen = (p) => p.evaluate(() => document.getElementById('sheet')?.className === 'open');
const selLabel = (p) => p.locator('.srow.sel .sn').textContent();
// Another tab writes the data: same page, change localStorage and fire the storage event the browser would send.
const otherTab = (p, fn) => p.evaluate((src) => {
  const d = JSON.parse(localStorage.getItem('pp:v1'));
  new Function('d', src)(d);
  const v = JSON.stringify(d); localStorage.setItem('pp:v1', v);
  window.dispatchEvent(new StorageEvent('storage', { key: 'pp:v1', newValue: v }));
}, fn);

// ---- type menu, labels, failure RIR, done sets
{
  const { ctx, p, A, act } = await open();
  await start(p, ['work', 'work', 'work']);
  await A('setType', 1);
  assert.ok(await sheetOpen(p)); assert.equal(await p.locator('[data-a=pickType]').count(), 4); assert.equal(await selLabel(p), '2');
  ok('tap on a set number selects it and opens the 4-type menu');
  await A('pickType', 'drop'); assert.deepEqual(await labels(p), ['1', 'D', '2']); assert.equal(await sheetOpen(p), false);
  await A('setType', 2); await A('pickType', 'failure'); assert.deepEqual(await labels(p), ['1', 'D', 'F']);
  await A('setType', 0); await A('pickType', 'warmup'); assert.deepEqual(await labels(p), ['W', 'D', 'F']);
  ok('labels W / D / F; numbers count work sets only');
  assert.equal((await act()).exercises[0].sets[2].rir, 0);
  await A('selSet', 2); assert.equal(await p.locator('[data-a=setRir]').count(), 0); assert.match(await p.textContent('.panel .rir'), /실패 · RIR 0/);
  assert.match(await p.textContent('.panel .pl'), /실패 세트/);
  await p.evaluate(() => window.__pp.A.setRir(3)); assert.equal((await act()).exercises[0].sets[2].rir, 0);
  ok('failure: RIR 0, no RIR chips, setRir is ignored, panel says 실패 세트');
  await A('setType', 2); await A('pickType', 'work'); assert.equal((await act()).exercises[0].sets[2].rir, 2); ok('leaving failure restores the target RIR');
  await A('selSet', 0); await A('complete');
  await A('setType', 0); assert.equal(await sheetOpen(p), false); assert.match(await p.textContent('#toast'), /완료 취소 후 변경/);
  ok('done set: no menu, asks to undo first');
  await ctx.close();
}

// ---- drop flow and the rest timer
{
  const { ctx, p, A, S } = await open();
  await start(p, ['work', 'drop', 'work']);
  await A('selSet', 0); await A('complete');
  assert.equal((await S()).timer, null); assert.equal(await selLabel(p), 'D'); ok('work → next is a drop: no rest timer, drop selected');
  await A('complete'); assert.ok((await S()).timer); ok('after the drop: normal rest');
  await ctx.close();
}
{
  const { ctx, p, A, S } = await open();
  await start(p, ['work', 'work', 'drop']);
  await A('selSet', 0); await A('complete'); assert.ok((await S()).timer, 'rest after set 1');
  await A('selSet', 1); await A('complete');
  assert.equal((await S()).timer, null); assert.equal(await selLabel(p), 'D'); ok('timer still running, parent set done from the panel → timer cleared, drop selected');
  await ctx.close();
}
{
  const { ctx, p, A, S } = await open();
  await start(p, ['work', 'work', 'drop']);
  await A('selSet', 0); await A('complete');
  await p.evaluate(() => { const { S, render } = window.__pp; S.timer.endAt = Date.now() - 1000; localStorage.setItem('pp:v1', JSON.stringify(S)); render(); });
  await p.click('#tbar .tt'); await p.waitForSelector('.tfull [data-a=complete]');
  await p.click('.tfull [data-a=complete]');
  assert.equal((await S()).timer, null); assert.equal(await sheetOpen(p), false); assert.equal(await selLabel(p), 'D');
  ok('full-screen timer at 0 → [세트 완료] on the parent → timer cleared, sheet closed, drop selected');
  await ctx.close();
}

// ---- addSet copies the last main set
{
  const { ctx, p, A, act } = await open();
  await start(p, ['work', 'drop']);
  await p.evaluate(() => { const { S, render } = window.__pp, ex = S.sessions.find((x) => x.status === 'active').exercises[0]; ex.sets[0].weight = 50; ex.sets[1].weight = 30; render(); });
  await A('addSet'); let s = (await act()).exercises[0].sets.at(-1);
  assert.deepEqual([s.type, s.weight, s.rir], ['work', 50, 2]); ok('addSet after a drop: copies the last main set (50, not 30)');
  await A('setType', 0); await A('pickType', 'failure'); await A('setType', 2); await A('pickType', 'drop');
  await A('addSet'); s = (await act()).exercises[0].sets.at(-1);
  assert.deepEqual([s.type, s.weight, s.rir], ['work', 50, 2]); ok('addSet after a failure: target RIR, not the forced 0');
  await ctx.close();
}

// ---- applySug reaches failure sets
{
  const { ctx, p, A, act } = await open();
  const t = Date.now() - 2 * 86400000;
  const past = { id: 'past', status: 'done', startedAt: t, endedAt: t + 3600e3, routineName: 'H2', exercises: [{ id: 'pe', exerciseId: 'machine-chest-press', skipped: false, snap: { name: 'Machine Chest Press', ko: '머신 체스트 프레스', mode: 'machine', primary: ['가슴'], secondary: [], repMin: 8, repMax: 12, rir: 2, rest: 90, inc: 5 }, sets: [1, 2].map((i) => ({ id: 'ps' + i, type: 'work', weight: 40, reps: 12, rir: 2, done: true })) }] };
  await start(p, ['failure', 'work'], { sessions: [past] });
  await p.evaluate(() => window.__pp.render());
  assert.equal(await p.locator('[data-a=applySug]').count(), 1, 'increase suggestion shown');
  await A('applySug');
  const w = (await act()).exercises[0].sets.map((s) => s.weight);
  assert.ok(w[0] > 40 && w[0] === w[1], `both sets get the suggested weight: ${w}`); ok('applySug: failure → work both get the suggested weight');
  await ctx.close();
}

// ---- type menu while another tab changes the workout
{
  const { ctx, p, A, act } = await open();
  await start(p, ['work', 'work', 'work']);
  const ids = (await act()).exercises[0].sets.map((s) => s.id);
  await A('setType', 1);
  await otherTab(p, `d.sessions.find((x) => x.status === 'active').exercises[0].sets.splice(0, 1);`);
  assert.ok(await sheetOpen(p)); assert.equal(await p.locator('.srow.sel').count(), 1);
  await A('pickType', 'drop');
  const sets = (await act()).exercises[0].sets;
  assert.deepEqual(sets.map((s) => [s.id, s.type]), [[ids[1], 'drop'], [ids[2], 'work']]);
  assert.equal(await selLabel(p), 'D'); ok('first row deleted in another tab: the menu still changes the same set, and the selection follows it');
  await A('setType', 1);
  await otherTab(p, `const ex = d.sessions.find((x) => x.status === 'active').exercises[0]; ex.sets = ex.sets.filter((s) => s.id !== ${JSON.stringify(ids[2])}); ex.sets.push({ id: 'n1', type: 'work', weight: 40, reps: 10, rir: 2, done: false });`);
  assert.equal(await sheetOpen(p), false); assert.equal(await selLabel(p), 'D');
  await A('wStep', 1);
  const after = (await act()).exercises[0].sets;
  assert.deepEqual(after.map((s) => [s.id, s.weight]), [[ids[1], 45], ['n1', 40]]);
  ok('target deleted in another tab: sheet closes, selection = first undone set, the next edit hits the row on screen');
  await ctx.close();
}

// ---- "last time" for a drop row ignores a newer drop-only workout (documented limit, Codex H2-02)
{
  const { ctx, p } = await open();
  const snap = { name: 'Machine Chest Press', ko: '머신 체스트 프레스', mode: 'machine', primary: ['가슴'], secondary: [], repMin: 8, repMax: 12, rir: 2, rest: 90, inc: 5 };
  const mk = (id, days, sets) => ({ id, status: 'done', startedAt: Date.now() - days * 86400000, endedAt: Date.now() - days * 86400000 + 3600e3, routineName: 'H2', exercises: [{ id: id + 'e', exerciseId: 'machine-chest-press', skipped: false, snap, sets: sets.map(([type, weight, reps], i) => ({ id: id + i, type, weight, reps, rir: 2, done: true })) }] });
  await start(p, ['work', 'drop'], { sessions: [mk('older', 5, [['work', 40, 10], ['drop', 30, 10]]), mk('newer', 2, [['drop', 20, 8]])] });
  await p.evaluate(() => window.__pp.render());
  assert.deepEqual(await p.locator('.srow .prev').allTextContents(), ['40×10', '30×10']);
  ok('drop row compares with the last workout that had main sets (a newer drop-only one is not the reference)');
  await ctx.close();
}

// ---- "last time" for a drop row finds the drop in a second entry of the same exercise (IR-04)
{
  const { ctx, p } = await open();
  const snap = { name: 'Machine Chest Press', ko: '머신 체스트 프레스', mode: 'machine', primary: ['가슴'], secondary: [], repMin: 8, repMax: 12, rir: 2, rest: 90, inc: 5 };
  const e = (id, sets) => ({ id, exerciseId: 'machine-chest-press', skipped: false, snap, sets: sets.map(([type, weight, reps], i) => ({ id: id + i, type, weight, reps, rir: 2, done: true })) });
  const t = Date.now() - 2 * 86400000;
  const old = { id: 'two', status: 'done', startedAt: t, endedAt: t + 3600e3, routineName: 'H2', exercises: [e('e1', [['work', 40, 10]]), e('e2', [['drop', 30, 10]])] };
  await start(p, ['work', 'drop'], { sessions: [old] });
  await p.evaluate(() => window.__pp.render());
  assert.deepEqual(await p.locator('.srow .prev').allTextContents(), ['40×10', '30×10']);
  ok('drop row: last time\'s drop is found even in a second entry of the same exercise');
  await ctx.close();
}

// ---- a completed set is never completed again from the full-screen timer (IR-03)
{
  const { ctx, p, A, act } = await open();
  await start(p, ['work', 'work']);
  await A('selSet', 0); await A('complete');
  const before = (await act()).exercises[0].sets[0].doneAt;
  await A('selSet', 0); // explicitly select the finished row
  for (let i = 0; i < 8; i++) await p.evaluate(() => window.__pp.A.tAdj(-15)); // rest over
  await A('openTimer');
  assert.equal(await p.locator('#sheet [data-a="complete"]').count(), 0, 'no 세트 완료 button for a finished set');
  await p.evaluate(() => window.__pp.A.complete());
  assert.equal((await act()).exercises[0].sets[0].doneAt, before, 'completeSet ignores a finished set');
  ok('finished set selected + rest over: no complete button, and complete() does not redo it');
  await ctx.close();
}

// ---- the menu closes when another tab skips the exercise; focus goes back to the set number
{
  const { ctx, p, A, act } = await open();
  await start(p, ['work', 'work']);
  await A('setType', 1); await A('pickType', 'drop');
  assert.equal(await p.evaluate(() => document.activeElement?.matches('.srow.sel .sn')), true); ok('after picking a type, focus returns to the set number');
  await A('setType', 0);
  await otherTab(p, `d.sessions.find((x) => x.status === 'active').exercises[0].skipped = true;`);
  assert.equal(await sheetOpen(p), false);
  assert.equal((await act()).exercises[0].sets[0].type, 'work'); ok('exercise skipped in another tab: the type menu closes without changing anything');
  await otherTab(p, `d.sessions.find((x) => x.status === 'active').exercises[0].skipped = false;`);
  await A('setType', 0);
  await otherTab(p, `d.meta.restoreId = 'restored-elsewhere';`);
  assert.equal(await sheetOpen(p), false); ok('a backup restored in another tab (same ids) closes the open type menu');
  await ctx.close();
}

// ---- English menu
{
  const { ctx, p, A } = await open('en-US');
  await start(p, ['work', 'failure']);
  await A('setType', 0);
  const txt = await p.textContent('.sheetbox'); assert.match(txt, /Set type/); assert.match(txt, /Drop/); assert.ok(!HANGUL.test(txt), txt);
  await A('pickType', 'drop'); await A('selSet', 1); assert.match(await p.textContent('.panel'), /Failure · RIR 0/); assert.ok(!HANGUL.test(await p.textContent('.panel .pl')));
  ok('English: type menu and failure panel have no Korean');
  await ctx.close();
}

// ---- load clean-up: duplicate / missing ids in the active session, nothing written just by opening
{
  const { ctx, p, A, S } = await open();
  await start(p, ['work', 'work', 'work']);
  await p.evaluate(() => {
    const d = JSON.parse(localStorage.getItem('pp:v1')), ex = d.sessions.find((x) => x.status === 'active').exercises[0];
    ex.sets[1].id = ex.sets[0].id; delete ex.sets[2].id; d.timer = null;
    localStorage.setItem('pp:v1', JSON.stringify(d));
  });
  const before = await p.evaluate(() => localStorage.getItem('pp:v1'));
  assert.ok(JSON.parse(before).settings.lang && JSON.parse(before).meta.assistV25, 'fixture has lang + migration flags');
  await p.reload(); await p.waitForSelector('.panel');
  assert.equal(await p.evaluate(() => localStorage.getItem('pp:v1')), before); ok('opening the app does not write (clean-up is in memory only)');
  const mem = await p.evaluate(() => window.__pp.S.sessions.find((x) => x.status === 'active').exercises[0].sets.map((s) => s.id));
  assert.equal(new Set(mem).size, 3); ok('duplicate / missing set ids become unique on load');
  await A('setType', 1); await A('pickType', 'drop');
  assert.deepEqual((await S()).sessions.find((x) => x.status === 'active').exercises[0].sets.map((s) => s.type), ['work', 'drop', 'work']);
  ok('the second row number changes only the second row');
  await ctx.close();
}

// ---- restore clean-up: the very first write of an empty-library backup is already clean
{
  const { ctx, p, S } = await open();
  const backup = { app: 'push-and-pull', schema: 1, exportedAt: new Date().toISOString(), data: {
    exercises: {}, routines: {}, routineOrder: [], activeId: 'act', timer: null, settings: { lang: 'ko' }, meta: {},
    sessions: [{ id: 'old', status: 'done', startedAt: Date.UTC(2026, 10, 2, 9), endedAt: Date.UTC(2026, 10, 2, 10), routineName: 'R', pain: [], exercises: [{ id: 'oe', exerciseId: 'machine-chest-press', skipped: false, snap: { name: 'M', ko: '머', mode: 'machine', primary: ['가슴'], secondary: [], repMin: 8, repMax: 12, rir: 2, rest: 90, inc: 5 }, sets: [{ id: 'f', type: 'failure', weight: 40, reps: 9, done: true }] }] },
      { id: 'act', status: 'active', startedAt: Date.now(), routineName: 'R', curEx: 0, pain: [], exercises: [{ id: 'e', exerciseId: 'machine-chest-press', skipped: false, snap: { name: 'M', ko: '머', mode: 'machine', primary: ['가슴'], secondary: [], repMin: 8, repMax: 12, rir: 2, rest: 90, inc: 5 }, sets: [{ id: 'a', type: 'work', weight: 40, reps: 10, done: false }, { id: 'a', type: 'failure', weight: 40, reps: 10, done: false }] }] }],
  } };
  await p.evaluate(() => { const set = Storage.prototype.setItem; window.__writes = []; Storage.prototype.setItem = function (k, v) { if (k === 'pp:v1') window.__writes.push(v); return set.call(this, k, v); }; });
  await p.click('[data-a="tab"][data-id="settings"]');
  await p.setInputFiles('#file', { name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
  await p.waitForSelector('[data-a=confirmOk]'); await p.click('[data-a=confirmOk]');
  const first = JSON.parse(await p.evaluate(() => window.__writes[0]));
  const sets = first.sessions.find((x) => x.id === 'act').exercises[0].sets;
  assert.equal(new Set(sets.map((s) => s.id)).size, 2); assert.equal(sets[1].rir, 0); assert.equal(sets[0].rir, null);
  assert.equal(first.sessions.find((x) => x.id === 'old').exercises[0].sets[0].rir, 0);
  const act = (await S()).sessions.find((x) => x.id === 'act');
  assert.equal(act.exercises[0].sets[1].rir, 0);
  ok('restore: the first write already has unique ids and failure RIR 0');
  await p.click('[data-a="exitWorkout"]'); await p.click('[data-a="tab"][data-id="settings"]');
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-a="exportCsv"]')]);
  const row = fs.readFileSync(await dl.path(), 'utf8').split('\r\n').find((r) => r.includes(',failure,'));
  assert.equal(row.split(',')[10], '0', row); ok('restore → CSV export: the failure set shows RIR 0');
  await ctx.close();
}

assert.deepEqual(errs, [], 'page errors: ' + errs.join(' | '));
ok('no page errors');
await b.close(); srv.close();
