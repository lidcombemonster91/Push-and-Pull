// H1 warm-up sets: the [워밍업 계산] button, which exercises get it, the pp-v25 assist migration, and English toasts.
import { createRequire } from 'node:module'; import assert from 'node:assert/strict';
import { serve } from './serve.mjs';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const srv = await serve(4197); const U = 'http://localhost:4197/';
const b = await chromium.launch(); let n = 0; const ok = (m) => console.log(`  ✓ W${++n}. ${m}`); const errs = [];
const HANGUL = /[가-힣ㄱ-ㆎ]/;

async function open(locale) {
  const ctx = await b.newContext({ ...devices['iPhone 14'], locale });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  await p.goto(U); await p.waitForSelector('nav');
  return { ctx, p, A: (a, id) => p.click(`[data-a="${a}"]${id != null ? `[data-id="${id}"]` : ''}`), S: () => p.evaluate(() => JSON.parse(localStorage.getItem('pp:v1'))) };
}
// A test routine with one exercise of each warm-up kind (and two that must not get the button).
const IDS = ['barbell-bench-press', 'goblet-squat', 'machine-chest-press', 'assisted-pull-up', 'push-up'];
async function startTestRoutine(p) {
  await p.evaluate((ids) => {
    const S = window.__pp.S;
    S.routines['r-wt'] = { id: 'r-wt', name: 'WT', desc: '', builtin: false, updatedAt: Date.now(), items: ids.map((exerciseId, i) => ({ id: 'wt' + i, exerciseId, sets: 2, repMin: 8, repMax: 12, rir: 2, rest: 90 })) };
    S.routineOrder.push('r-wt'); localStorage.setItem('pp:v1', JSON.stringify(S));
  }, IDS);
  await p.reload(); await p.waitForSelector('nav');
  await p.click('[data-a="openStart"][data-id="r-wt"]'); await p.click('[data-a="doStart"]'); await p.waitForSelector('.panel');
}
const sets = async (S, e) => (await S()).sessions.find((x) => x.status === 'active').exercises[e].sets.map((s) => [s.type, s.weight]);
const setW = async (p, w) => { await p.fill('[data-c=wInput]', String(w)); await p.dispatchEvent('[data-c=wInput]', 'change'); };

// ---- Korean: button per kind, calculation, redo
{
  const { ctx, p, A, S } = await open('ko-KR');
  await startTestRoutine(p);
  const has = async (e) => { await A('selEx', e); return p.locator('[data-a=calcWarm]').count(); };
  assert.deepEqual([await has(0), await has(1), await has(2), await has(3), await has(4)], [1, 1, 1, 0, 0]);
  ok('button on barbell / goblet squat / machine; none on assisted pull-up and push-up');
  await A('selEx', 0); await A('calcWarm');
  assert.match(await p.textContent('#toast'), /첫 세트 무게/); assert.deepEqual(await sets(S, 0), [['work', null], ['work', null]]);
  ok('no weight yet: asks for it and adds nothing');
  await setW(p, 80); await A('calcWarm');
  assert.deepEqual(await sets(S, 0), [['warmup', 20], ['warmup', 40], ['warmup', 55], ['warmup', 67.5], ['work', 80], ['work', null]]);
  assert.match(await p.textContent('#toast'), /워밍업 4세트/);
  assert.equal(await p.locator('.srow.sel .sn').textContent(), 'W'); ok('barbell 80 kg → bar, 40, 55, 67.5 (plates); first warm-up selected');
  await A('calcWarm'); assert.equal((await sets(S, 0)).length, 6); ok('pressing again replaces undone warm-ups (no duplicates)');
  await A('selEx', 1); await setW(p, 20); await A('calcWarm');
  assert.deepEqual((await sets(S, 1)).filter((s) => s[0] === 'warmup').map((s) => s[1]), [10, 14, 16]); ok('goblet squat (total, dumbbell) → no bar-only set, never at work weight');
  await ctx.close();
}

// ---- migration: a pp-v24 install has no assist flag on assisted pull-up
{
  const { ctx, p, S } = await open('ko-KR');
  await p.evaluate(() => { const S = window.__pp.S; delete S.exercises['assisted-pull-up'].assist; delete S.meta.assistV25; localStorage.setItem('pp:v1', JSON.stringify(S)); });
  await p.reload(); await p.waitForSelector('nav');
  const s = await S(); assert.equal(s.exercises['assisted-pull-up'].assist, true); assert.equal(s.meta.assistV25, true);
  ok('pp-v24 data: migration marks assisted pull-up as assist');
  await startTestRoutine(p); await p.click('[data-a="selEx"][data-id="3"]');
  assert.equal(await p.locator('[data-a=calcWarm]').count(), 0); ok('after migration, assisted pull-up has no warm-up button');
  await ctx.close();
}

// ---- English: every toast branch is translated
{
  const { ctx, p, A } = await open('en-US');
  await startTestRoutine(p);
  const toast = async (re, where) => { const t = await p.textContent('#toast'); assert.match(t, re, where); assert.ok(!HANGUL.test(t), `Korean in toast: ${t}`); };
  assert.equal(await p.textContent('[data-a=calcWarm]'), 'Warm-up sets');
  await A('calcWarm'); await toast(/Enter the first set's weight/, 'no weight');
  await setW(p, 80); await A('calcWarm'); await toast(/Added 4 warm-up sets/, 'added');
  await p.click('[data-a="selSet"][data-id="4"]'); await setW(p, 20); await A('calcWarm'); await toast(/No warm-up sets to add/, 'none');
  ok('English: button + all three toasts, no Korean');
  await ctx.close();
}

assert.deepEqual(errs, [], 'page errors: ' + errs.join(' | '));
ok('no page errors');
await b.close(); srv.close();
