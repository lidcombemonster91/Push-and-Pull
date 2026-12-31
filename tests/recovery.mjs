// H4 muscle recovery map (spec: docs/superpowers/specs/2026-12-08-h4-muscle-recovery-map-design.md).
// The clock is Playwright's fake clock (page.clock, installed before goto) in UTC, so day labels and percentages are exact.
// Going to the background is faked by overriding document.hidden / visibilityState and firing visibilitychange (C4-05).
import { createRequire } from 'node:module'; import assert from 'node:assert/strict';
import { serve } from './serve.mjs';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const srv = await serve(4207); const U = 'http://localhost:4207/';
const b = await chromium.launch(); let n = 0; const ok = (m) => console.log(`  ✓ R${++n}. ${m}`); const errs = [];
const HR = 3600e3, NOW = Date.UTC(2026, 11, 10, 12); // Thursday 12:00 UTC

async function open(locale = 'ko-KR', time = NOW) {
  const ctx = await b.newContext({ ...devices['iPhone 14'], locale, timezoneId: 'UTC' });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  await p.clock.install({ time });
  await p.goto(U); await p.waitForSelector('nav');
  const A = (a, id) => p.click(`[data-a="${a}"]${id != null ? `[data-id="${id}"]` : ''}`);
  const seed = async (src, arg) => {
    await p.evaluate(([src, arg]) => { const d = JSON.parse(localStorage.getItem('pp:v1')); new Function('d', 'arg', src)(d, arg); localStorage.setItem('pp:v1', JSON.stringify(d)); }, [src, arg]);
    await p.reload(); await p.waitForSelector('nav');
  };
  return { ctx, p, A, seed };
}
// a finished session: n work sets on a snapshot with these primary muscles, all done at t
const sess = (id, t, primary, n) => ({ id, status: 'done', routineName: 'R', startedAt: t - HR, endedAt: t, pain: [], exercises: [{ exerciseId: 'cable-fly', snap: { name: 'Cable Fly', ko: '케이블 플라이', mode: 'machine', primary, secondary: [], repMin: 10, repMax: 15, rir: 2, rest: 60, inc: 2.5 }, sets: Array.from({ length: n }, (_, i) => ({ id: id + i, type: 'work', weight: 20, reps: 10, rir: 2, done: true, doneAt: t })) }] });
const addSessions = 'd.sessions.push(...arg);';
const g = (m, v) => `#recCard [data-a="recMuscle"][data-id="${m}"]${v ? `[data-v="${v}"]` : ''}`;
const cls = (p, m) => p.getAttribute(g(m), 'class');
const line = (p) => p.textContent('#recLine');
const adv = (p) => p.evaluate(() => document.querySelector('#recAdv')?.textContent.trim() ?? null);
const focused = (p) => p.evaluate(() => { const a = document.activeElement; return a?.dataset?.a === 'recMuscle' ? `${a.dataset.id}/${a.dataset.v}` : a?.id || a?.tagName; });
const setHidden = (p, h) => p.evaluate((h) => {
  for (const k of ['hidden', 'visibilityState']) Object.defineProperty(document, k, { configurable: true, get: () => (k === 'hidden' ? h : h ? 'hidden' : 'visible') });
  document.dispatchEvent(new Event('visibilitychange'));
}, h);

// ---- 1. no workouts yet: the card is there, every muscle green
{
  const { ctx, p, A } = await open();
  await A('tab', 'progress');
  assert.equal(await p.locator('#recCard [data-a="recMuscle"]').count(), 17); // 12 muscles; shoulders, triceps, abs, forearms and calves on both views
  assert.equal(await p.locator('#recCard .rm.rb-ok').count(), 17);
  assert.match(await p.textContent('#recCard'), /운동을 마치면 근육별 회복 정도가 표시됩니다/);
  assert.equal(await line(p), '근육을 누르면 자세히 볼 수 있어요');
  const order = await p.evaluate(() => [...document.querySelectorAll('main h2')].map((h) => h.textContent));
  assert.deepEqual(order.slice(0, 2), ['체중', '근육 회복']);
  ok('no workouts: recovery card under bodyweight, 14 areas all green, empty-state note');
  await ctx.close();
}

