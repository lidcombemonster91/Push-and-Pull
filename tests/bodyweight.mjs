// H3 bodyweight log in the browser: the Progress card (log / overwrite / chart / list / delete / show all), the Settings
// field, failed saves, the one-time move of the old single value (incl. time zones and odd timestamps), restore, English.
import { createRequire } from 'node:module'; import assert from 'node:assert/strict';
import { serve } from './serve.mjs';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const srv = await serve(4201); const U = 'http://localhost:4201/';
const b = await chromium.launch(); let n = 0; const ok = (m) => console.log(`  ✓ B${++n}. ${m}`); const errs = [];
const HANGUL = /[가-힣ㄱ-ㆎ]/;

async function open(o = {}) {
  const ctx = await b.newContext({ ...devices['iPhone 14'], locale: o.locale || 'ko-KR', ...(o.tz ? { timezoneId: o.tz } : {}) });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  await p.goto(U); await p.waitForSelector('nav');
  const A = (a, id) => p.click(`[data-a="${a}"]${id != null ? `[data-id="${id}"]` : ''}`);
  const S = () => p.evaluate(() => JSON.parse(localStorage.getItem('pp:v1')));
  const mem = () => p.evaluate(() => JSON.parse(JSON.stringify({ log: window.__pp.S.bodyLog, bw: window.__pp.S.settings.bodyweight })));
  // replace the stored document (fn edits it) and start the app again
  const seed = async (fn) => {
    await p.evaluate((src) => { const d = JSON.parse(localStorage.getItem('pp:v1')); new Function('d', src)(d); localStorage.setItem('pp:v1', JSON.stringify(d)); }, fn);
    await p.reload(); await p.waitForSelector('nav, main.wo'); // an active workout opens the workout screen
  };
  const today = () => p.evaluate(() => window.__pp.L.ymd(Date.now()));
  return { ctx, p, A, S, mem, seed, today };
}
// A done pull-up session (bodyweight, 10 reps, no added weight) as JS source for seed()
const pullup = (id, startedAt, status = 'done') => `{ id: '${id}', status: '${status}', startedAt: ${startedAt}, endedAt: ${status === 'done' ? startedAt + 3600e3 : 'undefined'}, routineName: 'BW', curEx: 0, pain: [],
  exercises: [{ id: '${id}e', exerciseId: 'pull-up', skipped: false, snap: { name: 'Pull-up', ko: '풀업', mode: 'bodyweight', primary: ['등'], secondary: [], repMin: 5, repMax: 10, rir: 2, rest: 120, inc: 2.5 }, sets: [{ id: '${id}s', type: 'work', weight: 0, reps: 10, rir: 2, done: true }] }] }`;
const legacy = (sessions, bw = 70) => `delete d.bodyLog; delete d.meta.bwLogV27; d.settings.bodyweight = ${typeof bw === 'string' ? `'${bw}'` : bw}; d.sessions = [${sessions.join(',')}];`;
const vol = (p, id) => p.evaluate((id) => { const { S, L } = window.__pp; return L.sessionStats(S.sessions.find((s) => s.id === id), S.bodyLog).volume; }, id);
const progress = (p) => p.click('[data-a="tab"][data-id="progress"]');
const settings = (p) => p.click('[data-a="tab"][data-id="settings"]');
const logIn = async (p, v) => { await p.fill('#bwIn', v); await p.click('[data-a="bwAdd"]'); };
const setBw = async (p, v) => { await p.fill('[data-c=sBw]', v); await p.dispatchEvent('[data-c=sBw]', 'change'); };
const T0 = Date.UTC(2026, 10, 2, 9);

// ---- 1. the old single value moves into the log once; past volume unchanged
{
  const { ctx, p, S, seed } = await open();
  await seed(legacy([pullup('a', T0)]));
  const d = await S();
  assert.deepEqual(d.bodyLog, [{ date: await p.evaluate((t) => window.__pp.L.earliestDayKey(t), T0), kg: 70 }]);
  assert.equal(d.meta.bwLogV27, true); assert.equal(d.settings.bodyweight, 70);
  assert.equal(await vol(p, 'a'), 700); ok('old Settings value → one record at earliestDayKey(first workout), saved; volume still (70 + 0) × 10');
  await ctx.close();
}

