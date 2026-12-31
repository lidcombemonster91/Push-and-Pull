// H6 glossary + muscle figure (spec: docs/superpowers/specs/2026-12-28-h6-glossary-muscle-figure-design.md, §5).
import { createRequire } from 'node:module'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { serve } from './serve.mjs'; import * as L from '../js/logic.js';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const srv = await serve(4209); const U = 'http://localhost:4209/';
const b = await chromium.launch(); let n = 0; const ok = (m) => console.log(`  ✓ G${++n}. ${m}`); const errs = [];
const HR = 3600e3, NOW = Date.UTC(2026, 11, 10, 12), THEMES = ['apple', 'iron', 'light', 'pink'];

async function open({ locale = 'ko-KR', width = 390, height = 844 } = {}) {
  const ctx = await b.newContext({ ...devices['iPhone 14'], viewport: { width, height }, locale, timezoneId: 'UTC' });
  const p = await ctx.newPage(); p.setDefaultTimeout(8000);
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  await p.clock.install({ time: NOW }); await p.goto(U); await p.waitForSelector('nav');
  const A = (a, id) => p.click(`[data-a="${a}"]${id != null ? `[data-id="${id}"]` : ''}`);
  const seed = async (src, arg) => {
    await p.evaluate(([src, arg]) => { const d = JSON.parse(localStorage.getItem('pp:v1')); new Function('d', 'arg', src)(d, arg); localStorage.setItem('pp:v1', JSON.stringify(d)); }, [src, arg]);
    await p.reload(); await p.waitForSelector('nav');
  };
  const start = async (rid) => { await p.evaluate((r) => window.__pp.A.openStart(r), rid); await A('doStart'); await p.waitForSelector('.panel'); };
  const close = async () => { await p.click('.sheetbox .xbtn'); assert.equal(await p.getAttribute('#sheet', 'class'), ''); };
  const title = () => p.textContent('#sheetTitle');
  const focusId = () => p.evaluate(() => { const a = document.activeElement; return `${a?.dataset?.a}:${a?.dataset?.id}`; });
  const curSet = () => p.evaluate(() => { const s = window.__pp.S.sessions.find((x) => x.status === 'active'); return { ...s.exercises[s.curEx].sets.find((x) => !x.done) }; });
  return { ctx, p, A, seed, start, close, title, focusId, curSet };
}
const sess = (id, t, primary, sets, mode = 'machine', extra = {}) => ({ id, status: 'done', routineName: 'R', startedAt: t - HR, endedAt: t, pain: [], ...extra, exercises: [{ exerciseId: extra.ex || 'cable-fly', snap: { name: 'X', ko: '엑스', mode, primary, secondary: [], repMin: 10, repMax: 15, rir: 2, rest: 60, inc: 2.5 }, sets: Array.from({ length: sets }, (_, i) => ({ id: id + i, type: 'work', weight: mode === 'time' ? 0 : 20, reps: 10, rir: 2, done: true, doneAt: t })) }] });
const push = 'd.sessions.push(...arg);';
const noSideScroll = (p, where) => p.evaluate(() => [document.documentElement, document.querySelector('main'), document.querySelector('.sheetbox')].filter(Boolean).every((e) => e.scrollWidth <= e.clientWidth)).then((v) => assert.ok(v, `sideways scroll: ${where}`));

