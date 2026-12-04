// "기록 표시" checks: how last time's record is shown (start sheet line, workout rows/panel, pre-filled weights).
// Guards the code G2 will refactor: lastHist / prevFor / lastLine in js/app.js.
import { createRequire } from 'node:module'; import assert from 'node:assert/strict';
import { serve } from './serve.mjs';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const srv = await serve(4187); const U = 'http://localhost:4187/';
const b = await chromium.launch();
const ctx = await b.newContext({ ...devices['iPhone 14'], locale: 'ko-KR' });
const page = await ctx.newPage();
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
let n = 0; const ok = (m) => console.log(`  ✓ H${++n}. ${m}`);

const DAY = 86400000;
const OLD = new Date(2026, 10, 20, 9).getTime(), LAST = new Date(2026, 10, 27, 9).getTime(); // 11/20, 11/27
const set = (weight, reps, extra = {}) => ({ id: Math.random().toString(36).slice(2), type: 'work', weight, reps, rir: 2, done: true, ...extra });
const exEntry = (exerciseId, mode, sets, extra = {}) => ({ id: Math.random().toString(36).slice(2), exerciseId, snap: { name: exerciseId, ko: exerciseId, mode, primary: [], secondary: [], repMin: 8, repMax: 12, rir: 2, rest: 60, inc: 2.5, rule: 'strict' }, skipped: false, formBreak: false, note: '', sets, ...extra });
const sess = (startedAt, exercises) => ({ id: 's' + startedAt, routineId: 'r-push', routineName: 'Push', startedAt, endedAt: startedAt + 3600000, status: 'done', pre: {}, post: null, pain: [], curEx: 0, timeLimit: 0, exercises });

await page.goto(U); await page.waitForSelector('nav');
// Seed: routine r-push = incline (perHand) + push-up (bodyweight) + pull-up (bodyweight) + cable-fly (mode-mismatch history only)
await page.evaluate(({ OLD, LAST, sessions }) => {
  const S = JSON.parse(localStorage.getItem('pp:v1'));
  const base = S.routines['r-push'].items[0];
  S.routines['r-push'].items = ['incline-db-press', 'push-up', 'pull-up', 'cable-fly'].map((id, i) => ({ ...base, id: 'h' + i, exerciseId: id, sets: 2 }));
  S.sessions = sessions;
  localStorage.setItem('pp:v1', JSON.stringify(S));
}, { OLD, LAST, sessions: [
  sess(OLD, [exEntry('incline-db-press', 'perHand', [set(30, 10)]), exEntry('push-up', 'bodyweight', [set(10, 15)])]),
  sess(LAST, [
    exEntry('incline-db-press', 'perHand', [set(20, 10), set(20, 9)]),       // same exercise, 1st entry
    exEntry('push-up', 'bodyweight', [set(0, 12), set(0, 11)]),              // bodyweight, no added weight
    exEntry('incline-db-press', 'perHand', [set(24, 8)]),                    // same exercise, 2nd entry (heaviest)
    exEntry('incline-db-press', 'perHand', [set(40, 5)], { skipped: true }), // skipped: must be ignored
    exEntry('pull-up', 'bodyweight', [set(5, 8), set(0, 10)]),               // bodyweight + added weight
    exEntry('cable-fly', 'stack', [set(15, 12)]),                            // library cable-fly is 'machine': other mode
  ]),
] });
await page.reload(); await page.waitForSelector('nav');

// ---- start sheet: one line per exercise
await page.click('[data-a=openStart][data-id=r-push]');
const lines = await page.locator('.list.plan .row p').allTextContents();
assert.equal(lines.length, 4);
assert.match(lines[0], /^지난번 24kg × 8 · 11\/27/); ok('same exercise twice: heaviest set across both entries of the newest session (not the older 30kg)');
assert.doesNotMatch(lines[0], /40kg/); ok('skipped entry is ignored even if heavier');
assert.match(lines[1], /^지난번 맨몸 × 12 · 11\/27/); ok('bodyweight with no added weight shows "맨몸"');
assert.match(lines[2], /^지난번 맨몸 \+ 5kg × 8 · 11\/27/); ok('bodyweight with added weight shows "맨몸 + 5kg"');
assert.match(lines[3], /^기록 없음/); ok('history in a different weight mode is not shown');

// ---- start workout: pre-filled weights + "last time" per set
await page.click('[data-a=doStart]'); await page.waitForSelector('.panel');
let st = await page.evaluate(() => window.__pp.S.sessions.find((s) => s.status === 'active'));
assert.deepEqual(st.exercises[0].sets.map((s) => [s.weight, s.reps]), [[20, 10], [20, 9]]); ok('pre-filled sets copy the first entry of last session (20×10, 20×9)');
assert.deepEqual(st.exercises[1].sets.map((s) => [s.weight, s.reps]), [[0, 12], [0, 11]]); ok('bodyweight pre-fill keeps 0 kg');
assert.equal(st.exercises[3].sets[0].weight, null); ok('mode-mismatched history does not pre-fill a weight');

const prev = await page.locator('.srow .prev').allTextContents();
assert.deepEqual(prev.slice(0, 2), ['20×10', '20×9']); ok('set rows show last time per set');
assert.match(await page.textContent('.panel .phead'), /지난번 11\/27/); ok('panel header shows the date of last time');
assert.match(await page.textContent('.panel .last'), /20kg × 10회/); ok('panel shows last time for the selected set');

await page.click('[data-a=selEx][data-id="3"]');
assert.match(await page.textContent('.panel .last'), /기록 없음/); ok('no history → panel says "기록 없음"');

assert.deepEqual(errs, []); ok('no page errors');
await b.close(); srv.close();
