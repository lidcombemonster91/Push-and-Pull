import test from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../js/session.js';

let id = 0; const makeId = () => 'id' + ++id;
const snap = (mode = 'perHand', rest = 90) => ({ mode, rest, repMin: 8, repMax: 12, rir: 2, inc: 2.5 });
const set = (weight, reps, o = {}) => ({ id: makeId(), type: 'work', weight, reps, rir: 2, done: true, ...o });
const open = (weight, reps, o = {}) => set(weight, reps, { done: false, ...o });
const ex = (exerciseId, sets, o = {}) => ({ id: makeId(), exerciseId, snap: snap(o.mode), skipped: false, sets, ...o });
const past = (sid, t, exercises) => ({ id: sid, status: 'done', startedAt: t, exercises });

test('buildExercise: first time leaves weight empty, reps at range floor', () => {
  const e = R.buildExercise({ name: 'P', ko: 'P', mode: 'perHand', primary: [], inc: 2 }, 'p', { sets: 3, repMin: 8, repMax: 12, rir: 2, rest: 90 }, undefined, makeId);
  assert.deepEqual(e.sets.map((s) => [s.weight, s.reps, s.done]), [[null, 8, false], [null, 8, false], [null, 8, false]]);
  assert.equal(e.snap.rest, 90);
});

test('buildExercise: copies last time per set, extra sets repeat the final one; warmups ignored', () => {
  const last = ex('p', [set(10, 15, { type: 'warmup' }), set(20, 10), set(22, 8)]);
  const e = R.buildExercise({ name: 'P', ko: 'P', mode: 'perHand', primary: [], inc: 2 }, 'p', { sets: 3, repMin: 8, repMax: 12, rir: 2, rest: 90 }, last, makeId);
  assert.deepEqual(e.sets.map((s) => [s.weight, s.reps]), [[20, 10], [22, 8], [22, 8]]);
});

test('setInvalid: reps required; weight required unless bodyweight', () => {
  assert.equal(R.setInvalid(ex('p', []), open(20, 0)), 'reps');
  assert.equal(R.setInvalid(ex('p', []), open(null, 10)), 'weight');
  assert.equal(R.setInvalid(ex('b', [], { mode: 'bodyweight' }), open(null, 10)), null);
  assert.equal(R.setInvalid(ex('p', []), open(20, 10)), null);
});

test('isPR: needs history; heavier weight or better e1RM than past AND earlier sets today', () => {
  const hist = [past('a', 1, [ex('p', [set(20, 10)])])];
  const today = (sets) => { const e = ex('p', sets); return { sess: { id: 'now', exercises: [e] }, e }; };
  let { sess, e } = today([set(22, 5)]);
  assert.equal(R.isPR([], sess, e, e.sets[0]), false, 'no history → never PR');
  assert.equal(R.isPR(hist, sess, e, e.sets[0]), true, 'heavier than last time');
  ({ sess, e } = today([set(20, 12)]));
  assert.equal(R.isPR(hist, sess, e, e.sets[0]), true, 'same weight, more reps → e1RM PR');
  ({ sess, e } = today([set(20, 10)]));
  assert.equal(R.isPR(hist, sess, e, e.sets[0]), false, 'equal → not PR');
  ({ sess, e } = today([set(25, 8), set(24, 8)]));
  assert.equal(R.isPR(hist, sess, e, e.sets[1]), false, 'beaten by an earlier set today');
  ({ sess, e } = today([set(30, 5, { type: 'warmup' })]));
  assert.equal(R.isPR(hist, sess, e, e.sets[0]), false, 'warmups never PR');
});

test('carryWeight: later undone work sets follow, hand-set ones and warmups do not', () => {
  const e = ex('p', [set(25, 8), open(20, 8), open(20, 8, { touched: true }), open(20, 8, { type: 'warmup' }), open(20, 8)]);
  R.carryWeight(e, 0);
  assert.deepEqual(e.sets.map((s) => s.weight), [25, 25, 20, 20, 25]);
});

test('restFor: per-set override, warmups capped by warmup rest', () => {
  const e = ex('p', []);
  assert.equal(R.restFor(e, open(20, 8), 45), 90);
  assert.equal(R.restFor(e, open(20, 8, { type: 'warmup' }), 45), 45);
  assert.equal(R.restFor(e, open(20, 8, { rest: 30 }), 45), 30);
});

