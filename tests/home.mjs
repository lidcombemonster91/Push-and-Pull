// H5 home routines (spec: docs/superpowers/specs/2026-12-14-h5-home-routines-design.md).
// Playwright's fake clock (installed before goto) drives the hold timer; navigator.vibrate is counted to see the
// target signal fire once (buzz goes with beep, and beep itself needs an unlocked AudioContext).
import { createRequire } from 'node:module'; import assert from 'node:assert/strict';
import { serve } from './serve.mjs';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const srv = await serve(4208); const U = 'http://localhost:4208/';
const b = await chromium.launch(); let n = 0; const ok = (m) => console.log(`  ✓ H${++n}. ${m}`); const errs = [];
const NOW = Date.UTC(2026, 11, 14, 9);
const HOME = ['r-home-a', 'r-home-b', 'r-home-db', 'r-home-reformer'];

async function open(locale = 'ko-KR', ctx0 = null) {
  const ctx = ctx0 || await b.newContext({ ...devices['iPhone 14'], locale, timezoneId: 'UTC' });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  await p.addInitScript(() => { window.__vib = 0; Object.defineProperty(Navigator.prototype, 'vibrate', { configurable: true, value: () => { window.__vib++; return true; } }); });
  await p.clock.install({ time: NOW });
  await p.goto(U); await p.waitForSelector('nav');
  const A = (a, id) => p.click(`[data-a="${a}"]${id != null ? `[data-id="${id}"]` : ''}`);
  const S = () => p.evaluate(() => JSON.parse(JSON.stringify(window.__pp.S)));
  const seed = async (src, arg) => {
    await p.evaluate(([src, arg]) => { const d = JSON.parse(localStorage.getItem('pp:v1')); new Function('d', 'arg', src)(d, arg); localStorage.setItem('pp:v1', JSON.stringify(d)); }, [src, arg]);
    await p.reload(); await p.waitForSelector('nav');
  };
  return { ctx, p, A, S, seed };
}
const todayIds = (p) => p.$$eval('.row.routine:not(.addon)', (els) => els.map((e) => e.dataset.id));
const curEx = (p) => p.evaluate(() => { const s = window.__pp.S.sessions.find((x) => x.status === 'active'); return s.exercises[s.curEx]; });
const start = async ({ A, p }, rid) => { await A('openStart', rid); await A('doStart'); await p.waitForSelector('.panel'); };
const finish = async ({ A, p }) => { await A('openFinish'); await A('doFinish'); await p.keyboard.press('Escape'); };
const kneeDone = (t) => ({ id: 's-knee', status: 'done', routineId: 'r-home-a', routineName: 'Home Full Body A', startedAt: t - 3600e3, endedAt: t, pain: [],
  exercises: [{ id: 'e-knee', exerciseId: 'knee-push-up', planned: 3, snap: { name: 'Knee Push-up', ko: '무릎 푸시업', mode: 'bodyweight', primary: ['가슴'], secondary: [], repMin: 10, repMax: 20, rir: 2, rest: 60, inc: 2.5, rule: 'strict' },
    sets: [1, 2, 3].map((i) => ({ id: 'k' + i, type: 'work', weight: 0, reps: 20, rir: 2, done: true, doneAt: t })) }] });

// ---- 1. place switch, rotation, add-ons
{
  const o = await open(); const { p, A, S } = o;
  assert.equal((await todayIds(p)).filter((id) => HOME.includes(id)).length, 0); assert.equal((await todayIds(p)).length, 4);
  assert.equal(await p.locator('.row.routine.addon').count(), 1);
  await A('setPlace', 'home'); assert.deepEqual(await todayIds(p), HOME); assert.equal(await p.locator('.row.routine.addon').count(), 0);
  await p.reload(); await p.waitForSelector('nav'); assert.deepEqual(await todayIds(p), HOME);
  ok('Today: 집 shows the 4 home routines only (no Abs), 헬스장 the 4 gym + Abs; the choice survives a reload');

  await start(o, 'r-home-a'); await A('complete'); await A('tStop'); await finish(o);
  assert.match(await p.textContent('.row.routine.next'), /Home Full Body B/);
  await A('setPlace', 'gym'); assert.match(await p.textContent('.row.routine.next'), /Push Day/);
  await start(o, 'r-abs'); await p.fill('[data-c=wInput]', '30'); await p.dispatchEvent('[data-c=wInput]', 'change'); await A('complete'); await A('tStop'); await finish(o);
  assert.match(await p.textContent('.row.routine.next'), /Push Day/);
  ok('rotation: after Home A the home "next" is B, the gym one stays Push; Abs alone does not move it');

  await start(o, 'r-push'); await A('exitWorkout'); await A('setPlace', 'home');
  assert.match(await p.textContent('.row.routine.addon'), /진행 중인 운동에 추가/);
  await A('resume'); await A('openExList'); assert.equal(await p.locator('.sheetbox [data-a=addAddon]').count(), 1); await p.keyboard.press('Escape');
  await A('openFinish'); await A('discard'); await A('confirmOk');
  await start(o, 'r-home-a'); await A('openExList'); assert.equal(await p.locator('.sheetbox [data-a=addAddon]').count(), 0); await p.keyboard.press('Escape');
  await A('openFinish'); await A('discard'); await A('confirmOk');
  ok('add-ons follow the workout: a gym workout keeps Abs even with 집 chosen; a home workout offers none');

  // the active workout's routine is deleted: Today and resume still work (gym add-ons)
  await A('setPlace', 'gym'); await start(o, 'r-full'); await A('exitWorkout');
  await A('tab', 'routines'); await A('openRoutine', 'r-full'); await A('delRoutine'); await A('confirmOk');
  await A('tab', 'today'); await A('resume'); await p.waitForSelector('.panel'); await A('openExList'); assert.equal(await p.locator('.sheetbox [data-a=addAddon]').count(), 1);
  await p.keyboard.press('Escape'); await A('openFinish'); await A('discard'); await A('confirmOk');
  ok('deleting the running workout\'s routine: Today and resume still work, gym add-ons stay');

  await A('tab', 'settings'); await A('resetAll'); await A('confirmOk'); await A('confirmOk');
  let st = await S(); assert.deepEqual(HOME.map((id) => st.routines[id]?.place), ['home', 'home', 'home', 'home']); assert.ok(st.meta.homeV31);
  await p.evaluate(() => { const S = window.__pp.S; for (const id of ['r-home-b']) { delete S.routines[id]; S.routineOrder = S.routineOrder.filter((x) => x !== id); } localStorage.setItem('pp:v1', JSON.stringify(S)); });
  await p.reload(); await p.waitForSelector('nav');
  st = await S(); assert.equal(st.routines['r-home-b'], undefined, 'a deleted home routine stays deleted after a reload'); // Codex H5-CR-16
  await A('tab', 'settings'); await A('restoreDef');
  st = await S(); assert.equal(st.routines['r-home-b']?.place, 'home');
  ok('reset and "restore defaults" put the home routines back on the home side');
  await o.ctx.close();
}