// ---- 2–5. Progress card: log, overwrite, chart, delete; Settings mirror and field
{
  const { ctx, p, A, mem, seed, today } = await open();
  await seed(`d.bodyLog = [{ date: '${'2026-11-01'}', kg: 70 }]; d.settings.bodyweight = 70;`);
  const k = await today();
  await progress(p); await logIn(p, '72.4');
  assert.deepEqual((await mem()).log.at(-1), { date: k, kg: 72.4 }); assert.equal((await mem()).bw, 72.4);
  assert.match(await p.textContent('.bw .bwnow'), /72\.4kg/); assert.match(await p.textContent('#toast'), /체중을 기록했어요/);
  await logIn(p, '72.8');
  assert.equal((await mem()).log.filter((e) => e.date === k).length, 1); assert.equal((await mem()).log.at(-1).kg, 72.8);
  assert.match(await p.textContent('#toast'), /오늘 체중을 바꿨어요/);
  await settings(p); assert.equal(await p.inputValue('[data-c=sBw]'), '72.8');
  ok('log today → card, list and Settings show it; logging again the same day overwrites');
  await seed(`d.bodyLog = [{ date: '${k}', kg: 72.8 }, { date: '2026-11-01', kg: 70 }].reverse(); d.settings.bodyweight = 72.8; d.bodyLog = d.bodyLog.sort((a, b) => a.date < b.date ? -1 : 1);`);
  await p.evaluate(() => { window.__pp.ui.period = 'all'; }); await progress(p);
  assert.equal(await p.locator('svg.bwc circle.pt').count(), 2); assert.equal(await p.locator('svg.bwc path.avg').count(), 1);
  ok('two records → chart with dots and the 7-day average line');
  await p.click('.bwlist summary'); await A('bwDel', k);
  assert.deepEqual((await mem()).log, [{ date: '2026-11-01', kg: 70 }]); assert.equal((await mem()).bw, 70);
  assert.equal(await p.locator('svg.bwc').count(), 0);
  ok('delete → gone from the list, Settings falls back to the previous record');
  await settings(p); await setBw(p, '73');
  assert.deepEqual((await mem()).log.at(-1), { date: k, kg: 73 });
  await setBw(p, ''); assert.deepEqual((await mem()).log, [{ date: '2026-11-01', kg: 70 }]);
  assert.equal(await p.inputValue('[data-c=sBw]'), '70');
  ok('Settings change = today\'s record; blank removes only today\'s record');
  await ctx.close();
}

// ---- 6. eleven records: "show all" reaches the oldest; deleting it keeps the ten newer ones
{
  const { ctx, p, A, mem, seed } = await open();
  await seed(`d.bodyLog = Array.from({ length: 11 }, (_, i) => ({ date: '2026-10-' + String(10 + i), kg: 70 + i })); d.settings.bodyweight = 80;`);
  await p.evaluate(() => { window.__pp.ui.period = 'all'; }); await progress(p);
  await p.click('.bwlist summary');
  assert.equal(await p.locator('[data-a=bwDel]').count(), 10); assert.equal(await p.locator('[data-a=bwDel][data-id="2026-10-10"]').count(), 0);
  await A('bwAll'); assert.equal(await p.locator('[data-a=bwDel]').count(), 11);
  await A('bwDel', '2026-10-10');
  const log = (await mem()).log; assert.equal(log.length, 10); assert.equal(log[0].date, '2026-10-11'); assert.equal(log.at(-1).kg, 80);
  ok('11 records: list shows 10, [전체 보기] shows all, deleting the oldest keeps the 10 newer');
  await ctx.close();
}

// ---- 7. a failed save puts the log back and shows the storage error, not a success toast
{
  const { ctx, p, mem, seed } = await open();
  await seed(`d.bodyLog = [{ date: '2026-11-01', kg: 70 }]; d.settings.bodyweight = 70;`);
  await progress(p);
  await p.evaluate(() => { const o = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === 'pp:v1') throw new DOMException('full', 'QuotaExceededError'); return o.call(this, k, v); }; });
  await logIn(p, '75');
  assert.deepEqual(await mem(), { log: [{ date: '2026-11-01', kg: 70 }], bw: 70 });
  assert.match(await p.textContent('#toast'), /저장 실패/); assert.match(await p.textContent('.bw .bwnow'), /70kg/);
  ok('save fails → log and mirror restored, the "save failed" toast stays');
  await ctx.close();
}