test('afterSet: superset first side → partner, no rest; second side → partner with rest', () => {
  const a = ex('a', [set(20, 8), open(20, 8)], { link: true }), b = ex('b', [open(10, 8)]);
  const sess = { exercises: [a, b] };
  assert.deepEqual(R.afterSet(sess, a), { rest: false, next: 1, superset: true });
  b.sets[0].done = true; b.sets.push(open(10, 8));
  assert.deepEqual(R.afterSet(sess, b), { rest: true, next: 0, superset: false });
});

test('afterSet: last set of an exercise → first unfinished, skipping skipped ones; very last set stays', () => {
  const a = ex('a', [open(20, 8)]), b = ex('b', [set(20, 8)]), c = ex('c', [open(1, 1)], { skipped: true }), d = ex('d', [set(20, 8)]);
  const sess = { exercises: [a, b, c, d] };
  assert.deepEqual(R.afterSet(sess, d), { rest: true, next: 0, superset: false });
  a.sets[0].done = true;
  assert.deepEqual(R.afterSet(sess, a), { rest: true, next: -1, superset: false });
  const e = ex('e', [set(20, 8), open(20, 8)]);
  assert.deepEqual(R.afterSet({ exercises: [e] }, e), { rest: true, next: -1, superset: false }, 'sets left → stay');
});

test('closeOut: drops undone sets, empty exercise becomes skipped', () => {
  const sess = { exercises: [ex('a', [set(20, 8), open(20, 8)]), ex('b', [open(20, 8)])] };
  R.closeOut(sess);
  assert.equal(sess.exercises[0].sets.length, 1);
  assert.equal(sess.exercises[1].skipped, true);
});

// ---- H1 warm-up sets ----
const ST = { barWeight: 20, plates: [25, 20, 15, 10, 5, 2.5, 1.25], dumbbells: [] };
const lib = (equipment, mode, o = {}) => ({ name: 'X', ko: 'X', mode, equipment, primary: [], inc: 2.5, ...o });
const cfg = { sets: 3, repMin: 8, repMax: 12, rir: 2, rest: 90 };

test('snapOf records equipment and assist', () => {
  const s = R.snapOf(lib('머신', 'machine', { assist: true }), cfg);
  assert.equal(s.equip, '머신'); assert.equal(s.assist, true);
  assert.equal(R.snapOf(lib('바벨', 'total'), cfg).assist, false);
});

test('warmKind: by equipment from the snapshot', () => {
  const k = (l, id = 'x') => R.warmKind(R.snapOf(l, cfg), l, id);
  assert.equal(k(lib('바벨', 'total')), 'barbell');
  assert.equal(k(lib('덤벨', 'total')), 'dumbbell', 'goblet squat');
  assert.equal(k(lib('덤벨', 'perHand')), 'dumbbell');
  assert.equal(k(lib('머신', 'machine')), 'step');
  assert.equal(k(lib('케이블', 'machine')), 'step');
  assert.equal(k(lib('머신', 'machine', { assist: true })), null);
  assert.equal(k(lib('맨몸', 'bodyweight')), null);
  // the snapshot wins over a library edited after the session started
  const l = lib('바벨', 'total'), s = R.snapOf(l, cfg);
  assert.equal(R.warmKind(s, { ...l, equipment: '덤벨' }, 'x'), 'barbell');
});

test('warmKind: old snapshots (no equip) fall back safely', () => {
  const old = (mode) => ({ mode, rest: 90, inc: 2.5 });
  assert.equal(R.warmKind(old('total'), lib('바벨', 'total'), 'x'), 'barbell', 'library still knows');
  assert.equal(R.warmKind(old('total'), undefined, 'x'), 'step', 'unknown total is not a barbell');
  assert.equal(R.warmKind(old('perHand'), undefined, 'x'), 'dumbbell');
  assert.equal(R.warmKind(old('machine'), undefined, 'x'), 'step');
  assert.equal(R.warmKind(old('machine'), undefined, 'assisted-pull-up'), null);
  assert.equal(R.warmKind(old('machine'), lib('머신', 'machine'), 'assisted-pull-up'), null);
  assert.equal(R.warmKind(old('bodyweight'), undefined, 'x'), null);
});

const W = (work, kind, o = {}) => R.warmupSets(work, kind, { ...ST, inc: 2.5, ...o }).map((s) => [s.weight, s.reps]);
test('warmupSets: barbell ramp rounded to plates', () => {
  assert.deepEqual(W(80, 'barbell'), [[20, 10], [40, 5], [55, 3], [67.5, 2]]);
  assert.deepEqual(W(30, 'barbell'), [[20, 10], [25, 2]]);
  assert.deepEqual(W(20, 'barbell'), [], 'bar only: nothing lighter to warm up with');
});