// ---- 2. old data (pp-v30 shape) gains the home routines
{
  const o = await open(); const { p, S, seed } = o;
  // the whole pre-H5 shape: none of the 20 new exercises, no home routines, no place; the user deleted goblet squat
  // and edited the push-up (Codex H5-CR-16)
  const NEW = await p.evaluate(async () => (await import('./js/data.js')).NEW_V31);
  assert.equal(NEW.length, 20);
  await seed(`delete d.meta.homeV31; for (const id of arg.home) { delete d.routines[id]; d.routineOrder = d.routineOrder.filter((x) => x !== id); }
    for (const id of arg.ex) delete d.exercises[id]; delete d.exercises['goblet-squat']; d.exercises['push-up'].rest = 77; delete d.settings.place;`, { home: HOME, ex: NEW });
  let st = await S();
  assert.deepEqual(HOME.filter((id) => st.routines[id]?.place === 'home'), HOME); assert.deepEqual(NEW.filter((id) => !st.exercises[id]), []); assert.equal(st.meta.homeV31, true);
  assert.equal(st.exercises['goblet-squat'], undefined, 'a deleted exercise is not brought back');
  assert.ok(!st.routines['r-home-db'].items.some((i) => i.exerciseId === 'goblet-squat'), 'its routine item is left out');
  assert.equal(st.exercises['push-up'].rest, 77, 'a user edit stays');
  assert.deepEqual(await todayIds(p), ['r-push', 'r-pull', 'r-legs', 'r-full']);
  const order = st.routineOrder.length, nEx = Object.keys(st.exercises).length;
  await p.reload(); await p.waitForSelector('nav'); st = await S();
  assert.equal(st.routineOrder.length, order); assert.equal(Object.keys(st.exercises).length, nEx, 'a second start adds nothing');
  ok('pp-v30 data: opening adds the 20 exercises and 4 home routines once, keeps edits and deletions, Today stays on the gym');
  // a home routine restored after plank became a reps exercise takes the library targets (Codex H5-R3-04)
  await seed(`d.exercises.plank.mode = 'bodyweight'; d.exercises.plank.repMin = 8; d.exercises.plank.repMax = 12; delete d.routines['r-home-a']; d.routineOrder = d.routineOrder.filter((x) => x !== 'r-home-a');`);
  await o.A('tab', 'settings'); await o.A('restoreDef');
  const pl = (await S()).routines['r-home-a'].items.find((i) => i.exerciseId === 'plank');
  assert.deepEqual([pl.repMin, pl.repMax], [8, 12]);
  ok('restore defaults: a home routine brought back after plank became reps uses 8–12, not 30–60 s');
  await o.ctx.close();
}

