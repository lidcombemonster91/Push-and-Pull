import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../js/logic.js';
import { DEFAULT_EXERCISES, DEFAULT_ROUTINES, PROGRESSION } from '../js/data.js';

const mkSet = (weight, reps, rir = 2, type = 'work') => ({ id: Math.random() + '', type, weight, reps, rir, done: true });
const mkSess = (id, t, exId, sets, extra = {}, mode = 'machine') => ({
  id, startedAt: t, endedAt: t + 3600e3, status: 'done', routineName: 'R',
  exercises: [{ exerciseId: exId, snap: { name: 'X', ko: '엑스', mode, primary: ['가슴'], secondary: ['삼두'] }, sets, ...extra }],
});
const T = { repMin: 8, repMax: 10, rir: 2, inc: 2.5 };

test('e1rm / volume by weight mode', () => {
  assert.equal(L.e1rm(100, 10), 133.33);
  assert.equal(L.e1rm(100, 20), 0); // too many reps -> not estimated
  assert.equal(L.e1rm(0, 5), 0);
  assert.equal(L.setVolume({ weight: 20, reps: 10 }, 'perHand'), 400);
  assert.equal(L.setVolume({ weight: 20, reps: 10 }, 'total'), 200);
  assert.equal(L.setVolume({ weight: 10, reps: 5 }, 'bodyweight', 70), 400);
  assert.equal(L.setVolume({ weight: 0, reps: 5 }, 'bodyweight', 0), 0);
});

test('suggest: increase when all sets hit top of range with good RIR', () => {
  const h = [mkSess('a', 1, 'e', [mkSet(20, 10), mkSet(20, 10), mkSet(20, 10, 1)]).exercises[0]];
  const s = L.suggest(h, T);
  assert.equal(s.type, 'increase'); assert.equal(s.to, 22.5);
});
test('suggest: no increase if form broke or RIR too low', () => {
  assert.equal(L.suggest([{ ...mkSess('a', 1, 'e', [mkSet(20, 10)]).exercises[0], formBreak: true }], T).type, 'hold');
  assert.equal(L.suggest([mkSess('a', 1, 'e', [mkSet(20, 10, 0)]).exercises[0]], T).type, 'hold');
});
test('suggest: hold when under range, reduce after two failures, null with no history', () => {
  const fail = (id, t) => mkSess(id, t, 'e', [mkSet(20, 6), mkSet(20, 5)]).exercises[0];
  assert.equal(L.suggest([fail('a', 2)], T).type, 'hold');
  const r = L.suggest([fail('a', 2), fail('b', 1)], T);
  assert.equal(r.type, 'reduce'); assert.equal(r.to, 17.5);
  assert.equal(L.suggest([], T), null);
  assert.equal(L.suggest([mkSess('a', 1, 'e', [mkSet(20, 9), mkSet(20, 8)]).exercises[0]], T).type, 'hold');
});
test('suggest ignores warmups and undone sets', () => {
  const ex = mkSess('a', 1, 'e', [mkSet(10, 15, 4, 'warmup'), mkSet(20, 10), { ...mkSet(99, 1), done: false }]).exercises[0];
  assert.equal(L.suggest([ex], T).from, 20);
});

test('history: only same exercise id AND same weight mode; never mixes exercises', () => {
  const ss = [mkSess('a', 1, 'press', [mkSet(20, 10)], {}, 'perHand'), mkSess('b', 2, 'other', [mkSet(50, 10)])];
  assert.equal(L.history(ss, 'press', 'perHand').length, 1);
  assert.equal(L.history(ss, 'press', 'total').length, 0, 'mode change => not comparable');
  assert.equal(L.history(ss, 'other', 'perHand').length, 0);
  assert.equal(L.history(ss, 'press', 'perHand', 'a').length, 0, 'exclude current');
  const skipped = [{ ...mkSess('c', 3, 'press', [mkSet(20, 10)], { skipped: true }, 'perHand') }];
  assert.equal(L.history(skipped, 'press', 'perHand').length, 0);
});

test('historyWithSession: newest first, each entry carries its own session', () => {
  const ss = [mkSess('a', 1, 'press', [mkSet(20, 10)], {}, 'perHand'), mkSess('b', 2, 'press', [mkSet(22, 10)], {}, 'perHand')];
  const h = L.historyWithSession(ss, 'press', 'perHand');
  assert.deepEqual(h.map((x) => x.sess.id), ['b', 'a']);
  assert.ok(h.every((x) => x.sess.exercises.includes(x.ex)));
  assert.deepEqual(L.history(ss, 'press', 'perHand'), h.map((x) => x.ex));
});

test('fitToTime trims sets first, then drops trailing exercises, never mutates input', () => {
  const items = [{ sets: 4, rest: 120 }, { sets: 3, rest: 90 }, { sets: 3, rest: 60 }];
  const full = L.estimateSec(items);
  const r = L.fitToTime(items, 0);
  assert.equal(r.items.length, 3); assert.equal(r.removedSets, 0);
  const r2 = L.fitToTime(items, Math.floor(full / 60) - 5);
  assert.ok(L.estimateSec(r2.items) <= (Math.floor(full / 60) - 5) * 60);
  assert.ok(r2.removedSets > 0);
  assert.equal(items[0].sets, 4);
  const r3 = L.fitToTime(items, 3);
  assert.ok(r3.items.length >= 1);
  assert.ok(r3.dropped.length > 0);
});

test('plateCalc', () => {
  let r = L.plateCalc(100, 20, [25, 20, 10, 5, 2.5, 1.25]);
  assert.deepEqual(r.perSide, [{ plate: 25, count: 1 }, { plate: 10, count: 1 }, { plate: 5, count: 1 }]); assert.ok(r.ok);
  r = L.plateCalc(61, 20, [20, 10, 5, 2.5, 1.25]);
  assert.equal(r.ok, false); assert.equal(r.achieved, 60);
  assert.equal(L.plateCalc(10, 20, [10]).ok, false);
  assert.equal(L.plateCalc(20, 20, [10]).ok, true);
  assert.equal(L.plateCalc(42.5, 20, [10, 5, 1.25]).ok, true); // 11.25 per side
});

test('weekly muscle sets: primary 1x, secondary 0.5x, week boundaries Monday', () => {
  const t = new Date(2026, 10, 18, 10).getTime(); // Wed
  const out = L.weeklyMuscleSets([mkSess('a', t, 'e', [mkSet(20, 10), mkSet(20, 10), mkSet(20, 10, 2, 'warmup')])]);
  const wk = Object.values(out)[0];
  assert.equal(wk['가슴'], 2); assert.equal(wk['삼두'], 1);
  assert.equal(new Date(L.weekStart(t)).getDay(), 1);
  assert.equal(new Date(L.weekStart(new Date(2026, 10, 22, 23).getTime())).getDate(), 16); // Sunday -> prior Monday
});

test('series, best-before (PR basis) and period filter', () => {
  const ss = [mkSess('a', 1000, 'e', [mkSet(20, 10)]), mkSess('b', 2000, 'e', [mkSet(25, 8), mkSet(20, 10)])];
  const ser = L.exerciseSeries(ss, 'e');
  assert.equal(ser.length, 2); assert.equal(ser[1].maxW, 25); assert.equal(ser[1].totalReps, 18);
  const b = L.bestBefore(ss, 'e', 'machine', 'b');
  assert.equal(b.any, true); assert.equal(b.maxW, 20);
  assert.equal(L.bestBefore([], 'e', 'machine').any, false);
  const now = Date.now();
  const old = mkSess('o', now - 200 * 86400e3, 'e', [mkSet(1, 1)]), recent = mkSess('r', now - 5 * 86400e3, 'e', [mkSet(1, 1)]);
  assert.equal(L.inPeriod([old, recent], '1m', now).length, 1);
  assert.equal(L.inPeriod([old, recent], '6m', now).length, 1);
  assert.equal(L.inPeriod([old, recent], 'all', now).length, 2);
});

test('CSV: BOM, escaping, formula neutralisation, only finished sessions', () => {
  const s = mkSess('a', new Date(2026, 0, 5, 7, 30).getTime(), 'e', [mkSet(20, 10)], { note: '=cmd|x, "hi"' });
  s.exercises[0].snap.name = 'Press, "Incline"';
  const draft = { ...mkSess('d', 5, 'e', [mkSet(1, 1)]), status: 'active' };
  const csv = L.toCSV([s, draft]);
  assert.ok(csv.startsWith('﻿date,'));
  assert.equal(csv.split('\r\n').length, 2);
  assert.ok(csv.includes('"Press, ""Incline"""'));
  assert.ok(csv.includes(`"'=cmd|x, ""hi"""`));
  assert.ok(csv.includes('2026-01-05'));
});

test('validateBackup rejects bad input', () => {
  const ok = { app: L.APP_ID, schema: 1, data: { exercises: {}, routines: {}, sessions: [] } };
  assert.equal(L.validateBackup(ok), null);
  assert.ok(L.validateBackup(null));
  assert.ok(L.validateBackup({ ...ok, app: 'x' }));
  assert.ok(L.validateBackup({ ...ok, schema: 99 }));
  assert.ok(L.validateBackup({ ...ok, data: { ...ok.data, sessions: [{ id: 1 }] } }));
  assert.ok(L.validateBackup({ ...ok, data: { exercises: [], routines: {}, sessions: [] } }));
});

test('validateBackup: pre/post/timeLimit/pain fields shown as HTML must be numbers (IR-01)', () => {
  const sess = (o) => ({ app: L.APP_ID, schema: 1, data: { exercises: {}, routines: {}, sessions: [{ id: 's1', startedAt: 1, status: 'done', exercises: [], ...o }] } });
  assert.equal(L.validateBackup(sess({})), null); // old backups without these fields still import
  assert.equal(L.validateBackup(sess({ pre: { condition: 3, fatigue: 2 }, timeLimit: 0, post: { satisfaction: 4, note: 'ok' }, pain: [{ part: '어깨', level: 2, note: '' }] })), null);
  assert.equal(L.validateBackup(sess({ post: null, pre: {} })), null);
  const x = '<img src=x onerror=alert(1)>';
  assert.ok(L.validateBackup(sess({ pre: { condition: x, fatigue: 3 } })));
  assert.ok(L.validateBackup(sess({ pre: { condition: 3, fatigue: x } })));
  assert.ok(L.validateBackup(sess({ timeLimit: x })));
  assert.ok(L.validateBackup(sess({ post: { satisfaction: x } })));
  assert.ok(L.validateBackup(sess({ pain: [{ part: '어깨', level: x }] })));
  assert.ok(L.validateBackup(sess({ pain: [{ part: 1, level: 2 }] })));
});

