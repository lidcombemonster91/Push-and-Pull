// Workout-session rules, free of UI (no toast / vibration / render / storage).
// app.js calls these and then does the screen work. Unit-tested in tests/session.test.mjs.
import * as L from './logic.js';

export function snapOf(ex, cfg) {
  return { name: ex.name, ko: ex.ko, mode: ex.mode, primary: [...ex.primary], secondary: [...(ex.secondary || [])], repMin: cfg.repMin, repMax: cfg.repMax, rir: cfg.rir, rest: cfg.rest, inc: ex.inc, rule: ex.rule || 'strict' };
}

export const newSet = (id, type, weight, reps, rir) => ({ id, type, weight, reps, rir, done: false, def: weight });

/** A fresh session entry. lastEx: the newest finished entry of this exercise (same mode), or undefined. */
export function buildExercise(lib, exerciseId, cfg, lastEx, makeId) {
  const pw = lastEx ? L.doneWork(lastEx) : [];
  const sets = [];
  for (let i = 0; i < cfg.sets; i++) {
    const p = pw.length ? pw[Math.min(i, pw.length - 1)] : null;
    // First time: weight stays empty (never invent a weight). Reps default to previous reps / range floor.
    sets.push(newSet(makeId(), 'work', p ? p.weight : null, p ? p.reps : cfg.repMin, cfg.rir));
  }
  return { id: makeId(), exerciseId, snap: snapOf(lib, cfg), skipped: false, formBreak: false, note: '', sets };
}

export const restFor = (ex, st, warmupRest) => (Number.isFinite(st.rest) ? st.rest : st.type === 'warmup' ? Math.min(ex.snap.rest, warmupRest) : ex.snap.rest);

/** Why a set cannot be completed: 'reps' | 'weight' | null. */
export function setInvalid(ex, st) {
  if (!(st.reps > 0)) return 'reps';
  if (ex.snap.mode !== 'bodyweight' && !(st.weight > 0)) return 'weight';
  return null;
}

/** PR = heavier than, or a better e1RM than, every earlier work set (past sessions + this one). Needs some past history. */
export function isPR(sessions, sess, ex, st) {
  if (st.type !== 'work' || !(st.weight > 0)) return false;
  const b = L.bestBefore(sessions, ex.exerciseId, ex.snap.mode, sess.id);
  if (!b.any) return false;
  let maxW = b.maxW, best1 = b.best1;
  for (const o of sess.exercises) if (o.exerciseId === ex.exerciseId) for (const s of o.sets) if (s !== st && s.done && s.type === 'work') { maxW = Math.max(maxW, s.weight || 0); best1 = Math.max(best1, L.e1rm(s.weight, s.reps)); }
  return st.weight > maxW || L.e1rm(st.weight, st.reps) > best1;
}

/** Later work sets follow the weight you JUST did (20 → 25 → next starts at 25), except ones set by hand. */
export function carryWeight(ex, idx) {
  const st = ex.sets[idx];
  if (st.type !== 'work' || !(st.weight > 0)) return;
  for (let j = idx + 1; j < ex.sets.length; j++) {
    const n = ex.sets[j];
    if (!n.done && n.type === 'work' && !n.touched) n.weight = st.weight;
  }
}

/**
 * Where the workout goes after a set of ex was completed.
 * { rest: bool (start the rest timer), next: exercise index or -1 (stay), superset: bool (jumped to partner without rest) }
 */
export function afterSet(sess, ex) {
  const i = sess.exercises.indexOf(ex);
  const first = !!ex.link, pIdx = first ? i + 1 : sess.exercises[i - 1]?.link ? i - 1 : -1;
  const partner = sess.exercises[pIdx];
  const pending = partner && !partner.skipped && partner.sets.some((x) => x.done === false);
  // Superset: no rest between the two linked exercises; rest only after the second one.
  if (first && pending) return { rest: false, next: pIdx, superset: true };
  if (pending) return { rest: true, next: pIdx, superset: false };
  if (!ex.sets.some((x) => !x.done)) { // last set of this exercise: go to the first exercise that still has sets left
    const n = sess.exercises.findIndex((e) => e !== ex && !e.skipped && e.sets.some((x) => !x.done));
    return { rest: true, next: n, superset: false };
  }
  return { rest: true, next: -1, superset: false };
}

/** Finishing: drop sets that were never done; an exercise with none left counts as skipped. */
export function closeOut(sess) {
  for (const ex of sess.exercises) {
    ex.sets = ex.sets.filter((s) => s.done);
    if (!ex.sets.length) ex.skipped = true;
  }
}