// ---- 3. timed sets and the hold timer
{
  const o = await open(); const { p, A, S } = o;
  await A('setPlace', 'home'); await start(o, 'r-home-a'); await A('selEx', 4);
  assert.equal(await p.locator('.panel [data-c=wInput]').count(), 0); assert.match(await p.textContent('.panel .stepper.small .val span'), /초/);
  assert.match(await p.textContent('.nohist'), /초를 입력하거나 타이머/);
  ok('plank: no weight field, unit 초, first-time hint about seconds');

  // the hold fills the seconds; the target (prefilled 30 s) signals once only
  await A('holdStart'); const v0 = await p.evaluate(() => window.__vib);
  await p.clock.runFor(35_000); await A('holdStop');
  let ex = await curEx(p); assert.equal(ex.sets[0].reps, 35); assert.equal(await p.evaluate(() => window.__vib) - v0, 1);
  ok('timer start → stop writes 35 s; passing the 30 s target signals once');

  // hold on set 2, then pick set 3: the hold is gone and set 2 keeps its seconds
  await A('selSet', 1); await A('holdStart'); await p.clock.runFor(8_000); await A('selSet', 2);
  ex = await curEx(p); assert.equal(ex.sets[1].reps, 30); assert.equal(await p.evaluate(() => window.__pp.ui.hold), null);
  await A('selSet', 1); await A('holdStart'); await p.clock.runFor(4_000); await A('selEx', 3); await A('selEx', 4);
  ex = await curEx(p); assert.equal(ex.sets[1].reps, 30); assert.equal(await p.evaluate(() => window.__pp.ui.hold), null);
  ok('the hold ends unwritten when another set or exercise is chosen');

  // no row tapped: the selected (first not-done) set gets the hold; Complete at 17 s records 17, not the prefilled 30
  await p.evaluate(() => { window.__pp.ui.setIdx = null; }); await A('holdStart'); await p.clock.runFor(15_400);
  await p.click('details.acc summary >> text=메모'); await p.focus('[data-i=note]'); await p.keyboard.type('ok'); await p.clock.runFor(2_000); assert.equal(await p.evaluate(() => document.activeElement?.dataset.i), 'note');
  await A('complete');
  ex = await curEx(p); assert.equal(ex.sets[0].reps, 17); assert.ok(ex.sets[0].done); assert.equal(ex.sets[1].reps, 30); // set 1 (35 s) was never completed, so it is the selected one
  assert.ok((await S()).timer, 'rest timer runs after Complete'); // Codex H5-CR-16: this check used to sit inside the comment
  ok('Complete during the hold records 17 s and starts the rest timer; typing a note meanwhile keeps focus');
  await A('tStop');

  // 150 s then +5 → 155 (not capped at 100)
  await A('selSet', 2); await p.fill('[data-c=rInput]', '150'); await p.dispatchEvent('[data-c=rInput]', 'change'); await A('rStep', 1);
  ex = await curEx(p); assert.equal(ex.sets[2].reps, 155); await A('complete'); await A('tStop');
  ok('seconds: 150 + 5 = 155');

  // the hold is dropped when another tab deletes a set
  await A('addSet'); await A('holdStart');
  const p2 = await o.ctx.newPage(); await p2.goto(U); await p2.waitForFunction(() => window.__pp);
  await p2.evaluate(() => { const S = window.__pp.S, s = S.sessions.find((x) => x.status === 'active'); s.exercises[s.curEx].sets.splice(3, 1); localStorage.setItem('pp:v1', JSON.stringify(S)); });
  await p.waitForFunction(() => window.__pp.ui.hold === null); await p2.close();
  ok('another tab deleting the held set drops the hold');
  // an earlier set is deleted elsewhere: the held set survives under another index, but the hold still goes unwritten (Codex H5-CR-16)
  await A('addSet'); const held = (await curEx(p)).sets.at(-1); await A('holdStart'); await p.clock.runFor(4_000);
  const p3 = await o.ctx.newPage(); await p3.goto(U); await p3.waitForFunction(() => window.__pp);
  await p3.evaluate(() => { const S = window.__pp.S, s = S.sessions.find((x) => x.status === 'active'); s.exercises[s.curEx].sets.splice(1, 1); localStorage.setItem('pp:v1', JSON.stringify(S)); }); // set 2, never completed: 17 s and 155 s stay for the history check below
  await p.waitForFunction(() => window.__pp.ui.hold === null); await p3.close();
  ex = await curEx(p); assert.equal(ex.sets.find((x) => x.id === held.id).reps, held.reps, 'the held set keeps its prefilled seconds');
  ok('another tab deleting an earlier set drops the hold; the held set keeps its seconds');

  const sid = (await S()).activeId;
  await finish(o);
  const sess = (await S()).sessions.find((x) => x.id === sid), pl = sess.exercises.find((e) => e.exerciseId === 'plank');
  assert.ok(pl.sets.every((s) => s.weight === 0));
  await A('openSession', sid); const txt = await p.textContent('main');
  assert.match(txt, /17초/); assert.match(txt, /155초/); assert.match(txt, /0kg총 볼륨/); // volume 0
  const plankCard = p.locator('section.card', { hasText: '플랭크' }); assert.doesNotMatch(await plankCard.textContent(), /kg/);
  assert.equal(await plankCard.locator('th', { hasText: '추정 1RM' }).count(), 0); assert.equal(await plankCard.locator('th', { hasText: '시간' }).count(), 1);
  ok('history detail: plank in seconds, weight 0, no "0kg", no e1RM column');

  // progress: plank chart even with e1RM chosen before; PR list in seconds
  await A('tab', 'progress'); await p.evaluate(() => { window.__pp.ui.metric = 'e1rm'; });
  await p.selectOption('[data-c=progEx]', 'plank'); await p.waitForTimeout(50);
  assert.match(await p.textContent('main'), /최장 시간\(초\)/); assert.equal(await p.evaluate(() => window.__pp.ui.metric), 'reps');
  ok('progress: plank shows "최장 시간(초)" even after e1RM was chosen');
  // a second workout beats 155 s: the PR list shows it in seconds (Codex H5-CR-16)
  await A('tab', 'today'); await start(o, 'r-home-a'); await A('selEx', 4);
  await p.fill('[data-c=rInput]', '160'); await p.dispatchEvent('[data-c=rInput]', 'change'); await A('complete'); await A('tStop'); await finish(o);
  await A('tab', 'progress'); await p.selectOption('[data-c=progEx]', 'plank'); await p.waitForTimeout(50);
  const prRow = p.locator('.row', { has: p.locator('.tag.pr') }).filter({ hasText: '플랭크' });
  assert.match(await prRow.first().textContent(), /160초/); assert.doesNotMatch(await prRow.first().textContent(), /kg/);
  ok('progress: a longer second hold shows in the PR list as "160초"');

  // routine editor: a 120 s target saves
  await A('tab', 'routines'); await A('openRoutine', 'r-home-a'); await A('editItem', 4);
  assert.match(await p.textContent('.sheetbox'), /목표 최대\(초\)/);
  await p.fill('#fMax', '120'); await A('saveItem');
  assert.equal((await S()).routines['r-home-a'].items[4].repMax, 120);
  ok('routine editor: plank target 120 s saves');
  await o.ctx.close();
}

// ---- 4. reformer springs
{
  const o = await open(); const { p, A, S } = o;
  await A('setPlace', 'home'); await start(o, 'r-home-reformer');
  const panel = await p.textContent('.panel'); assert.match(panel, /스프링/); assert.doesNotMatch(panel, /kg/);
  await p.fill('[data-c=wInput]', '2.5'); await p.dispatchEvent('[data-c=wInput]', 'change');
  let ex = await curEx(p); assert.equal(ex.sets[0].weight, 3);
  await A('complete'); await A('tStop');
  await A('wStep', 1); ex = await curEx(p); assert.equal(ex.sets[1].weight, 4);
  ok('reformer: springs, no kg, 2.5 becomes 3, ± steps 1');
  const sid = (await S()).activeId; await finish(o);
  const sess = (await S()).sessions.find((x) => x.id === sid); assert.equal(sess.exercises[0].snap.rule, 'manual');
  await A('openSession', sid); const txt = await p.locator('section.card', { hasText: '리포머 풋워크' }).textContent(); assert.match(txt, /3개/); assert.doesNotMatch(txt, /kg/);
  ok('reformer history: "3개", no kg');

  // next workout: no weight suggestion card (manual), last line in springs
  await A('tab', 'today'); await start(o, 'r-home-reformer'); assert.equal(await p.locator('.sug.increase, .sug.reduce').count(), 0);
  assert.match(await p.textContent('.panel'), /스프링 3개 × /);
  await A('openFinish'); await A('discard'); await A('confirmOk');

  // switching the mode to machine: the spring record is not carried over as kg
  await A('tab', 'routines'); await A('openLib'); await A('editEx', 'reformer-footwork'); await p.selectOption('#xMode', 'machine'); await A('saveEx'); await p.keyboard.press('Escape');
  await A('tab', 'today'); await start(o, 'r-home-reformer');
  ex = await curEx(p); assert.equal(ex.sets[0].weight, null); assert.match(await p.textContent('.nohist'), /운동 방식/);
  ok('reformer → machine: last springs are not taken as kg');
  await A('openFinish'); await A('discard'); await A('confirmOk');
  await o.ctx.close();
}