test('formatting helpers', () => {
  assert.equal(L.fmtTime(75), '01:15'); assert.equal(L.fmtTime(3725), '1:02:05'); assert.equal(L.fmtTime(-5), '00:00');
  assert.equal(L.fmtNum(22.50), '22.5'); assert.equal(L.fmtNum(null), '–');
});

test('default library sanity: every exercise complete, alternatives resolve', () => {
  const ids = new Set(DEFAULT_EXERCISES.map((e) => e.id));
  assert.equal(ids.size, DEFAULT_EXERCISES.length);
  for (const e of DEFAULT_EXERCISES) {
    for (const k of ['name', 'ko', 'setup', 'form', 'breath', 'tempo', 'mistakes']) assert.ok(e[k], `${e.id}.${k}`);
    assert.ok(e.primary.length && e.sets > 0 && e.repMin <= e.repMax && e.rest > 0 && e.inc > 0, e.id);
    assert.ok(L.MODES[e.mode], e.id);
    e.alts.forEach((a) => assert.ok(ids.has(a), `${e.id} alt ${a}`));
  }
});

test('suggest: per-exercise rule (strict / average / manual)', () => {
  const h = [mkSess('a', 1, 'e', [mkSet(20, 10), mkSet(20, 9), mkSet(20, 9)]).exercises[0]];
  assert.equal(L.suggest(h, T, 'strict').type, 'hold');
  const avg = L.suggest(h, T, 'average');
  assert.equal(avg.type, 'increase'); assert.equal(avg.to, 22.5);
  const low = [mkSess('a', 1, 'e', [mkSet(20, 9), mkSet(20, 10), mkSet(20, 10)]).exercises[0]];
  assert.equal(L.suggest(low, T, 'average').type, 'hold', 'average rule needs the FIRST set at the top');
  assert.equal(L.suggest(h, T, 'manual').type, 'manual');
  assert.equal(L.suggest([], T, 'manual'), null);
  assert.equal(L.suggest(h, T).type, 'hold', 'default rule is strict');
});

test('recoveryAdvice: rest after 3 straight days, deload on fatigue / 6 weeks / low satisfaction, quiet otherwise', () => {
  const now = new Date(2026, 10, 18, 12).getTime(), D = 86400000;
  const s = (ago, pre, post) => ({ ...mkSess('x' + ago + Math.random(), now - ago * D, 'e', [mkSet(20, 8)]), pre, post });
  assert.deepEqual(L.recoveryAdvice([], now), []);
  assert.deepEqual(L.recoveryAdvice([s(5, { condition: 4, fatigue: 2 })], now), []);
  const rest = L.recoveryAdvice([s(1), s(2), s(3)], now);
  assert.equal(rest[0].level, 'rest');
  assert.equal(L.recoveryAdvice([s(0), s(1), s(2)], now).some((a) => a.level === 'rest'), false, 'already trained today -> no rest nag');
  const tired = L.recoveryAdvice([s(2, { condition: 2, fatigue: 5 }), s(5, { condition: 3, fatigue: 4 }), s(8, { condition: 4, fatigue: 1 })], now);
  assert.equal(tired[0].level, 'deload');
  const six = [0, 8, 15, 22, 29, 36].map((d) => s(d + 1, { condition: 4, fatigue: 2 }));
  assert.equal(L.recoveryAdvice(six, now).filter((a) => a.level === 'deload').length, 1);
  const meh = [s(2, null, { satisfaction: 2 }), s(9, null, { satisfaction: 1 }), s(16, null, { satisfaction: 2 })];
  assert.equal(L.recoveryAdvice(meh, now)[0].level, 'deload');
});

test('validateBackup: structurally broken data that would crash rendering is rejected', () => {
  const sess = (over = {}) => ({ id: 's', startedAt: 1, status: 'done', exercises: [{ snap: { name: 'X', mode: 'total', primary: ['가슴'] }, sets: [{ type: 'work', weight: 20, reps: 5 }] }], ...over });
  const ex = { name: 'A', ko: '에이', primary: ['가슴'], mode: 'total', sets: 3, repMin: 8, repMax: 12, rest: 60, inc: 2 };
  const mk = (d = {}) => ({ app: L.APP_ID, schema: 1, data: { exercises: { a: ex }, routines: { r: { name: 'R', items: [{ exerciseId: 'a', sets: 3, repMin: 8, repMax: 12, rest: 60 }] } }, sessions: [sess()], ...d } });
  assert.equal(L.validateBackup(mk()), null);
  assert.ok(L.validateBackup(mk({ sessions: [sess({ status: 'weird' })] })));
  // muscle fields that are not lists are repaired on restore (adopt), not a reason to refuse the backup (Codex V30-R2-02)
  assert.equal(L.validateBackup(mk({ sessions: [sess({ exercises: [{ snap: { name: 'X', mode: 'total', primary: 'chest', secondary: {} }, sets: [] }] })] })), null);
  assert.ok(L.validateBackup(mk({ sessions: [sess({ exercises: [{ snap: { name: 'X', mode: 'nope', primary: [] }, sets: [] }] })] })), 'unknown weight mode');
  assert.ok(L.validateBackup(mk({ sessions: [sess({ exercises: [{ snap: { name: 'X', mode: 'total', primary: [] }, sets: [{ type: 'work', weight: 'abc', reps: 5 }] }] })] })), 'non-numeric weight');
  assert.equal(L.validateBackup(mk({ exercises: { a: { ...ex, primary: null, secondary: 5 } } })), null);
  assert.ok(L.validateBackup(mk({ routines: { r: { name: 'R', items: [null] } } })));
});

test('ladderStep walks an owned-dumbbell list (null / off-ladder / ends)', () => {
  const l = [10, 2, 4, 6, 8];
  assert.equal(L.ladderStep(l, 6, 1), 8); assert.equal(L.ladderStep(l, 6, -1), 4);
  assert.equal(L.ladderStep(l, 10, 1), null, 'no heavier dumbbell'); assert.equal(L.ladderStep(l, 2, -1), null, 'no lighter dumbbell');
  assert.equal(L.ladderStep(l, 7, 1), 8, 'off-ladder value snaps to the next one up'); assert.equal(L.ladderStep(l, 7, -1), 6);
  assert.equal(L.ladderStep(l, null, 1), 2, 'from empty: lightest'); assert.equal(L.ladderStep(l, null, -1), null);
  assert.equal(L.ladderStep([], 5, 1), null);
});

test('suggest with an owned-dumbbell ladder jumps to the next owned weight, not +inc', () => {
  const h = [mkSess('a', 1, 'e', [mkSet(20, 10), mkSet(20, 10)], {}, 'perHand').exercises[0]];
  const s = L.suggest(h, { ...T, inc: 2, ladder: [10, 15, 20, 25, 30] });
  assert.equal(s.type, 'increase'); assert.equal(s.to, 25); assert.equal(s.delta, 5); assert.match(s.msg, /25kg/);
  const top = L.suggest(h, { ...T, inc: 2, ladder: [10, 15, 20] });
  assert.equal(top.to, 22, 'heaviest owned already used -> falls back to +inc');
  const fail = (id, t) => mkSess(id, t, 'e', [mkSet(20, 6), mkSet(20, 5)], {}, 'perHand').exercises[0];
  const r = L.suggest([fail('a', 2), fail('b', 1)], { ...T, ladder: [10, 15, 20, 25] });
  assert.equal(r.type, 'reduce'); assert.equal(r.to, 15);
});

test('rank ladder: ascending, 4 themes x 5 levels, rankFor boundaries', () => {
  assert.equal(L.RANKS.length, 20);
  for (let i = 1; i < L.RANKS.length; i++) assert.ok(L.RANKS[i].kg > L.RANKS[i - 1].kg, `rank ${i} heavier than ${i - 1}`);
  const z = L.rankFor(0); assert.equal(z.cur, null); assert.equal(z.next.name, '코뿔소'); assert.equal(z.pct, 0);
  const a = L.rankFor(2300); assert.equal(a.cur.name, '코뿔소'); assert.equal(a.cur.level, 1); assert.equal(a.next.name, '코끼리');
  const m = L.rankFor(150000); assert.equal(m.cur.theme, '동물'); assert.equal(m.cur.level, 5); assert.equal(m.next.theme, '하늘');
  const top = L.rankFor(1e12); assert.equal(top.cur.name, '부르즈 할리파'); assert.equal(top.next, null); assert.equal(top.pct, 1);
});

test('rank icons: each animal has its own, other themes share the theme icon', () => {
  assert.deepEqual(L.RANKS.filter((r) => r.theme === '동물').map((r) => r.icon), ['🦏', '🐘', '🦖', '🐋', '🐳']);
  assert.equal(L.rankFor(9000).cur.icon, '🦖');
  for (const r of L.RANKS) if (r.theme !== '동물') assert.equal(r.icon, L.RANK_THEMES[r.ti].icon);
});

test('lifetimeVolume counts finished sessions only', () => {
  const done = mkSess('a', 1, 'e', [mkSet(100, 10)]);
  const act = { ...mkSess('b', 2, 'e', [mkSet(100, 10)]), status: 'active' };
  assert.equal(L.lifetimeVolume([done, act]), 1000);
});

test('weekStreak: distinct days per Monday week, current week never breaks it', () => {
  const day = (y, mo, d, h = 18) => new Date(y, mo - 1, d, h).getTime();
  const s = (t, id = String(t)) => mkSess(id, t, 'e', [mkSet(10, 10)]);
  // 2026-11-16 (Mon) week: 3 days; 2026-11-23 week: 3 days; 2026-11-30 week (current): 1 day
  const sess = [day(2026, 11, 16), day(2026, 11, 18), day(2026, 11, 20), day(2026, 11, 23), day(2026, 11, 25), day(2026, 11, 27), day(2026, 11, 30)].map((t) => s(t));
  const now = day(2026, 12, 2);
  assert.deepEqual(L.weekStreak(sess, 3, now), { weeks: 2, thisWeek: 1, goal: 3, met: false });
  // two sessions on the same day count once
  const same = [...sess, s(day(2026, 11, 30, 20), 'x')];
  assert.equal(L.weekStreak(same, 3, now).thisWeek, 1);
  // meeting this week's goal adds it
  const more = [...sess, s(day(2026, 12, 1)), s(day(2026, 12, 2))];
  assert.deepEqual(L.weekStreak(more, 3, now), { weeks: 3, thisWeek: 3, goal: 3, met: true });
  // a missed week breaks it
  assert.equal(L.weekStreak(sess.filter((x) => x.startedAt > day(2026, 11, 22)), 3, day(2026, 12, 9)).weeks, 0);
  assert.equal(L.weekStreak(sess, 4, now).weeks, 0, 'higher goal');
  assert.equal(L.weekStreak([], undefined, now).goal, 3);
});

