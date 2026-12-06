// Codex-recommended checks (REV-B follow-up).
// Bundle 1 — start sheet: swap / skip / time limit give the right workout, and the routine itself never changes.
// Bundle 2 — sheet navigation & two tabs: closing a sub-sheet goes back to its parent, scroll/focus come back,
//            and another tab starting a workout / deleting an exercise / deleting a session never breaks this one.
// Bundle 3 — English: the alternative-exercise sheets (in a workout and on the start sheet) have no Korean left.
import { createRequire } from 'node:module'; import assert from 'node:assert/strict';
import { serve } from './serve.mjs';
import * as L from '../js/logic.js';
import { DEFAULT_EXERCISES, DEFAULT_ROUTINES } from '../js/data.js';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const srv = await serve(4191); const U = 'http://localhost:4191/';
const b = await chromium.launch();
let n = 0; const ok = (m) => console.log(`  ✓ F${++n}. ${m}`);
const errs = [];
const EX = Object.fromEntries(DEFAULT_EXERCISES.map((e) => [e.id, e]));
const PUSH = DEFAULT_ROUTINES.find((r) => r.id === 'r-push');

const page = async (ctx) => { const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message)); await p.goto(U); await p.waitForSelector('nav'); return p; };
const act = (p) => (a, id) => p.click(`[data-a="${a}"]${id != null ? `[data-id="${id}"]` : ''}`);
const S = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('pp:v1')));
const sheetType = (p) => p.evaluate(() => window.__pp.ui.sheet?.type ?? null);
const rows = (p) => p.$$eval('.sheetbox .row.item.pre', (rs) => rs.map((r) => r.querySelector('b').textContent.replace(/^\d+\.\s*/, '')));
const write = (p, fn, arg) => p.evaluate(([src, arg]) => { const s = JSON.parse(localStorage.getItem('pp:v1')); new Function('s', 'arg', src)(s, arg); localStorage.setItem('pp:v1', JSON.stringify(s)); }, [fn, arg]);