// ---- 5. next step, save failure keeps the sets
{
  const o = await open(); const { p, A, S, seed } = o;
  await seed('d.sessions.push(arg); d.settings.place = "home";', kneeDone(NOW - 86400e3));
  await start(o, 'r-home-a'); await A('selEx', 1);
  assert.match(await p.textContent('.sug.next'), /다음 단계: 푸시업/);
  await A('openNext'); await A('pickNext');
  assert.equal((await curEx(p)).exerciseId, 'push-up'); assert.ok((await S()).routines['r-home-a'].items.some((i) => i.exerciseId === 'knee-push-up'));
  ok('knee push-up at the top 3×: "다음 단계: 푸시업", 바꾸기 swaps this workout only');
  await A('openFinish'); await A('discard'); await A('confirmOk');

  // the card works without push-up among the alternatives
  await seed('d.exercises["knee-push-up"].alts = [];');
  await start(o, 'r-home-a'); await A('selEx', 1); await A('openNext'); await A('pickNext'); assert.equal((await curEx(p)).exerciseId, 'push-up');
  ok('next step works with push-up removed from the alternatives');
  await A('openFinish'); await A('discard'); await A('confirmOk');

  // 1 of 3 done, the save fails: all 3 sets stay; finishing again keeps planned 3 and no next-step card next time
  await seed('d.sessions = [];');
  await start(o, 'r-home-a'); await A('selEx', 1); await p.fill('[data-c=rInput]', '20'); await p.dispatchEvent('[data-c=rInput]', 'change'); await A('complete'); await A('tStop');
  await p.evaluate(() => { const o = Storage.prototype.setItem; window.__restore = () => { Storage.prototype.setItem = o; }; Storage.prototype.setItem = function () { throw new Error('quota'); }; });
  await A('openFinish'); await A('doFinish'); await p.waitForSelector('[data-a=retryFinish]');
  assert.equal((await curEx(p)).sets.length, 3);
  await p.evaluate(() => window.__restore()); await A('retryFinish'); await A('doFinish'); await p.keyboard.press('Escape');
  const kp = (await S()).sessions.at(-1).exercises.find((e) => e.exerciseId === 'knee-push-up'); assert.equal(kp.planned, 3); assert.equal(kp.sets.length, 1);
  await start(o, 'r-home-a'); await A('selEx', 1); assert.equal(await p.locator('.sug.next').count(), 0);
  ok('a failed finish keeps the 3 sets; the retry stores planned 3 and the next workout shows no next-step card');
  await o.ctx.close();
}

// ---- 6. exercise editor: rules and units
{
  const o = await open(); const { p, A, S, seed } = o;
  await seed(`d.exercises['c-hold'] = { id: 'c-hold', custom: true, name: 'Wall Sit', ko: '월 싯', primary: ['대퇴사두'], secondary: [], equipment: '맨몸', mode: 'time', sets: 3, repMin: 60, repMax: 300, rir: 2, rest: 60, inc: 5, alts: [] };
    d.routines['r-home-a'].items.push({ id: 'it-hold', exerciseId: 'c-hold', sets: 3, repMin: 60, repMax: 300, rir: 2, rest: 60 }); delete d.exercises['reformer-row'].rule;`);
  await A('tab', 'routines'); await A('openLib'); await A('editEx', 'reformer-row'); await p.fill('#xKo', '리포머 로우 2'); await A('saveEx');
  assert.equal((await S()).exercises['reformer-row'].rule, 'manual');
  await A('editEx', 'bw-squat'); await p.selectOption('#xRule', 'average'); await A('saveEx'); await A('editEx', 'bw-squat'); await A('saveEx');
  assert.equal((await S()).exercises['bw-squat'].rule, 'average');
  ok('editor: a spring exercise without a rule saves as manual; average stays average');

  await A('editEx', 'c-hold'); await p.selectOption('#xMode', 'spring'); await A('saveEx');
  let st = await S(); assert.deepEqual([st.exercises['c-hold'].repMin, st.exercises['c-hold'].repMax], [8, 12]);
  const it = st.routines['r-home-a'].items.find((i) => i.id === 'it-hold'); assert.deepEqual([it.repMin, it.repMax], [8, 12]);
  await A('editEx', 'plank'); await p.selectOption('#xMode', 'bodyweight'); await A('addAlt'); await A('pick', 'push-up'); await A('rmAlt', 'push-up'); await A('saveEx');
  st = await S(); assert.deepEqual([st.exercises.plank.repMin, st.exercises.plank.repMax], [8, 12]);
  ok('editor: time → spring / reps resets the targets to 8–12, in routine items too, also after adding and removing an alternative');
  await o.ctx.close();
}