test('weekStreak ignores future sessions; normGoal clamps (REV-C-002/006)', () => {
  const day = (y, mo, d, h = 18) => new Date(y, mo - 1, d, h).getTime();
  const s = (t) => mkSess(String(t), t, 'e', [mkSet(10, 10)]);
  const now = day(2026, 12, 2);
  assert.deepEqual(L.weekStreak([s(day(2026, 12, 4))], 1, now), { weeks: 0, thisWeek: 0, goal: 1, met: false });
  assert.equal(L.weekStreak([s(day(2026, 12, 10))], 1, now).weeks, 0, 'future week');
  assert.equal(L.normGoal(99), 7); assert.equal(L.normGoal('3'), 3); assert.equal(L.normGoal(undefined), 3); assert.equal(L.normGoal(0), 3); assert.equal(L.normGoal('x'), 3);
});

test('weekStart: every day of a week maps to the same Monday 00:00 (REV-C-001)', () => {
  for (let d = 30; d <= 36; d++) {
    const t = new Date(2026, 10, d, 0, 30).getTime(); // Nov 30 (Mon) .. Dec 6 (Sun)
    assert.equal(L.weekStart(t), new Date(2026, 10, 30).getTime());
  }
});

// ---- H1 warm-up rounding ----
const PL = [25, 20, 15, 10, 5, 2.5, 1.25];
test('floorTo: always rounds down to the step', () => {
  assert.equal(L.floorTo(11.9, 0.25), 11.75);
  assert.equal(L.floorTo(12, 0.25), 12);
  assert.equal(L.floorTo(12.2, 2.5), 10);
  assert.equal(L.floorTo(57, 5), 55);
});

test('maxLoadable: heaviest loadable weight not above target', () => {
  assert.equal(L.maxLoadable(56, 20, PL), 55);
  assert.equal(L.maxLoadable(68, 20, PL), 67.5);
  assert.equal(L.maxLoadable(40, 20, PL), 40);
  assert.equal(L.maxLoadable(15, 20, PL), null, 'lighter than the bar');
  assert.equal(L.maxLoadable(44, 20, [10, 6]), 44, 'greedy would give 40');
  assert.equal(L.maxLoadable(23, 20, [1.3]), 22.6, 'quarter-kg units would give 22.5');
  assert.equal(L.maxLoadable(22.6, 20, [1.304]), 20, 'plates rounded up: never exceeds target');
});

test('loadablePlates: drops junk, keeps tiny real plates, caps the list before sorting', () => {
  assert.deepEqual(L.loadablePlates([0, -5, NaN, 1e-9, 'x', 10, 10, 5], 1000), [1000, 500]);
  assert.deepEqual(L.loadablePlates([0.001], 1000), [1]);
  assert.deepEqual(L.loadablePlates([30, 5], 1000), [500], 'heavier than one side target');
  const huge = Array.from({ length: 100000 }, (_, i) => 1 + i * 0.01);
  assert.ok(L.loadablePlates(huge, 1e9).length <= 50);
  const w = L.maxLoadable(200, 20, huge);
  assert.ok(w <= 200 && w >= 20);
});

test('maxLoadable: over the work budget falls back to greedy, still never above target', () => {
  const plates = [...Array.from({ length: 23 }, (_, i) => 397 + i), 210];
  const w = L.maxLoadable(860, 20, plates);
  assert.ok(w <= 860 && w >= 20);
});

// ---------- H2: drop / failure sets ----------
test('H2 helpers: isMain / isCounted', () => {
  assert.deepEqual(['work', 'failure', 'drop', 'warmup'].map((t) => L.isMain({ type: t })), [true, true, false, false]);
  assert.deepEqual(['work', 'failure', 'drop', 'warmup'].map((t) => L.isCounted({ type: t })), [true, true, true, false]);
});

test('H2 sessionStats: drop and failure count in volume and sets, warm-up does not; prs only on main sets', () => {
  const s = mkSess('a', 1, 'e', [mkSet(10, 10, 2, 'warmup'), mkSet(20, 10), mkSet(20, 8, 0, 'failure'), { ...mkSet(15, 10, 2, 'drop'), pr: true }]);
  const st = L.sessionStats(s);
  assert.equal(st.sets, 3); assert.equal(st.volume, 200 + 160 + 150); assert.equal(st.prs, 0);
  s.exercises[0].sets[1].pr = true;
  assert.equal(L.sessionStats(s).prs, 1);
});

test('H2 rep eligibility kept per function: zero-rep done work/failure count in sessionStats, not in weeklyMuscleSets', () => {
  for (const type of ['work', 'failure', 'drop']) {
    const s = mkSess('a', Date.UTC(2026, 11, 2), 'e', [mkSet(20, 0, 0, type)]);
    assert.equal(L.sessionStats(s).sets, 1, type);
    assert.deepEqual(L.weeklyMuscleSets([s]), { [L.weekStart(s.startedAt)]: {} }, type);
  }
});

test('H2 weeklyMuscleSets: drop sets count per muscle', () => {
  const s = mkSess('a', Date.UTC(2026, 11, 2), 'e', [mkSet(20, 10), mkSet(15, 8, 2, 'drop'), mkSet(10, 10, 2, 'warmup')]);
  const w = L.weeklyMuscleSets([s])[L.weekStart(s.startedAt)];
  assert.equal(w['가슴'], 2); assert.equal(w['삼두'], 1);
});

test('H2 suggest: drop reps never count as "below"; failure at top of range still increases', () => {
  const h1 = [mkSess('a', 1, 'e', [mkSet(20, 10), mkSet(20, 10), mkSet(15, 4, 2, 'drop')]).exercises[0]];
  assert.equal(L.suggest(h1, T).type, 'increase');
  const h2 = [mkSess('a', 1, 'e', [mkSet(20, 10), mkSet(20, 10, 0, 'failure')]).exercises[0]];
  assert.equal(L.suggest(h2, T).type, 'increase');
  const h3 = [mkSess('a', 1, 'e', [mkSet(20, 10), mkSet(20, 7, 0, 'failure')]).exercises[0]];
  assert.equal(L.suggest(h3, T).why, 'below', 'failure reps still count');
});

test('H2 bestBefore / exerciseSeries: failure counts as main, drop does not; drop-only session has no point', () => {
  const a = mkSess('a', 1, 'e', [mkSet(20, 10), mkSet(25, 5, 0, 'failure'), mkSet(40, 1, 2, 'drop')]);
  const b = mkSess('b', 2, 'e', [mkSet(30, 10, 2, 'drop')]);
  assert.equal(L.bestBefore([a, b], 'e', 'machine').maxW, 25);
  const pts = L.exerciseSeries([a, b], 'e');
  assert.equal(pts.length, 1);
  assert.equal(pts[0].maxW, 25);
  assert.equal(pts[0].volume, 200 + 125 + 40);
  assert.equal(pts[0].totalReps, 16);
  assert.equal(L.sessionStats(b).volume, 300);
});

test('H2 CSV: volume for drop/failure, PR column only for main sets', () => {
  const s = mkSess('a', Date.UTC(2026, 0, 5), 'e', [{ ...mkSet(20, 10, 0, 'failure'), pr: true }, { ...mkSet(15, 10, 2, 'drop'), pr: true }]);
  const rows = L.toCSV([s]).split('\r\n').slice(1).map((r) => r.split(','));
  assert.deepEqual(rows.map((r) => [r[7], r[12], r[14]]), [['failure', '200', '1'], ['drop', '150', '']]);
});

test('H2 validateBackup: set types, rir and pr checks; legacy missing rir accepted', () => {
  const ex = { name: 'A', ko: '에이', primary: ['가슴'], mode: 'total', sets: 3, repMin: 8, repMax: 12, rest: 60, inc: 2 };
  const mk = (sets) => ({ app: L.APP_ID, schema: 1, data: { exercises: { a: ex }, routines: {}, sessions: [{ id: 's', startedAt: 1, status: 'done', exercises: [{ snap: { name: 'X', mode: 'total', primary: ['가슴'] }, sets }] }] } });
  const w = (o) => ({ type: 'work', weight: 20, reps: 5, ...o });
  assert.equal(L.validateBackup(mk([w(), w({ type: 'drop' }), w({ type: 'failure', rir: 0 }), w({ type: 'failure' }), w({ type: 'failure', rir: null }), w({ rir: 3, pr: true })])), null);
  assert.ok(L.validateBackup(mk([w({ type: 'superset' })])), 'unknown type');
  assert.ok(L.validateBackup(mk([w({ rir: '<img src=x onerror=alert(1)>' })])), 'string rir');
  assert.ok(L.validateBackup(mk([w({ rir: 11 })])), 'rir out of range');
  assert.ok(L.validateBackup(mk([w({ rir: -1 })])), 'negative rir');
  assert.ok(L.validateBackup(mk([w({ type: 'drop', pr: true })])), 'pr on drop');
  assert.ok(L.validateBackup(mk([w({ type: 'warmup', pr: true })])), 'pr on warm-up');
  assert.ok(L.validateBackup(mk([w({ type: 'failure', rir: 3 })])), 'failure rir must be 0');
});

test('H2 normalizeSets: rir defaults, failure rir 0, deterministic unique ids in the active session only', () => {
  const mkData = () => ({
    activeId: 's2',
    sessions: [
      { id: 's1', status: 'done', exercises: [{ sets: [{ type: 'work' }, { type: 'failure' }] }] },
      { id: 's2', status: 'active', exercises: [
        { id: 'x', sets: [{ id: 'a', type: 'work', rir: 2 }, { id: 'a', type: 'failure' }, { type: 'drop' }] },
        { id: 'x', sets: [{ id: 'x-s0', type: 'work', rir: 1 }, { type: 'work' }] },
        { sets: [] },
      ] },
    ],
  });
  const d1 = mkData(), d2 = mkData();
  assert.equal(L.normalizeSets(d1), true);
  L.normalizeSets(d2);
  assert.deepEqual(d1, d2, 'deterministic');
  assert.equal(L.normalizeSets(d1), false, 'idempotent');
  const done = d1.sessions[0].exercises[0];
  assert.deepEqual(done.sets.map((s) => s.rir), [null, 0]);
  assert.equal(done.id, undefined, 'finished sessions keep their ids');
  const act = d1.sessions[1].exercises;
  const exIds = act.map((e) => e.id);
  assert.equal(new Set(exIds).size, 3); assert.equal(exIds[0], 'x');
  for (const e of act) assert.equal(new Set(e.sets.map((s) => s.id)).size, e.sets.length);
  assert.ok(act.every((e) => e.sets.every((s) => typeof s.id === 'string' && s.id)));
  assert.equal(act[0].sets[0].id, 'a');
  assert.deepEqual(act[0].sets.map((s) => s.rir), [2, 0, null]);
  assert.equal(act[1].sets[0].id, 'x-s0');
});

