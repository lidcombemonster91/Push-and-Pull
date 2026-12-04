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
