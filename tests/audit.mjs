// Audit 2026-12-31 items that need the real app: last week's bars after a DST change (6), memo saving (9).
import { createRequire } from 'node:module'; import assert from 'node:assert/strict';
import { serve } from './serve.mjs';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const srv = await serve(4231), U = 'http://localhost:4231/';
const b = await chromium.launch(); let n = 0; const ok = (m) => console.log(`  ✓ A${++n}. ${m}`); const errs = [];
let ctx, p;
const open = async () => { ctx = await b.newContext({ ...devices['iPhone 14'], locale: 'ko-KR', timezoneId: 'America/New_York' }); p = await ctx.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', (e) => errs.push(e.message)); };
await open();
await p.clock.setFixedTime(new Date('2027-03-16T12:00:00-04:00')); // Tuesday after the clocks went forward
await p.goto(U); await p.waitForSelector('nav');
const stored = () => p.evaluate(() => JSON.parse(localStorage.getItem('pp:v1')));
const seed = async (sessions, activeId = null) => {
  await p.evaluate(([sessions, activeId]) => { const d = JSON.parse(localStorage.getItem('pp:v1')); d.sessions = sessions; d.activeId = activeId; localStorage.setItem('pp:v1', JSON.stringify(d)); }, [sessions, activeId]);
  await p.reload(); await p.waitForSelector('nav, main.wo');
};
const sess = (id, status, done) => ({ id, status, routineName: 'R', startedAt: Date.parse('2027-03-10T10:00:00-05:00'), endedAt: Date.parse('2027-03-10T11:00:00-05:00'), pain: [],
  exercises: [{ id: id + 'x', exerciseId: 'gone', snap: { name: 'X', ko: '엑스', mode: 'total', primary: ['가슴'], secondary: [], repMin: 8, repMax: 10, rir: 2, rest: 90, inc: 2.5 }, skipped: false, note: '', sets: [{ id: id + 's', type: 'work', weight: 20, reps: 8, done }] }] });

await seed([sess('a', 'done', true)]);
await p.click('[data-a="tab"][data-id="progress"]');
assert.equal((await p.locator('.bar', { hasText: '가슴' }).locator('b').textContent()).replace(/\s/g, ''), '0/1');
ok('the week after a DST change still shows last week');

await ctx.close(); await open(); await p.goto(U); await p.waitForSelector('nav'); // a new context has real timers (the fixed clock belongs to the old one)
await seed([sess('b', 'active', false)], 'b');
await p.evaluate(() => { const set = Storage.prototype.setItem; window.__writes = 0; Storage.prototype.setItem = function (k, v) { if (k === 'pp:v1') window.__writes++; return set.call(this, k, v); }; });
const memo = p.locator('textarea[data-i="note"]'), note = async () => (await stored()).sessions[0].exercises[0].note;
await p.click('summary:has-text("메모")');
await memo.pressSequentially('abcdefghij', { delay: 20 });
await p.waitForTimeout(800);
assert.equal(await note(), 'abcdefghij');
assert.ok(await p.evaluate(() => window.__writes) <= 2, 'typing 10 letters saved ' + await p.evaluate(() => window.__writes) + ' times');
ok('a memo is saved after a pause in typing, not on every letter');
await memo.pressSequentially('k');
await p.evaluate(() => window.dispatchEvent(new Event('pagehide')));
assert.equal(await note(), 'abcdefghijk');
ok('leaving the app saves what was just typed');

// ponytail audit 2026-12-31: text typed in a sheet survives leaving the app (1), a workout ended in another tab (2), reps above 100 (3)
await ctx.close(); await open(); await p.goto(U); await p.waitForSelector('nav');
await p.locator('[data-a="openStart"]').first().click(); await p.click('[data-a="doStart"]');
const back = () => p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
const keeps = async (sel) => { await p.fill(sel, 'typed'); await back(); assert.equal(await p.inputValue(sel), 'typed', sel); await p.click('#sheet .xbtn'); };
await p.fill('input[data-c=wInput]', '40'); await p.locator('input[data-c=wInput]').blur(); await p.click('[data-a="complete"]');
await p.click('header [data-a="openFinish"]'); await keeps('#postNote');
await p.click('summary:has-text("메모")'); await p.click('[data-a="openPain"]'); await keeps('#painNote');
await p.click('[data-a="openExList"]'); await p.click('[data-a="addToSession"]'); await p.click('#sheet [data-a="newExercise"]'); await keeps('#xKo');
ok('text typed in a sheet is still there after switching apps');
await p.fill('input[data-c=rInput]', '150'); await p.locator('input[data-c=rInput]').blur(); await p.click('[data-a="rStep"][data-id="1"]');
assert.equal(await p.inputValue('input[data-c=rInput]'), '151');
ok('+ above 100 reps goes up, not down to 100');
await p.click('header [data-a="openFinish"]');
const other = await ctx.newPage(); await other.goto(U); await other.waitForSelector('main.wo');
await other.evaluate(() => { const S = window.__pp.S; S.sessions.find((s) => s.id === S.activeId).status = 'done'; S.activeId = null; localStorage.setItem('pp:v1', JSON.stringify(S)); });
await p.waitForSelector('#sheet.open', { state: 'detached', timeout: 3000 }).catch(() => {});
assert.equal(await p.locator('#sheet.open').count(), 0, 'the finish sheet of an ended workout stays open');
ok('a workout ended in another tab closes its sheet');

assert.deepEqual(errs, []); ok('no page errors');
await b.close(); srv.close();