test('warmupSets: dumbbell and step never reach the work weight', () => {
  for (const s of W(17, 'dumbbell', { inc: 2 })) assert.ok(s[0] < 17);
  assert.deepEqual(W(17, 'dumbbell', { inc: 2 }), [[8, 5], [10, 3], [14, 2]]);
  assert.deepEqual(W(20, 'dumbbell', { dumbbells: [2, 4, 6, 8, 10, 12.5, 15, 17.5, 20] }), [[10, 5], [12.5, 3], [15, 2]]);
  assert.deepEqual(W(60, 'step', { inc: 5 }), [[30, 5], [40, 3], [50, 2]]);
  for (const inc of [0, -1, NaN, undefined]) assert.deepEqual(W(60, 'step', { inc }), [[30, 5], [40, 3], [50, 2]], `inc ${inc} → 2.5`);
});

test('insertWarmups: needs a weight; redo replaces only undone warm-ups', () => {
  const e = { snap: { mode: 'total', inc: 2.5 }, sets: [open(null, 8), open(null, 8)] };
  assert.equal(R.insertWarmups(e, 'barbell', ST, makeId), 'noWeight');
  e.sets[0].weight = 80;
  assert.equal(R.insertWarmups(e, 'barbell', ST, makeId), 4);
  assert.deepEqual(e.sets.map((s) => [s.type, s.weight]), [['warmup', 20], ['warmup', 40], ['warmup', 55], ['warmup', 67.5], ['work', 80], ['work', null]]);
  e.sets[0].done = true; // did the bar set
  e.sets[4].weight = 60;
  assert.equal(R.insertWarmups(e, 'barbell', ST, makeId), 3, 'no second bar set: steps not above a done warm-up are skipped');
  assert.deepEqual(e.sets.map((s) => [s.type, s.weight, s.done]), [['warmup', 20, true], ['warmup', 30, false], ['warmup', 40, false], ['warmup', 50, false], ['work', 60, false], ['work', null, false]]);
  const light = { snap: { mode: 'total' }, sets: [open(20, 8)] };
  assert.equal(R.insertWarmups(light, 'barbell', ST, makeId), 'none');
});

// ---- H2 drop / failure sets ----
test('H2 isPR: drop never PR; failure judged like work', () => {
  const hist = [past('a', 1, [ex('p', [set(20, 10)])])];
  const e = ex('p', [set(30, 5, { type: 'drop' }), set(30, 5, { type: 'failure', rir: 0 })]);
  const sess = { id: 'now', exercises: [e] };
  assert.equal(R.isPR(hist, sess, e, e.sets[0]), false);
  assert.equal(R.isPR(hist, sess, e, e.sets[1]), true);
});

test('isPR: today\'s competitors follow history rules — skipped entries and other modes do not count (IR-05)', () => {
  const hist = [past('a', 1, [ex('p', [set(20, 10)])])];
  const skipped = ex('p', [set(40, 5)], { skipped: true });
  const other = ex('p', [set(40, 5)], { mode: 'total' });
  const e = ex('p', [set(30, 5, { type: 'failure', rir: 0 })]);
  const sess = { id: 'now', exercises: [skipped, other, e] };
  assert.equal(R.isPR(hist, sess, e, e.sets[0]), true, 'skipped entry and other-mode entry do not suppress the PR');
  const live = ex('p', [set(40, 5)]);
  const sess2 = { id: 'now', exercises: [live, e] };
  assert.equal(R.isPR(hist, sess2, e, e.sets[0]), false, 'a heavier set in another (not skipped) entry today still beats it');
});

test('H2 carryWeight: drop neither gives nor receives; failure does both', () => {
  const a = ex('p', [set(30, 8), open(20, 8, { type: 'drop' }), open(20, 8), open(20, 8, { type: 'failure' })]);
  R.carryWeight(a, 0);
  assert.deepEqual(a.sets.map((s) => s.weight), [30, 20, 30, 30], 'work → later work/failure, not the drop');
  const b = ex('p', [set(30, 8), set(15, 8, { type: 'drop' }), open(30, 8)]);
  R.carryWeight(b, 1);
  assert.equal(b.sets[2].weight, 30, 'finishing a drop does not lower the next work set');
  const c = ex('p', [set(32.5, 6, { type: 'failure' }), open(30, 8)]);
  R.carryWeight(c, 0);
  assert.equal(c.sets[1].weight, 32.5);
});

