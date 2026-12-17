// Adversarial checks: two tabs, failing storage, quota errors, corrupt session shapes.
import { createRequire } from 'node:module'; import assert from 'node:assert/strict';
import { serve } from './serve.mjs';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
// KO_LOCALE: these suites assert Korean UI text; first-run language follows the browser locale.
const _launch = chromium.launch.bind(chromium);
chromium.launch = async (...a) => { const br = await _launch(...a); const nc = br.newContext.bind(br); br.newContext = (o = {}) => nc({ locale: 'ko-KR', ...o }); return br; };
const srv = await serve(4185); const U = 'http://localhost:4185/';
const b = await chromium.launch(); let n = 0; const ok = (m) => console.log(`  ✓ R${++n}. ${m}`);
const errs = [];

// ---- 1. two tabs share data; a stale tab must not clobber newer data
{
  const ctx = await b.newContext(devices['iPhone 14']); const a = await ctx.newPage(), c = await ctx.newPage();
  for (const p of [a, c]) p.on('pageerror', (e) => errs.push(e.message));
  await a.goto(U); await c.goto(U);
  await a.click('[data-a=openStart]'); await a.click('[data-a=doStart]');
  await a.fill('[data-c=wInput]', '30'); await a.dispatchEvent('[data-c=wInput]', 'change'); await a.click('[data-a=complete]');
  await c.waitForTimeout(400);
  assert.equal(await c.evaluate(() => !!window.__pp.S.activeId), true); ok('second tab adopts the active session started in the first tab');
  const done = await c.evaluate(() => window.__pp.S.sessions[0].exercises[0].sets[0].done); assert.equal(done, true);
  // stale tab writes something: must include tab A's set (not revert it)
  await c.evaluate(() => { window.__pp.S.settings.barWeight = 25; });
  await c.click('[data-a=resume]').catch(() => {}); await c.evaluate(() => { const s = window.__pp.S; s.settings.barWeight = 25; localStorage.setItem('pp:v1', JSON.stringify(s)); });
  await a.waitForTimeout(400);
  const bw = await a.evaluate(() => window.__pp.S.settings.barWeight); assert.equal(bw, 25);
  assert.equal(await a.evaluate(() => window.__pp.S.sessions[0].exercises[0].sets[0].done), true); ok('changes propagate both ways without losing the logged set');
  await ctx.close();
}

// ---- 2. storage throws on read (private mode / blocked): app still works, shows warning
{
  const ctx = await b.newContext(devices['iPhone 14']); const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message));
  await p.addInitScript(() => { const bad = () => { throw new DOMException('blocked', 'SecurityError'); }; Storage.prototype.getItem = bad; Storage.prototype.setItem = bad; });
  await p.goto(U); await p.waitForSelector('nav');
  assert.match(await p.textContent('main'), /저장소를 막고 있어/); assert.equal(await p.locator('.row.routine:not(.addon)').count(), 4); ok('storage blocked: app still opens with default routines + visible warning');
  await p.click('[data-a=openStart]'); await p.click('[data-a=doStart]'); await p.fill('[data-c=wInput]', '20'); await p.dispatchEvent('[data-c=wInput]', 'change'); await p.click('[data-a=complete]');
  assert.equal(await p.evaluate(() => window.__pp.S.sessions[0].exercises[0].sets[0].done), true); ok('workout logging still works in memory when storage is blocked');
  await ctx.close();
}

// ---- 3. quota exceeded on write: user is told, nothing crashes
{
  const ctx = await b.newContext(devices['iPhone 14']); const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(U); await p.waitForSelector('nav');
  await p.evaluate(() => { const orig = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === 'pp:v1') throw new DOMException('full', 'QuotaExceededError'); return orig.call(this, k, v); }; });
  await p.click('[data-a=openStart]'); await p.click('[data-a=doStart]');
  assert.match(await p.textContent('#toast'), /저장 실패/); ok('quota error shows an explicit "save failed" toast'); await ctx.close();
}

// ---- 4. malformed-but-parseable stored data: app must not white-screen
{
  const ctx = await b.newContext(devices['iPhone 14']); const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push('P4:' + e.message));
  await p.goto(U); await p.waitForSelector('nav');
  await p.evaluate(() => localStorage.setItem('pp:v1', JSON.stringify({ exercises: {}, routines: {}, sessions: [] })));
  await p.reload(); await p.waitForSelector('nav'); ok('empty-but-valid data loads (no routines) without crashing');
  assert.match(await p.textContent('main'), /루틴이 없습니다/); ok('empty state tells the user what to do');
  await p.click('[data-a=tab][data-id=settings]'); await p.click('[data-a=restoreDef]'); await p.click('[data-a=tab][data-id=today]');
  assert.equal(await p.locator('.row.routine:not(.addon)').count(), 4); ok('"기본 운동/루틴 복원" brings the defaults back');
  await ctx.close();
}