// ================= Bundle 1: start sheet =================
{
  const ctx = await b.newContext({ ...devices['iPhone 14'], locale: 'ko-KR' }); const p = await page(ctx); const A = act(p);
  const routineBefore = (await S(p)).routines['r-push'];
  await A('openStart', 'r-push');
  assert.equal((await rows(p)).length, 7);
  const est = (items) => `${items.length}종목 · 약 ${Math.round(L.estimateSec(items) / 60)}분`;
  assert.match(await p.textContent('.sheetbox p.mu.small'), new RegExp(est(PUSH.items)));
  ok('start sheet lists the 7 routine exercises with count and estimated minutes');

  // skip / undo
  await A('pSkip', 2);
  const row2 = p.locator('.sheetbox .row.item.pre').nth(2);
  assert.match(await row2.getAttribute('class'), /\bskip\b/); assert.match(await row2.textContent(), /건너뜀/);
  assert.ok(await p.isDisabled('[data-a=pSwap][data-id="2"]'));
  assert.match(await p.textContent('.sheetbox p.mu.small'), new RegExp(est(PUSH.items.filter((_, i) => i !== 2))));
  await A('pSkip', 2); assert.doesNotMatch(await row2.getAttribute('class'), /\bskip\b/); assert.match(await p.textContent('.sheetbox p.mu.small'), /^7종목/);
  await A('pSkip', 2);
  ok('skip: row greyed, swap disabled, count/minutes drop; undo restores it');

  // swap from the registered alternatives, then back to the original
  await A('pSwap', 0); assert.equal(await sheetType(p), 'startAlt');
  const alts0 = await p.$$eval('.sheetbox [data-a=pAlt]', (bs) => bs.map((x) => x.dataset.id));
  assert.deepEqual(alts0, EX['incline-db-press'].alts); // the current one is not offered
  await A('pAlt', 'flat-db-press'); assert.equal(await sheetType(p), 'start');
  assert.match(await p.textContent('#toast'), /오늘은 .*\(으\)로 해요/);
  assert.match(await p.locator('.sheetbox .row.item.pre').nth(0).textContent(), new RegExp(`${EX['flat-db-press'].ko}.*${EX['incline-db-press'].ko} 대신`));
  await A('pSwap', 0);
  const alts1 = await p.$$eval('.sheetbox [data-a=pAlt]', (bs) => bs.map((x) => [x.dataset.id, x.textContent]));
  assert.equal(alts1[0][0], 'incline-db-press'); assert.match(alts1[0][1], /원래 운동/); assert.ok(!alts1.some(([id]) => id === 'flat-db-press'));
  await A('pAlt', 'incline-db-press');
  assert.doesNotMatch(await p.locator('.sheetbox .row.item.pre').nth(0).textContent(), /대신/);
  ok('swap: alternatives exclude the current one, "instead of" line, the original is offered first to swap back');

  // swap from the library: cancel goes back to the start sheet untouched, then pick
  const planBefore = await p.evaluate(() => JSON.stringify(window.__pp.ui.startDraft.plan));
  await A('pSwap', 1); await A('pLib'); assert.equal(await sheetType(p), 'picker');
  await p.click('.sheetbox .xbtn'); assert.equal(await sheetType(p), 'start');
  assert.equal(await p.evaluate(() => JSON.stringify(window.__pp.ui.startDraft.plan)), planBefore);
  await A('pSwap', 1); await p.click('.sheetbox .xbtn'); assert.equal(await sheetType(p), 'start');
  ok('closing the library picker or the alternatives sheet returns to the start sheet, plan unchanged');
  await A('pSwap', 1); await A('pLib'); await p.fill('#pickQ', EX['pec-deck'].ko); await A('pick', 'pec-deck');
  assert.equal(await sheetType(p), 'start');
  assert.match(await p.locator('.sheetbox .row.item.pre').nth(1).textContent(), new RegExp(`${EX['pec-deck'].ko}.*${EX['machine-chest-press'].ko} 대신`));
  await A('pSwap', 0); await A('pAlt', 'flat-db-press');
  ok('library swap: picked exercise replaces row 2 for today');

  // time limit: preview text and the started workout both follow fitToTime on today's plan
  const swapped = (i, id) => { const e = EX[id]; return { ...PUSH.items[i], exerciseId: id, repMin: e.repMin, repMax: e.repMax, rir: e.rir, rest: e.rest }; };
  const today = [swapped(0, 'flat-db-press'), swapped(1, 'pec-deck'), ...PUSH.items.slice(3)];
  const fit = L.fitToTime(today, 30);
  assert.ok(fit.removedSets > 0, 'the 30-minute limit really trims');
  await A('sMin', 30);
  assert.match(await p.textContent('.sheetbox'), new RegExp(`세트 ${fit.removedSets}개 줄이고 운동 ${fit.dropped.length}개 제외`));
  ok(`30-minute limit preview: ${fit.removedSets} sets fewer, ${fit.dropped.length} exercises dropped (same as fitToTime)`);
  await A('doStart'); await p.waitForSelector('.panel');
  const s = (await S(p)).sessions.at(-1);
  assert.deepEqual(s.exercises.map((e) => e.exerciseId), fit.items.map((i) => i.exerciseId));
  assert.deepEqual(s.exercises.map((e) => e.sets.filter((x) => x.type === 'work').length), fit.items.map((i) => i.sets));
  assert.equal(s.exercises[0].replacedFrom, 'incline-db-press'); assert.equal(s.exercises[1].replacedFrom, 'machine-chest-press');
  assert.equal(s.exercises[2].replacedFrom, undefined); assert.equal(s.timeLimit, 30);
  assert.deepEqual([s.exercises[1].snap.repMin, s.exercises[1].snap.repMax], [EX['pec-deck'].repMin, EX['pec-deck'].repMax]);
  ok('started workout = swapped + skipped + trimmed plan (ids, work sets, replacedFrom, time limit, swapped rep range)');
  assert.deepEqual((await S(p)).routines['r-push'], routineBefore);
  ok('routine r-push is byte-for-byte unchanged after swaps and skips');

  // all skipped → can't start
  await write(p, 's.sessions.at(-1).status = "done"; s.sessions.at(-1).endedAt = Date.now(); s.activeId = null; s.timer = null;');
  await p.reload(); await p.waitForSelector('nav');
  await A('openStart', 'r-pull'); const k = (await rows(p)).length;
  for (let i = 0; i < k; i++) await A('pSkip', i);
  const count = (await S(p)).sessions.length; await A('doStart');
  assert.match(await p.textContent('#toast'), /운동을 하나 이상 남겨 두세요/); assert.equal((await S(p)).sessions.length, count); assert.equal(await sheetType(p), 'start');
  ok('everything skipped: start refused with a message, no session created');
  await ctx.close();
}