// ---- 2. chest trained an hour ago: red, detail line, keyboard, focus, typed weight kept
{
  const { ctx, p, A, seed } = await open();
  await seed(addSessions, [sess('c1', NOW - HR, ['가슴'], 4)]);
  await A('tab', 'progress');
  assert.equal(await cls(p, '가슴'), 'rm rb-bad'); assert.equal(await cls(p, '등'), 'rm rb-ok');
  await p.fill('#bwIn', '70.5'); // typed, not saved
  await p.click(g('가슴') + ' path');
  // 4 sets: T = 72 × 0.857 = 61.7 h; 1 h later fatigue 0.984 -> 2 %, 60.7 h left -> "about 3 days"
  assert.equal(await line(p), '가슴 2% · 오늘 4세트 · 약 3일 뒤 회복');
  assert.equal(await p.getAttribute(g('가슴'), 'aria-pressed'), 'true');
  assert.equal(await p.inputValue('#bwIn'), '70.5');
  ok('chest after 4 sets: red, tap shows "가슴 2% · 오늘 4세트 · 약 3일 뒤 회복", typed weight kept');
  await p.focus(g('삼두', 'back')); await p.keyboard.press('Enter');
  assert.equal(await line(p), '삼두 100% · 최근 5일 기록 없음');
  assert.equal(await focused(p), '삼두/back');
  assert.equal(await p.getAttribute(g('가슴'), 'aria-pressed'), 'false');
  await p.focus(g('종아리', 'back')); // focus() itself scrolls the area into view; Space must not scroll further
  const sc = await p.evaluate(() => document.querySelector('main').scrollTop + ':' + window.scrollY);
  await p.keyboard.press('Space');
  assert.match(await line(p), /^종아리 100%/);
  assert.equal(await focused(p), '종아리/back');
  assert.equal(await p.evaluate(() => document.querySelector('main').scrollTop + ':' + window.scrollY), sc);
  assert.equal(await p.getAttribute(g('종아리', 'front'), 'aria-pressed'), 'true'); // every view of that muscle
  assert.equal(await p.inputValue('#bwIn'), '70.5');
  ok('Enter and Space select in place: focus stays, no scroll, both calf views pressed, typed weight kept');

  // ---- clock moves on with the screen open: the 5-minute refresh turns chest green (H4-08)
  await p.clock.fastForward(50 * HR); // 51 h after the sets: 83 %
  await p.waitForFunction(() => document.querySelector('#recCard [data-id="가슴"]').getAttribute('class') === 'rm rb-ok');
  assert.equal(await p.inputValue('#bwIn'), '70.5');
  ok('screen left open: the periodic refresh repaints chest green without a redraw');
  await ctx.close();
}