// ---- 1, 2, 13. RIR on the workout screen
{
  const { ctx, p, A, start, close, title, focusId, curSet } = await open({ height: 600 }); await start('r-push');
  await p.fill('[data-c=wInput]', '22.5'); await p.fill('[data-c=rInput]', '9'); await A('setRir', 3);
  const snap = () => p.evaluate(() => [document.querySelector('[data-c=wInput]').value, document.querySelector('[data-c=rInput]').value, document.querySelector('.rir .chip.on')?.dataset.id, document.querySelector('main').scrollTop].join('|'));
  await p.evaluate(() => { window.__node = document.querySelector('[data-c=wInput]'); });
  const before = await snap(); assert.match(before, /^22\.5\|9\|3\|/);
  await A('term', 'rir'); assert.equal(await title(), 'RIR (여유 반복)'); assert.match(await p.textContent('.sheetbox .terms'), /몇 회 더 할 수 있었는지/);
  await p.click('.sheetbox .btn.big'); // 확인
  assert.equal(await snap(), before); assert.equal(await focusId(), 'term:rir'); assert.equal(await p.evaluate(() => window.__node.isConnected), true);
  ok('RIR opens its text; closing keeps weight, reps, RIR and scroll, and focus returns to the word');

  await p.focus('[data-c=wInput]'); await p.keyboard.press('ControlOrMeta+a'); await p.keyboard.type('30');
  await p.evaluate(() => window.__pp.A.term('rir', document.querySelector('.rirlab .tb'))); // no focus on the button, like iPhone Safari
  await close(); assert.equal(await focusId(), 'term:rir'); assert.equal(await p.inputValue('[data-c=wInput]'), '30'); assert.equal((await curSet()).weight, 30);
  ok('opened while the weight field has focus: closing goes to the word, not the field, and the typed weight is saved');

  await p.click('.srow.sel .sn'); await A('pickType', 'failure'); assert.equal(await p.locator('.rirfail').count(), 1);
  await A('term', 'rir'); assert.equal(await title(), 'RIR (여유 반복)'); await close();
  ok('RIR also opens on a failure set');

  await p.evaluate(() => { window.__pp.A.term('nope,constructor'); window.__pp.A.term(''); window.__pp.A.term(undefined); });
  assert.equal(await p.getAttribute('#sheet', 'class'), ''); ok('unknown term ids open nothing');
  await ctx.close();
}

// ---- 3, 14. geometry of the RIR row, four themes
{
  const { ctx, p, A, seed, start } = await open();
  await start('r-push');
  const hits = () => p.evaluate(() => {
    const tb = document.querySelector('.rirlab .tb'), t = tb.getBoundingClientRect(), bad = [];
    tb.scrollIntoView({ block: 'center' });
    const own = tb.getBoundingClientRect(), at = document.elementFromPoint(own.x + own.width / 2, own.y + own.height / 2)?.closest('button');
    if (at !== tb) bad.push('term itself');
    for (const e of document.querySelectorAll('.panel button')) {
      if (e === tb) continue; const r = e.getBoundingClientRect(), lad = e.closest('.ladder')?.getBoundingClientRect();
      if (lad && (r.left < lad.left || r.right > lad.right)) continue; // scrolled out of the dumbbell strip
      const rad = Math.min(r.width, r.height) / 2;
      for (const [x, y] of [[r.x + r.width / 2, r.top + 1], [r.x + r.width / 2, r.bottom - 1], [r.left + 1, r.y + r.height / 2], [r.right - 1, r.y + r.height / 2], [Math.min(Math.max(own.x + own.width / 2, r.left + rad), r.right - rad), r.top + 1], [Math.min(Math.max(own.x + own.width / 2, r.left + rad), r.right - rad), r.bottom - 1]])
        if (document.elementFromPoint(x, y)?.closest('button') !== e) bad.push(`${e.dataset.a}/${e.dataset.id} ${Math.round(x)},${Math.round(y)}`);
    }
    return { bad, rowH: Math.round(document.querySelector('.panel .rir').getBoundingClientRect().height), h: own.height };
  });
  const set = (src) => p.evaluate((src) => { const s = window.__pp.S.sessions.find((x) => x.status === 'active'), ex = s.exercises[s.curEx]; new Function('ex', 'st', src)(ex, ex.sets[0]); window.__pp.ui.setIdx = 0; window.__pp.render(); }, src);
  for (const t of THEMES) {
    await p.evaluate((t) => { window.__pp.S.settings.theme = t; }, t);
    await set("st.type='work'; st.done=false; ex.snap.mode='perHand';");
    await p.waitForFunction((h) => Math.round(document.querySelector('.panel .rir .chip').getBoundingClientRect().height) === h, t === 'iron' ? 38 : 36);
    const chips = await p.$$eval('.rir > .chip', (els) => els.map((e) => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); return { w: +r.width.toFixed(1), h: +r.height.toFixed(1), l: c.borderTopLeftRadius, r: c.borderTopRightRadius }; }));
    assert.equal(chips.length, 5); assert.equal(new Set(chips.map((c) => c.w + 'x' + c.h)).size, 1, t + JSON.stringify(chips));
    if (t === 'apple') { assert.equal(chips[0].l, '10px'); assert.equal(chips[4].r, '10px'); assert.equal(chips[1].l === '0px' || chips[2].l === '10px', true); }
    const work = await hits(); assert.deepEqual(work.bad, [], `${t} work`);
    for (const [name, src] of [['failure', "st.type='failure'; st.rir=0;"], ['done failure', 'st.done=true;'], ['timed failure', "st.done=false; ex.snap.mode='time';"]]) {
      await set(src); const h = await hits(); assert.deepEqual(h.bad, [], `${t} ${name}`); assert.equal(h.rowH, work.rowH, `${t} ${name}: row height`); assert.ok(h.h >= 36, `${t} ${name}: ${h.h}`);
    }
  }
  ok('4 themes × work / failure / done failure / timed failure: equal RIR chips, same row height, no neighbour covered');
  await ctx.close();
}