// ---- 8. upgrade during a workout started "yesterday", nothing finished: record date = UTC−12 date, preview counts it
{
  const { ctx, p, A, S, seed } = await open({ tz: 'Asia/Seoul' });
  const t = Date.UTC(2026, 11, 6, 18);
  await seed(legacy([pullup('act', t, 'active')]) + ` d.activeId = 'act';`);
  assert.deepEqual((await S()).bodyLog, [{ date: '2026-12-06', kg: 70 }]);
  await A('openFinish'); assert.match(await p.textContent('.sheetbox'), /700/);
  ok('active workout only: record dated 2026-12-06 (UTC−12 date), finish preview volume 700');
  await ctx.close();
}
{
  const { ctx, S, seed } = await open();
  await seed(legacy([pullup('a', T0)], '72'));
  assert.deepEqual((await S()).bodyLog, []); assert.equal((await S()).settings.bodyweight, 0);
  await seed(legacy([pullup('a', T0)], 400));
  assert.deepEqual((await S()).bodyLog, []);
  ok('old value "72" (string) or 400: not moved');
  await ctx.close();
}

// ---- 9. restore: the first written document already has a consistent mirror (Codex H3-02, H3-08)
const restore = async (p, data) => {
  const base = await p.evaluate(() => JSON.parse(localStorage.getItem('pp:v1')));
  const backup = { app: 'push-and-pull', schema: 1, data: { ...base, ...data, settings: data.settings === undefined ? undefined : { ...base.settings, ...data.settings }, meta: { ...base.meta, ...(data.meta || {}) } } };
  for (const k of data.drop || []) delete backup.data.meta[k];
  delete backup.data.drop;
  if (data.settings === undefined) delete backup.data.settings;
  await p.evaluate(() => { const set = Storage.prototype.setItem; window.__writes = []; Storage.prototype.setItem = function (k, v) { if (k === 'pp:v1') window.__writes.push(v); return set.call(this, k, v); }; });
  await settings(p);
  await p.setInputFiles('#file', { name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
  await p.waitForSelector('[data-a=confirmOk]'); await p.click('[data-a=confirmOk]');
  return JSON.parse(await p.evaluate(() => window.__writes[0]));
};
{
  const { ctx, p, S } = await open();
  const first = await restore(p, { bodyLog: [], settings: { bodyweight: 75 }, meta: { bwLogV27: true }, drop: ['assistV25'] });
  assert.equal(first.settings.bodyweight, 0); assert.deepEqual(first.bodyLog, []);
  ok('flagged backup, empty log, stale mirror 75, older migration pending → the first write already has mirror 0');
  await p.reload(); await p.waitForSelector('nav');
  const firstD = await restore(p, { exercises: {}, routines: {}, routineOrder: [], bodyLog: [], settings: { bodyweight: 75 }, meta: { bwLogV27: true } });
  assert.ok(Object.keys(firstD.exercises).length > 0, 'this first write came from restoreDefaults()');
  assert.equal(firstD.settings.bodyweight, 0);
  ok('the same when an empty library makes restoreDefaults() write first (Codex H3-R13)');
  await p.reload(); await p.waitForSelector('nav');
  const first2 = await restore(p, { bodyLog: [{ date: '2026-11-01', kg: 68 }], settings: undefined, meta: { bwLogV27: true } });
  assert.equal(first2.settings.bodyweight, 68); assert.equal((await S()).settings.bodyweight, 68);
  ok('backup with a log but no settings → mirror = latest record');
  await ctx.close();
}

// ---- 10. time zones: moved in Kiritimati (UTC+14), opened in Pago Pago (UTC−11): same volume
{
  const t = Date.UTC(2026, 11, 6, 10, 30); // 00:30 on 7 Dec in Kiritimati, 23:30 on 5 Dec in Pago Pago
  const a = await open({ tz: 'Pacific/Kiritimati' });
  await a.seed(legacy([pullup('a', t)]));
  const data = await a.S(); assert.equal(data.bodyLog[0].date, '2026-12-05');
  assert.equal(await vol(a.p, 'a'), 700); await a.ctx.close();
  const c = await open({ tz: 'Pacific/Pago_Pago' });
  await c.seed(`Object.assign(d, ${JSON.stringify(data)});`);
  assert.equal(await vol(c.p, 'a'), 700);
  ok('two-day time-zone shift: the moved record still applies to the first workout');
  await c.ctx.close();
}

// ---- 11. sessions with out-of-range start times: no error, record based on now, the re-exported backup is valid
for (const t of [8640000000000001, -8640000000000000]) {
  const { ctx, p, S, seed } = await open();
  await seed(legacy([pullup('x', t)]));
  const d = await S(), want = await p.evaluate(() => window.__pp.L.earliestDayKey(Date.now()));
  assert.deepEqual(d.bodyLog, [{ date: want, kg: 70 }]);
  assert.equal(await p.evaluate(() => window.__pp.L.validateBackup({ app: 'push-and-pull', schema: 1, data: JSON.parse(localStorage.getItem('pp:v1')) })), null);
  ok(`startedAt ${t}: load works, record based on now, export still valid`);
  await ctx.close();
}
for (const t of [8640000000000001, -8640000000000000]) {
  const { ctx, p, S } = await open();
  await restore(p, { sessions: [eval('(' + pullup('x', t) + ')')], bodyLog: undefined, settings: { bodyweight: 70 }, drop: ['bwLogV27'] });
  const d = await S(), want = await p.evaluate(() => window.__pp.L.earliestDayKey(Date.now()));
  assert.deepEqual(d.bodyLog, [{ date: want, kg: 70 }]);
  assert.equal(await p.evaluate(() => window.__pp.L.validateBackup({ app: 'push-and-pull', schema: 1, data: JSON.parse(localStorage.getItem('pp:v1')) })), null);
  assert.equal(await vol(p, 'x'), 0, 'an undatable session gets no bodyweight, even after a weigh-in (Codex H3-R06)');
  ok(`the same on restore (startedAt ${t}), and the session gets no bodyweight`);
  await ctx.close();
}

// ---- 12. malformed input leaves today's record alone; a decimal comma works
{
  const { ctx, p, mem, today } = await open();
  await progress(p); await logIn(p, '72');
  const k = await today();
  for (const bad of ['72kg', '0abc', '7 2']) {
    await settings(p); await setBw(p, bad); assert.match(await p.textContent('#toast'), /체중을 확인하세요/);
    await progress(p); await logIn(p, bad); assert.match(await p.textContent('#toast'), /체중을 확인하세요/);
    assert.deepEqual((await mem()).log, [{ date: k, kg: 72 }], bad);
  }
  await logIn(p, '72,5'); assert.deepEqual((await mem()).log, [{ date: k, kg: 72.5 }]);
  ok('"72kg", "0abc", "7 2" rejected in Settings and Progress; "72,5" → 72.5');
  await ctx.close();
}

// ---- code inspection 1 (Codex H3-R02 … R12)
{
  const { ctx, p, A, mem, seed, today } = await open();
  await seed(`d.bodyLog = [{ date: '2025-12-07', kg: 69 }]; d.settings.bodyweight = 69;`);
  await progress(p); await logIn(p, '72.125'); assert.equal(await p.inputValue('#bwIn'), '72.125');
  await p.click('[data-a="bwAdd"]'); assert.equal((await mem()).log.at(-1).kg, 72.125);
  ok('72.125 is shown and re-logged exactly (R07)');
  await p.click('.bwlist summary');
  assert.match(await p.textContent('.bwlist'), /2025년 12월 7일/);
  assert.equal(await p.locator('[data-a=bwDel][aria-label*="2025년"]').count(), 1);
  ok('list rows from another year show the year; delete buttons name the date (R12)');
  await p.evaluate(() => { document.getElementById('bwIn').dataset.day = '2000-01-01'; });
  await p.click('[data-a="bwAdd"]'); assert.match(await p.textContent('#toast'), /날짜가 바뀌었어요/);
  assert.equal(await p.evaluate(() => document.getElementById('bwIn').dataset.day), await today());
  await p.evaluate(() => { const el = document.getElementById('bwIn'); el.dataset.day = '2000-01-01'; el.value = '73'; });
  await p.click('[data-a="bwAdd"]'); assert.equal((await mem()).log.at(-1).kg, 73);
  ok('form drawn on an earlier day: untouched value is not saved, an edited one is (R08)');
  await ctx.close();
}
{
  const { ctx, p, A, S, mem, seed } = await open();
  await seed(`d.bodyLog = [{ date: '2026-11-01', kg: 70 }]; d.settings.bodyweight = 70;`);
  const before = await S();
  await p.evaluate(() => { const o = Storage.prototype.setItem; window.__o = o; Storage.prototype.setItem = function (k, v) { if (k === 'pp:v1' && window.__fail) throw new DOMException('full', 'QuotaExceededError'); return o.call(this, k, v); }; window.__fail = true; });
  const backup = { app: 'push-and-pull', schema: 1, data: { ...before, sessions: [], bodyLog: [{ date: '2026-11-05', kg: 90 }], settings: { ...before.settings, bodyweight: 90 } } };
  await settings(p);
  await p.setInputFiles('#file', { name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
  await p.waitForSelector('[data-a=confirmOk]'); await p.click('[data-a=confirmOk]');
  assert.deepEqual(await mem(), { log: [{ date: '2026-11-01', kg: 70 }], bw: 70 });
  await p.evaluate(() => { window.__fail = false; window.__pp.ui.sheet = null; window.__pp.A.setGoal(4); }); // the failed confirm sheet stays open (existing behaviour)
  assert.deepEqual((await S()).bodyLog, [{ date: '2026-11-01', kg: 70 }]);
  ok('restore whose final write fails: the earlier data stays, and a later save keeps it (R02)');
  await p.evaluate(() => { window.__o.call(localStorage, 'pp:v1:before-restore', '{}'); window.__o.call(localStorage, 'pp:v1:corrupt-1', '{}'); window.__o.call(localStorage, 'other-app', 'x'); window.__fail = true; });
  await A('resetAll'); await p.click('[data-a=confirmOk]'); await p.click('[data-a=confirmOk]');
  assert.doesNotMatch(await p.textContent('#toast'), /초기화했습니다/); assert.equal((await mem()).log.length, 1);
  ok('reset whose write fails: data kept, no success toast (R03)');
  await p.evaluate(() => { window.__fail = false; });
  await A('tab', 'settings'); await A('resetAll'); await p.click('[data-a=confirmOk]'); await p.click('[data-a=confirmOk]');
  assert.match(await p.textContent('#toast'), /초기화했습니다/); assert.deepEqual((await S()).bodyLog, []);
  assert.deepEqual(await p.evaluate(() => [localStorage.getItem('pp:v1:before-restore'), localStorage.getItem('pp:v1:corrupt-1'), localStorage.getItem('other-app')]), [null, null, 'x']);
  ok('reset removes the app\'s recovery copies, keeps other apps\' keys (R04)');
  await ctx.close();
}

// ---- code inspection 2 (Codex H3-IR-01, 03, 05, 11, 12)
{
  const { ctx, p, A, mem, seed, today } = await open();
  await settings(p); await p.fill('[data-c=sBw]', '74'); await progress(p); // one real tap: blur commits, the tap still navigates
  assert.ok(await p.locator('.bw').count(), 'the Progress tab opened on the first tap');
  assert.deepEqual((await mem()).log.at(-1), { date: await today(), kg: 74 });
  ok('edit Settings bodyweight, then one tap on Progress: saved AND navigated (IR-11)');
  await p.click('.bwlist summary'); await A('period', '1m');
  assert.equal(await p.locator('.bwlist[open]').count(), 1);
  await p.click('.bwlist summary'); await A('period', 'all');
  assert.equal(await p.locator('.bwlist[open]').count(), 0);
  ok('the record list stays open / closed as the user left it across a redraw (IR-12)');
  await seed(`d.settings.plates = null; d.settings.barWeight = '<b>x</b>'; d.exercises['xx'] = { ...d.exercises['pull-up'], id: 'xx', ko: 'XX', primary: ['<img src=x onerror=window.__x=1>'], equipment: '<i>eq</i>' };`);
  await settings(p); assert.match(await p.inputValue('[data-c=sPlates]'), /25/);
  assert.equal(await p.evaluate(() => window.__pp.S.settings.barWeight), 20);
  ok('a stored null plate list / odd bar weight fall back to defaults on load (IR-03, IR-05)');
  await p.click('[data-a="tab"][data-id="routines"]'); await A('openLib');
  await p.fill('.sheetbox input', 'XX').catch(() => {});
  const txt = await p.textContent('.sheetbox');
  assert.ok(txt.includes('<img src=x onerror=window.__x=1>') && txt.includes('<i>eq</i>'), 'labels shown as text');
  assert.equal(await p.evaluate(() => window.__x), undefined);
  ok('library: muscle / equipment labels from data are shown as text, never run (IR-01)');
  await ctx.close();
}

// ---- 13. English
{
  const { ctx, p, seed } = await open({ locale: 'en-US' });
  await seed(`d.settings.lang = 'en'; d.bodyLog = [{ date: '2026-11-01', kg: 70 }, { date: '2026-11-03', kg: 71 }]; d.settings.bodyweight = 71;`);
  await p.evaluate(() => { window.__pp.ui.period = 'all'; }); await progress(p);
  await p.click('.bwlist summary');
  const txt = await p.textContent('.bw'); assert.ok(!HANGUL.test(txt), txt); assert.match(txt, /7-day average/);
  await logIn(p, 'x'); assert.ok(!HANGUL.test(await p.textContent('#toast')));
  await settings(p); { const t = (await p.textContent('main')).replace('한국어', ''); assert.ok(!HANGUL.test(t), t); } // the native "한국어" option is allowed
  ok('English: bodyweight card, toasts and Settings have no Korean');
  await ctx.close();
}

assert.deepEqual(errs, [], 'page errors: ' + errs.join(' | '));
ok('no page errors');
await b.close(); srv.close();