// ---- 3. start sheet warning: only what will start, skip / time limit / removed elsewhere (H4-02, H4-10, R2-06)
{
  const { ctx, p, A, seed } = await open();
  await seed(`
    const base = d.exercises['cable-fly'];
    for (const [id, pm] of [['tc1', ['가슴']], ['tc2', ['가슴']], ['tt', ['삼두']]]) d.exercises[id] = { ...base, id, ko: '테스트 ' + id, name: 'Test ' + id, primary: pm, secondary: [], alts: [] };
    d.routines['r-t'] = { ...d.routines['r-push'], id: 'r-t', name: 'T', items: ['tc1', 'tc2', 'tt'].map((exerciseId) => ({ exerciseId, sets: 3, repMin: 8, repMax: 12, rest: 60, rir: 2 })) };
    d.sessions.push(...arg);`, [sess('c1', NOW - HR, ['가슴', '삼두'], 4)]);
  await p.evaluate(() => window.__pp.A.openStart('r-t')); await p.waitForSelector('#recAdv', { state: 'attached' });
  assert.equal(await adv(p), '아직 회복 중: 가슴 2% · 삼두 2%');
  const before = await p.evaluate(() => document.querySelector('#recAdv').compareDocumentPosition(document.querySelector('[data-a="sCond"]')) & Node.DOCUMENT_POSITION_FOLLOWING);
  assert.ok(before, 'warning sits above the condition input');
  await A('pSkip', 0); assert.equal(await adv(p), '아직 회복 중: 가슴 2% · 삼두 2%');
  await A('pSkip', 1); assert.equal(await adv(p), '아직 회복 중: 삼두 2%');
  await A('pSkip', 2); assert.equal(await adv(p), '');
  ok('start sheet: one line per muscle; skipping one of two chest moves keeps chest, skipping all clears the line');
  await A('pSkip', 2); assert.equal(await adv(p), '아직 회복 중: 삼두 2%');
  const other = await ctx.newPage(); await other.goto(U); await other.waitForSelector('nav');
  await other.evaluate(() => { const s = JSON.parse(localStorage.getItem('pp:v1')); delete s.exercises.tt; localStorage.setItem('pp:v1', JSON.stringify(s)); });
  await p.waitForFunction(() => (document.querySelector('#recAdv')?.textContent.trim() ?? 'x') === '');
  ok('TWO-TAB: exercise removed in another tab -> its muscle leaves the warning');
  await other.close(); await p.click('.sheetbox .xbtn');

  // Full Body with a 30-minute limit drops cable crunch, so tired abs are not mentioned
  await seed(addSessions, [sess('a1', NOW - HR, ['복근'], 4)]);
  await p.evaluate(() => window.__pp.A.openStart('r-full')); await p.waitForSelector('#recAdv', { state: 'attached' });
  assert.match(await adv(p), /복근 2%/);
  await A('sMin', 30);
  assert.ok(!(await adv(p)).includes('복근'));
  assert.equal(await p.evaluate(() => window.__pp.L.fitToTime(window.__pp.ui.sheet.plan, 30).items.some((i) => i.exerciseId === 'cable-crunch')), false);
  ok('Full Body, 30 min: cable crunch is cut, abs drop out of the warning');
  await ctx.close();
}

// ---- 4. clock moved back with no warning showing: coming back to the app adds it (H4-R2-05)
{
  const { ctx, p, seed } = await open();
  await seed(`
    const base = d.exercises['cable-fly'];
    d.exercises.tc1 = { ...base, id: 'tc1', primary: ['가슴'], secondary: [], alts: [] };
    d.routines['r-t'] = { ...d.routines['r-push'], id: 'r-t', name: 'T', items: [{ exerciseId: 'tc1', sets: 3, repMin: 8, repMax: 12, rest: 60, rir: 2 }] };
    d.sessions.push(...arg);`, [sess('c1', NOW - 51 * HR, ['가슴'], 4)]);
  await p.evaluate(() => window.__pp.A.openStart('r-t')); await p.waitForSelector('#recAdv', { state: 'attached' });
  assert.equal(await adv(p), ''); // 83 %
  await setHidden(p, true); await p.clock.setSystemTime(NOW - 40 * HR); await setHidden(p, false); // 11 h after the sets
  assert.match(await adv(p), /^아직 회복 중: 가슴 \d+%$/);
  ok('start sheet with no warning: device clock moved back, app comes back -> warning appears');
  await p.clock.fastForward(40 * HR); // 51 h after the sets again: the 5-minute refresh removes the warning (I1-01)
  await p.waitForFunction(() => document.querySelector('#recAdv')?.textContent.trim() === '');
  ok('start sheet left open while the clock moves on: the periodic refresh removes the warning');
  await ctx.close();
}