// ---- 5. long idle session + midnight crossing do not break stats
{
  const ctx = await b.newContext(devices['iPhone 14']); const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(U); await p.click('[data-a=openStart]'); await p.click('[data-a=doStart]');
  await p.evaluate(() => { const s = window.__pp.S; s.sessions[0].startedAt -= 30 * 3600 * 1000; });
  await p.fill('[data-c=wInput]', '20'); await p.dispatchEvent('[data-c=wInput]', 'change'); await p.click('[data-a=complete]');
  await p.click('[data-a=openFinish]'); await p.click('[data-a=doFinish]');
  const t = await p.textContent('.sheetbox'); assert.match(t, /수고했어요/); ok('30h-old session finishes cleanly');
  await ctx.close();
}
// ---- 6. weight carry-over rules with history + custom dumbbell list
{
  const ctx = await b.newContext(devices['iPhone 14']); const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(U); await p.waitForSelector('nav');
  await p.evaluate(() => { const S = window.__pp.S; S.settings.dumbbells = [10, 15, 20, 25, 30];
    const snap = (m) => ({ name: 'Incline Dumbbell Press', ko: '인클라인 덤벨 프레스', mode: 'perHand', primary: ['가슴'], secondary: [], repMin: 8, repMax: 10, rir: 2, rest: 120, inc: 2 });
    const mk = (id, t, ws) => ({ id, routineId: 'r-push', routineName: 'Push Day', startedAt: t, endedAt: t + 3e6, status: 'done', pre: null, post: null, pain: [], curEx: 0, exercises: [{ id: id + 'e', exerciseId: 'incline-db-press', snap: snap(), skipped: false, formBreak: false, note: '', sets: ws.map((w, i) => ({ id: id + i, type: 'work', weight: w, reps: 9, rir: 2, done: true })) }] });
    S.sessions.push(mk('h1', Date.now() - 7 * 864e5, [20, 20, 20, 20])); localStorage.setItem('pp:v1', JSON.stringify(S)); });
  await p.reload(); await p.waitForSelector('nav');
  await p.click('[data-a=openStart][data-id="r-push"]'); await p.click('[data-a=doStart]'); await p.waitForSelector('.panel');
  assert.equal(await p.locator('#ladder .chip').count(), 5); ok('custom dumbbell list is used (5 owned weights)');
  assert.equal(await p.inputValue('[data-c=wInput]'), '20'); ok('history default 20 prefilled');
  await p.click('[data-a=pickW][data-id="25"]'); await p.click('[data-a=complete]');
  let w = await p.evaluate(() => window.__pp.S.sessions.at(-1).exercises[0].sets.map((x) => x.weight)); assert.deepEqual(w, [25, 25, 25, 25]); ok('raising set 1 from the flat history default carries to untouched later sets');
  await p.click('[data-a=wStep][data-id="-1"]'); assert.equal(await p.inputValue('[data-c=wInput]'), '20'); ok('− on 25 goes to the previous owned dumbbell (20)');
  await p.evaluate(() => { const S = window.__pp.S; const s = S.sessions.find((x) => x.status === 'done'); s.exercises[0].sets.forEach((x, i) => { x.weight = [20, 22, 24, 26][i]; }); localStorage.setItem('pp:v1', JSON.stringify(S)); });
  await ctx.close();
  const ctx2 = await b.newContext(devices['iPhone 14']); const q = await ctx2.newPage(); q.on('pageerror', (e) => errs.push(e.message));
  await q.goto(U); await q.waitForSelector('nav');
  await q.evaluate(() => { const S = window.__pp.S; const snap = { name: 'Incline Dumbbell Press', ko: '인클라인 덤벨 프레스', mode: 'perHand', primary: ['가슴'], secondary: [], repMin: 8, repMax: 10, rir: 2, rest: 120, inc: 2 };
    S.sessions.push({ id: 'h', routineId: 'r-push', routineName: 'Push Day', startedAt: Date.now() - 864e5, endedAt: Date.now() - 864e5 + 1e6, status: 'done', pre: null, post: null, pain: [], curEx: 0, exercises: [{ id: 'he', exerciseId: 'incline-db-press', snap, skipped: false, formBreak: false, note: '', sets: [20, 22, 24, 26].map((w, i) => ({ id: 'p' + i, type: 'work', weight: w, reps: 9, rir: 2, done: true })) }] }); localStorage.setItem('pp:v1', JSON.stringify(S)); });
  await q.reload(); await q.waitForSelector('nav'); await q.click('[data-a=openStart][data-id="r-push"]'); await q.click('[data-a=doStart]'); await q.waitForSelector('.panel');
  await q.fill('[data-c=wInput]', '30'); await q.dispatchEvent('[data-c=wInput]', 'change'); await q.click('[data-a=complete]');
  w = await q.evaluate(() => window.__pp.S.sessions.at(-1).exercises[0].sets.map((x) => x.weight)); assert.deepEqual(w, [30, 30, 30, 30]); ok('NEW RULE: completing set 1 at 30 → remaining sets start at 30 (follow the set just done)');
  await q.click('[data-a=pickW][data-id="30"]').catch(() => {});
  await q.fill('[data-c=wInput]', '25'); await q.dispatchEvent('[data-c=wInput]', 'change'); await q.click('[data-a=complete]');
  w = await q.evaluate(() => window.__pp.S.sessions.at(-1).exercises[0].sets.map((x) => x.weight)); assert.deepEqual(w, [30, 25, 25, 25]); ok('USER CASE: 1세트 30 → 2세트 25 → 3·4세트는 25로 시작 (not back to set 1)');
  await q.click('[data-a=selSet][data-id="3"]'); await q.fill('[data-c=wInput]', '15'); await q.dispatchEvent('[data-c=wInput]', 'change');
  await q.click('[data-a=selSet][data-id="2"]'); await q.fill('[data-c=wInput]', '20'); await q.dispatchEvent('[data-c=wInput]', 'change'); await q.click('[data-a=complete]');
  w = await q.evaluate(() => window.__pp.S.sessions.at(-1).exercises[0].sets.map((x) => x.weight)); assert.deepEqual(w, [30, 25, 20, 15]); ok('a later set you already set by hand (set 4 = 15) is NOT overwritten');
  await ctx2.close();
}
// ---- 7. external review findings (regressions)
{
  const ctx = await b.newContext(devices['iPhone 14']); const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(U); await p.waitForSelector('nav');
  // (a) storage full when finishing: must NOT claim saved, session stays active after reload
  await p.click('[data-a=openStart][data-id="r-push"]'); await p.click('[data-a=doStart]'); await p.waitForSelector('.panel');
  await p.click('[data-a=pickW][data-id="20"]'); await p.click('[data-a=complete]');
  await p.evaluate(() => { const o = Storage.prototype.setItem; window.__o = o; Storage.prototype.setItem = function (k, v) { if (k === 'pp:v1') throw new DOMException('full', 'QuotaExceededError'); return o.call(this, k, v); }; });
  await p.click('[data-a=openFinish]'); await p.click('[data-a=doFinish]');
  const box = await p.textContent('.sheetbox');
  assert.match(box, /저장하지 못했어요/); assert.doesNotMatch(box, /기록이 저장되었습니다|수고했어요/); ok('REVIEW#1 quota on finish: shows "저장하지 못했어요", never "저장되었습니다"');
  assert.equal(await p.evaluate(() => window.__pp.S.sessions.at(-1).status), 'active'); ok('REVIEW#1 in-memory session rolled back to active (nothing lost)');
  await p.evaluate(() => { Storage.prototype.setItem = window.__o; }); await p.click('[data-a=retryFinish]'); await p.click('[data-a=doFinish]');
  assert.match(await p.textContent('.sheetbox'), /수고했어요/); await p.reload(); await p.waitForSelector('nav');
  assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('pp:v1')).sessions.at(-1).status), 'done'); ok('REVIEW#1 retry after space frees up saves for real');
  // (d) pain note draft survives changing part / level
  await p.click('[data-a=openStart][data-id="r-pull"]'); await p.click('[data-a=doStart]'); await p.waitForSelector('.panel');
  await p.click('summary:has-text("메모")'); await p.click('[data-a=openPain]'); await p.fill('#painNote', '내릴 때 찌릿함');
  await p.click('[data-a=pickPart][data-id="어깨"]'); await p.click('[data-a=pickLvl][data-id="3"]');
  assert.equal(await p.inputValue('#painNote'), '내릴 때 찌릿함'); ok('REVIEW#4 pain note kept when changing part and level');
  await p.click('[data-a=addPain]'); assert.equal(await p.evaluate(() => window.__pp.S.sessions.at(-1).pain[0].note), '내릴 때 찌릿함'); assert.equal(await p.inputValue('#painNote'), ''); ok('REVIEW#4 note saved with the entry, field cleared after');
  await p.keyboard.press('Escape');
  // (f) one storage write per completed set
  await p.evaluate(() => { window.__n = 0; const o = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === 'pp:v1') window.__n++; return o.call(this, k, v); }; });
  await p.fill('[data-c=wInput]', '40'); await p.dispatchEvent('[data-c=wInput]', 'change'); await p.evaluate(() => { window.__n = 0; });
  await p.click('[data-a=complete]'); assert.equal(await p.evaluate(() => window.__n), 1); ok('REVIEW#6 completing a set (incl. timer start) = exactly 1 storage write');
  await ctx.close();
}
// ---- 8. keyboard focus in sheets
{
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } }); const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(U); await p.waitForSelector('nav');
  await p.focus('[data-a=openStart][data-id="r-pull"]'); await p.keyboard.press('Enter'); await p.waitForSelector('.sheetbox');
  assert.equal(await p.evaluate(() => document.getElementById('sheet').contains(document.activeElement)), true); ok('REVIEW#5 opening a sheet moves focus into it');
  for (let i = 0; i < 25; i++) { await p.keyboard.press('Tab'); if (!(await p.evaluate(() => document.getElementById('sheet').contains(document.activeElement)))) { assert.fail('Tab escaped the sheet at step ' + i); } }
  ok('REVIEW#5 Tab stays inside the sheet (25 presses)');
  await p.keyboard.press('Shift+Tab'); assert.equal(await p.evaluate(() => document.getElementById('sheet').contains(document.activeElement)), true);
  assert.equal(await p.evaluate(() => document.getElementById('app').inert), true); ok('REVIEW#5 background is inert while the sheet is open');
  await p.keyboard.press('Escape'); assert.equal(await p.evaluate(() => document.activeElement?.dataset?.id), 'r-pull'); ok('REVIEW#5 closing returns focus to the button that opened it');
  await ctx.close();
}
// ---- 9. first set reachable without scrolling (small iPhones / Safari toolbars)
for (const [w, h] of [[390, 664], [375, 553], [320, 480]]) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true }); const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(U); await p.click('[data-a=openStart]'); await p.click('[data-a=doStart]'); await p.waitForSelector('.panel');
  const r = await p.evaluate(() => { const bar = document.getElementById('tbar').getBoundingClientRect().top; const c = document.querySelector('[data-a=complete]').getBoundingClientRect(), wi = document.querySelector('[data-c=wInput]').getBoundingClientRect(); return { ok: c.bottom <= bar && wi.top >= 0 && wi.bottom <= bar }; });
  assert.ok(r.ok, `${w}x${h}`); ok(`REVIEW#2 ${w}x${h}: weight field and 세트 완료 visible right after start, not under the timer bar`);
  await ctx.close();
}
// ---- 10. "last time" bar: visible, uses last session per set, tap applies weight+reps
{
  const ctx = await b.newContext(devices['iPhone 14']); const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(U); await p.waitForSelector('nav');
  await p.click('[data-a=openStart][data-id="r-push"]'); await p.click('[data-a=doStart]'); await p.waitForSelector('.panel');
  assert.match(await p.textContent('.last'), /기록 없음/); ok('LAST: first time shows "지난번 기록 없음"');
  for (const [w, r] of [[20, 8], [24, 7]]) { await p.click(`[data-a=pickW][data-id="${w}"]`); await p.fill('[data-c=rInput]', String(r)); await p.dispatchEvent('[data-c=rInput]', 'change'); await p.click('[data-a=complete]'); }
  await p.click('[data-a=tStop]'); await p.click('[data-a=openFinish]'); await p.click('[data-a=doFinish]'); await p.keyboard.press('Escape');
  await p.click('[data-a=openStart][data-id="r-push"]'); await p.click('[data-a=doStart]'); await p.waitForSelector('.panel');
  assert.equal(await p.inputValue('[data-c=wInput]'), '20'); ok('LAST: start weight = last time\'s set 1 (20)');
  let t = await p.textContent('.last'); assert.match(t, /20kg × 8회/); assert.match(t, /지난번과 같음/); ok('LAST: set 1 bar shows 20kg × 8회 (same as now)');
  await p.click('[data-a=pickW][data-id="22"]'); t = await p.textContent('.last'); assert.match(t, /탭해서 적용/);
  await p.click('[data-a=useLast]'); assert.equal(await p.inputValue('[data-c=wInput]'), '20'); assert.equal(await p.inputValue('[data-c=rInput]'), '8'); ok('LAST: tapping the bar restores last time\'s 20kg × 8');
  await p.click('[data-a=complete]'); await p.click('[data-a=tStop]');
  t = await p.textContent('.last'); assert.match(t, /24kg × 7회/); ok('LAST: set 2 bar shows set 2 of last time (24kg × 7), not set 1');
  assert.equal(await p.inputValue('[data-c=wInput]'), '20'); ok('LAST: weight still follows the set just done (20); last time shown alongside for comparison');
  await p.click('[data-a=selSet][data-id="3"]'); assert.match(await p.textContent('.last'), /24kg × 7회/); ok('LAST: extra sets beyond last time compare with last time\'s final set');
  await ctx.close();
}
// ---- 11. abs add-on session: own section, outside rotation, appended in one tap, migration for old installs
{
  const ctx = await b.newContext(devices['iPhone 14']); const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message));
  // an "old install" without the abs items/flag
  await p.goto(U); await p.waitForSelector('nav');
  await p.evaluate(() => { const d = JSON.parse(localStorage.getItem('pp:v1')); delete d.routines['r-abs']; d.routineOrder = d.routineOrder.filter((x) => x !== 'r-abs'); for (const id of ['hanging-leg-raise', 'ab-wheel-rollout', 'reverse-crunch']) delete d.exercises[id]; delete d.meta.absV11; localStorage.setItem('pp:v1', JSON.stringify(d)); });
  await p.reload(); await p.waitForSelector('nav');
  const st = await p.evaluate(() => window.__pp.S);
  assert.ok(st.routines['r-abs']?.addon && st.exercises['ab-wheel-rollout']); ok('ABS: existing installs get the Abs add-on routine once (migration)');
  assert.match(await p.textContent('main'), /추가 세션/); assert.equal(await p.locator('.row.routine.addon').count(), 1); ok('ABS: Today shows it in its own "추가 세션" section');
  await p.evaluate(() => { const S = window.__pp.S; delete S.routines['r-abs']; S.routineOrder = S.routineOrder.filter((x) => x !== 'r-abs'); localStorage.setItem('pp:v1', JSON.stringify(S)); });
  await p.reload(); await p.waitForSelector('nav'); assert.equal(await p.evaluate(() => !!window.__pp.S.routines['r-abs']), false); ok('ABS: deleting it sticks (not re-added on next launch)');
  await p.click('[data-a=tab][data-id=settings]'); await p.click('[data-a=restoreDef]'); await p.click('[data-a=tab][data-id=today]');
  // push day -> finish all sets of the last exercise -> "Abs 세션 추가"
  await p.click('[data-a=openStart][data-id="r-push"]'); await p.click('[data-a=doStart]'); await p.waitForSelector('.panel');
  const n0 = await p.evaluate(() => window.__pp.S.sessions.at(-1).exercises.length);
  await p.click('[data-a=openExList]'); await p.click('.sheetbox [data-a=addAddon][data-id="r-abs"]');
  const s1 = await p.evaluate(() => window.__pp.S.sessions.at(-1));
  assert.equal(s1.exercises.length, n0 + 4); assert.equal(s1.exercises[n0].exerciseId, 'cable-crunch'); assert.equal(s1.curEx, n0); ok('ABS: one tap appends 4 abs exercises and jumps to the first one');
  await p.click('[data-a=openExList]'); assert.equal(await p.locator('.sheetbox [data-a=addAddon]').count(), 0); ok('ABS: cannot be added twice to the same workout'); await p.keyboard.press('Escape');
  await p.click('[data-a=exitWorkout]'); assert.match(await p.textContent('.row.routine.addon'), /진행 중인 운동에 추가/); ok('ABS: during a workout the Today card offers "진행 중인 운동에 추가"');
  await p.click('[data-a=resume]'); await p.fill('[data-c=wInput]', '30'); await p.dispatchEvent('[data-c=wInput]', 'change'); await p.click('[data-a=complete]'); await p.click('[data-a=tStop]');
  await p.click('[data-a=openFinish]'); await p.click('[data-a=doFinish]'); await p.keyboard.press('Escape');
  assert.equal(await p.evaluate(() => window.__pp.S.routineOrder.filter((id) => !window.__pp.S.routines[id].addon && window.__pp.S.routines[id].place !== 'home').length), 4);
  assert.match(await p.textContent('.row.routine.next'), /Pull Day/); ok('ABS: rotation ignores add-on sessions (after Push comes Pull)');
  await p.click('[data-a=openStart][data-id="r-abs"]'); await p.click('[data-a=doStart]'); await p.waitForSelector('.panel'); ok('ABS: can also be done on its own');
  await ctx.close();
}
// ---- 12. alarm: track-timer "삑·삑·삑—" square beeps, volume 1–10 (4 = original loudness), plays over music
{
  const ctx = await b.newContext(devices['iPhone 14']); const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message));
  await p.addInitScript(() => {
    window.__osc = []; window.__peaks = []; Object.defineProperty(navigator, 'audioSession', { value: { type: 'auto' }, configurable: true });
    const AC = window.AudioContext || window.webkitAudioContext;
    const co = AC.prototype.createOscillator; AC.prototype.createOscillator = function () { const o = co.call(this); window.__osc.push(o); return o; };
    const er = AudioParam.prototype.exponentialRampToValueAtTime; AudioParam.prototype.exponentialRampToValueAtTime = function (v, t) { if (v > 0.01) window.__peaks.push(v); return er.call(this, v, t); };
  });
  await p.goto(U); await p.waitForSelector('nav'); await p.click('[data-a=tab][data-id=settings]');
  assert.equal(await p.inputValue('[data-c=sVol]'), '6'); ok('ALARM: default volume level is 6 (picked on the iPhone test)');
  await p.fill('[data-c=sVol]', '4'); await p.waitForTimeout(500); await p.evaluate(() => { window.__osc.length = 0; window.__peaks.length = 0; });
  await p.click('[data-a=testAlarm]'); await p.waitForTimeout(100);
  let r = await p.evaluate(() => ({ types: window.__osc.map((o) => o.type), freqs: window.__osc.map((o) => o.frequency.value), peak: Math.max(...window.__peaks) }));
  assert.deepEqual(r.types, ['square', 'square', 'square']); assert.deepEqual(r.freqs, [1568, 1568, 1568]); ok('ALARM: track-timer beeps (3 square tones, high pitch)');
  assert.equal(await p.evaluate(() => navigator.audioSession.type), 'transient'); ok('ALARM: audio session set to transient (plays over music, iOS 17+)');
  assert.ok(Math.abs(r.peak - 0.36) < 0.001, String(r.peak)); ok('ALARM: level 4 peak ≈ 0.36 (same as the original)');
  await p.evaluate(() => { window.__osc.length = 0; window.__peaks.length = 0; });
  await p.fill('[data-c=sVol]', '10'); await p.dispatchEvent('[data-c=sVol]', 'change'); await p.waitForTimeout(100); // two change events on purpose: preview must play once
  r = await p.evaluate(() => ({ n: window.__osc.length, peak: Math.max(...window.__peaks), saved: JSON.parse(localStorage.getItem('pp:v1')).settings.alarmVol }));
  assert.equal(r.saved, 10); assert.equal(r.n, 3); assert.ok(Math.abs(r.peak - 0.9) < 0.001); ok('ALARM: moving the slider to 10 saves it and plays a 2.5× louder preview');
  await p.reload(); await p.waitForSelector('nav'); await p.click('[data-a=tab][data-id=settings]'); assert.equal(await p.inputValue('[data-c=sVol]'), '10'); ok('ALARM: volume kept after reopening');
  await ctx.close();
}
// ---- 13. full-screen rest timer (pp-v15)
{
  const ctx = await b.newContext(devices['iPhone 14']); const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message));
  const st = () => p.evaluate(() => JSON.parse(localStorage.getItem('pp:v1')));
  const endRest = async () => { await p.evaluate(() => { window.__pp.S.timer.endAt = Date.now() + 300; }); await p.waitForSelector('#sheet .tfull.end [data-a=complete]'); };
  await p.goto(U); await p.waitForSelector('nav');
  await p.click('[data-a=openStart][data-id="r-push"]'); await p.click('[data-a=doStart]'); await p.waitForSelector('.panel');
  await p.click('[data-a=pickW][data-id="20"]'); await p.click('[data-a=complete]');
  await p.click('#tbar .tt[data-a=openTimer]'); await p.waitForSelector('.sheetbox.full .tfull');
  assert.equal(await p.locator('#tleft').count(), 1); assert.equal(await p.locator('#ring').count(), 1); assert.equal(await p.innerHTML('#tbar'), ''); ok('FULL: tapping the timer bar opens the full-screen timer; bar removed (one #tleft/#ring)');
  assert.match(await p.textContent('.tfull'), /세트 2/); ok('FULL: shows exercise and next set number');
  await p.keyboard.press('Escape'); assert.equal(await p.locator('.sheetbox').count(), 0);
  assert.equal(await p.evaluate(() => document.activeElement?.dataset?.a), 'openTimer'); ok('FULL: Esc closes and focus returns to the timer bar');
  await p.click('#tbar .tt'); await p.click('.sheetbox .xbtn'); assert.equal(await p.locator('.sheetbox').count(), 0); ok('FULL: close button closes it');
  await p.click('#tbar .tt'); await p.waitForSelector('.tfull');
  await p.click('#sheet [data-a=wStep][data-id="1"]'); await p.click('#sheet [data-a=rStep][data-id="1"]');
  let s = (await st()).sessions.at(-1).exercises[0].sets[1]; assert.deepEqual([s.weight, s.reps], [22, 9]); assert.match(await p.textContent('.tnextset'), /22/); ok('FULL: next-set weight/reps ± from the full screen');
  await p.click('#sheet [data-a=tPause]'); const a1 = await p.textContent('#tleft'); await p.waitForTimeout(1300); assert.equal(await p.textContent('#tleft'), a1); assert.match(await p.textContent('#tlabel'), /일시정지/);
  await p.click('#sheet [data-a=tResume]'); await p.waitForTimeout(1300); assert.notEqual(await p.textContent('#tleft'), a1); ok('FULL: pause / resume');
  const d0 = (await st()).timer.duration; await p.click('#sheet [data-a=tAdj][data-id="15"]'); assert.equal((await st()).timer.duration, d0 + 15); ok('FULL: +15s');
  const off1 = +(await p.getAttribute('#ring', 'stroke-dashoffset')); await p.waitForTimeout(1300); assert.ok(+(await p.getAttribute('#ring', 'stroke-dashoffset')) > off1); ok('FULL: ring updates while counting down');
  assert.equal(await p.locator('#sheet [data-a=complete]').count(), 0); await endRest();
  assert.match(await p.textContent('#tlabel'), /휴식 끝/); ok('FULL: at 0 the screen re-renders with "휴식 끝" and a [세트 완료] button');
  await p.waitForTimeout(1200); assert.match(await p.textContent('#tlabel'), /휴식 끝 \+00:0[1-9]/); ok('FULL: overtime shown');
  await p.click('#sheet [data-a=complete]'); s = await st();
  assert.equal(s.sessions.at(-1).exercises[0].sets[1].done, true); assert.equal(await p.locator('.sheetbox.full').count(), 1); assert.ok(s.timer && !s.timer.fired); ok('FULL: [세트 완료] completes the set, stays open, next rest starts');
  await endRest(); await p.click('#sheet [data-a=complete]'); await endRest(); await p.click('#sheet [data-a=complete]');
  s = await st(); assert.equal(await p.locator('.sheetbox').count(), 0); assert.equal(s.sessions.at(-1).curEx, 1); assert.ok(await p.isVisible('#tbar .tt')); ok('FULL: after the exercise\'s last set it closes and moves to the next unfinished exercise');
  await ctx.close();
}
// ---- 14. auto-move after the last set (normal screen): plain, superset both sides, very last set
{
  const ctx = await b.newContext(devices['iPhone 14']); const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message));
  const cur = () => p.evaluate(() => JSON.parse(localStorage.getItem('pp:v1')).sessions.at(-1).curEx);
  const w = async (v) => { await p.fill('[data-c=wInput]', String(v)); await p.dispatchEvent('[data-c=wInput]', 'change'); };
  await p.goto(U); await p.waitForSelector('nav');
  await p.click('[data-a=openStart][data-id="r-pull"]'); await p.click('[data-a=doStart]'); await p.waitForSelector('.panel');
  await p.evaluate(() => { const s = window.__pp.S.sessions.at(-1); s.exercises.forEach((e) => e.sets.splice(1)); window.__pp.render(); });
  await p.click('[data-a=openExList]'); await p.click('[data-a=linkEx][data-id="0"]'); await p.click('.sheetbox .xbtn');
  await w(40); await p.click('[data-a=complete]'); assert.equal(await cur(), 1); assert.equal(await p.evaluate(() => window.__pp.S.timer), null); ok('AUTO: superset first side → partner, no rest');
  await w(30); await p.click('[data-a=complete]'); assert.equal(await cur(), 2); assert.ok(await p.evaluate(() => !!window.__pp.S.timer)); ok('AUTO: superset second side (pair done) → next unfinished exercise, rest starts');
  await p.click('[data-a=selEx][data-id="4"]'); await w(20); await p.click('[data-a=complete]'); assert.equal(await cur(), 2); ok('AUTO: plain exercise done → FIRST unfinished exercise (goes back to 3)');
  await p.evaluate(() => { const s = window.__pp.S.sessions.at(-1); s.exercises.forEach((e, i) => { if (i < s.exercises.length - 1) e.sets.forEach((x) => { x.done = true; x.weight = 10; }); }); s.curEx = s.exercises.length - 1; window.__pp.S.timer = null; window.__pp.render(); });
  await w(20); await p.click('[data-a=complete]'); const last = await p.evaluate(() => window.__pp.S.sessions.at(-1).exercises.length - 1);
  assert.equal(await cur(), last); assert.ok(await p.evaluate(() => !!window.__pp.S.timer)); assert.match(await p.textContent('main'), /운동 마무리/); ok('AUTO: very last set → stays, rest timer still starts, "운동 마무리" shown');
  await ctx.close();
}
// ---- 15. full-screen timer closes quietly when another tab clears the timer / finishes the workout
{
  const ctx = await b.newContext(devices['iPhone 14']); const p = await ctx.newPage(), q = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(U); await p.waitForSelector('nav');
  await p.click('[data-a=openStart][data-id="r-push"]'); await p.click('[data-a=doStart]'); await p.waitForSelector('.panel');
  await p.click('[data-a=pickW][data-id="20"]'); await p.click('[data-a=complete]'); await p.click('#tbar .tt'); await p.waitForSelector('.tfull');
  await q.goto(U); await q.waitForSelector('.panel'); await q.evaluate(() => { const s = JSON.parse(localStorage.getItem('pp:v1')); s.timer = null; localStorage.setItem('pp:v1', JSON.stringify(s)); });
  await p.waitForFunction(() => !document.querySelector('.sheetbox')); assert.ok(await p.isVisible('.panel')); ok('TWO-TAB: timer cleared elsewhere → full screen closes, workout stays');
  await p.click('[data-a=complete]'); await p.click('#tbar .tt'); await p.waitForSelector('.tfull');
  await q.evaluate(() => { const s = JSON.parse(localStorage.getItem('pp:v1')); s.sessions.at(-1).status = 'done'; s.activeId = null; s.timer = null; localStorage.setItem('pp:v1', JSON.stringify(s)); });
  await p.waitForFunction(() => !document.querySelector('.sheetbox')); await p.waitForSelector('nav'); ok('TWO-TAB: workout finished elsewhere → full screen closes, back to Today');
  await ctx.close();
}
// ---- 16. bad end times and muscle labels (stored before they were checked, or in a backup): no tab breaks (H4-R2-01, H4-R2-02)
{
  const ctx = await b.newContext(devices['iPhone 14']); const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push('P16:' + e.message));
  await p.clock.setFixedTime(new Date(2026, 5, 15, 12)); // mid-month, so History's default month holds every fixture (Codex V30-R2-07)
  await p.goto(U); await p.waitForSelector('nav');
  const bad = ['abc', {}, { valueOf: 0, toString: 0 }, [], null];
  // all inside this month and in the past, so History's default month shows them (Codex V30-04)
  const build = ([d, bad, pre]) => {
    const now = Date.now(), m0 = new Date(new Date(now).getFullYear(), new Date(now).getMonth(), 1).getTime();
    const t0 = Math.max(m0 + 60e3, now - 5 * 36e5);
    d.sessions = bad.map((endedAt, i) => ({ id: pre + i, routineId: 'r-push', routineName: 'Push Day', status: 'done', startedAt: t0 + i * 60e3, endedAt,
      exercises: [{ exerciseId: 'pull-up', snap: { name: 'X', ko: '엑스', mode: 'machine', primary: ['등', { toString: 0 }], secondary: [{ valueOf: 0, toString: 0 }, 3, '이두'] },
        sets: [{ id: pre + 's' + i, type: 'work', weight: 20, reps: 10, rir: 2, done: true }] }] }));
    const ex = d.exercises['pull-up']; ex.primary = ['등', { toString: 0 }]; ex.secondary = [null, '이두'];
    // a custom exercise whose muscle list is missing must survive and stay in its routine (Codex V30-R2-01, R2-02)
    d.exercises['cx-bad'] = { ...ex, id: 'cx-bad', ko: '커스텀', name: 'Custom', custom: true, primary: null, secondary: 7 };
    const items = d.routines['r-push'].items; if (!items.some((i) => i.exerciseId === 'cx-bad')) items.push({ ...items[0], exerciseId: 'cx-bad' });
    return d;
  };
  const check = async (tag, pre) => {
    for (const tab of ['today', 'history', 'progress']) {
      await p.click(`[data-a=tab][data-id=${tab}]`);
      assert.doesNotMatch(await p.textContent('main'), /NaN|Inval/, `${tag} ${tab}`);
    }
    await p.click('[data-a=tab][data-id=history]'); await p.click(`[data-a=openSession][data-id="${pre}2"]`);
    assert.doesNotMatch(await p.textContent('main'), /NaN|Inval/, `${tag} session detail`);
    // exact repairs, in memory and in storage (Codex V30-07)
    for (const S of [await p.evaluate(() => window.__pp.S), await p.evaluate(() => JSON.parse(localStorage.getItem('pp:v1')))]) {
      assert.deepEqual(S.sessions.map((s) => s.id), bad.map((_, i) => pre + i), `${tag} records`);
      for (const s of S.sessions) {
        assert.equal(s.endedAt, s.startedAt, `${tag} ${s.id} end = start`);
        assert.deepEqual([s.exercises[0].snap.primary, s.exercises[0].snap.secondary], [['등'], ['이두']], `${tag} ${s.id} snap muscles`);
      }
      assert.deepEqual([S.exercises['pull-up'].primary, S.exercises['pull-up'].secondary], [['등'], ['이두']], `${tag} library muscles`);
      assert.deepEqual([S.exercises['cx-bad']?.primary, S.exercises['cx-bad']?.secondary], [[], []], `${tag} custom exercise kept`);
    }
  };
  await p.evaluate(([src, bad]) => { const d = JSON.parse(localStorage.getItem('pp:v1')); localStorage.setItem('pp:v1', JSON.stringify(new Function('return ' + src)()([d, bad, 'st']))); }, [build.toString(), bad]);
  await p.reload(); await p.waitForSelector('nav');
  await p.evaluate(() => window.__pp.A.setGoal(3)); // any save writes the repaired data back
  await check('stored', 'st'); ok('H4-R2: bad end times / muscle labels already on the device → Today, History, Progress and the session detail still draw');
  let nth = 0;
  const restore = async (data) => {
    await p.click('[data-a=tab][data-id=settings]');
    await p.setInputFiles('#file', { name: `b${++nth}.json`, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'push-and-pull', schema: 1, data })) });
    await p.waitForSelector('[data-a=confirmOk]'); await p.click('[data-a=confirmOk]');
  };
  const data = await p.evaluate(([src, bad]) => new Function('return ' + src)()([JSON.parse(localStorage.getItem('pp:v1')), bad, 'bk']), [build.toString(), bad]);
  await restore(data); await p.waitForSelector('nav');
  await check('backup', 'bk'); ok('H4-R2: the same values in a restored backup are repaired, nothing breaks');
  // muscle fields that are not lists: an active workout in a backup still draws, a library entry still starts (Codex V30-02)
  const d2 = await p.evaluate(() => {
    const d = JSON.parse(localStorage.getItem('pp:v1')); const t = Date.now() - 60e3;
    d.sessions.push({ id: 'act', routineId: 'r-push', routineName: 'Push Day', status: 'active', startedAt: t, curEx: 0, pre: {}, post: null, pain: [], timeLimit: 0,
      exercises: [{ exerciseId: 'pull-up', snap: { ...d.exercises['pull-up'], primary: null, secondary: {} }, sets: [{ id: 'a1', type: 'work', weight: 20, reps: 10, rir: 2, done: false }] }] });
    d.activeId = 'act'; d.exercises['incline-db-press'].secondary = { a: 1 };
    return d;
  });
  await restore(d2); await p.waitForSelector('main.wo .exhead');
  await p.click('[data-a=exitWorkout]'); await p.waitForSelector('nav');
  await p.evaluate(() => { const S = window.__pp.S; S.sessions = S.sessions.filter((s) => s.id !== 'act'); S.activeId = null; window.__pp.render(); });
  await p.click('[data-a=tab][data-id=today]'); await p.click('[data-a=openStart][data-id="r-push"]'); await p.click('[data-a=doStart]'); await p.waitForSelector('main.wo .exhead');
  assert.ok(await p.evaluate(() => window.__pp.S.sessions.find((s) => s.status === 'active').exercises.some((e) => e.exerciseId === 'cx-bad')), 'custom exercise in the started workout');
  ok('H4-R2: a restored active workout with no muscle list draws; a library entry with a broken muscle field still starts (Codex V30-02)');
  await ctx.close();
}
await b.close(); srv.close();
console.log(errs.length ? 'ERRORS:\n' + errs.join('\n') : '  ✓ no page errors'); process.exit(errs.length ? 1 : 0);