// ---- 7. two tabs: the start sheet closes when the other tab changes an exercise's unit
{
  const o = await open(); const { p, A } = o;
  await A('setPlace', 'home'); await A('openStart', 'r-home-a');
  const p2 = await o.ctx.newPage(); await p2.goto(U); await p2.waitForFunction(() => window.__pp);
  await p2.evaluate(() => { const S = window.__pp.S; S.exercises.plank.mode = 'spring'; localStorage.setItem('pp:v1', JSON.stringify(S)); });
  await p.waitForFunction(() => !window.__pp.ui.startDraft);
  assert.match(await p.textContent('#toast, .toast'), /다시 열어/); await p2.close();
  ok('two tabs: changing plank to springs elsewhere closes the start sheet with a note');
  // swapped away first: the routine's own plank still counts, so swapping back can't bring 30–60 "reps" (Codex H5-CR-06)
  await A('openStart', 'r-home-a'); await A('pSwap', 4); await A('pAlt', 'hollow-hold');
  assert.equal(await p.evaluate(() => window.__pp.ui.startDraft.plan[4].exerciseId), 'hollow-hold');
  const p3 = await o.ctx.newPage(); await p3.goto(U); await p3.waitForFunction(() => window.__pp);
  await p3.evaluate(() => { const S = window.__pp.S; S.exercises.plank.mode = 'time'; localStorage.setItem('pp:v1', JSON.stringify(S)); }); // plank is springs (a count) since the check above
  await p.waitForFunction(() => !window.__pp.ui.startDraft); await p3.close();
  ok('two tabs: swapped plank away, plank changed to seconds elsewhere: the start sheet closes too');
  await p.keyboard.press('Escape');
  // the routine-item form (plank in seconds again) is open and focused while another tab turns plank into reps with 8–12 (Codex H5-CR-07)
  await A('tab', 'routines'); await A('openRoutine', 'r-home-a'); await A('editItem', 4); await p.fill('#fRest', '75'); await p.focus('#fRest');
  const p4 = await o.ctx.newPage(); await p4.goto(U); await p4.waitForFunction(() => window.__pp);
  await p4.evaluate(() => { const S = window.__pp.S; S.exercises.plank.mode = 'bodyweight'; Object.assign(S.routines['r-home-a'].items[4], { repMin: 8, repMax: 12 }); localStorage.setItem('pp:v1', JSON.stringify(S)); });
  await p.waitForFunction(() => window.__pp.S.exercises.plank.mode === 'bodyweight'); await p4.close();
  await A('saveItem');
  const it = await p.evaluate(() => window.__pp.S.routines['r-home-a'].items[4]);
  assert.deepEqual([it.repMin, it.repMax, it.rest], [8, 12, 60]); assert.match(await p.textContent('#toast, .toast'), /다시 열어/);
  ok('two tabs: an open routine-item form does not save old seconds over a unit changed elsewhere');
  await o.ctx.close();
}