// ---- 5. midnight while in the background (H4-R2-04, H4-R3-03)
{
  const late = Date.UTC(2026, 11, 10, 23, 50);
  const { ctx, p, A, seed } = await open('ko-KR', late);
  await seed(addSessions, [sess('c1', late - 2 * HR, ['등'], 3)]);
  await A('tab', 'progress');
  await p.fill('#bwIn', '71'); await p.click(g('등') + ' path'); assert.equal(await focused(p), '등/back');
  await setHidden(p, true); await p.clock.setSystemTime(late + 20 * 60e3); await setHidden(p, false);
  assert.equal(await p.inputValue('#bwIn'), '71'); assert.equal(await focused(p), '등/back'); assert.match(await line(p), /^등 \d+% · 어제 3세트/);
  ok('after midnight: typed weight, selected muscle and its focus survive; the line now says "어제"');

  await p.evaluate(() => { const i = document.getElementById('bwIn'); i.value = i.defaultValue; i.focus(); });
  await setHidden(p, true); await p.clock.setSystemTime(late + 24 * HR + 20 * 60e3); await setHidden(p, false);
  assert.equal(await focused(p), 'bwIn');
  ok('weight field focused but untouched: focus kept across midnight');

  await p.focus(g('등')); const day0 = await p.getAttribute('#bwIn', 'data-day');
  await setHidden(p, true); await p.clock.setSystemTime(late + 48 * HR + 20 * 60e3); await setHidden(p, false);
  assert.notEqual(await p.getAttribute('#bwIn', 'data-day'), day0); // redrawn for the new day
  assert.equal(await focused(p), '등/back'); assert.equal(await p.getAttribute(g('등'), 'aria-pressed'), 'true');
  ok('weight field untouched and unfocused: page redrawn for the new day, muscle selection and focus restored');
  await ctx.close();
}

// ---- 6. four themes: the three band colours exist and differ
{
  const { ctx, p, A, seed } = await open();
  await seed(addSessions, [sess('c1', NOW - HR, ['가슴'], 4), sess('c2', NOW - 35 * HR, ['등'], 4)]);
  for (const t of ['apple', 'iron', 'light', 'pink']) {
    await seed(`d.settings.theme = arg;`, t); await A('tab', 'progress');
    const c = await p.evaluate(() => Object.fromEntries(['가슴', '등', '복근'].map((m) => [m, getComputedStyle(document.querySelector(`#recCard [data-id="${m}"] path`)).fill])));
    assert.match(await cls(p, '등'), /rb-amber/);
    assert.equal(new Set(Object.values(c)).size, 3, `${t}: ${JSON.stringify(c)}`);
    assert.ok(Object.values(c).every((v) => v && v !== 'none' && v !== 'rgb(0, 0, 0)'), `${t}: ${JSON.stringify(c)}`);
    const rgb = (v) => v.match(/\d+/g).slice(0, 3).map(Number), dist = (a, b) => Math.hypot(...rgb(a).map((x, i) => x - rgb(b)[i]));
    for (const [x, y] of [['가슴', '등'], ['등', '복근'], ['가슴', '복근']]) assert.ok(dist(c[x], c[y]) >= 80, `${t}: ${x} ${c[x]} vs ${y} ${c[y]} too close`); // I1-02
  }
  ok('apple / iron / light / pink: red, amber and green areas each have their own colour');
  await ctx.close();
}

// ---- 7. English
{
  const { ctx, p, A, seed } = await open('en-US');
  await seed(addSessions, [sess('c1', NOW - 25 * HR, ['가슴', '삼두'], 4)]);
  await A('tab', 'progress'); await p.click(g('가슴') + ' path');
  assert.equal(await line(p), 'Chest 41% · yesterday 4 sets · recovered in about 2 days'); // 25 h of 61.7 h
  const HANGUL = /[가-힣]/;
  assert.ok(!HANGUL.test(await p.textContent('#recCard')), await p.textContent('#recCard'));
  assert.ok(!(await p.evaluate(() => [...document.querySelectorAll('#recCard [aria-label]')].some((e) => /[가-힣]/.test(e.getAttribute('aria-label'))))));
  await p.evaluate(() => window.__pp.A.openStart('r-push')); await p.waitForSelector('#recAdv', { state: 'attached' });
  assert.match(await adv(p), /^Still recovering: Chest \d+% · Triceps \d+%$/);
  await p.click('.sheetbox .xbtn');
  await seed('d.sessions = arg;', [sess('c1', NOW - 29 * HR, ['가슴'], 1)]); // 1 set, 54 h: 25 h left -> "1 day"
  await A('tab', 'progress'); await p.click(g('가슴') + ' path');
  assert.equal(await line(p), 'Chest 88% · yesterday 1 set · recovered in about 1 day');
  ok('English: map, detail line, labels and start-sheet warning have no Korean');
  await ctx.close();
}

await b.close(); srv.close();
console.log(errs.length ? 'ERRORS:\n' + errs.join('\n') : '  ✓ no page errors'); process.exit(errs.length ? 1 : 0);