test('H2 insertWarmups: a first failure set is the work target', () => {
  const e = { snap: { mode: 'total', inc: 2.5 }, sets: [open(80, 8, { type: 'failure' })] };
  assert.equal(R.insertWarmups(e, 'barbell', ST, makeId), 4);
  assert.equal(e.sets[4].type, 'failure');
});

test('H2 afterSet: next set is an undone drop → no rest, select it (before superset rules)', () => {
  const a = ex('a', [set(20, 8), open(15, 8, { type: 'drop' }), open(20, 8)]);
  assert.deepEqual(R.afterSet({ exercises: [a] }, a, 0), { rest: false, next: -1, superset: false, select: 1 });
  const s1 = ex('s1', [set(20, 8), open(15, 8, { type: 'drop' })], { link: true }), s2 = ex('s2', [open(10, 8)]);
  assert.deepEqual(R.afterSet({ exercises: [s1, s2] }, s1, 0), { rest: false, next: -1, superset: false, select: 1 });
  const done = ex('d', [set(20, 8), set(15, 8, { type: 'drop' })]);
  assert.deepEqual(R.afterSet({ exercises: [done] }, done, 0).select, undefined, 'a finished drop is not re-selected');
});

test('H2 afterSet: after the last drop the existing rules apply', () => {
  const a = ex('a', [set(20, 8), set(15, 8, { type: 'drop' }), open(20, 8)], { link: true }), b = ex('b', [open(10, 8)]);
  const ss = { exercises: [a, b] };
  assert.deepEqual(R.afterSet(ss, a, 1), { rest: false, next: 1, superset: true }, 'superset first side → partner, no rest');
  const c = ex('c', [open(20, 8)], { link: true }), d = ex('d', [set(20, 8), set(15, 8, { type: 'drop' }), open(20, 8)]);
  assert.deepEqual(R.afterSet({ exercises: [c, d] }, d, 1), { rest: true, next: 0, superset: false }, 'second side → partner with rest');
  const e = ex('e', [set(20, 8), set(15, 8, { type: 'drop' }), open(20, 8)]);
  assert.deepEqual(R.afterSet({ exercises: [e] }, e, 1), { rest: true, next: -1, superset: false }, 'no superset → rest');
});

test('H2 setType: done sets blocked; failure forces RIR 0, leaving it restores the target RIR', () => {
  const e = ex('p', [set(20, 8), open(20, 8, { rir: 3 })]);
  assert.equal(R.setType(e, 0, 'drop'), 'done');
  assert.equal(e.sets[0].type, 'work');
  assert.equal(R.setType(e, 1, 'failure'), true);
  assert.deepEqual([e.sets[1].type, e.sets[1].rir], ['failure', 0]);
  assert.equal(R.setType(e, 1, 'drop'), true);
  assert.deepEqual([e.sets[1].type, e.sets[1].rir], ['drop', 2], 'back to snap.rir');
  assert.equal(R.setType(e, 1, 'warmup'), true);
  assert.equal(e.sets[1].rir, 2, 'only leaving failure resets RIR');
  assert.equal(R.setType(e, 1, 'bogus'), false);
});

test('H2 setType: a PR mark is dropped when an undone set stops being a main set', () => {
  const e = ex('p', [open(20, 8, { pr: true }), open(20, 8, { pr: true })]);
  R.setType(e, 0, 'drop'); R.setType(e, 1, 'failure');
  assert.equal(e.sets[0].pr, undefined); assert.equal(e.sets[1].pr, true);
});

// ---------- H5 ----------
test('H5 buildExercise: timed sets weigh 0; spring keeps the last count', () => {
  const t = R.buildExercise({ name: 'Plank', ko: '플랭크', mode: 'time', primary: ['복근'], inc: 5 }, 'plank', { sets: 2, repMin: 30, repMax: 60, rir: 2, rest: 60 }, undefined, makeId);
  assert.deepEqual(t.sets.map((s) => [s.weight, s.reps]), [[0, 30], [0, 30]]);
  const lib = { name: 'Row', ko: '로우', mode: 'spring', primary: ['등'], inc: 1 };
  const last = { ...ex('row', [set(3, 10)], { mode: 'spring' }) };
  const sp = R.buildExercise(lib, 'row', { sets: 1, repMin: 10, repMax: 12, rir: 2, rest: 45 }, last, makeId);
  assert.equal(sp.sets[0].weight, 3); assert.equal(sp.snap.rule, 'manual', 'rule-less spring snapshot: manual');
});