// ---- 8. English
{
  const o = await open('en-US'); const { p, A, S } = o;
  await A('setPlace', 'home'); assert.doesNotMatch(await p.textContent('main'), /[가-힣]/);
  await A('openStart', 'r-home-a'); assert.doesNotMatch(await p.textContent('.sheetbox'), /[가-힣]/); await A('doStart'); await p.waitForSelector('.panel');
  await A('selEx', 4); assert.doesNotMatch(await p.textContent('main'), /[가-힣]/); assert.match(await p.textContent('.nohist'), /seconds/);
  const guide = await p.evaluate(() => document.querySelector('details[data-i=guide]')?.textContent || '');
  assert.match(guide, /Don't hold your breath/); assert.match(guide, /hold still/);
  await A('holdStart'); await p.clock.runFor(12_000); assert.doesNotMatch(await p.textContent('main'), /[가-힣]/);
  await A('complete'); await A('tStop');
  const sid = (await S()).activeId; await finish(o); await A('openSession', sid);
  assert.doesNotMatch(await p.textContent('main'), /[가-힣]/); assert.match(await p.textContent('main'), /12s/);
  await A('tab', 'progress'); await p.selectOption('[data-c=progEx]', 'plank'); assert.doesNotMatch(await p.textContent('main'), /[가-힣]/);
  ok('English: home routine from start to history and progress has no Korean; the plank guide uses hold wording');
  await o.ctx.close();
}

// ---- 9. the recovery note follows the fitted plan; the same tab's "세트 삭제" drops the hold
{
  const o = await open(); const { p, A, seed } = o;
  // abs worked hard an hour ago; in Full Body only cable crunch trains abs, and a 30-minute limit drops it
  const t = NOW - 3600e3, abs = { id: 's-abs', status: 'done', routineName: 'Abs', startedAt: t - 1800e3, endedAt: t, pain: [],
    exercises: [{ id: 'e-abs', exerciseId: 'cable-crunch', snap: { name: 'Cable Crunch', ko: '케이블 크런치', mode: 'machine', primary: ['복근'], secondary: [], repMin: 12, repMax: 15, rir: 2, rest: 60, inc: 2.5 },
      sets: Array.from({ length: 8 }, (_, i) => ({ id: 'a' + i, type: 'work', weight: 30, reps: 12, rir: 1, done: true, doneAt: t })) }] };
  await seed('d.sessions.push(arg);', abs);
  await A('openStart', 'r-full'); assert.match(await p.textContent('#recAdv'), /복근/);
  await A('sMin', 30); assert.doesNotMatch(await p.textContent('#recAdv'), /복근/);
  await A('sMin', 0); assert.match(await p.textContent('#recAdv'), /복근/);
  ok('start sheet: muscles of an exercise the time limit drops leave the recovery note, and come back without the limit');
  await p.keyboard.press('Escape');

  await A('setPlace', 'home'); await start(o, 'r-home-a'); await A('selEx', 4); await A('selSet', 1);
  await A('holdStart'); await p.clock.runFor(5_000); await A('delSet');
  const ex = await curEx(p);
  assert.equal(await p.evaluate(() => window.__pp.ui.hold), null); assert.equal(ex.sets.length, 2); assert.deepEqual(ex.sets.map((s) => s.reps), [30, 30]);
  assert.equal(await p.locator('#hold').count(), 0);
  ok('"세트 삭제" during the hold: the hold is gone and no set takes its seconds');
  await o.ctx.close();
}

// ---- 10. code check 1: a completed hold / spring set keeps a measurement; an odd routine id never stops the app
{
  const o = await open(); const { p, A, seed } = o;
  const ex0 = async () => (await curEx(p)).sets[0];
  const put = async (c, v) => { await p.fill(`[data-c=${c}]`, v); await p.dispatchEvent(`[data-c=${c}]`, 'change'); };
  await A('setPlace', 'home'); await start(o, 'r-home-reformer');
  await put('wInput', '3'); await A('complete'); await A('tStop'); await A('selSet', 0);
  for (const v of ['', '0', '12abc']) { await put('wInput', v); assert.equal((await ex0()).weight, 3, `springs "${v}"`); }
  assert.equal((await ex0()).done, true);
  await A('selEx', 4); await A('complete'); await A('tStop'); await A('selSet', 0);
  for (let i = 0; i < 8; i++) await A('rStep', -1);
  assert.equal((await ex0()).reps, 1);
  for (const v of ['', '0', '45x']) { await put('rInput', v); assert.equal((await ex0()).reps, 1, `hold "${v}"`); }
  await put('rInput', '45'); assert.equal((await ex0()).reps, 45);
  ok('a completed hold or spring set refuses a blank, 0 or "12abc", and − stops at 1 s');
  // seed() waits for the tab bar, which the workout screen hides: write and reload here
  await p.evaluate(() => { const d = JSON.parse(localStorage.getItem('pp:v1')); d.sessions.find((s) => s.status === 'active').routineId = { toString: 1 }; localStorage.setItem('pp:v1', JSON.stringify(d)); });
  await p.reload(); await p.waitForSelector('.panel');
  ok('a stored workout whose routine id is not text still opens');
  await o.ctx.close();
}

// ---- 11. code check 1: the hold timer while typing (Codex H5-CR-08, H5-CR-09)
{
  const o = await open(); const { p, A } = o;
  await A('setPlace', 'home'); await start(o, 'r-home-a'); await A('selEx', 4);
  await A('holdStart'); await p.clock.runFor(3_000); await p.click('details.acc:not([data-i]) summary'); await p.focus('[data-i=note]'); // the note sits in a closed section
  const p2 = await o.ctx.newPage(); await p2.goto(U); await p2.waitForFunction(() => window.__pp);
  await p2.evaluate(() => { const S = window.__pp.S; S.settings.alarmVol = 3; localStorage.setItem('pp:v1', JSON.stringify(S)); });
  await p.waitForFunction(() => window.__pp.S.settings.alarmVol === 3); await p2.close();
  assert.equal(await p.locator('#hold').count(), 0, 'no frozen Stop button'); assert.equal(await p.locator('[data-a=holdStart]').count(), 1);
  assert.equal(await p.evaluate(() => document.activeElement.dataset.i), 'note', 'the note keeps focus');
  ok('another tab saves while a note is typed during a hold: the Stop button gives way to Start, the note keeps focus');

  await A('selSet', 0); await A('complete'); await A('tStop'); await A('selSet', 1); await A('holdStart');
  await A('openFinish'); await p.fill('#postNote', 'still typing'); await p.focus('#postNote');
  await p.clock.runFor(601_000);
  assert.equal(await p.inputValue('#postNote'), 'still typing'); assert.equal(await p.evaluate(() => document.activeElement.id), 'postNote');
  assert.equal((await curEx(p)).sets[1].reps, 600); assert.equal(await p.evaluate(() => window.__pp.ui.hold), null);
  ok('a hold reaching 600 s stores 600 s and keeps the finish note being typed');
  await o.ctx.close();
}

// ---- 12. code check 1: the exercise editor in English (Codex H5-CR-10, H5-CR-13)
{
  const o = await open('en-US'); const { p } = o;
  const ko = await p.evaluate(() => { const e = window.__pp.S.exercises.plank; return [e.setup, e.form, e.breath, e.tempo, e.mistakes]; });
  await p.evaluate(() => { window.__pp.A.openLib(); window.__pp.A.editEx('plank'); });
  await p.selectOption('#xMode', 'bodyweight'); await p.dispatchEvent('#xMode', 'change');
  await p.selectOption('#xMode', 'time'); await p.dispatchEvent('#xMode', 'change');
  await p.evaluate(() => window.__pp.A.saveEx());
  assert.deepEqual(await p.evaluate(() => { const e = window.__pp.S.exercises.plank; return [e.setup, e.form, e.breath, e.tempo, e.mistakes]; }), ko);
  ok('English: changing an exercise\'s mode keeps its Korean guide text underneath');
  await p.evaluate(() => window.__pp.A.editEx('plank'));
  await p.fill('#xSets', '3"><img src=x onerror=window.__inj=1>'); await p.fill('#xRest', '"><b id=inj>');
  await p.selectOption('#xMode', 'bodyweight'); await p.dispatchEvent('#xMode', 'change');
  assert.equal(await p.locator('#inj, img[src=x]').count(), 0); assert.equal(await p.evaluate(() => window.__inj), undefined);
  assert.equal(await p.inputValue('#xRest'), '"><b id=inj>', 'the text stays as text');
  ok('editor: quotes or markup typed into sets / rest stay text across a mode change');
  await p.evaluate(() => window.__pp.A.closeSheet());
  // storage full: a unit-changing save puts everything back and keeps the editor open (Codex H5-CR-11)
  await p.evaluate(() => { const o = Storage.prototype.setItem; window.__set = o; Storage.prototype.setItem = function (k, v) { if (k === 'pp:v1') throw new DOMException('full', 'QuotaExceededError'); return o.call(this, k, v); }; });
  await p.evaluate(() => { window.__pp.A.openLib(); window.__pp.A.editEx('plank'); });
  await p.selectOption('#xMode', 'bodyweight'); await p.dispatchEvent('#xMode', 'change'); await p.evaluate(() => window.__pp.A.saveEx());
  const st = await p.evaluate(() => { const { S, ui } = window.__pp, it = S.routines['r-home-a'].items[4]; return [S.exercises.plank.mode, it.repMin, it.repMax, ui.sheet?.type]; });
  assert.deepEqual(st, ['time', 30, 60, 'exedit']); assert.doesNotMatch(await p.textContent('#toast, .toast'), /Saved/);
  await p.evaluate(() => { Storage.prototype.setItem = window.__set; window.__pp.A.saveEx(); });
  assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('pp:v1')).exercises.plank.mode), 'bodyweight', 'the kept draft saves once storage works');
  ok('storage full: a unit-changing exercise save rolls back, keeps the editor, and saves on retry');
  await o.ctx.close();
}