// ---- 4, 5, 6, 15. tips inside sheets
{
  const { ctx, p, A, start, close } = await open(); await start('r-push');
  const tipOpen = () => p.evaluate(() => document.querySelector('.tip').open);
  // reach the tip with Tab and with Shift+Tab from the box, then unfold it with Enter
  const byKeys = async (where) => {
    for (const k of ['Tab', 'Shift+Tab']) {
      await p.focus('.sheetbox'); let hit = false;
      for (let i = 0; i < 90 && !hit; i++) { await p.keyboard.press(k); hit = await p.evaluate(() => document.activeElement.matches('.tip summary')); assert.ok(await p.evaluate(() => document.querySelector('#sheet').contains(document.activeElement)), `${where}: ${k} left the sheet`); }
      assert.ok(hit, `${where}: ${k} never reached the tip`);
    }
    await p.keyboard.press('Enter'); assert.equal(await tipOpen(), true, where);
    await p.waitForFunction(() => window.__pp.ui.sheet.tip === true);
    await noSideScroll(p, where);
  };
  await p.click('.srow.sel .sn'); await byKeys('setType'); assert.equal(await p.locator('.tip h4').count(), 3);
  await A('pickType', 'drop'); assert.equal(await p.evaluate(() => { const s = window.__pp.S.sessions.at(-1); return s.exercises[s.curEx].sets[0].type; }), 'drop');
  ok('set types: the text unfolds from the keyboard and a type can still be picked');

  await A('openExList'); await byKeys('exlist'); await A('linkEx', 0);
  assert.equal(await tipOpen(), true); assert.equal(await p.getAttribute('[data-a="linkEx"][data-id="0"]', 'aria-pressed'), 'true');
  await p.click('.tip summary'); await p.waitForFunction(() => window.__pp.ui.sheet.tip === false); await A('linkEx', 0); assert.equal(await tipOpen(), false); await close();
  ok('exercise order: ↔ redraws the sheet and the text stays open (or closed)');
  await A('openFinish'); await A('discard'); await A('confirmOk');

  await A('tab', 'routines'); await A('openRoutine', 'r-push'); await A('editItem', 0);
  await p.fill('#fSets', '5'); await p.fill('#fRir', '1'); await byKeys('item'); assert.equal(await p.inputValue('#fSets'), '5'); await A('saveItem');
  assert.deepEqual(await p.evaluate(() => { const i = window.__pp.S.routines['r-push'].items[0]; return [i.sets, i.rir]; }), [5, 1]);
  await A('editItem', 0); await A('editExFromItem'); await p.fill('#xRest', '77'); await byKeys('exedit'); assert.equal(await p.inputValue('#xRest'), '77');
  await p.selectOption('#xMode', 'time'); assert.equal(await tipOpen(), true); assert.equal(await p.inputValue('#xRest'), '77');
  const id = await p.evaluate(() => window.__pp.ui.sheet.ex.id); await p.selectOption('#xMode', 'machine'); await A('saveEx');
  assert.equal(await p.evaluate((id) => window.__pp.S.exercises[id].rest, id), 77);
  ok('routine item and exercise editor: typed values survive the text, a mode change keeps it open, and saving works');
  await ctx.close();
}