test('H2 exerciseSeries: all entries of the exercise in a session count (drop-only first entry, main sets later)', () => {
  const s = mkSess('a', 1, 'e', [mkSet(30, 10, 2, 'drop')]);
  s.exercises.push({ exerciseId: 'e', snap: s.exercises[0].snap, sets: [mkSet(40, 8, 0, 'failure'), mkSet(40, 8)] });
  const pts = L.exerciseSeries([s], 'e');
  assert.equal(pts.length, 1);
  assert.deepEqual([pts[0].maxW, pts[0].volume, pts[0].totalReps], [40, 300 + 320 + 320, 26]);
});

test('H2 validateBackup: RIR checked on exercises, routine items and snapshots too', () => {
  const ex = { name: 'A', ko: '에이', primary: ['가슴'], mode: 'total', sets: 3, repMin: 8, repMax: 12, rest: 60, inc: 2 };
  const item = { exerciseId: 'a', sets: 3, repMin: 8, repMax: 12, rest: 60 };
  const mk = (o = {}) => ({ app: L.APP_ID, schema: 1, data: { exercises: { a: { ...ex, ...o.ex } }, routines: { r: { name: 'R', items: [{ ...item, ...o.item }] } }, sessions: [{ id: 's', startedAt: 1, status: 'done', exercises: [{ snap: { name: 'X', mode: 'total', primary: ['가슴'], ...o.snap }, sets: [] }] }] } });
  assert.equal(L.validateBackup(mk({ ex: { rir: 2 }, item: { rir: 1 }, snap: { rir: 3 } })), null);
  assert.ok(L.validateBackup(mk({ ex: { rir: '<b>x</b>' } })), 'exercise rir');
  assert.ok(L.validateBackup(mk({ item: { rir: '<img>' } })), 'routine item rir');
  assert.ok(L.validateBackup(mk({ snap: { rir: 99 } })), 'snapshot rir');
});

test('H2 bestBefore: a heavier set in a second entry of the same exercise is the record to beat', () => {
  const s = mkSess('a', 1, 'e', [mkSet(40, 8)]);
  s.exercises.push({ exerciseId: 'e', snap: s.exercises[0].snap, sets: [mkSet(60, 8, 0, 'failure')] });
  const b = L.bestBefore([s], 'e', 'machine');
  assert.equal(b.maxW, 60); assert.equal(b.any, true);
});

test('H2 validateBackup: snapshot numbers used in the workout screen must be numbers', () => {
  const mk = (snap) => ({ app: L.APP_ID, schema: 1, data: { exercises: {}, routines: {}, sessions: [{ id: 's', startedAt: 1, status: 'active', exercises: [{ snap: { name: 'X', mode: 'total', primary: [], ...snap }, sets: [] }] }] } });
  assert.equal(L.validateBackup(mk({ rest: 90, repMin: 8, repMax: 12, inc: 2.5 })), null);
  assert.equal(L.validateBackup(mk({})), null, 'missing fields still accepted (old snapshots)');
  assert.ok(L.validateBackup(mk({ rest: '<img src=x onerror=alert(1)>' })));
  assert.ok(L.validateBackup(mk({ inc: 'x' })));
});

// ---- H3 bodyweight log ----
test('H3 isDayKey / dayKeyAdd / dayOrdinal: real Gregorian dates, UTC arithmetic', () => {
  assert.ok(L.isDayKey('2026-12-07')); assert.ok(L.isDayKey('2024-02-29')); assert.ok(L.isDayKey('2011-12-30'));
  for (const k of ['2026-02-30', '2026-99-99', '2025-02-29', '2026-1-01', '72', '', null, 20261207]) assert.equal(L.isDayKey(k), false, String(k));
  assert.equal(L.dayKeyAdd('2026-03-01', -1), '2026-02-28'); assert.equal(L.dayKeyAdd('2026-12-31', 1), '2027-01-01');
  assert.equal(L.dayKeyAdd('2012-01-05', -6), '2011-12-30');
  assert.equal(L.dayOrdinal('2026-12-08') - L.dayOrdinal('2026-12-01'), 7);
});

test('H3 earliestDayKey: UTC−12 date; out-of-range starts give null (Codex H3-01, H3-09)', () => {
  assert.equal(L.earliestDayKey(Date.UTC(2026, 11, 6, 18)), '2026-12-06');
  assert.equal(L.earliestDayKey(Date.UTC(2026, 11, 6, 11)), '2026-12-05');
  for (const t of [8640000000000001, -8640000000000000, NaN, Infinity, '1']) assert.equal(L.earliestDayKey(t), null, String(t));
});

test('H3 normalizeBodyLog / latestBodyweight / bodyweightAt', () => {
  const log = L.normalizeBodyLog([{ date: '2026-12-05', kg: 71 }, { date: '2026-12-01', kg: 70 }, { date: '2026-12-05', kg: 72 }, { date: '2026-02-30', kg: 70 }, { date: '2026-12-06', kg: '73' }, null]);
  assert.deepEqual(log, [{ date: '2026-12-01', kg: 70 }, { date: '2026-12-05', kg: 72 }]);
  assert.equal(L.latestBodyweight(log), 72); assert.equal(L.latestBodyweight([]), 0);
  const at = (y, m, d, h = 12) => new Date(y, m - 1, d, h).getTime();
  assert.equal(L.bodyweightAt(log, at(2026, 11, 30)), 0, 'before the first record: added weight only');
  assert.equal(L.bodyweightAt(log, at(2026, 12, 1, 0)), 70, 'same day');
  assert.equal(L.bodyweightAt(log, at(2026, 12, 4)), 70); assert.equal(L.bodyweightAt(log, at(2026, 12, 9)), 72);
});

test('H3 volume with a log: each session uses its own day\'s bodyweight', () => {
  const log = [{ date: '2026-12-01', kg: 70 }, { date: '2026-12-05', kg: 80 }];
  const sess = (d, reps) => ({ id: 's' + d, status: 'done', startedAt: new Date(2026, 11, d, 10).getTime(), endedAt: new Date(2026, 11, d, 11).getTime(), routineName: 'R',
    exercises: [{ exerciseId: 'pull-up', skipped: false, snap: { name: 'Pull-up', ko: '풀업', mode: 'bodyweight' }, sets: [{ type: 'work', weight: 0, reps, done: true }] }] });
  const a = sess(3, 10), b = sess(6, 10);
  assert.equal(L.sessionStats(a, log).volume, 700); assert.equal(L.sessionStats(b, log).volume, 800);
  assert.equal(L.sessionStats(a, 75).volume, 750, 'a number still works');
  assert.equal(L.lifetimeVolume([a, b], log), 1500);
  assert.deepEqual(L.exerciseSeries([a, b], 'pull-up', log).map((p) => p.volume), [700, 800]);
  const rows = L.toCSV([a, b], log).replace('﻿', '').split('\r\n');
  // looked up by name: H5 appends duration_sec and resistance after it (Codex H5-R2-14)
  const head = rows[0].split(','), bwCol = head.indexOf('bodyweight_kg');
  assert.ok(bwCol >= 0);
  assert.deepEqual(head.slice(-2), ['duration_sec', 'resistance'], 'H5 columns appended at the end');
  assert.equal(rows[1].split(',')[bwCol], '70'); assert.equal(rows[2].split(',')[bwCol], '80');
  assert.deepEqual(rows[1].split(',').slice(-2), ['', ''], 'kg rows: new columns empty');
  assert.equal(L.toCSV([sess(3, 10)], []).split('\r\n')[1].split(',')[bwCol], '', 'no bodyweight: empty cell');
});

test('H3 bodyweightTrend: mean of records dated d−6 … d', () => {
  const t = L.bodyweightTrend([{ date: '2026-12-01', kg: 70 }, { date: '2026-12-04', kg: 72 }, { date: '2026-12-08', kg: 74 }]);
  assert.deepEqual(t.map((p) => p.avg), [70, 71, 73]);
  const apia = L.bodyweightTrend([{ date: '2011-12-30', kg: 60 }, { date: '2012-01-05', kg: 62 }]);
  assert.equal(apia[1].avg, 61, 'a record 6 days earlier counts, whatever the device time zone');
});

test('H3 parseBodyweight: the whole input must be a number (Codex H3-11)', () => {
  assert.deepEqual(L.parseBodyweight('72.5'), { kind: 'set', kg: 72.5 });
  assert.deepEqual(L.parseBodyweight(' 72,5 '), { kind: 'set', kg: 72.5 });
  assert.deepEqual(L.parseBodyweight(''), { kind: 'clear' }); assert.deepEqual(L.parseBodyweight('0'), { kind: 'clear' });
  for (const x of ['72kg', '0abc', '7 2', '-1', '400', '1e2', '.5', 'abc', '0.' + '0'.repeat(400) + '1']) assert.deepEqual(L.parseBodyweight(x), { kind: 'bad' }, x.slice(0, 12));
  assert.deepEqual(L.parseBodyweight('0.00'), { kind: 'clear' });
});

test('H3 validateBackup: bodyLog optional; entries need a real date and 0 < kg < 400', () => {
  const b = (bodyLog) => JSON.parse(JSON.stringify({ app: L.APP_ID, schema: 1, data: { exercises: {}, routines: {}, sessions: [], bodyLog } })); // as read from a file
  assert.equal(L.validateBackup(b(undefined)), null); assert.equal(L.validateBackup(b([])), null);
  assert.equal(L.validateBackup(b([{ date: '2026-12-07', kg: 72.4 }])), null);
  for (const bad of [null, {}, [{ date: '2026-02-30', kg: 70 }], [{ date: '2026-12-07', kg: '72' }], [{ date: '2026-12-07', kg: 400 }], [null]]) assert.ok(L.validateBackup(b(bad)), JSON.stringify(bad));
});