// ---- 13. code check 1: a deleted exercise's chart follows its newest record with finished sets (Codex H5-CR-12)
{
  const o = await open(); const { p, A, seed } = o;
  const snap = (mode) => ({ name: 'Wall Sit', ko: '월 싯', mode, primary: ['대퇴사두'], secondary: [], repMin: 30, repMax: 60, rir: 2, rest: 60, inc: 5 });
  const sess = (id, t, mode, skipped, val) => ({ id, status: 'done', routineName: 'X', startedAt: t - 600e3, endedAt: t, pain: [],
    exercises: [{ id: id + 'e', exerciseId: 'c-wall', snap: snap(mode), skipped, sets: [{ id: id + 's', type: 'work', weight: mode === 'spring' ? val : 0, reps: mode === 'time' ? val : 10, rir: null, done: !skipped, doneAt: t }] }] });
  await seed('d.sessions.push(...arg);', [sess('a', NOW - 5 * 86400e3, 'time', false, 45), sess('b', NOW - 86400e3, 'spring', true, 3)]);
  await A('tab', 'progress'); await p.selectOption('[data-c=progEx]', 'c-wall'); await p.waitForTimeout(50);
  assert.match(await p.textContent('main'), /최장 시간\(초\)/); assert.doesNotMatch(await p.textContent('main'), /스프링/);
  ok('progress: a deleted exercise skipped in a newer workout in springs still charts its seconds');
  await o.ctx.close();
}

// ---- 14. code check 1: units in English (Codex H5-CR-14); the routine editor follows a unit change (H5-CR-15)
{
  const o = await open('en-US'); const { p, A } = o;
  const put = async (c, v) => { await p.fill(`[data-c=${c}]`, v); await p.dispatchEvent(`[data-c=${c}]`, 'change'); };
  await A('setPlace', 'home'); await start(o, 'r-home-reformer');
  await put('wInput', '3'); await A('complete');
  assert.match(await p.textContent('.srow.done .cur'), /3 springs/);
  await p.evaluate(() => window.__pp.A.openTimer());
  assert.match(await p.textContent('.tfull'), /springs/);
  assert.deepEqual(await p.$$eval('.tfull [data-a=wStep]', (els) => els.map((e) => e.getAttribute('aria-label'))), ['Fewer springs', 'More springs']);
  await p.evaluate(() => window.__pp.A.closeSheet()); await A('tStop');
  await A('selEx', 4); await A('complete'); await A('tStop'); await A('selSet', 0);
  await p.evaluate(() => window.__pp.A.delSet());
  assert.match(await p.textContent('#sheet'), /Its time will be removed/);
  ok('English: springs show their unit in rows and the rest screen, spring ± say springs, deleting a hold mentions time');
  await o.ctx.close();
}
{
  const o = await open(); const { p, A } = o;
  await A('tab', 'routines'); await A('openRoutine', 'r-home-a'); await A('editItem', 4); await A('editExFromItem');
  await p.selectOption('#xMode', 'bodyweight'); await p.dispatchEvent('#xMode', 'change'); await A('saveEx');
  assert.match(await p.textContent('main'), /3 × 8~12회/); assert.doesNotMatch(await p.textContent('main'), /30~60초/);
  ok('routine editor: plank changed to reps from its item shows 8–12 reps underneath at once');
  await o.ctx.close();
}

// ---- 15. code check 1 (Codex H5-CR-16): the recovery note fits a timed item by its seconds; a finish elsewhere ends the hold
{
  const o = await open(); const { p, A, seed } = o;
  const t = NOW - 3600e3, abs = { id: 's-abs', status: 'done', routineName: 'Abs', startedAt: t - 1800e3, endedAt: t, pain: [],
    exercises: [{ id: 'e-abs', exerciseId: 'cable-crunch', snap: { name: 'Cable Crunch', ko: '케이블 크런치', mode: 'machine', primary: ['복근'], secondary: [], repMin: 12, repMax: 15, rir: 2, rest: 60, inc: 2.5 },
      sets: Array.from({ length: 8 }, (_, i) => ({ id: 'a' + i, type: 'work', weight: 30, reps: 12, rir: 1, done: true, doneAt: t })) }] };
  // 600 s planks: counted as seconds Home A needs 56 min and 30 min drops the plank (the only abs exercise);
  // counted as 40-second reps it would fit in 28 min and keep it
  await seed('d.sessions.push(arg); d.routines["r-home-a"].items[4].repMax = 600;', abs);
  await A('setPlace', 'home'); await A('openStart', 'r-home-a'); assert.match(await p.textContent('#recAdv'), /복근/);
  await A('sMin', 30); assert.doesNotMatch(await p.textContent('#recAdv'), /복근/);
  ok('start sheet: a 600 s plank counts by its seconds, so a 30-minute limit drops it from the recovery note');
  await A('sMin', 0); await A('doStart'); await p.waitForSelector('.panel'); await A('selEx', 4); await A('holdStart'); await p.clock.runFor(3_000);
  const p2 = await o.ctx.newPage(); await p2.goto(U); await p2.waitForFunction(() => window.__pp);
  await p2.evaluate(() => { const S = window.__pp.S, s = S.sessions.find((x) => x.status === 'active'); s.status = 'done'; s.endedAt = Date.now(); S.activeId = null; localStorage.setItem('pp:v1', JSON.stringify(S)); });
  await p.waitForFunction(() => window.__pp.ui.hold === null); await p2.close();
  await p.clock.runFor(2_000); assert.equal(await p.locator('#hold').count(), 0);
  ok('another tab finishing the workout ends the hold, with no page error');
  await o.ctx.close();
}