// ================= Bundle 2: sheet navigation & two tabs =================
{
  const ctx = await b.newContext({ locale: 'ko-KR', viewport: { width: 390, height: 600 } }); const p = await page(ctx); const A = act(p);
  // keyboard: Escape steps back one level, then closes; focus returns to the routine that opened it
  await p.focus('[data-a=openStart][data-id="r-pull"]'); await p.keyboard.press('Enter'); await p.waitForSelector('.sheetbox');
  await A('pSwap', 0); assert.equal(await sheetType(p), 'startAlt');
  await p.keyboard.press('Escape'); assert.equal(await sheetType(p), 'start');
  await p.keyboard.press('Escape'); assert.equal(await sheetType(p), null);
  assert.equal(await p.evaluate(() => document.activeElement?.dataset?.id), 'r-pull');
  ok('Escape: alternatives → start sheet → closed, focus back on the Pull Day row');

  // scroll position of the start sheet survives a swap at the bottom
  await A('openStart', 'r-push');
  const top = await p.evaluate(() => { const x = document.querySelector('.sheetbox'); x.scrollTop = x.scrollHeight; return x.scrollTop; });
  assert.ok(top > 100, `sheet really scrolls (${top})`);
  await A('pSwap', 5); await A('pAlt', EX['rope-pushdown'].alts[0]); assert.equal(await sheetType(p), 'start');
  const back = await p.evaluate(() => document.querySelector('.sheetbox').scrollTop);
  assert.ok(Math.abs(back - top) <= 2, `scroll ${top} → ${back}`);
  ok(`swapping the 6th exercise brings the start sheet back at the same scroll (${Math.round(top)}px)`);
  await p.click('.sheetbox .xbtn');

  // exercise editor → add alternative → cancel goes back to the editor with typed text kept (REV-B-004)
  await A('tab', 'routines'); await A('openLib'); await A('editEx', 'cable-fly');
  await p.fill('#xKo', '케이블 플라이 수정중');
  await A('addAlt'); assert.equal(await sheetType(p), 'picker');
  await p.click('.sheetbox .xbtn'); assert.equal(await sheetType(p), 'exedit');
  assert.equal(await p.inputValue('#xKo'), '케이블 플라이 수정중');
  await A('addAlt'); await p.fill('#pickQ', EX['lateral-raise'].ko); await A('pick', 'lateral-raise');
  assert.equal(await sheetType(p), 'exedit'); assert.equal(await p.inputValue('#xKo'), '케이블 플라이 수정중');
  assert.ok(await p.isVisible('.sheetbox [data-a=rmAlt][data-id="lateral-raise"]'));
  assert.ok(!(await S(p)).exercises['cable-fly'].alts.includes('lateral-raise'), 'not saved before Save');
  ok('editor → add alternative: cancel and pick both return to the editor, typed name kept, nothing saved yet');
  await p.click('.sheetbox .xbtn'); await A('tab', 'today');
  await ctx.close();
}
{
  const ctx = await b.newContext({ ...devices['iPhone 14'], locale: 'ko-KR' }); const a = await page(ctx), c = await page(ctx); const A = act(a), C = act(c);
  // another tab starts a workout while this one has the start sheet open (REV-B-002)
  await A('openStart', 'r-push'); await A('pSkip', 0);
  await C('openStart', 'r-pull'); await C('doStart'); await c.waitForSelector('.panel');
  await a.waitForFunction(() => !window.__pp.ui.sheet);
  assert.equal(await a.evaluate(() => window.__pp.ui.startDraft), null);
  assert.ok(await a.isDisabled('[data-a=openStart][data-id="r-push"]'));
  await A('resume'); await a.waitForSelector('.panel');
  assert.equal((await S(a)).sessions.filter((x) => x.status === 'active').length, 1); assert.equal((await S(a)).sessions.at(-1).routineId, 'r-pull');
  ok('TWO-TAB: other tab starts a workout → start sheet closes here, resume joins that one workout');
  await C('openFinish'); await C('discard'); await C('confirmOk'); await c.waitForSelector('nav');
  await a.waitForSelector('nav');

  // another tab removes an exercise (e.g. restored an older backup) while the start sheet is open (REV-B-003)
  await A('openStart', 'r-push');
  await write(c, 'delete s.exercises["cable-fly"];');
  await a.waitForFunction(() => document.querySelectorAll('.sheetbox .row.item.pre').length === 6);
  assert.ok(!(await rows(a)).some((t) => t.includes(EX['cable-fly'].ko)));
  assert.match(await a.textContent('.sheetbox p.mu.small'), /^6종목/);
  await A('doStart'); await a.waitForSelector('.panel');
  const ids = (await S(a)).sessions.at(-1).exercises.map((e) => e.exerciseId);
  assert.equal(ids.length, 6); assert.ok(!ids.includes('cable-fly'));
  ok('TWO-TAB: exercise removed elsewhere → its row disappears, count 6, workout starts without it');

  // the "well done" summary of a session another tab deletes closes quietly (REV-C-004)
  await a.click('[data-a=pickW]'); await A('complete'); await A('openFinish'); await A('doFinish');
  await a.waitForFunction(() => window.__pp.ui.sheet?.type === 'summary');
  const sid = await a.evaluate(() => window.__pp.ui.sheet.sid);
  await write(c, 's.sessions = s.sessions.filter((x) => x.id !== arg);', sid);
  await a.waitForFunction(() => !window.__pp.ui.sheet); await a.waitForSelector('nav');
  ok('TWO-TAB: summary sheet closes quietly when another tab deletes that session');
  await ctx.close();
}