// ---- 7, 8. where the words appear
{
  const { ctx, p, A, seed, close, title } = await open();
  const pre = { pre: { condition: 1, fatigue: 5 } };
  const deload = p.locator('[data-a="term"][data-id="deload"]');
  await seed(push, [1, 2, 3].map((d) => sess('r' + d, NOW - (d * 24 - 2) * HR, ['가슴'], 3)));
  assert.equal(await p.locator('.advice.rest').count(), 1); assert.equal(await deload.count(), 0);
  await seed('d.sessions = arg;', [sess('a', NOW - 24 * HR, ['가슴'], 3, 'machine', pre), sess('b', NOW - 30 * HR, ['가슴'], 3, 'machine', pre)]);
  await A('term', 'deload'); assert.equal(await title(), '디로드'); await close();
  ok('deload advice has the word, rest advice does not');

  await A('term', 'volume'); assert.equal(await title(), '볼륨'); await close();
  await A('tab', 'history'); await A('openSession', 'a'); await A('term', 'volume'); assert.equal(await title(), '볼륨'); await close();
  await A('term', 'rir,e1rm,warmup,drop,failure'); assert.equal(await title(), '용어 설명'); assert.equal(await p.locator('.terms h4').count(), 5); await close();
  const chart = p.locator('[data-a="term"][data-id="e1rm,volume"]');
  await A('tab', 'progress'); await A('term', 'volume'); assert.equal(await title(), '볼륨'); await close();
  await A('term', 'e1rm,volume'); assert.equal(await p.locator('.terms h4').count(), 2); await close();
  ok('total volume opens on Today, History and Progress; the log and the chart open their own lists');
  await seed(`d.exercises.tt = { ...d.exercises['cable-fly'], id: 'tt', mode: 'time' }; d.exercises.ts = { ...d.exercises['cable-fly'], id: 'ts', mode: 'spring' }; d.sessions.push(...arg);`, [sess('t', NOW - 3 * HR, ['복근'], 2, 'time', { ex: 'tt' }), sess('u', NOW - 5 * HR, ['복근'], 2, 'spring', { ex: 'ts' })]);
  await A('tab', 'progress');
  for (const [id, c] of [['tt', 0], ['ts', 0], ['cable-fly', 1]]) { await p.selectOption('[data-c=progEx]', id); assert.equal(await chart.count(), c, id); }
  ok('timed and spring charts have no 1RM / volume words');
  await ctx.close();
}