test('H5 warmKind / setInvalid / clampDone', () => {
  assert.equal(R.warmKind({ mode: 'time', equip: '맨몸' }), null);
  assert.equal(R.warmKind({ mode: 'spring', equip: '리포머' }), null);
  assert.equal(R.setInvalid(ex('p', [], { mode: 'time' }), { reps: 30, weight: 0 }), null);
  assert.equal(R.setInvalid(ex('p', [], { mode: 'time' }), { reps: 0, weight: 0 }), 'reps');
  assert.equal(R.setInvalid(ex('r', [], { mode: 'spring' }), { reps: 10, weight: 0 }), 'weight');
  assert.equal(R.setInvalid(ex('r', [], { mode: 'spring' }), { reps: 10, weight: 1 }), null);
  const a = { reps: 701.4, weight: 5 }; R.clampDone(ex('p', [], { mode: 'time' }), a); assert.deepEqual([a.weight, a.reps], [0, 600]);
  const b = { reps: 10, weight: 2.5 }; R.clampDone(ex('r', [], { mode: 'spring' }), b); assert.equal(b.weight, 3);
  const c = { reps: 10, weight: 25 }; R.clampDone(ex('r', [], { mode: 'spring' }), c); assert.equal(c.weight, 20);
});

test('H5 isPR: longest hold wins, springs never', () => {
  const prev = past('p', 1, [ex('plank', [set(0, 40)], { mode: 'time' })]);
  const cur = ex('plank', [set(0, 45), open(0, 45)], { mode: 'time' }), sess = { id: 'c', exercises: [cur] };
  assert.equal(R.isPR([prev], sess, cur, cur.sets[0]), true);
  assert.equal(R.isPR([prev], sess, cur, { ...cur.sets[1], done: true }), false, 'same as this session\'s 45');
  assert.equal(R.isPR([], sess, cur, cur.sets[0]), false, 'no history');
  const sp = ex('row', [set(9, 12)], { mode: 'spring' });
  assert.equal(R.isPR([past('q', 1, [ex('row', [set(1, 10)], { mode: 'spring' })])], { id: 'c', exercises: [sp] }, sp, sp.sets[0]), false);
});

test('H5 closeOut keeps the prescribed main-set count', () => {
  const e = ex('k', [set(0, 20), open(0, 20), open(0, 20), open(0, 5, { type: 'warmup' })], { mode: 'bodyweight' });
  R.closeOut({ exercises: [e] });
  assert.equal(e.planned, 3); assert.equal(e.sets.length, 1);
});

test('recheckPR: editing completed sets re-judges the marks in the order the sets were done (H5-R2-09)', () => {
  const prev = past('p', 1, [ex('p', [set(50, 10)])]);
  const a = set(60, 10, { doneAt: 1, pr: true }), b = set(60, 10, { doneAt: 2, pr: false }), c = open(60, 10), w = set(80, 5, { type: 'warmup', doneAt: 0 });
  const cur = ex('p', [w, a, b, c]), sess = { id: 'c', exercises: [cur] }, marks = () => [w, a, b, c].map((s) => !!s.pr);
  R.recheckPR([prev], sess, cur); assert.deepEqual(marks(), [false, true, false, false], 'nothing edited, nothing changes');
  a.weight = 40; R.recheckPR([prev], sess, cur); assert.deepEqual(marks(), [false, false, true, false], 'the next set now beats history');
  a.weight = 70; R.recheckPR([prev], sess, cur); assert.deepEqual(marks(), [false, true, false, false]);
  b.weight = 75; R.recheckPR([prev], sess, cur); assert.deepEqual(marks(), [false, true, true, false], 'two records in a row are both kept');
  R.recheckPR([], sess, cur); assert.deepEqual(marks(), [false, false, false, false], 'no history, no record');
  a.reps = 0; a.pr = true; b.weight = 60; R.recheckPR([prev], sess, cur); assert.deepEqual(marks(), [false, false, true, false], 'a set edited to 0 reps holds no record (S33-CR-01)'); a.reps = 10; b.weight = 75;
  // the same exercise twice in one workout: both entries are judged together
  const d = set(65, 10, { doneAt: 3, pr: true }), second = ex('p', [d]); a.weight = 60; b.weight = 60;
  R.recheckPR([prev], { id: 'c', exercises: [cur, second] }, cur); assert.deepEqual([!!a.pr, !!b.pr, !!d.pr], [true, false, true]);
  a.weight = 70; R.recheckPR([prev], { id: 'c', exercises: [cur, second] }, cur); assert.deepEqual([!!a.pr, !!d.pr], [true, false]);
});