test('H3 code inspection: undatable session gets no bodyweight; long logs; settings types in backups', () => {
  const log = [{ date: '2026-12-01', kg: 70 }];
  assert.equal(L.bodyweightAt(log, 8640000000000001), 0); assert.equal(L.bodyweightAt(log, NaN), 0); // Codex H3-R06
  const long = Array.from({ length: 20000 }, (_, i) => ({ date: L.dayKeyAdd('1970-01-01', i), kg: 60 + (i % 7) }));
  const t0 = Date.now(), tr = L.bodyweightTrend(long);
  assert.ok(Date.now() - t0 < 1000, 'sliding window'); assert.equal(tr.at(-1).avg, 63); // Codex H3-R09
  const b = (settings) => ({ app: L.APP_ID, schema: 1, data: { exercises: {}, routines: {}, sessions: [], settings } }); // Codex H3-R01
  assert.equal(L.validateBackup(b({ alarmVol: 6, barWeight: 20, warmupRest: 45, plates: [20, 10], dumbbells: [2, 4], bodyweight: '72', weekGoal: '3' })), null);
  for (const bad of [{ alarmVol: '<img src=x onerror=alert(1)>' }, { barWeight: 'x' }, { warmupRest: null, plates: ['<b>'] }, { dumbbells: 5 }, []]) assert.ok(L.validateBackup(b(bad)), JSON.stringify(bad));
});

// ---- leftover bugs (2026-12-09)
test('plateCalc finds exact loads greedy misses (unusual plate sets)', () => {
  let r = L.plateCalc(44, 20, [10, 6]); // 12 per side = 6 + 6, greedy took 10 and got stuck
  assert.ok(r.ok); assert.equal(r.achieved, 44); assert.deepEqual(r.perSide, [{ plate: 6, count: 2 }]);
  r = L.plateCalc(60, 20, [15, 10]); // 20 per side = 10 + 10
  assert.ok(r.ok); assert.deepEqual(r.perSide, [{ plate: 10, count: 2 }]);
  r = L.plateCalc(70, 20, [20, 15, 10]); // 25 per side: greedy 20 fails; fewest plates, bigger on ties = 15 + 10
  assert.ok(r.ok); assert.deepEqual(r.perSide, [{ plate: 15, count: 1 }, { plate: 10, count: 1 }]);
  r = L.plateCalc(47, 20, [10, 6]); // 13.5 per side impossible: closest below is 12 per side
  assert.equal(r.ok, false); assert.equal(r.achieved, 44); assert.equal(r.remainder, 1.5);
  r = L.plateCalc(20.5, 20, [10]); // only the bar fits
  assert.equal(r.ok, false); assert.equal(r.achieved, 20); assert.deepEqual(r.perSide, []);
});

test('CSV: sets of a skipped exercise have no volume, like the session volume (H3-IR-08)', () => {
  const s = mkSess('a', new Date(2026, 0, 5, 7, 30).getTime(), 'e', [mkSet(20, 10)], { skipped: true });
  s.exercises.push({ exerciseId: 'f', snap: { name: 'Y', ko: '와이', mode: 'machine', primary: [] }, sets: [mkSet(30, 10)] });
  assert.equal(L.sessionStats(s).volume, 300);
  const rows = L.toCSV([s]).split('\r\n').slice(1).map((r) => r.split(','));
  const vi = L.toCSV([]).replace('﻿', '').split(',').indexOf('volume_kg');
  assert.deepEqual(rows.map((r) => r[vi]), ['', '300']);
});

test('validateBackup: exercise alts must be a list of ids (H3-IR-02)', () => {
  const ex = { name: 'A', ko: '에이', primary: ['가슴'], mode: 'total', sets: 3, repMin: 8, repMax: 12, rest: 60, inc: 2 };
  const mk = (e) => ({ app: L.APP_ID, schema: 1, data: { exercises: { a: e }, routines: {}, sessions: [] } });
  assert.equal(L.validateBackup(mk(ex)), null);
  assert.equal(L.validateBackup(mk({ ...ex, alts: ['b'] })), null);
  for (const alts of ['b', 5, null, { b: 1 }, [1], [null]]) assert.ok(L.validateBackup(mk({ ...ex, alts })), JSON.stringify(alts));
});

test('plateCalc: inspection round 1 (Codex LB-02, LB-06, LB-07)', () => {
  let t = Date.now(), r = L.plateCalc(1e9, 20, []); // no usable plate + a huge pasted target: bare bar, at once
  assert.ok(Date.now() - t < 50); assert.equal(r.achieved, 20); assert.deepEqual(r.perSide, []);
  t = Date.now(); r = L.plateCalc(1e9, 20, [25, 20, 15, 10, 5, 2.5, 1.25]); assert.ok(Date.now() - t < 200);
  r = L.plateCalc(22.25, 20, [1.125]); // plates that aren't whole 10 g stay exact
  assert.ok(r.ok); assert.deepEqual(r.perSide, [{ plate: 1.125, count: 1 }]);
  r = L.plateCalc(22.26, 20, [1.125]); assert.equal(r.ok, false); assert.equal(r.achieved, 22.25); assert.deepEqual(r.perSide, [{ plate: 1.125, count: 1 }]);
  r = L.plateCalc(22, 20, Array.from({ length: 51 }, (_, i) => 51 - i)); assert.ok(r.ok); // every plate counts, not the first 50
  r = L.plateCalc(860, 20, Array.from({ length: 24 }, (_, i) => 41 - i)); assert.ok(r.ok); assert.equal(r.achieved, 860);
});

// ---------- H4 muscle recovery ----------
const HR = 3600e3, NOW = Date.UTC(2026, 11, 10, 12); // fixed instant
const rs = (n, t, extra = {}) => Array.from({ length: n }, () => ({ type: 'work', weight: 20, reps: 8, done: true, doneAt: t, ...extra }));
const rSess = (t, exs, extra = {}) => ({ status: 'done', startedAt: t - HR, endedAt: t, exercises: exs, ...extra });
const rEx = (sets, primary = ['가슴'], secondary = [], extra = {}) => ({ exerciseId: 'x', snap: { primary, secondary }, sets, ...extra });
const MUS12 = ['가슴', '등', '어깨', '후면삼각근', '이두', '삼두', '전완', '대퇴사두', '햄스트링', '둔근', '종아리', '복근'];