// ---- 9. muscle figure
{
  const { ctx, p, seed, start } = await open();
  const show = async (primary, secondary) => {
    await p.evaluate(([a, c]) => { const s = window.__pp.S.sessions.find((x) => x.status === 'active'), e = window.__pp.S.exercises[s.exercises[s.curEx].exerciseId]; e.primary = a; e.secondary = c; window.__pp.ui.guideOpen = true; window.__pp.render(); }, [primary, secondary]);
    return p.evaluate(() => { const f = document.querySelector('.mfig'); return f && { figs: [...f.querySelectorAll('svg')].map((s) => [...s.querySelectorAll('.mf')].map((g) => g.dataset.m + (g.classList.contains('sub') ? '-' : '+')).join(' ')), labels: [...f.querySelectorAll('svg')].map((s) => s.getAttribute('aria-label')), leg: [...f.querySelectorAll('.mleg span')].map((x) => x.textContent), tap: f.querySelectorAll('[data-a], [tabindex], button').length }; });
  };
  await start('r-push');
  let r = await show(['가슴'], ['어깨', '삼두']);
  assert.deepEqual(r, { figs: ['어깨- 가슴+ 삼두-', '어깨- 삼두-'], labels: ['쓰는 근육 (앞): 어깨, 가슴, 삼두', '쓰는 근육 (뒤): 어깨, 삼두'], leg: ['주 근육: 가슴', '보조 근육: 어깨, 삼두'], tap: 0 });
  r = await show(['전완', '종아리'], []); assert.deepEqual(r.figs, ['전완+ 종아리+', '전완+ 종아리+']); assert.deepEqual(r.leg, ['주 근육: 전완, 종아리']);
  r = await show(['가슴'], ['가슴', '복근']); assert.deepEqual(r.figs, ['가슴+ 복근-', '복근-']); assert.equal(r.labels[1], '쓰는 근육 (뒤): 복근');
  r = await show(['가슴'], []); assert.equal(r.labels[1], '쓰는 근육 (뒤): 없음');
  for (const [a, c] of [[[], []], [['없는근육', 3, null], 'x'], [null, undefined], [{}, 5]]) assert.equal(await show(a, c), null, JSON.stringify([a, c]));
  ok('figure: main and helper muscles on the right sides, both-side muscles twice, main wins over helper, odd values draw nothing');
  await show(['가슴'], ['어깨']);
  assert.deepEqual(await p.evaluate(() => [...document.querySelector('[data-i=guide] summary').parentElement.children].slice(1).map((e) => e.className)), ['fimg', 'mfig', 'guide']);
  for (const t of THEMES) {
    await p.evaluate((t) => { window.__pp.S.settings.theme = t; window.__pp.render(); }, t);
    await p.waitForFunction((t) => document.documentElement.dataset.theme === t, t); await p.waitForTimeout(100);
    const c = await p.evaluate(() => { const g = (s) => getComputedStyle(document.querySelector(s)); return { main: g('.mf:not(.sub)').fill, sub: g('.mf.sub path').stroke, op: g('.mf.sub').fillOpacity, sil: g('.mfig .sil').fill, w: document.querySelector('.mfig svg').getBoundingClientRect().width }; });
    const lum = (v) => { const [r, g, b] = v.match(/\d+/g).slice(0, 3).map((x) => { x /= 255; return x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
    const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + .05) / (y + .05); };
    assert.ok(ratio(c.main, c.sil) >= 3, `${t}: ${JSON.stringify(c)}`); assert.equal(c.sub, c.main); assert.equal(c.op, '0.35'); assert.ok(c.w <= 110);
  }
  ok('4 themes: main fill and helper outline are at least 3:1 against the body; figure at most 110px wide');
  await ctx.close();
}

// ---- 10. narrow screens, languages, themes
await Promise.all(['ko-KR', 'en-US'].flatMap((locale) => [320, 351, 375, 390].map(async (width) => {
    const { ctx, p, A, seed, start, close } = await open({ locale, width });
    const tops = async (where) => { const t = await p.$$eval('.week .big', (els) => els.map((e) => Math.round(e.getBoundingClientRect().top))); assert.equal(new Set(t).size, 1, `${where} ${locale} ${width}: ${t}`); assert.ok(await p.$$eval('.week .mu', (els) => els.every((e) => e.offsetLeft + e.scrollWidth <= e.parentElement.clientWidth)), `label leaves its cell: ${where} ${locale} ${width}`); };
    await seed(push, [sess('a', NOW - 24 * HR, ['가슴'], 3, 'machine', { pre: { condition: 1, fatigue: 5 } }), sess('b', NOW - 30 * HR, ['가슴'], 3, 'machine', { pre: { condition: 1, fatigue: 5 } })]);
    for (const t of THEMES) {
      await seed('d.settings.theme = arg;', t);
      const w = `${t}`;
      await tops(w + ' today'); await noSideScroll(p, w + ' today');
      await A('term', 'volume'); await noSideScroll(p, w + ' term'); await close();
      await A('tab', 'progress'); await tops(w + ' progress'); await noSideScroll(p, w + ' progress');
      await A('tab', 'history'); await A('openSession', 'a'); await tops(w + ' session'); await noSideScroll(p, w + ' session'); await A('backHistory');
    }
    await start('r-push'); await p.click('[data-i=guide] summary'); await noSideScroll(p, 'workout'); assert.ok(await p.evaluate(() => { const r = document.querySelector('.rirlab'); return r.scrollWidth <= r.clientWidth; }), `RIR label fits ${locale} ${width}`);
    await ctx.close();
})));
ok('Korean/English × 320/351/375/390px × 4 themes: summary numbers line up and nothing scrolls sideways');

// ---- 11. the numbers used in the texts
{
  assert.equal(L.e1rm(60, 10), 80); assert.equal(3 * L.setVolume({ weight: 60, reps: 10 }, 'total'), 1800);
  assert.equal(L.e1rm(10, 5), 11.67); assert.equal(L.e1rm(0, 5), 0); assert.equal(L.e1rm(60, 13), 0); assert.equal(L.setVolume({ weight: 10, reps: 10 }, 'perHand'), 200);
  ok('examples in the texts match e1rm and setVolume');
}

// ---- 16. recovery map: the new shapes (pp-v35) keep names, colours and selection on both views
for (const locale of ['ko-KR', 'en-US']) {
  const { ctx, p, A, seed } = await open({ locale });
  const s = (id, t, m) => ({ ...sess(id, t, m, 4) });
  await seed(push, [s('c1', NOW - HR, ['가슴']), s('c2', NOW - 35 * HR, ['등', '전완'])]);
  await A('tab', 'progress'); await p.click('#recCard [data-id="가슴"] path');
  const got = await p.$$eval('#recCard [data-a=recMuscle]', (els) => els.map((e) => ({ k: e.dataset.v + ':' + e.dataset.id, name: e.getAttribute('aria-label'), band: e.getAttribute('class'), on: e.getAttribute('aria-pressed') })));
  assert.deepEqual(got.map((g) => g.k), ['front:어깨', 'front:가슴', 'front:이두', 'front:삼두', 'front:전완', 'front:복근', 'front:대퇴사두', 'front:종아리',
    'back:어깨', 'back:후면삼각근', 'back:등', 'back:삼두', 'back:전완', 'back:복근', 'back:둔근', 'back:햄스트링', 'back:종아리']);
  const chest = got.find((g) => g.k === 'front:가슴'); assert.equal(chest.on, 'true'); assert.equal(chest.band, 'rm rb-bad');
  assert.match(chest.name, locale === 'ko-KR' ? /^가슴 \d+%$/ : /^Chest \d+%$/); assert.equal(got.filter((g) => g.on === 'true').length, 1);
  await p.press('#recCard [data-v=back][data-id="어깨"]', 'Enter'); // a bent shape: the middle of its box lies on its neighbour
  assert.deepEqual(await p.$$eval('#recCard [aria-pressed=true]', (els) => els.map((e) => e.dataset.v)), ['front', 'back']);
  await ctx.close();
}
ok('recovery map: 17 muscle areas, translated names, recovery colours, selection shows on both views');

await b.close(); srv.close();
console.log(errs.length ? 'ERRORS:\n' + errs.join('\n') : '  ✓ no page errors'); process.exit(errs.length ? 1 : 0);
