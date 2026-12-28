// Workout-session rules, free of UI (no toast / vibration / render / storage).
// app.js calls these and then does the screen work. Unit-tested in tests/session.test.mjs.
import * as L from './logic.js';

export function snapOf(ex, cfg) {
  return { name: ex.name, ko: ex.ko, mode: ex.mode, primary: [...ex.primary], secondary: [...(ex.secondary || [])], repMin: cfg.repMin, repMax: cfg.repMax, rir: cfg.rir, rest: cfg.rest, inc: ex.inc, rule: L.ruleOf(ex), equip: ex.equipment, assist: !!ex.assist };
}

export const newSet = (id, type, weight, reps, rir) => ({ id, type, weight, reps, rir, done: false, def: weight });

/** A fresh session entry. lastEx: the newest finished entry of this exercise (same mode), or undefined. */
export function buildExercise(lib, exerciseId, cfg, lastEx, makeId) {
  const pw = lastEx ? L.doneWork(lastEx) : [];
  const sets = [];
  for (let i = 0; i < cfg.sets; i++) {
    const p = pw.length ? pw[Math.min(i, pw.length - 1)] : null;
    // First time: weight stays empty (never invent a weight). Reps default to previous reps / range floor.
    // a timed set carries no weight (H5): 0, never null, so it never asks for one
    sets.push(newSet(makeId(), 'work', lib.mode === 'time' ? 0 : p ? p.weight : null, p ? p.reps : cfg.repMin, cfg.rir));
  }
  return { id: makeId(), exerciseId, snap: snapOf(lib, cfg), skipped: false, formBreak: false, note: '', sets };
}

// ---- warm-up sets (H1) ----
const WARM_STEPS = [[0.5, 5], [0.7, 3], [0.85, 2]]; // after the bar-only x10 for barbells
const ASSISTED = 'assisted-pull-up'; // lower displayed weight = harder, so % warm-ups would run backwards

/** How warm-ups are loaded: 'barbell' | 'dumbbell' | 'step', or null (no warm-up button).
 *  Decided by the session snapshot; old snapshots (no equip) look at the library, then fall back safely. */
export function warmKind(snap, lib, exerciseId) {
  if (!snap || snap.mode === 'bodyweight' || L.noLoad(snap.mode)) return null; // H5: no warm-ups for holds or springs
  if (exerciseId === ASSISTED) return null;
  const src = snap.equip != null ? snap : lib ? { equip: lib.equipment, assist: !!lib.assist } : null;
  if (src?.assist) return null;
  if (!src) return snap.mode === 'perHand' ? 'dumbbell' : 'step'; // never assume a barbell
  if (src.equip === '바벨' && snap.mode === 'total') return 'barbell';
  if (src.equip === '덤벨') return 'dumbbell';
  return 'step';
}

/** Warm-up sets for a work weight: [{ weight, reps }], lightest first, each strictly lighter than work. */
export function warmupSets(work, kind, o) {
  if (!(work > 0) || !kind) return [];
  const inc = Number.isFinite(o.inc) && o.inc > 0 ? o.inc : 2.5;
  const dbs = (o.dumbbells || []).filter((n) => Number.isFinite(n) && n > 0).sort((a, b) => a - b);
  const down = (x) => {
    if (kind === 'barbell') return L.maxLoadable(x, o.barWeight, o.plates);
    if (kind === 'dumbbell' && dbs.length) { const l = dbs.filter((n) => n <= x + 1e-9); return l.length ? l[l.length - 1] : null; }
    return L.floorTo(x, inc);
  };
  const out = [];
  const push = (w, reps) => { if (w > 0 && w < work - 1e-9 && (!out.length || w > out[out.length - 1].weight + 1e-9)) out.push({ weight: w, reps }); };
  if (kind === 'barbell' && o.barWeight > 0) push(o.barWeight, 10);
  for (const [pct, reps] of WARM_STEPS) {
    const w = down(work * pct);
    if (kind === 'barbell' && !(w >= o.barWeight)) continue;
    push(w, reps);
  }
  return out;
}

/** Put warm-ups before the first undone work set. Undone warm-ups there are replaced; done ones stay,
 *  and no new step is added that is not heavier than them. Returns the count added, 'noWeight' or 'none'. */
export function insertWarmups(ex, kind, settings, makeId) {
  const wi = ex.sets.findIndex((s) => L.isMain(s) && !s.done);
  if (wi < 0 || !(ex.sets[wi].weight > 0)) return 'noWeight';
  const before = ex.sets.slice(0, wi), keep = before.filter((s) => !(s.type === 'warmup' && !s.done));
  const doneTop = Math.max(0, ...before.filter((s) => s.type === 'warmup' && s.done).map((s) => s.weight || 0));
  const plan = warmupSets(ex.sets[wi].weight, kind, { barWeight: settings.barWeight, plates: settings.plates, dumbbells: settings.dumbbells, inc: ex.snap.inc })
    .filter((s) => s.weight > doneTop + 1e-9);
  const removed = before.length - keep.length;
  if (!plan.length && !removed) return 'none';
  ex.sets.splice(0, wi, ...keep, ...plan.map((s) => newSet(makeId(), 'warmup', s.weight, s.reps, null)));
  return plan.length || 'none';
}

export const restFor = (ex, st, warmupRest) => (Number.isFinite(st.rest) ? st.rest : st.type === 'warmup' ? Math.min(ex.snap.rest, warmupRest) : ex.snap.rest);