// ---- 12. code check 2 (Codex H5-R2C-01, 02, 04 is a unit test, 05, 06, 07)
{
  const o = await open(); const { p, A, S, seed } = o;
  const put = async (c, v) => { await p.fill(`[data-c=${c}]`, v); await p.dispatchEvent(`[data-c=${c}]`, 'change'); };
  // R2C-01: springs set per set by "apply" are not flattened by the first completed set
  const fw = (id, t) => ({ id, status: 'done', routineId: 'r-home-reformer', routineName: 'Reformer Full Body', startedAt: t - 3600e3, endedAt: t, pain: [],
    exercises: [{ id: id + 'e', exerciseId: 'reformer-footwork', planned: 3, snap: { name: 'Reformer Footwork', ko: '리포머 풋워크', mode: 'spring', primary: ['대퇴사두'], secondary: [], repMin: 10, repMax: 15, rir: 2, rest: 45, inc: 1, rule: 'strict' },
      sets: [3, 2, 1].map((w, i) => ({ id: id + i, type: 'work', weight: w, reps: 8, rir: 2, done: true, doneAt: t })) }] });
  await seed('d.exercises["reformer-footwork"].rule = "strict"; d.sessions.push(...arg);', [fw('f1', NOW - 3 * 86400e3), fw('f2', NOW - 86400e3)]);
  await A('setPlace', 'home'); await start(o, 'r-home-reformer'); await A('applySug');
  assert.deepEqual((await curEx(p)).sets.map((x) => x.weight), [2, 1, 1]);
  await A('complete'); await A('tStop');
  assert.deepEqual((await curEx(p)).sets.map((x) => x.weight), [2, 1, 1]);
  ok('springs applied per set (3·2·1 → 2·1·1) stay 2·1·1 after the first set is done');
  await finish(o);

  // R2C-06: a kg entry starting with the decimal mark still records
  await A('setPlace', 'gym'); await start(o, 'r-push');
  const w0 = async () => (await curEx(p)).sets[0].weight;
  await put('wInput', '.5'); assert.equal(await w0(), 0.5);
  await put('wInput', '20'); await put('wInput', ',5'); assert.equal(await w0(), 0.5);
  await put('wInput', '20'); await put('wInput', '5kg'); assert.equal(await w0(), 20, '"5kg" is still refused');
  ok('kg: ".5" and ",5" record 0.5; "5kg" is refused');

  // R2C-05: a note being typed does not keep a workout another tab has finished
  await A('openFinish'); await A('discard'); await A('confirmOk');
  await A('setPlace', 'home'); await start(o, 'r-home-a'); await A('selEx', 4);
  await A('holdStart'); await p.clock.runFor(2_000); await p.click('details.acc:not([data-i]) summary'); await p.focus('[data-i=note]');
  const p2 = await o.ctx.newPage(); await p2.goto(U); await p2.waitForFunction(() => window.__pp);
  await p2.evaluate(() => { const S = window.__pp.S, s = S.sessions.find((x) => x.status === 'active'); s.status = 'done'; s.endedAt = Date.now(); S.activeId = null; localStorage.setItem('pp:v1', JSON.stringify(S)); });
  await p.waitForFunction(() => !window.__pp.S.activeId); await p2.close();
  assert.equal(await p.locator('.panel').count(), 0, 'the finished workout screen is gone'); assert.equal(await p.locator('[data-a=complete]').count(), 0);
  ok('another tab finishes the workout while a note is typed: the workout screen and its Complete button go away');
  await o.ctx.close();
}
{
  const o = await open(); const { p, A, seed } = o;
  // R2C-02: a rename in an open exercise editor does not undo a unit change made in another tab
  await A('tab', 'routines'); await A('openLib'); await A('editEx', 'plank'); await p.fill('#xKo', '플랭크 새 이름'); await p.focus('#xKo');
  const p2 = await o.ctx.newPage(); await p2.goto(U); await p2.waitForFunction(() => window.__pp);
  await p2.evaluate(() => { const S = window.__pp.S; S.exercises.plank.mode = 'bodyweight'; Object.assign(S.exercises.plank, { repMin: 8, repMax: 12 }); localStorage.setItem('pp:v1', JSON.stringify(S)); });
  await p.waitForFunction(() => window.__pp.S.exercises.plank.mode === 'bodyweight'); await p2.close();
  await p.evaluate(() => window.__pp.A.saveEx());
  const pl = await p.evaluate(() => JSON.parse(localStorage.getItem('pp:v1')).exercises.plank);
  assert.deepEqual([pl.mode, pl.repMin, pl.repMax], ['bodyweight', 8, 12]); assert.notEqual(pl.ko, '플랭크 새 이름');
  assert.match(await p.textContent('#toast, .toast'), /다시 열어/);
  ok('two tabs: an open exercise editor does not write seconds back over a unit changed elsewhere');
  await p.keyboard.press('Escape');

  // R2C-07: a failed save puts back the routine's own time, even with plank in it twice
  await seed('const r = d.routines["r-home-a"]; r.items.push({ ...r.items[4], id: "dup" }); r.updatedAt = 12345;');
  await p.evaluate(() => { const o = Storage.prototype.setItem; window.__set = o; Storage.prototype.setItem = function (k, v) { if (k === 'pp:v1') throw new DOMException('full', 'QuotaExceededError'); return o.call(this, k, v); }; });
  await p.evaluate(() => { window.__pp.A.openLib(); window.__pp.A.editEx('plank'); });
  await p.selectOption('#xMode', 'time'); await p.dispatchEvent('#xMode', 'change'); await p.evaluate(() => window.__pp.A.saveEx());
  assert.equal(await p.evaluate(() => window.__pp.S.routines['r-home-a'].updatedAt), 12345);
  await p.evaluate(() => { Storage.prototype.setItem = window.__set; });
  ok('storage full: a routine with plank twice gets its own time back');
  await o.ctx.close();
}

await b.close(); srv.close();
console.log(errs.length ? 'ERRORS:\n' + errs.join('\n') : '  ✓ no page errors'); process.exit(errs.length ? 1 : 0);