// ================= Bundle 3: English alternative sheets =================
const HANGUL = /[가-힣ㄱ-ㆎ]/;
async function noKorean(p, where) {
  const leak = await p.evaluate((src) => {
    const re = new RegExp(src), out = [];
    for (const root of [document.getElementById('app'), document.getElementById('sheet'), document.getElementById('toast')]) {
      if (!root) continue;
      const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      while (w.nextNode()) { const t = w.currentNode.nodeValue; if (re.test(t) && !w.currentNode.parentElement.closest('[lang="ko"]')) out.push(t.trim().slice(0, 60)); }
      for (const el of root.querySelectorAll('[aria-label],[placeholder],[title]')) for (const a of ['aria-label', 'placeholder', 'title']) { const v = el.getAttribute(a); if (v && re.test(v)) out.push(`@${a}: ${v.slice(0, 60)}`); }
    }
    return [...new Set(out)];
  }, HANGUL.source);
  assert.deepEqual(leak, [], `Korean left on ${where}: ${JSON.stringify(leak)}`);
}
{
  const ctx = await b.newContext({ ...devices['iPhone 14'], locale: 'en-US' }); const p = await page(ctx); const A = act(p);
  assert.equal(await p.evaluate(() => document.documentElement.lang), 'en');
  // start sheet alternatives
  await A('openStart', 'r-push'); await A('pSwap', 0);
  assert.match(await p.textContent('.sheetbox h3'), /^Alternatives$/); await noKorean(p, 'start-sheet alternatives');
  await A('pAlt', 'machine-incline-press');
  assert.match(await p.textContent('#toast'), new RegExp(`^Today: ${EX['machine-incline-press'].name}`));
  assert.match(await p.locator('.sheetbox .row.item.pre').nth(0).textContent(), new RegExp(`instead of ${EX['incline-db-press'].name}`));
  await noKorean(p, 'start sheet after swap');
  await A('pSwap', 0); assert.match(await p.textContent('.sheetbox'), /Original exercise/); await noKorean(p, 'alternatives with original');
  await A('pLib'); await noKorean(p, 'library picker'); await p.click('.sheetbox .xbtn');
  ok('EN start sheet: alternatives, "Original exercise", "instead of", toast and picker have no Korean');
  assert.equal(await sheetType(p), 'start'); await A('doStart'); await p.waitForSelector('.panel');

  // in-workout alternatives. Exercise 1 is today's machine-incline-press, which has none: the empty message is English too
  assert.deepEqual(EX['machine-incline-press'].alts, []);
  await A('openAlt'); assert.match(await p.textContent('.sheetbox h3'), /^Alternatives$/);
  assert.match(await p.textContent('.sheetbox'), /No alternatives listed\./); await noKorean(p, 'empty alternatives');
  await A('pickReplace'); await noKorean(p, 'replace picker'); await p.click('.sheetbox .xbtn');
  // exercise 2 (machine chest press) has registered alternatives
  await A('selEx', 1); await A('openAlt'); await noKorean(p, 'workout alternatives');
  const first = await p.getAttribute('.sheetbox [data-a=replaceWith]', 'data-id'); assert.equal(first, EX['machine-chest-press'].alts[0]);
  await A('replaceWith', first); assert.match(await p.textContent('#toast'), new RegExp(`^Switched to ${EX[first].name}`)); await noKorean(p, 'after replace');
  // after a finished set (exercise 3, cable fly) the swap asks first: that confirm sheet is English too
  await A('selEx', 2); await p.fill('[data-c=wInput]', '20'); await p.dispatchEvent('[data-c=wInput]', 'change'); await A('complete'); await A('selEx', 2);
  await A('openAlt'); await p.click('.sheetbox [data-a=replaceWith]'); assert.equal(await sheetType(p), 'confirm');
  assert.match(await p.textContent('.sheetbox h3'), /^Swap to the alternative\?$/); await noKorean(p, 'swap confirm');
  await A('confirmOk'); await noKorean(p, 'workout after adding the alternative');
  ok('EN workout: empty and filled alternatives sheets, replace toast, picker and swap-confirm have no Korean');
  await ctx.close();
}

assert.deepEqual(errs, []); ok('no page errors');
await b.close(); srv.close();