test('H4 recovery: no events -> all 12 muscles 100%, nothing pending', () => {
  const r = L.muscleRecovery([], NOW);
  assert.deepEqual(Object.keys(r), MUS12);
  for (const m of MUS12) assert.deepEqual(r[m], { pct: 100, fullInMs: 0, last: null });
});
test('H4 recovery: 4 chest sets -> 0% right after, linear back to 100% at T', () => {
  const T = 72 * L.recoveryK(4) * HR, at = (dt) => L.muscleRecovery([rSess(NOW - dt, [rEx(rs(4, NOW - dt))])], NOW)['가슴'];
  assert.equal(at(0).pct, 0);
  assert.equal(at(T / 2).pct, 50);
  assert.equal(at(T - HR).pct, Math.min(99, Math.round((1 - HR / T) * 100)));
  assert.equal(at(T).pct, 100); assert.equal(at(T).fullInMs, 0);
});
test('H4 recovery: k(s) boundaries and examples', () => {
  assert.equal(L.recoveryK(0.5), 0.75); assert.equal(L.recoveryK(3), 0.75); assert.equal(L.recoveryK(10), 1.5); assert.equal(L.recoveryK(12), 1.5);
  assert.ok(Math.abs(L.recoveryK(8) - 1.2857) < 1e-4);
  assert.ok(Math.abs(L.recoveryMs('가슴', 8) / HR - 92.57) < 0.01);
  assert.equal(L.recoveryMs('어깨', 0.5) / HR, 36);
});
test('H4 recovery: one secondary set -> a = 0.125; rounding boundary 99% at 35 h, 100% at 36 h', () => {
  const at = (dt) => L.muscleRecovery([rSess(NOW - dt, [rEx(rs(1, NOW - dt), ['가슴'], ['어깨'])])], NOW)['어깨'];
  assert.equal(at(0).pct, 88); // round(87.5)
  assert.equal(at(35 * HR).pct, 99); assert.ok(at(35 * HR).fullInMs > 0);
  assert.equal(at(36 * HR).pct, 100); assert.equal(at(36 * HR).fullInMs, 0);
  assert.deepEqual(at(0).last, { t: NOW, sets: 0.5 });
});
test('H4 recovery: overlapping sessions add up, capped at full fatigue', () => {
  const r = L.muscleRecovery([rSess(NOW - 10 * HR, [rEx(rs(2, NOW - 10 * HR))]), rSess(NOW - 2 * HR, [rEx(rs(2, NOW - 2 * HR))])], NOW)['가슴'];
  const T = 72 * 0.75 * HR, f = 0.5 * (1 - 10 * HR / T) + 0.5 * (1 - 2 * HR / T);
  assert.equal(r.pct, Math.round((1 - f) * 100));
  const cap = L.muscleRecovery([rSess(NOW - HR, [rEx(rs(4, NOW - HR))]), rSess(NOW, [rEx(rs(4, NOW))])], NOW)['가슴'];
  assert.equal(cap.pct, 0);
});
test('H4 recovery: warm-ups, skipped exercises, unfinished sessions and undone sets are left out; drop and failure count', () => {
  const t = NOW;
  const sess = rSess(t, [
    rEx([...rs(3, t, { type: 'warmup' }), ...rs(1, t, { type: 'drop' }), ...rs(1, t, { type: 'failure' }), ...rs(2, t, { done: false })]),
    rEx(rs(5, t), ['가슴'], [], { skipped: true }),
  ]);
  assert.equal(L.muscleRecovery([sess], NOW)['가슴'].last.sets, 2);
  assert.equal(L.muscleRecovery([{ ...sess, status: 'active' }], NOW)['가슴'].pct, 100);
});
test('H4 recovery: one credit per muscle per exercise, primary wins; duplicate and junk labels ignored', () => {
  const r = L.muscleRecovery([rSess(NOW, [rEx(rs(2, NOW), ['가슴', '가슴', 7, null, '꼬리'], ['가슴', '삼두', '삼두'])])], NOW);
  assert.equal(r['가슴'].last.sets, 2); assert.equal(r['삼두'].last.sets, 1);
  const odd = [rSess(NOW, [{ exerciseId: 'x', snap: { primary: null }, sets: rs(2, NOW) }, { exerciseId: 'y', snap: { primary: [{}], secondary: 'x' }, sets: rs(2, NOW) }, { exerciseId: 'z', sets: rs(1, NOW) }])];
  const ro = L.muscleRecovery(odd, NOW);
  for (const m of MUS12) assert.equal(ro[m].pct, 100);
  // several exercises in one session add up
  assert.equal(L.muscleRecovery([rSess(NOW, [rEx(rs(2, NOW)), rEx(rs(3, NOW), ['어깨'], ['가슴'])])], NOW)['가슴'].last.sets, 3.5);
});
test('H4 recovery: event time is the latest doneAt; fallbacks; unusable times', () => {
  // finished three days late: the sets were done on day 0 -> fully recovered by now
  const d0 = NOW - 4 * 24 * HR;
  const late = { status: 'done', startedAt: d0 - HR, endedAt: NOW - HR, exercises: [rEx(rs(4, d0))] };
  const r = L.muscleRecovery([late], NOW)['가슴'];
  assert.equal(r.pct, 100); assert.equal(r.last.t, d0);
  // no doneAt at all: endedAt, then startedAt
  const legacy = (st, en) => ({ status: 'done', startedAt: st, endedAt: en, exercises: [rEx(rs(4, undefined).map(({ doneAt, ...x }) => x))] });
  assert.equal(L.muscleRecovery([legacy(NOW - 2 * HR, NOW - HR)], NOW)['가슴'].last.t, NOW - HR);
  assert.equal(L.muscleRecovery([legacy(NOW - 2 * HR, null)], NOW)['가슴'].last.t, NOW - 2 * HR);
  assert.equal(L.muscleRecovery([legacy(NOW - 2 * HR, 'oops')], NOW)['가슴'].last.t, NOW - 2 * HR);
  assert.equal(L.muscleRecovery([legacy(NOW - 2 * HR, 9e15)], NOW)['가슴'].last.t, NOW - 2 * HR); // beyond the Date range
  assert.deepEqual(L.muscleRecovery([legacy('x', {})], NOW)['가슴'], { pct: 100, fullInMs: 0, last: null });
});
test('H4 recovery: future events keep their fatigue a and expire at t + T', () => {
  const t = NOW + 24 * HR;
  const r = L.muscleRecovery([rSess(t, [rEx(rs(1, t), ['가슴'], ['어깨'])])], NOW)['어깨'];
  assert.equal(r.pct, 88); assert.equal(r.fullInMs, 24 * HR + 36 * HR);
  const big = L.muscleRecovery([rSess(t, [rEx(rs(10, t))])], NOW)['가슴'];
  assert.equal(big.fullInMs, 24 * HR + 108 * HR);
  assert.equal(L.muscleRecovery([rSess(t, [rEx(rs(10, t))])], NOW + big.fullInMs)['가슴'].pct, 100);
  // fullInMs really reaches full recovery for an ordinary past event too
  const p = L.muscleRecovery([rSess(NOW - 5 * HR, [rEx(rs(8, NOW - 5 * HR))])], NOW)['가슴'];
  assert.equal(L.muscleRecovery([rSess(NOW - 5 * HR, [rEx(rs(8, NOW - 5 * HR))])], NOW + p.fullInMs)['가슴'].fullInMs, 0);
});
test('H4 recovery: events older than 5 days are ignored', () => {
  const t = NOW - 5 * 24 * HR - 1;
  assert.deepEqual(L.muscleRecovery([rSess(t, [rEx(rs(10, t))])], NOW)['가슴'], { pct: 100, fullInMs: 0, last: null });
  const t2 = NOW - 4 * 24 * HR;
  assert.equal(L.muscleRecovery([rSess(t2, [rEx(rs(10, t2))])], NOW)['가슴'].last.sets, 10);
});
test('H4 recovery: a workout resumed days later splits into separate loads', () => {
  const d = 24 * HR, s0 = NOW - 6 * d;
  const resumed = { status: 'done', startedAt: s0, endedAt: NOW, exercises: [rEx([...rs(9, s0), ...rs(1, NOW)])] };
  const r = L.muscleRecovery([resumed], NOW)['가슴'];
  assert.equal(r.pct, 75); assert.equal(r.fullInMs, 54 * HR); assert.deepEqual(r.last, { t: NOW, sets: 1 });
  // one chest set on days 0, 4 and 8 of one session: three loads; 12 h after the last -> 81%
  const t0 = NOW - 12 * HR - 8 * d;
  const spread = { status: 'done', startedAt: t0, endedAt: NOW, exercises: [rEx([...rs(1, t0), ...rs(1, t0 + 4 * d), ...rs(1, t0 + 8 * d)])] };
  const sp = L.muscleRecovery([spread], NOW)['가슴'];
  assert.equal(sp.pct, 81); assert.equal(sp.last.sets, 1);
  assert.equal(L.recoveryWarning(L.muscleRecovery([spread], NOW), ['가슴']), null);
  // boundary: a gap of exactly T splits; just under T does not
  const T1 = L.recoveryMs('가슴', 1), mk = (gap) => L.recoveryEvents([{ status: 'done', startedAt: NOW - gap, endedAt: NOW, exercises: [rEx([...rs(1, NOW - gap), ...rs(1, NOW)])] }])['가슴'].length;
  assert.equal(mk(T1), 2); assert.equal(mk(T1 - 1), 1);
});
test('H4 recovery: mixed dated and undated sets anchor the undated ones to the session start', () => {
  const d = 24 * HR, mon = NOW - 6 * d;
  const sess = { status: 'done', startedAt: mon - HR, endedAt: NOW, exercises: [rEx([{ type: 'work', weight: 0, reps: 8, done: true }, ...rs(1, mon)], ['등'])] };
  assert.deepEqual(L.muscleRecovery([sess], NOW)['등'], { pct: 100, fullInMs: 0, last: null });
});
test('H4 recovery: band and start-sheet warning order', () => {
  assert.equal(L.recoveryBand(49), 'bad'); assert.equal(L.recoveryBand(50), 'amber'); assert.equal(L.recoveryBand(79), 'amber'); assert.equal(L.recoveryBand(80), 'ok');
  const rec = Object.fromEntries(MUS12.map((m) => [m, { pct: 100 }]));
  Object.assign(rec, { 가슴: { pct: 45 }, 삼두: { pct: 70 }, 어깨: { pct: 10 }, 등: { pct: 60 }, 이두: { pct: 85 } });
  const w = L.recoveryWarning(rec, ['가슴', '삼두', '어깨', '등', '이두', '가슴', '꼬리', null]);
  assert.deepEqual(w.shown.map((x) => x.m), ['어깨', '가슴', '등']); assert.equal(w.more, 1);
  assert.equal(L.recoveryWarning(rec, ['이두', '복근']), null);
});
test('H4 recovery: local calendar-day difference', () => {
  const noon = new Date(2026, 11, 10, 12).getTime(), early = new Date(2026, 11, 10, 0, 30).getTime();
  assert.equal(L.localDayDiff(early, noon), 0);
  assert.equal(L.localDayDiff(new Date(2026, 11, 9, 23, 59).getTime(), early), 1);
  assert.equal(L.localDayDiff(new Date(2026, 11, 8, 12).getTime(), noon), 2);
  assert.equal(L.localDayDiff(noon + 30 * HR, noon), -1);
});

test('H4-R2-01 sessionStats: a bad endedAt from a backup gives duration 0, never NaN or a throw', () => {
  const t = Date.UTC(2026, 11, 1, 10);
  const bad = ['abc', {}, { valueOf: 0, toString: 0 }, [], true, NaN, Infinity, 1e20, '1700000000000'];
  for (const endedAt of bad) {
    const s = { ...mkSess('a', t, 'e', [mkSet(20, 10)]), endedAt };
    const st = L.sessionStats(s);
    assert.equal(st.durationSec, 0, String(typeof endedAt));
    assert.equal(st.volume, 200);
  }
  // a good end time still counts; null / undefined = still running, measured to now
  assert.equal(L.sessionStats(mkSess('a', t, 'e', [mkSet(20, 10)])).durationSec, 3600);
  for (const endedAt of [null, undefined]) {
    const st = L.sessionStats({ ...mkSess('a', Date.now() - 60e3, 'e', [mkSet(20, 10)]), endedAt });
    assert.ok(st.durationSec >= 59 && st.durationSec <= 61, String(st.durationSec));
  }
});

test('H4-R2-02 weeklyMuscleSets: muscle values that are not text are skipped, never thrown on', () => {
  const t = Date.UTC(2026, 11, 1, 10);
  const s = mkSess('a', t, 'e', [mkSet(20, 10)]);
  s.exercises[0].snap.primary = ['가슴', { toString: 0 }, {}, null, 3];
  s.exercises[0].snap.secondary = [{ valueOf: 0, toString: 0 }, '삼두'];
  assert.deepEqual(L.weeklyMuscleSets([s])[L.weekStart(t)], { 가슴: 1, 삼두: 0.5 });
  s.exercises[0].snap.primary = '가슴'; s.exercises[0].snap.secondary = { a: 1 }; // not a list at all
  assert.deepEqual(L.weeklyMuscleSets([s])[L.weekStart(t)], {});
});

test('Codex V30-03/05: an undatable start counts 0 min; labels like constructor / __proto__ are plain counts', () => {
  const t = Date.UTC(2026, 11, 1, 10);
  for (const startedAt of [-1e16, 1e17]) assert.equal(L.sessionStats({ ...mkSess('a', t, 'e', [mkSet(20, 10)]), startedAt, endedAt: null }).durationSec, 0);
  assert.equal(L.sessionStats({ ...mkSess('a', t, 'e', [mkSet(20, 10)]), endedAt: 0, startedAt: 0 }).durationSec, 0);
  const s = mkSess('a', t, 'e', [mkSet(20, 10)]);
  s.exercises[0].snap.primary = ['constructor', '__proto__']; s.exercises[0].snap.secondary = ['toString'];
  const w = L.weeklyMuscleSets([s])[L.weekStart(t)];
  assert.equal(Object.getPrototypeOf(w), Object.prototype);
  assert.deepEqual(Object.entries(w), [['constructor', 1], ['__proto__', 1], ['toString', 0.5]]);
});

test('Codex V30-R2-04/06: an uncoercible start with a bodyweight log counts 0 min and no bodyweight; tx keeps prototype names', async () => {
  const t = Date.UTC(2026, 11, 1, 10);
  const s = { ...mkSess('a', t, 'e', [mkSet(20, 10)], {}, 'bodyweight'), startedAt: { valueOf: 0, toString: 0 }, endedAt: null };
  const st = L.sessionStats(s, [{ date: '2026-11-01', kg: 70 }]);
  assert.deepEqual([st.durationSec, st.volume], [0, 200]);
  const { tx } = await import('../js/i18n.js');
  for (const k of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) assert.equal(tx(k), k);
});