/** Why a set cannot be completed: 'reps' | 'weight' | null. */
export function setInvalid(ex, st) {
  if (!(st.reps > 0)) return 'reps';
  const m = ex.snap.mode;
  if (m === 'time') return null; // seconds only (H5)
  if (m === 'spring') return st.weight >= 1 ? null : 'weight';
  if (m !== 'bodyweight' && !(st.weight > 0)) return 'weight';
  return null;
}
/** H5: keep a completed measurement in range: seconds 1..600, springs 1..20, whole numbers; a timed set weighs 0. */
export function clampDone(ex, st) {
  const m = ex.snap.mode;
  if (m === 'time') { st.weight = 0; if (st.reps > 0) st.reps = L.clampInt(st.reps, 1, L.TIME_MAX); }
  if (m === 'spring' && st.weight > 0) st.weight = L.clampInt(st.weight, 1, L.SPRING_MAX);
}

/** PR = heavier than, or a better e1RM than, every earlier work set (past sessions + this one). Needs some past history. */
export function isPR(sessions, sess, ex, st, seen = null) { // seen: judge only against these sets of today (recheckPR)
  const m = ex.snap.mode;
  if (!L.isMain(st) || m === 'spring') return false; // springs have no records (H5)
  if (m === 'time') { // the longest hold wins (H5)
    if (!(st.reps > 0)) return false;
    const b = L.bestBefore(sessions, ex.exerciseId, m, sess.id);
    if (!b.any) return false;
    let best = b.bestReps;
    for (const o of sess.exercises) if (o.exerciseId === ex.exerciseId && o.snap.mode === m && (o === ex || !o.skipped)) for (const s of L.doneWork(o)) if (s !== st && (!seen || seen.has(s))) best = Math.max(best, s.reps);
    return st.reps > best;
  }
  if (!(st.weight > 0)) return false;
  const b = L.bestBefore(sessions, ex.exerciseId, ex.snap.mode, sess.id);
  if (!b.any) return false;
  let maxW = b.maxW, best1 = b.best1;
  // same eligibility as history (bestBefore): same exercise and mode, not skipped (IR-05); the entry being logged counts even if skipped
  for (const o of sess.exercises) if (o.exerciseId === ex.exerciseId && o.snap.mode === ex.snap.mode && (o === ex || !o.skipped)) for (const s of L.doneWork(o)) if (s !== st && (!seen || seen.has(s))) { maxW = Math.max(maxW, s.weight || 0); best1 = Math.max(best1, L.e1rm(s.weight, s.reps)); }
  return st.weight > maxW || L.e1rm(st.weight, st.reps) > best1;
}

/** A completed set was edited, undone or deleted: judge today's completed sets of this exercise again, each against the
 *  ones done before it, as when it was completed (H5-R2-09). Finished workouts are never touched. */
export function recheckPR(sessions, sess, ex) {
  const same = sess.exercises.filter((o) => o.exerciseId === ex.exerciseId && o.snap.mode === ex.snap.mode && (o === ex || !o.skipped));
  for (const o of same) { const ok = new Set(L.doneWork(o)); for (const st of o.sets) if (st.pr && !ok.has(st)) st.pr = false; } // edited to 0 reps: no longer a record (S33-CR-01)
  const rows = same.flatMap((o) => L.doneWork(o).map((st) => ({ o, st })));
  rows.sort((a, b) => (a.st.doneAt || 0) - (b.st.doneAt || 0));
  const seen = new Set();
  for (const { o, st } of rows) { const v = isPR(sessions, sess, o, st, seen); if (!!st.pr !== v) st.pr = v; seen.add(st); }
}

/** Later main (work / failure) sets follow the weight you JUST did (20 → 25 → next starts at 25), except ones set
 *  by hand. Drop sets neither pass their weight on nor receive one. */
export function carryWeight(ex, idx) {
  const st = ex.sets[idx];
  if (!L.isMain(st) || !(st.weight > 0)) return;
  for (let j = idx + 1; j < ex.sets.length; j++) {
    const n = ex.sets[j];
    if (!n.done && L.isMain(n) && !n.touched) n.weight = st.weight;
  }
}

export const SET_TYPES = ['work', 'warmup', 'drop', 'failure'];

/** Change the type of an undone set. Failure sets are RIR 0; leaving failure restores the exercise's target RIR.
 *  Returns true, 'done' (completed sets cannot change) or false (unknown type / no set). */
export function setType(ex, idx, type) {
  const st = ex.sets[idx];
  if (!st || !SET_TYPES.includes(type)) return false;
  if (st.done) return 'done';
  if (type !== 'work' && type !== 'failure') delete st.pr; // only main sets carry a PR mark
  if (type === 'failure') st.rir = 0;
  else if (st.type === 'failure') st.rir = Number.isFinite(ex.snap.rir) && ex.snap.rir >= 0 && ex.snap.rir <= 10 ? ex.snap.rir : null;
  st.type = type;
  return true;
}

/**
 * Where the workout goes after set idx of ex was completed.
 * { rest: bool (start the rest timer), next: exercise index or -1 (stay), superset: bool (jumped to partner without rest),
 *   select?: set index to select right away (a drop set straight after: no rest, stays on this exercise) }
 */
export function afterSet(sess, ex, idx) {
  const nx = idx != null ? ex.sets[idx + 1] : null;
  if (nx && !nx.done && nx.type === 'drop') return { rest: false, next: -1, superset: false, select: idx + 1 };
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
    ex.planned = ex.sets.filter(L.isMain).length; // the prescription, before undone sets go: the next-step card needs it (H5)
    ex.sets = ex.sets.filter((s) => s.done);
    if (!ex.sets.length) ex.skipped = true;
  }
}