// ---------- H5: home workouts (time / spring modes, next step, repairs) ----------
const h5set = (weight, reps, o = {}) => ({ type: 'work', weight, reps, rir: 2, done: true, ...o });
const h5ex = (exerciseId, mode, sets, o = {}) => ({ exerciseId, snap: { name: exerciseId, ko: exerciseId, mode, primary: ['복근'], secondary: [], repMin: 30, repMax: 60, rir: 2, inc: 5 }, skipped: false, sets, ...o });
const h5sess = (id, t, exercises) => ({ id, status: 'done', startedAt: t, endedAt: t + 3600e3, routineName: 'Home', exercises });

test('H5 isMode: own MODES keys only', () => {
  for (const m of ['time', 'spring', 'perHand', 'bodyweight']) assert.ok(L.isMode(m), m);
  for (const m of [['time'], 'constructor', 'toString', 'band', null, 3]) assert.equal(L.isMode(m), false, String(m));
});

test('H5 volume: time and spring are 0 but still count as sets', () => {
  assert.equal(L.setVolume(h5set(0, 45), 'time', 70), 0);
  assert.equal(L.setVolume(h5set(3, 10), 'spring', 70), 0);
  const s = h5sess('a', 1e12, [h5ex('plank', 'time', [h5set(0, 45), h5set(0, 50)]), h5ex('reformer-row', 'spring', [h5set(3, 10)])]);
  const st = L.sessionStats(s, 70);
  assert.equal(st.volume, 0); assert.equal(st.sets, 3);
});

test('H5 suggest time: no kg, message by rule, no reduce, cap at 600', () => {
  const t = { repMin: 30, repMax: 60, rir: 2, inc: 5, mode: 'time' };
  const h = (secs, o) => [h5ex('plank', 'time', secs.map((x) => h5set(0, x)), o)];
  const up = L.suggest(h([60, 60, 60]), t, 'strict');
  assert.equal(up.type, 'increase'); assert.equal(up.to, null); assert.doesNotMatch(up.msg, /kg/); assert.match(up.msg, /모든 세트 60초/);
  const avg = L.suggest(h([60, 59, 59]), t, 'average');
  assert.equal(avg.type, 'increase'); assert.match(avg.msg, /첫 세트 60초 · 평균 양호/);
  const low = [h5ex('plank', 'time', [h5set(0, 20)]), h5ex('plank', 'time', [h5set(0, 20)])];
  assert.equal(L.suggest(low, t, 'strict').type, 'hold', 'two misses: hold, never reduce');
  assert.equal(L.suggest(h([600, 600]), t, 'strict').why, 'tMax', 'every set at 600: nothing longer to record');
  assert.equal(L.suggest(h([600]), { ...t, repMax: 600 }, 'strict').type, 'hold');
});

test('H5 suggest spring: steps of 1 within 1..20, manual by default', () => {
  const t = { repMin: 10, repMax: 12, rir: 2, inc: 2.5, mode: 'spring' };
  const h = (ws, reps) => [h5ex('reformer-row', 'spring', ws.map((w) => h5set(w, reps)))];
  const up = L.suggest(h([3, 3], 12), t, 'strict');
  assert.equal(up.type, 'increase'); assert.equal(up.to, 4); assert.match(up.msg, /스프링 4개/); assert.doesNotMatch(up.msg, /kg/);
  assert.equal(L.suggest(h([20, 20], 12), t, 'strict').type, 'hold', 'already 20');
  const miss = (w) => [...h([w], 8), ...h([w], 8)];
  assert.equal(L.suggest(miss(1), t, 'strict').type, 'hold', 'at 1: hold, never 0');
  const r = L.suggest(miss(2), t, 'strict'); assert.equal(r.type, 'reduce'); assert.equal(r.to, 1);
  assert.equal(L.ruleOf({ mode: 'spring' }), 'manual');
  assert.equal(L.ruleOf({ mode: 'spring', rule: 'average' }), 'average');
  assert.equal(L.ruleOf({ mode: 'spring', rule: ['strict'] }), 'manual', 'a non-string rule is not a rule');
  assert.equal(L.ruleOf({ mode: 'perHand' }), 'strict');
  for (const e of DEFAULT_EXERCISES.filter((x) => x.mode === 'spring')) assert.equal(L.ruleOf(e), 'manual', e.id);
});

test('H5 exerciseSeries: modes are kept apart when asked, spring has no e1RM', () => {
  const a = h5sess('a', 1e12, [h5ex('x', 'bodyweight', [h5set(0, 10)])]);
  const b = h5sess('b', 1e12 + 86400e3, [h5ex('x', 'time', [h5set(0, 45), h5set(0, 50)])]);
  assert.equal(L.exerciseSeries([a, b], 'x', 0).length, 2, 'no mode: as before');
  const t = L.exerciseSeries([a, b], 'x', 0, 'time');
  assert.equal(t.length, 1); assert.equal(t[0].reps, 50); assert.equal(t[0].volume, 0);
  const sp = L.exerciseSeries([h5sess('c', 1e12, [h5ex('y', 'spring', [h5set(3, 10)])])], 'y', 0, 'spring');
  assert.equal(sp[0].maxW, 3); assert.equal(sp[0].e1rm, 0);
});

test('H5 CSV: seconds and springs in their own columns', () => {
  const s = h5sess('a', new Date(2026, 11, 14, 10).getTime(), [
    h5ex('plank', 'time', [h5set(0, 45), h5set(0, 20, { type: 'warmup' })]),
    h5ex('reformer-row', 'spring', [h5set(3, 10)]),
    h5ex('reformer-bridge', 'spring', [h5set(2, 10)], { skipped: true }),
    { ...h5ex('db', 'perHand', [h5set(10, 8)]), snap: { name: 'db', ko: 'db', mode: 'perHand', primary: [], secondary: [] } },
  ]);
  const rows = L.toCSV([s]).replace('﻿', '').split('\r\n').map((r) => r.split(','));
  const c = Object.fromEntries(rows[0].map((h, i) => [h, i]));
  const [plank, warm, spring, skipped, db] = rows.slice(1);
  assert.equal(plank[c.weight_kg], ''); assert.equal(plank[c.reps], ''); assert.equal(plank[c.duration_sec], '45'); assert.equal(plank[c.volume_kg], '0'); assert.equal(plank[c.est_1rm], '');
  assert.equal(warm[c.volume_kg], '', 'a timed warm-up is not counted');
  assert.equal(spring[c.weight_kg], ''); assert.equal(spring[c.resistance], '3'); assert.equal(spring[c.reps], '10'); assert.equal(spring[c.est_1rm], ''); assert.equal(spring[c.volume_kg], '0');
  assert.equal(skipped[c.volume_kg], '', 'skipped exercise: empty as before');
  assert.equal(db[c.weight_kg], '10'); assert.equal(db[c.duration_sec], ''); assert.equal(db[c.resistance], ''); assert.equal(db[c.volume_kg], '160');
});

test('H5 estimateSec / fitToTime: holds count their target seconds', () => {
  const modeOf = (id) => (id === 'plank' ? 'time' : 'perHand');
  const hold = { exerciseId: 'plank', sets: 3, repMin: 60, repMax: 90, rest: 90 };
  assert.equal(L.estimateSec([hold], 40, modeOf), 3 * (90 + 90));
  assert.equal(L.estimateSec([hold]), 3 * (40 + 90), 'without a mode lookup: as before');
  const rep = { exerciseId: 'db', sets: 3, repMin: 8, repMax: 12, rest: 90 };
  assert.equal(L.estimateSec([rep], 40, modeOf), 3 * 130);
  const big = { exerciseId: 'plank', sets: 2, repMin: 600, repMax: 600, rest: 600 };
  const f = L.fitToTime([big], 30, 40, modeOf);
  assert.equal(f.estSec, 2400); assert.equal(f.over, true); assert.equal(f.removedSets, 0);
});

test('H5 progressionTarget: built-in, finished prescription, increase only', () => {
  const lib = Object.fromEntries(DEFAULT_EXERCISES.map((e) => [e.id, e]));
  const inc = { type: 'increase' };
  const last = (n, planned) => ({ ...h5ex('knee-push-up', 'bodyweight', Array.from({ length: n }, () => h5set(0, 20))), planned });
  assert.equal(L.progressionTarget('knee-push-up', lib['knee-push-up'], lib, 'bodyweight', inc, last(3, 3)), 'push-up');
  assert.equal(L.progressionTarget('negative-pull-up', lib['negative-pull-up'], lib, 'bodyweight', inc, { ...last(3, 3), exerciseId: 'negative-pull-up' }), 'pull-up');
  assert.equal(L.progressionTarget('glute-bridge', lib['glute-bridge'], lib, 'bodyweight', inc, last(3, 3)), 'single-leg-glute-bridge');
  assert.equal(L.progressionTarget('knee-push-up', lib['knee-push-up'], lib, 'bodyweight', inc, last(1, 3)), null, 'finished early');
  for (const p of [undefined, 0, '3', {}]) assert.equal(L.progressionTarget('knee-push-up', lib['knee-push-up'], lib, 'bodyweight', inc, last(3, p)), null, 'planned ' + JSON.stringify(p));
  assert.equal(L.progressionTarget('knee-push-up', lib['knee-push-up'], lib, 'bodyweight', { type: 'hold' }, last(3, 3)), null);
  assert.equal(L.progressionTarget('knee-push-up', { ...lib['knee-push-up'], custom: true }, lib, 'bodyweight', inc, last(3, 3)), null, 'custom');
  const noPush = { ...lib }; delete noPush['push-up'];
  assert.equal(L.progressionTarget('knee-push-up', lib['knee-push-up'], noPush, 'bodyweight', inc, last(3, 3)), null, 'target deleted');
  assert.equal(L.progressionTarget('knee-push-up', lib['knee-push-up'], lib, 'perHand', inc, last(3, 3)), null, 'other mode');
  assert.equal(L.progressionTarget('push-up', lib['push-up'], lib, 'bodyweight', inc, last(3, 3)), null, 'existing push-up has no next step');
});

test('H5 repairH5: narrow fixes, never invents a measurement, never throws', () => {
  const d = {
    settings: { place: 'x' },
    exercises: { plank: { mode: 'time', repMin: 900, repMax: 30 }, row: { mode: 'spring', repMin: 8, repMax: 12 } },
    routines: { r: { items: [{ exerciseId: 'plank', repMin: 0.4, repMax: 1000 }, { exerciseId: 'row', repMin: 900, repMax: 900 }] } },
    sessions: [{ exercises: [
      { snap: { mode: 'time', repMin: 30, repMax: 900 }, planned: 0, sets: [{ done: true, weight: 5, reps: 701 }, { done: true, reps: null }, { done: true, reps: {} }, { done: false, reps: null, weight: null }] },
      { snap: { mode: 'spring' }, planned: 3, sets: [{ done: true, weight: 2.5, reps: 10, pr: true }, { done: true, weight: 'x', reps: 10 }, { done: false, weight: null }] },
      { snap: { mode: 'perHand' }, planned: '3', sets: [{ done: true, weight: 2.5, reps: 10, pr: true }] },
    ] }],
  };
  assert.equal(L.repairH5(d), true);
  assert.equal(d.settings.place, 'gym');
  assert.deepEqual([d.exercises.plank.repMin, d.exercises.plank.repMax], [30, 600]);
  assert.deepEqual([d.routines.r.items[0].repMin, d.routines.r.items[0].repMax], [1, 600]);
  assert.deepEqual([d.routines.r.items[1].repMin, d.routines.r.items[1].repMax], [900, 900], 'reps items untouched');
  const [t, sp, kg] = d.sessions[0].exercises;
  assert.equal(t.snap.repMax, 600); assert.ok(!('planned' in t)); assert.equal(sp.planned, 3); assert.ok(!('planned' in kg));
  assert.deepEqual(t.sets.map((s) => [s.done, s.weight, s.reps]), [[true, 0, 600], [false, 0, null], [false, 0, null], [false, 0, null]]);
  assert.deepEqual(sp.sets.map((s) => [s.done, s.weight, 'pr' in s]), [[true, 3, false], [false, null, false], [false, null, false]]);
  assert.equal(kg.sets[0].weight, 2.5); assert.equal(kg.sets[0].pr, true, 'kg sets untouched');
  assert.equal(L.repairH5(d), false, 'idempotent');
  assert.doesNotThrow(() => L.repairH5({ exercises: null, routines: [], sessions: [null, { exercises: [null, { snap: null }] }] }));
});

test('H5 data: home routines, exercises and backup check', () => {
  const ids = new Set(DEFAULT_EXERCISES.map((e) => e.id));
  for (const e of DEFAULT_EXERCISES) for (const a of e.alts) assert.ok(ids.has(a), `${e.id} alt ${a}`);
  for (const [from, to] of Object.entries(PROGRESSION)) { assert.ok(ids.has(from) && ids.has(to)); assert.ok(!['push-up', 'pull-up'].includes(from)); }
  const home = DEFAULT_ROUTINES.filter((r) => r.place === 'home');
  assert.deepEqual(home.map((r) => r.id), ['r-home-a', 'r-home-b', 'r-home-db', 'r-home-reformer']);
  for (const r of home) for (const it of r.items) {
    const e = DEFAULT_EXERCISES.find((x) => x.id === it.exerciseId);
    assert.notEqual(e.equipment, '바벨'); assert.notEqual(e.equipment, '머신'); assert.notEqual(e.equipment, '케이블');
    assert.doesNotMatch(e.setup, /벤치(?! 없이)/, `${e.id}: no bench at home`);
  }
  for (const e of DEFAULT_EXERCISES.filter((x) => x.mode === 'time')) assert.match(e.breath, /버티는 동안/, e.id);
  const bk = (mode) => ({ app: L.APP_ID, schema: 1, data: { exercises: { x: { name: 'X', ko: 'X', mode, sets: 3, repMin: 1, repMax: 2, rest: 60, inc: 1 } }, routines: {}, sessions: [] } });
  assert.equal(L.validateBackup(bk('time')), null); assert.equal(L.validateBackup(bk('spring')), null);
  assert.notEqual(L.validateBackup(bk(['time'])), null); assert.notEqual(L.validateBackup(bk('constructor')), null);
});

test('H5 code check 1 (CR-01, 03, 04): a malformed backup is refused at the door, nothing half-repaired', () => {
  const ex = { name: 'P', ko: 'P', mode: 'time', sets: 3, repMin: 30, repMax: 60, rest: 60, inc: 1 };
  const bk = ({ lib = ex, sess = {}, set = null, data = {} } = {}) => ({ app: L.APP_ID, schema: 1, data: {
    exercises: { p: lib }, routines: {}, ...data,
    sessions: [{ id: 's', startedAt: 1, status: 'done', exercises: [{ snap: { name: 'P', mode: lib.mode, repMin: 30, repMax: 60 }, sets: set ? [set] : [] }], ...sess }] } });
  assert.equal(L.validateBackup(bk()), null);
  assert.equal(L.validateBackup(bk({ sess: { routineId: 'r-home-a' } })), null);
  assert.equal(L.validateBackup(bk({ sess: { routineId: null } })), null, 'a deleted routine is fine');
  assert.ok(L.validateBackup(bk({ sess: { routineId: { toString: 1 } } })), 'CR-01: a routine id that is not text');
  assert.ok(L.validateBackup(bk({ data: { activeId: {} } })), 'CR-01: an active id that is not text');
  const t = (reps, done = true) => bk({ set: { type: 'work', done, weight: 0, reps, rir: null } });
  assert.equal(L.validateBackup(t(45)), null);
  assert.equal(L.validateBackup(t(0, false)), null, 'a pending hold may be empty');
  for (const bad of [0, -5, 601, 30.5, null]) assert.ok(L.validateBackup(t(bad)), `CR-03/04: completed hold ${bad}`);
  assert.ok(L.validateBackup(bk({ set: { type: 'work', done: true, weight: 0, reps: '30', rir: null } })), 'CR-04: a string is refused');
  const sp = (weight) => bk({ lib: { ...ex, mode: 'spring', repMin: 8, repMax: 12 }, set: { type: 'work', done: true, weight, reps: 10, rir: null } });
  assert.equal(L.validateBackup(sp(3)), null);
  for (const bad of [0, -3, 21, 2.5, null]) assert.ok(L.validateBackup(sp(bad)), `CR-03: completed springs ${bad}`);
  for (const [a, b] of [[0, 60], [30, 601], [60, 30], [1.5, 60]]) assert.ok(L.validateBackup(bk({ lib: { ...ex, repMin: a, repMax: b } })), `time targets ${a}-${b}`);
});

test('H5 code check 2 (R2C-04): a timed workout in a backup must carry both target bounds', () => {
  const snap = (o) => ({ app: L.APP_ID, schema: 1, data: { exercises: {}, routines: {},
    sessions: [{ id: 's', startedAt: 1, status: 'done', exercises: [{ snap: { name: 'P', mode: 'time', ...o }, sets: [] }] }] } });
  assert.equal(L.validateBackup(snap({ repMin: 30, repMax: 60 })), null);
  assert.ok(L.validateBackup(snap({ repMax: 60 })), 'no minimum');
  assert.ok(L.validateBackup(snap({ repMin: 30 })), 'no maximum');
  assert.ok(L.validateBackup(snap({ repMin: 30, repMax: null })), 'a null maximum');
  // a non-timed snapshot keeps its old freedom
  const kg = snap({}); kg.data.sessions[0].exercises[0].snap.mode = 'machine'; assert.equal(L.validateBackup(kg), null);
});

test('H5 code check 1 (CR-03, 05): stored data is still repaired on load, never inventing a measurement', () => {
  const d = { exercises: {}, routines: {}, sessions: [{ exercises: [
    { snap: { mode: 'time', repMax: 900 }, sets: [{ type: 'work', done: true, reps: 0, pr: true, doneAt: 5 }, { type: 'work', done: true, reps: -4 }, { type: 'work', done: true, reps: null, pr: true, doneAt: 5 }] },
    { snap: { mode: 'spring' }, sets: [{ type: 'work', done: true, weight: -3, reps: 10, doneAt: 5 }] },
  ] }] };
  assert.equal(L.repairH5(d), true);
  const [t, sp] = d.sessions[0].exercises;
  for (const s of [...t.sets, ...sp.sets]) { assert.equal(s.done, false); assert.ok(!s.pr && !('doneAt' in s), 'CR-05: no PR or time left on a dropped set'); }
  assert.deepEqual([t.snap.repMin, t.snap.repMax], [30, 600], 'CR-03: a missing bound takes the default');
  assert.equal(L.repairH5(d), false, 'idempotent');
  assert.equal(L.isPRSet({ type: 'work', pr: true, done: false }), false, 'CR-05: an undone set is never a PR');
});

test('audit 4: the 3-days-in-a-row hint lasts the whole next day, and needs the three days right before today', () => {
  const at = (d, h) => new Date(2026, 10, d, h).getTime();
  const s = (d, h) => mkSess('r' + d, at(d, h), 'e', [mkSet(20, 8)]);
  const rest = (list, now) => L.recoveryAdvice(list, now).some((a) => a.key === 'rest3');
  assert.equal(rest([s(15, 7), s(16, 7), s(17, 7)], at(18, 22)), true, 'evening: the first workout is more than 72h old');
  assert.equal(rest([s(15, 13), s(15, 20), s(16, 20)], at(18, 12)), false, 'the 17th was a rest day');
});

test('audit 5: "6 weeks in a row" needs six weeks without a gap', () => {
  const now = new Date(2026, 10, 18, 12).getTime(); // Wed
  const wk = (n, later = 0) => mkSess('w' + n, new Date(2026, 10, 18 - 7 * n + later, 10).getTime(), 'e', [mkSet(20, 8)]);
  const six = (list) => L.recoveryAdvice(list, now).some((a) => a.key === 'sixWeeks');
  assert.equal(six([wk(0), wk(1), wk(2), wk(4), wk(5), wk(6, 2)]), false, 'three weeks ago was skipped');
  assert.equal(six([0, 1, 2, 3, 4, 5].map((n) => wk(n))), true);
  assert.equal(six([1, 2, 3, 4, 5, 6].map((n) => wk(n))), true, 'this week not trained yet does not break the run');
});

test('audit 7: a muscle that is both primary and secondary counts one set, not 1.5', () => {
  const t = new Date(2026, 10, 18, 10).getTime();
  const s = mkSess('d', t, 'e', [mkSet(20, 10)]);
  s.exercises[0].snap.secondary = ['가슴', '삼두'];
  assert.deepEqual(L.weeklyMuscleSets([s])[L.weekStart(t)], { 가슴: 1, 삼두: 0.5 });
});
