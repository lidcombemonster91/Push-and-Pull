// Pure logic: no DOM, no storage. Unit-tested in tests/logic.test.mjs
import { MUSCLES, PROGRESSION } from './data.js';
export const MODES = {
  perHand: '덤벨 개당',
  total: '바벨 총중량',
  machine: '머신 표시 중량',
  bodyweight: '맨몸 (+추가 중량)',
  time: '시간 (초)', // H5: seconds live in the set's reps field
  spring: '스프링 개수', // H5: reformer springs live in the set's weight field
};
/** An own MODES key: a one-item array like ['time'] coerces to a key but is not a mode (Codex H5-07). */
export const isMode = (m) => typeof m === 'string' && Object.hasOwn(MODES, m);
/** Modes with no kg load: no volume, no estimated 1RM, no kg labels (H5). */
export const noLoad = (m) => m === 'time' || m === 'spring';
export const TIME_MAX = 600, SPRING_MAX = 20;
/** A whole number in lo..hi. */
export const clampInt = (v, lo, hi) => Math.min(hi, Math.max(lo, Math.round(v)));
/** Default targets when an exercise's unit changes between seconds and reps (Codex H5-R2-05). */
export const unitDefaults = (mode) => (mode === 'time' ? { repMin: 30, repMax: 60 } : { repMin: 8, repMax: 12 });

/** Step along an owned-weights ladder (sorted ascending). cur may be null/not on the ladder. dir = +1 | -1. */
export function ladderStep(list, cur, dir) {
  const l = [...new Set(list)].filter((n) => n > 0).sort((a, b) => a - b);
  if (!l.length) return null;
  if (cur == null || !(cur > 0)) return dir > 0 ? l[0] : null;
  if (dir > 0) return l.find((n) => n > cur + 1e-9) ?? null;
  const lower = l.filter((n) => n < cur - 1e-9);
  return lower.length ? lower[lower.length - 1] : null;
}
export const round025 = (n) => Math.round(n * 4) / 4;
/** Round DOWN to a multiple of step (never heavier than x). */
export const floorTo = (x, step) => +(Math.floor(x / step + 1e-9) * step).toFixed(3);

// Warm-up loading (H1). Works in whole 10 g units: bar and plates rounded UP, the target rounded DOWN,
// so a computed load at or under the target is physically at or under it too.
const toUnitUp = (x) => Math.ceil(x * 100 - 1e-6);
const PLATE_LIST_MAX = 50, DP_BUDGET = 1e6;
/** Plate denominations in 10 g units, descending: only the first 50 entries are looked at (before any sort),
 *  junk / zero / heavier-than-one-side values dropped, duplicates merged. */
export function loadablePlates(plates, sideUnits) {
  const out = new Set();
  for (const p of (Array.isArray(plates) ? plates : []).slice(0, PLATE_LIST_MAX)) {
    const n = typeof p === 'number' ? p : NaN;
    if (!Number.isFinite(n)) continue;
    const u = toUnitUp(n);
    if (u > 0 && u <= sideUnits) out.add(u);
  }
  return [...out].sort((a, b) => b - a);
}
/**
 * Barbell load for a warm-up: never above target (always). It is the heaviest loadable weight while
 * (side units x plate kinds) stays within the work budget; past that it greedily fills big plates first,
 * which can come out a little lighter (fine for a warm-up). null when the target is under the bar.
 */
export function maxLoadable(target, bar, plates) {
  const tU = Math.floor(target * 100 + 1e-6), bU = toUnitUp(bar);
  if (!(target > 0) || tU < bU) return null;
  const side = Math.floor((tU - bU) / 2);
  const ps = loadablePlates(plates, side);
  let best = 0;
  if (side > 0 && ps.length) {
    if ((side + 1) * ps.length <= DP_BUDGET) {
      const ok = new Uint8Array(side + 1); ok[0] = 1;
      for (let s = 1; s <= side; s++) for (const p of ps) if (p <= s && ok[s - p]) { ok[s] = 1; break; }
      for (best = side; best > 0 && !ok[best]; best--);
    } else {
      let rem = side;
      for (const p of ps) rem -= Math.floor(rem / p) * p;
      best = side - rem;
    }
  }
  return (bU + best * 2) / 100;
}
export const fmtNum = (n) => (n == null || n === '' || Number.isNaN(+n) ? '–' : String(+(+n).toFixed(2)));
export const pad = (n) => String(n).padStart(2, '0');
export const fmtTime = (sec) => {
  sec = Math.max(0, Math.floor(sec));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
};
export function ymd(t) {
  const d = new Date(t);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
// ---------- H3 bodyweight log: [{ date: 'YYYY-MM-DD', kg }] ----------
// Day keys are calendar dates. All arithmetic on them is UTC Gregorian, so it never depends on this device's time zone
// (DST, skipped civil days such as 2011-12-30 in Pacific/Apia: Codex H3-04).
const DAY = 86400000, HALF_DAY_MS = 12 * 3600 * 1000;
const keyParts = (k) => k.split('-').map(Number);
const utcKey = (ms) => { const d = new Date(ms); return `${String(d.getUTCFullYear()).padStart(4, '0')}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; };
export function isDayKey(k) {
  if (typeof k !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(k)) return false;
  const [y, m, d] = keyParts(k), ms = Date.UTC(y, m - 1, d);
  if (!Number.isFinite(ms)) return false;
  const x = new Date(ms);
  return x.getUTCFullYear() === y && x.getUTCMonth() === m - 1 && x.getUTCDate() === d;
}
export const dayKeyAdd = (k, n) => { const [y, m, d] = keyParts(k); return utcKey(Date.UTC(y, m - 1, d + n)); };
export const dayOrdinal = (k) => { const [y, m, d] = keyParts(k); return Date.UTC(y, m - 1, d) / DAY; };
export const validKg = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0 && v < 400;
/** The date of t in the latest time zone (UTC−12): no supported zone's local date of t is earlier (Codex H3-01).
 *  null when t can't be turned into a valid day key (Codex H3-09). */
export function earliestDayKey(t) {
  if (!Number.isFinite(t) || !Number.isFinite(new Date(t).getTime()) || !Number.isFinite(new Date(t - HALF_DAY_MS).getTime())) return null;
  const k = new Date(t - HALF_DAY_MS).toISOString().slice(0, 10);
  return isDayKey(k) ? k : null;
}
/** Sorted by date, one entry per date (the last one wins), invalid entries dropped. */
export function normalizeBodyLog(log) {
  const by = new Map();
  for (const e of Array.isArray(log) ? log : []) if (e && isDayKey(e.date) && validKg(e.kg)) by.set(e.date, { date: e.date, kg: e.kg });
  return [...by.values()].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}
export const latestBodyweight = (log) => (log?.length ? log[log.length - 1].kg : 0);
/** Bodyweight that applies on the local day of t: the latest record on or before it; 0 (added weight only) if none. */
export function bodyweightAt(log, t) {
  if (!log?.length || usableTime(t) == null) return 0; // an undatable session gets none (Codex H3-R06); never new Date() on an object (Codex V30-R2-04)
  const k = ymd(t);
  let lo = 0, hi = log.length; // binary search: first record after k (Codex H3-IR-10)
  while (lo < hi) { const m = (lo + hi) >> 1; if (log[m].date <= k) lo = m + 1; else hi = m; }
  return lo ? log[lo - 1].kg : 0;
}
/** Volume helpers take a number (one bodyweight for everything, as before) or a log (per session). */
export const bwFor = (bw, t) => (Array.isArray(bw) ? bodyweightAt(bw, t) : +bw || 0);
/** 7-day moving average at each record: mean of records dated d−6 … d. Log sorted by date (normalizeBodyLog);
 *  one pass with a sliding window, so a long log stays cheap (Codex H3-R09). */
export function bodyweightTrend(log) {
  const out = []; let lo = 0, sum = 0;
  for (let i = 0; i < log.length; i++) {
    sum += log[i].kg;
    const from = dayKeyAdd(log[i].date, -6);
    while (log[lo].date < from) sum -= log[lo++].kg;
    out.push({ date: log[i].date, kg: log[i].kg, avg: +(sum / (i - lo + 1)).toFixed(2) });
  }
  return out;
}
/** Bodyweight input (Settings / Progress): the whole trimmed text must be a number, decimal comma ok (Codex H3-11).
 *  { kind: 'set', kg } | { kind: 'clear' } (blank or exactly 0) | { kind: 'bad' } */
export function parseBodyweight(text) {
  const t = String(text ?? '').trim().replace(',', '.');
  if (t === '') return { kind: 'clear' };
  if (!/^\d+(\.\d{1,3})?$/.test(t)) return { kind: 'bad' }; // at most 3 decimals: what we store redraws as typed (Codex H3-IR-13)
  if (/^0+(\.0+)?$/.test(t)) return { kind: 'clear' }; // exactly zero by its digits: 0.0…01 underflowing to 0 is not a clear (Codex H3-R11)
  const v = Number(t);
  return validKg(v) ? { kind: 'set', kg: v } : { kind: 'bad' };
}

export function weekStart(t) {
  const d = new Date(t);
  // go to Monday's calendar date first, then take its local midnight: a DST-skipped Sunday midnight
  // must not shift the whole week by an hour (REV-C-001)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7)).getTime();
}

// Epley. Only meaningful for 1..12 reps.
export const e1rm = (w, r) => (w > 0 && r >= 1 && r <= 12 ? +(w * (1 + r / 30)).toFixed(2) : 0);

export function setVolume(set, mode, bodyweight = 0) {
  if (noLoad(mode)) return 0;
  const w = +set.weight || 0, r = +set.reps || 0;
  if (mode === 'perHand') return w * 2 * r;
  if (mode === 'bodyweight') return (bodyweight + w) * r;
  return w * r;
}
// Set types (H2): work and failure are "main" sets (PRs, suggestions, weight carry-over, top weight / e1RM);
// drop sets also count toward volume and set totals; warm-ups count for nothing.
export const isMain = (s) => s?.type === 'work' || s?.type === 'failure';
export const isCounted = (s) => isMain(s) || s?.type === 'drop';
export const isPRSet = (s) => !!s?.pr && !!s.done && isMain(s); // an undone set is never a PR (Codex H5-CR-05)
export const doneWork = (ex) => (ex.sets || []).filter((s) => s.done && isMain(s) && s.reps > 0);
export const doneCounted = (ex) => (ex.sets || []).filter((s) => s.done && isCounted(s) && s.reps > 0);

export function sessionStats(sess, bodyweight = 0) {
  const bw = bwFor(bodyweight, sess.startedAt);
  let volume = 0, sets = 0, prs = 0;
  for (const ex of sess.exercises) {
    if (ex.skipped) continue;
    for (const s of ex.sets) {
      if (!s.done) continue;
      if (isCounted(s)) { sets++; volume += setVolume(s, ex.snap.mode, bw); }
      if (isPRSet(s)) prs++;
    }
  }
  // still running (no end) = up to now; an end time that is not a usable timestamp (a bad backup) counts as 0 min (H4-R2-01)
  // a start outside the date range has no duration either (Codex V30-03)
  const end = sess.endedAt == null ? Date.now() : usableTime(sess.endedAt) ?? sess.startedAt;
  const durationSec = usableTime(sess.startedAt) == null ? 0 : Math.max(0, Math.round((end - sess.startedAt) / 1000));
  return { volume, sets, prs, durationSec };
}

// Completed sessions that contain this exact exercise (same id AND same weight mode), newest first.
// Each entry: { ex: the session's first matching exercise entry, sess: that session }.
export function historyWithSession(sessions, exerciseId, mode, excludeId) {
  return sessions
    .filter((s) => s.status === 'done' && s.id !== excludeId)
    .sort((a, b) => b.startedAt - a.startedAt)
    .map((s) => ({ ex: s.exercises.find((e) => e.exerciseId === exerciseId && !e.skipped && e.snap.mode === mode && doneWork(e).length), sess: s }))
    .filter((x) => x.ex);
}
export const history = (sessions, exerciseId, mode, excludeId) => historyWithSession(sessions, exerciseId, mode, excludeId).map((x) => x.ex);

/**
 * Rule-based progressive-overload suggestion. Never mutates anything.
 * hist: history() result. target: {repMin, repMax, rir, inc}
 */
export const RULES = { strict: '엄격 (모든 세트 상한)', average: '평균 (첫 세트 상한 + 평균)', manual: '수동 (제안 안 함)' };
/** The progression rule of an exercise or snapshot: a known rule as stored, else by mode (springs: manual; Codex H5-R2-11). */
export const ruleOf = (x) => (typeof x?.rule === 'string' && Object.hasOwn(RULES, x.rule) ? x.rule : x?.mode === 'spring' ? 'manual' : 'strict');
/** Load label for messages: "22.5kg" or "스프링 3개". */
const loadKo = (mode, n) => (mode === 'spring' ? `스프링 ${fmtNum(n)}개` : `${fmtNum(n)}kg`);
export function suggest(hist, target, rule = 'strict') {
  if (!hist.length) return null;
  const mode = target.mode;
  if (rule === 'manual') return { type: 'manual', why: 'manual', delta: 0, mode, msg: '수동 모드: 이 운동은 증량 제안을 하지 않습니다.' };
  const last = hist[0], ws = doneWork(last);
  const minRir = Math.max(0, (target.rir ?? 2) - 1);
  const allTop = rule === 'average'
    ? ws[0].reps >= target.repMax && ws.reduce((a, x) => a + x.reps, 0) / ws.length >= target.repMax - 1
    : ws.every((s) => s.reps >= target.repMax);
  const rirOk = ws.every((s) => s.type === 'failure' || s.rir == null || s.rir >= minRir); // failure = RIR 0 on purpose
  const form = !last.formBreak;
  const below = (h) => doneWork(h).some((s) => s.reps < target.repMin);
  if (mode === 'time') { // H5: no weight numbers and no "apply"; the next workout already starts from these seconds
    const base = { delta: 0, to: null, from: null, mode, repMin: target.repMin, repMax: target.repMax };
    if (allTop && rirOk && form) {
      if (target.repMax >= TIME_MAX || ws.every((s) => s.reps >= TIME_MAX)) // nothing longer can be recorded (Codex H5-R2-03, H5-R3-06)
        return { ...base, type: 'hold', why: 'tMax', msg: '유지 · 기록할 수 있는 가장 긴 시간이에요' };
      return { ...base, type: 'increase', why: rule === 'average' ? 'tAvg' : 'tAll',
        msg: `${rule === 'average' ? '첫 세트 ' + target.repMax + '초 · 평균 양호' : '모든 세트 ' + target.repMax + '초 달성'} → 다음엔 조금 더 길게 버텨 보세요` };
    }
    if (allTop) return { ...base, type: 'hold', why: !form ? 'tForm' : 'tRir', msg: `상한 도달했지만 ${!form ? '자세가 흔들렸어요' : 'RIR이 낮았어요'} → 이 시간 유지` };
    if (below(last)) return { ...base, type: 'hold', why: 'tBelow', msg: `${target.repMin}초 미달 → 이 시간을 채워 보세요` };
    return { ...base, type: 'hold', why: 'tAim', msg: `모든 세트 ${target.repMax}초 도전` };
  }
  const spring = mode === 'spring', inc = spring ? 1 : target.inc;
  const top = Math.max(...ws.map((s) => s.weight));
  const up = target.ladder && !spring ? ladderStep(target.ladder, top, 1) : null;
  const down = target.ladder && !spring ? ladderStep(target.ladder, top, -1) : null;
  if (allTop && rirOk && form) {
    if (spring && top >= SPRING_MAX) return { type: 'hold', why: 'sMax', delta: 0, to: top, from: top, mode, msg: '유지 · 가장 많은 개수예요' }; // Codex H5-R2-03
    const to = up ?? round025(top + inc), delta = round025(to - top);
    return { type: 'increase', why: rule === 'average' ? 'avg' : 'all', delta, to, from: top, mode,
      msg: `${rule === 'average' ? '첫 세트 ' + target.repMax + '회 · 평균 양호' : '모든 세트 ' + target.repMax + '회 달성'} · RIR 양호 → ${loadKo(mode, to)}로 증가 제안` };
  }
  if (allTop && (!rirOk || !form)) {
    return { type: 'hold', why: !form ? 'form' : 'rir', delta: 0, to: top, from: top, mode,
      msg: `상한 도달했지만 ${!form ? '자세가 흔들렸어요' : 'RIR이 낮았어요'} → ${loadKo(mode, top)} 유지` };
  }
  // springs never go under 1: at 1 a second miss is a hold, not a reduction (Codex H5-09)
  if (below(last) && hist[1] && below(hist[1]) && Math.max(...doneWork(hist[1]).map((s) => s.weight)) >= top && !(spring && top <= 1)) {
    const to = down ?? Math.max(spring ? 1 : 0, round025(top - inc));
    return { type: 'reduce', why: 'reduce', delta: round025(to - top), to, from: top, mode,
      msg: `2회 연속 ${target.repMin}회 미달 → ${loadKo(mode, to)}로 조정 제안` };
  }
  if (below(last)) {
    return { type: 'hold', why: 'below', delta: 0, to: top, from: top, mode, msg: `${target.repMin}회 미달 → ${loadKo(mode, top)} 유지하고 반복수 채우기` };
  }
  return { type: 'hold', why: 'aim', delta: 0, to: top, from: top, mode, msg: `${loadKo(mode, top)} 유지 · 모든 세트 ${target.repMax}회 도전` };
}

// Trim a routine to fit a time budget. items: [{sets, rest}]. Returns new items (copies) + info.
// modeOf(exerciseId) → mode: a timed item works for its target seconds (repMax) instead of workSec (Codex H5-17)
export function estimateSec(items, workSec = 40, modeOf = null) {
  return items.reduce((a, it) => a + it.sets * ((modeOf?.(it.exerciseId) === 'time' && it.repMax > 0 ? it.repMax : workSec) + it.rest), 0);
}
/** estSec: the estimate after trimming, which can still be over the limit when even the smallest plan doesn't fit (Codex H5-R2-13). */
export function fitToTime(items, minutes, workSec = 40, modeOf = null) {
  const out = items.map((i) => ({ ...i }));
  if (!minutes) return { items: out, removedSets: 0, dropped: [], estSec: estimateSec(out, workSec, modeOf), over: false };
  const budget = minutes * 60;
  let removedSets = 0;
  const dropped = [];
  while (estimateSec(out, workSec, modeOf) > budget && out.length) {
    let idx = -1;
    for (let i = out.length - 1; i >= 0; i--) if (out[i].sets > 2) { idx = i; break; }
    if (idx >= 0) { out[idx].sets--; removedSets++; continue; }
    if (out.length === 1) break;
    dropped.push(out.pop());
  }
  const estSec = estimateSec(out, workSec, modeOf);
  return { items: out, removedSets, dropped, estSec, over: estSec > budget };
}

// Barbell plate calculator. plates in kg. Worked in whole grams divided by the plates' common step (250 g for the usual
// set), so plates such as 1.125 kg stay exact and the search stays small. Big plates first, as before; when that can't
// hit the target exactly (10 + 6 kg plates: 44 kg = 6 + 6 per side), an exact search finds the load with the fewest
// plates (bigger plates on ties), or else the heaviest load under the target. Past the work budget: big plates first.
const gcd = (x, y) => { while (y) [x, y] = [y, x % y]; return x; };
export function plateCalc(target, bar, plates) {
  const side = (target - bar) / 2;
  if (!(target > 0) || side < 0) return { ok: false, perSide: [], achieved: bar, remainder: Math.max(0, side), error: target < bar ? '바 무게보다 가벼워요' : '무게를 입력하세요' };
  const sideG = Math.floor(side * 1000 + 1e-6), kg = new Map(); // gram size -> the plate as entered
  for (const p of Array.isArray(plates) ? plates : []) { const g = typeof p === 'number' && p > 0 ? Math.round(p * 1000) : 0; if (g > 0 && g <= sideG && !kg.has(g)) kg.set(g, p); }
  const step = [...kg.keys()].reduce(gcd, 0) || 1, ps = [...kg.keys()].map((g) => g / step).sort((x, y) => y - x);
  const sU = Math.floor(sideG / step);
  let used = new Map(), rem = sU;
  for (const p of ps) { const c = Math.floor(rem / p); if (c) { used.set(p, c); rem -= c * p; } }
  if (rem && ps.length && (sU + 1) * ps.length <= DP_BUDGET) {
    const cnt = new Int32Array(sU + 1).fill(-1), from = new Int32Array(sU + 1); cnt[0] = 0;
    for (let s = 1; s <= sU; s++) for (const p of ps) if (p <= s && cnt[s - p] >= 0 && (cnt[s] < 0 || cnt[s - p] + 1 < cnt[s])) { cnt[s] = cnt[s - p] + 1; from[s] = p; }
    let best = sU; while (best > 0 && cnt[best] < 0) best--;
    used = new Map();
    for (let s = best; s > 0; s -= from[s]) used.set(from[s], (used.get(from[s]) || 0) + 1);
  }
  const perSide = [...used].sort((x, y) => y[0] - x[0]).map(([u, count]) => ({ plate: kg.get(u * step), count }));
  const load = perSide.reduce((t, x) => t + x.plate * x.count, 0);
  const remainder = Math.round((side - load) * 1000) / 1000;
  return { ok: remainder === 0, perSide, remainder, achieved: +(bar + load * 2).toFixed(3) };
}

export function inPeriod(sessions, period, now = Date.now()) {
  const days = { '1m': 30, '3m': 91, '6m': 182 }[period];
  return sessions.filter((s) => s.status === 'done' && (!days || s.startedAt >= now - days * 86400000));
}

// Weekly sets per muscle: primary = 1 set, secondary = 0.5 set. Returns {weekStartTs: {muscle: sets}}
export function weeklyMuscleSets(sessions) {
  const out = {};
  for (const s of sessions) {
    if (s.status !== 'done') continue;
    const wk = weekStart(s.startedAt);
    const acc = (out[wk] ||= new Map()); // a Map: labels like "constructor" or "__proto__" stay plain counts (Codex V30-05)
    for (const ex of s.exercises) {
      if (ex.skipped) continue;
      const n = doneCounted(ex).length;
      if (!n) continue;
      // only text labels: an object from a bad backup throws when used as a key (H4-R2-02)
      const text = (x) => (Array.isArray(x) ? x.filter((m) => typeof m === 'string') : []);
      const w = new Map(text(ex.snap.primary).map((m) => [m, 1])); // each muscle once, primary over secondary
      for (const m of text(ex.snap.secondary)) if (!w.has(m)) w.set(m, 0.5);
      for (const [m, c] of w) acc.set(m, (acc.get(m) || 0) + n * c);
    }
  }
  for (const wk of Object.keys(out)) out[wk] = Object.fromEntries(out[wk]);
  return out;
}

// Per-session series for one exercise: [{t, maxW, e1rm, volume, bestReps, topSet}]
export function exerciseSeries(sessions, exerciseId, bodyweight = 0, mode) {
  const pts = [];
  for (const s of [...sessions].sort((a, b) => a.startedAt - b.startedAt)) {
    // every entry of this exercise in the session (it can be added twice): main sets decide the point and its peaks,
    // counted sets (main + drop) its volume and total reps. A session with only drop sets has no point here.
    // with a mode: only entries logged in that mode, so reps and seconds never share a chart (Codex H5-03); without: all, as before
    const exs = s.exercises.filter((e) => e.exerciseId === exerciseId && !e.skipped && (mode == null || e.snap.mode === mode));
    const ws = exs.flatMap(doneWork);
    if (!ws.length) continue;
    const cs = exs.flatMap((e) => doneCounted(e).map((x) => [x, e.snap.mode]));
    const bw = bwFor(bodyweight, s.startedAt); // once per session (Codex H3-IR-10)
    pts.push({
      t: s.startedAt,
      maxW: Math.max(...ws.map((x) => x.weight || 0)),
      e1rm: Math.max(0, ...exs.flatMap((e) => (noLoad(e.snap.mode) ? [] : doneWork(e).map((x) => e1rm(x.weight, x.reps))))),
      volume: cs.reduce((a, [x, mode]) => a + setVolume(x, mode, bw), 0),
      reps: Math.max(...ws.map((x) => x.reps)),
      totalReps: cs.reduce((a, [x]) => a + x.reps, 0),
    });
  }
  return pts;
}

// Best records among finished sessions (excluding one session id) for PR detection.
export function bestBefore(sessions, exerciseId, mode, excludeId) {
  let any = false, maxW = 0, best1 = 0, bestReps = 0;
  // every entry of the exercise (same mode) in each past session, not only the first: a heavier set in a second
  // entry is still the record to beat (Codex H2-R10)
  for (const s of sessions) {
    if (s.status !== 'done' || s.id === excludeId) continue;
    for (const h of s.exercises) {
      if (h.exerciseId !== exerciseId || h.skipped || h.snap.mode !== mode) continue;
      for (const x of doneWork(h)) { any = true; maxW = Math.max(maxW, x.weight || 0); best1 = Math.max(best1, e1rm(x.weight, x.reps)); bestReps = Math.max(bestReps, x.reps); }
    }
  }
  return { any, maxW, best1, bestReps };
}

const csvCell = (v) => {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s) && Number.isNaN(Number(s))) s = "'" + s; // neutralise spreadsheet formulas
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};
export function toCSV(sessions, bodyweight = 0) {
  const head = ['date', 'start', 'routine', 'exercise', 'exercise_ko', 'weight_mode', 'set', 'type', 'weight_kg', 'reps', 'rir', 'completed', 'volume_kg', 'est_1rm', 'pr', 'exercise_note', 'session_note', 'condition', 'fatigue', 'satisfaction', 'bodyweight_kg', 'duration_sec', 'resistance'];
  const rows = [head];
  for (const s of [...sessions].sort((a, b) => a.startedAt - b.startedAt)) {
    if (s.status !== 'done') continue;
    const bw = bwFor(bodyweight, s.startedAt);
    for (const ex of s.exercises) {
      const m = ex.snap.mode, nl = noLoad(m); // H5: seconds and springs get their own columns; weight_kg / reps / est_1rm keep their meaning
      ex.sets.forEach((st, i) => {
        rows.push([ymd(s.startedAt), new Date(s.startedAt).toTimeString().slice(0, 5), s.routineName, ex.snap.name, ex.snap.ko, m, i + 1, st.type, nl ? '' : st.weight ?? '', m === 'time' ? '' : st.reps ?? '', st.rir ?? '', st.done ? 1 : 0, st.done && !ex.skipped && isCounted(st) ? +setVolume(st, m, bw).toFixed(2) : '', st.done && !nl ? e1rm(st.weight, st.reps) || '' : '', isPRSet(st) ? 1 : '', ex.note || '', s.post?.note || '', s.pre?.condition ?? '', s.pre?.fatigue ?? '', s.post?.satisfaction ?? '', bw || '',
          m === 'time' ? st.reps ?? '' : '', m === 'spring' ? st.weight ?? '' : '']);
      });
    }
  }
  return '﻿' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n');
}

export const APP_ID = 'push-and-pull';
export const SCHEMA = 1;
export const SET_TYPES = ['work', 'warmup', 'drop', 'failure'];
// rir: missing (old backups) / null / 0..10. pr only on main sets. A failure set is RIR 0 (or not yet filled in).
const badRir = (r) => r != null && !(Number.isFinite(r) && r >= 0 && r <= 10);
// H5: a completed hold is 1..600 whole seconds, a completed spring set 1..20 whole springs; time targets are 1..600, min <= max
const wholeIn = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const badMeasure = (mode, x) => (mode === 'time' ? !wholeIn(x.reps, 1, TIME_MAX) : mode === 'spring' ? !wholeIn(x.weight, 1, SPRING_MAX) : false);
const badTimeTargets = (o, required) => {
  const ok = (v) => (!required && v == null) || wholeIn(v, 1, TIME_MAX);
  return !ok(o.repMin) || !ok(o.repMax) || (o.repMin != null && o.repMax != null && o.repMin > o.repMax);
};
const badSet = (x) => !x || !SET_TYPES.includes(x.type) || (x.weight != null && !Number.isFinite(x.weight)) || (x.reps != null && !Number.isFinite(x.reps))
  || badRir(x.rir) || (x.pr && !isMain(x)) || (x.type === 'failure' && x.rir != null && x.rir !== 0);

/** Loaded / restored data clean-up (H2). Mutates d; returns true if anything changed. Deterministic, idempotent, no I/O.
 *  - every set: missing rir → null; failure set without rir → 0
 *  - the active session: missing or duplicate exercise ids → `${sess.id}-e${i}`, set ids → `${ex.id}-s${j}` (+ -2, -3… if taken),
 *    so two tabs normalising the same data agree. Finished sessions keep their ids. */
export function normalizeSets(d) {
  let changed = false;
  const fresh = (base, used) => { let id = base, n = 1; while (used.has(id)) id = `${base}-${++n}`; return id; };
  const uniq = (list, base) => {
    const keep = new Set(), seen = new Set();
    for (const o of list) if (typeof o.id === 'string' && o.id && !seen.has(o.id)) { seen.add(o.id); keep.add(o); }
    const used = new Set(seen);
    list.forEach((o, i) => { if (!keep.has(o)) { o.id = fresh(base(i), used); used.add(o.id); changed = true; } });
  };
  for (const s of d.sessions || []) {
    for (const ex of s.exercises || []) for (const st of ex.sets || []) {
      if (st.rir === undefined) { st.rir = null; changed = true; }
      if (st.type === 'failure' && st.rir == null) { st.rir = 0; changed = true; }
    }
    if (s.status === 'active' && s.id === d.activeId) {
      uniq(s.exercises || [], (i) => `${s.id}-e${i}`);
      for (const ex of s.exercises || []) uniq(ex.sets || [], (j) => `${ex.id}-s${j}`);
    }
  }
  return changed;
}

export function validateBackup(o) {
  if (!o || typeof o !== 'object') return '파일 형식이 올바르지 않습니다.';
  if (o.app !== APP_ID) return '이 앱의 백업 파일이 아닙니다.';
  if (typeof o.schema !== 'number' || o.schema > SCHEMA) return '더 새로운 버전의 백업 파일입니다. 앱을 업데이트하세요.';
  const d = o.data;
  if (!d || typeof d !== 'object') return '백업 데이터가 비어 있습니다.';
  if (!d.exercises || typeof d.exercises !== 'object' || Array.isArray(d.exercises)) return '운동 라이브러리 데이터가 손상되었습니다.';
  if (!d.routines || typeof d.routines !== 'object' || Array.isArray(d.routines)) return '루틴 데이터가 손상되었습니다.';
  if (!Array.isArray(d.sessions)) return '운동 기록 데이터가 손상되었습니다.';
  const isArr = Array.isArray, str = (v) => typeof v === 'string', optNum = (v) => v == null || Number.isFinite(v);
  for (const [id, e] of Object.entries(d.exercises)) {
    if (!e || !str(e.name) || !str(e.ko) || !isMode(e.mode) || ![e.sets, e.repMin, e.repMax, e.rest, e.inc].every(Number.isFinite) || badRir(e.rir)
      || ('alts' in e && (!isArr(e.alts) || !e.alts.every(str)))) return '운동 라이브러리 중 손상된 항목이 있습니다.';
  }
  for (const r of Object.values(d.routines)) {
    if (!r || !str(r.name) || !isArr(r.items) || r.items.some((i) => !i || !str(i.exerciseId) || ![i.sets, i.repMin, i.repMax, i.rest].every(Number.isFinite) || badRir(i.rir))) return '루틴 데이터 중 손상된 항목이 있습니다.';
  }
  if (d.routineOrder != null && !isArr(d.routineOrder)) return '루틴 순서 데이터가 손상되었습니다.';
  // H5: seconds and springs are new in pp-v31, so no genuine older backup holds odd ones: refuse the file instead of
  // repairing it (Codex H5-CR-03, H5-CR-04). Data already stored on this device is still repaired on load (repairH5).
  const libHas = (id) => str(id) && Object.hasOwn(d.exercises, id);
  for (const e of Object.values(d.exercises)) if (e.mode === 'time' && badTimeTargets(e, true)) return '운동 라이브러리 중 손상된 항목이 있습니다.';
  for (const r of Object.values(d.routines)) if (r.items.some((i) => libHas(i.exerciseId) && d.exercises[i.exerciseId].mode === 'time' && badTimeTargets(i, true))) return '루틴 데이터 중 손상된 항목이 있습니다.';
  if (d.activeId != null && !str(d.activeId)) return '운동 기록 중 손상된 항목이 있습니다.'; // Codex H5-CR-01
  // settings shown in Settings must be the right type, so a backup can't inject markup there (Codex H3-R01).
  // settings.bodyweight is not checked: it is only a mirror, rebuilt from bodyLog (an odd legacy value is simply not moved)
  const st = d.settings;
  if (st != null && (typeof st !== 'object' || isArr(st) || ['alarmVol', 'barWeight', 'warmupRest'].some((k) => st[k] != null && !Number.isFinite(st[k]))
    || ['plates', 'dumbbells'].some((k) => k in st && (!isArr(st[k]) || !st[k].every(Number.isFinite))))) return '설정 데이터가 손상되었습니다.';
  if ('bodyLog' in d && (!isArr(d.bodyLog) || d.bodyLog.some((e) => !e || !isDayKey(e.date) || !validKg(e.kg)))) return '체중 기록이 손상되었습니다.';
  for (const s of d.sessions) {
    if (!s || !str(s.id) || !Number.isFinite(s.startedAt) || !isArr(s.exercises) || !['done', 'active'].includes(s.status)
      || (s.routineId != null && !str(s.routineId))) return '운동 기록 중 손상된 항목이 있습니다.'; // a routine id is looked up by key (Codex H5-CR-01)
    for (const e of s.exercises) {
      if (!e || !e.snap || !str(e.snap.name) || !isMode(e.snap.mode) || !isArr(e.sets) || badRir(e.snap.rir) || ['rest', 'repMin', 'repMax', 'inc'].some((k) => e.snap[k] != null && !Number.isFinite(e.snap[k]))) return '운동 기록 중 손상된 항목이 있습니다.';
      if (e.sets.some(badSet)) return '세트 기록 중 손상된 항목이 있습니다.';
      if (e.snap.mode === 'time' && badTimeTargets(e.snap, true)) return '운동 기록 중 손상된 항목이 있습니다.';
      if (e.sets.some((x) => x.done && badMeasure(e.snap.mode, x))) return '세트 기록 중 손상된 항목이 있습니다.';
    }
    if (s.pain != null && (!isArr(s.pain) || s.pain.some((p) => !p || !str(p.part) || !optNum(p.level) || (p.note != null && !str(p.note))))) return '통증 기록이 손상되었습니다.';
    // pre/post/timeLimit are shown in the history detail: numbers only (or absent), so a backup can't inject markup
    if ((s.pre != null && (typeof s.pre !== 'object' || !optNum(s.pre.condition) || !optNum(s.pre.fatigue))) || !optNum(s.timeLimit)
      || (s.post != null && (typeof s.post !== 'object' || !optNum(s.post.satisfaction) || (s.post.note != null && !str(s.post.note))))) return '운동 기록 중 손상된 항목이 있습니다.';
  }
  return null;
}

// ---------- Motivation: lifetime-volume rank + weekly streak ----------
// Rank ladder: 4 themes x 5 levels, kg thresholds (approximate real-world weights). Names are Korean keys for tr().
// A level may carry its own icon as a 3rd item; otherwise it uses the theme icon (F: only animals have per-level icons).
export const RANK_THEMES = [
  { name: '동물', icon: '🐘', levels: [['코뿔소', 2300, '🦏'], ['코끼리', 6000, '🐘'], ['티라노사우루스', 9000, '🦖'], ['향유고래', 40000, '🐋'], ['대왕고래', 150000, '🐳']] },
  { name: '하늘', icon: '✈️', levels: [['힌덴부르크 비행선', 215000], ['보잉 787', 250000], ['보잉 747', 400000], ['에어버스 A380', 575000], ['안토노프 An-225', 640000]] },
  { name: '우주', icon: '🚀', levels: [['팰컨 헤비', 1420000], ['우주왕복선', 2030000], ['SLS 로켓', 2600000], ['새턴 V', 2900000], ['스타십', 5000000]] },
  { name: '건물', icon: '🏛️', levels: [['에펠탑', 7300000], ['피사의 사탑', 14500000], ['시드니 오페라하우스', 161000000], ['엠파이어 스테이트 빌딩', 365000000], ['부르즈 할리파', 500000000]] },
];
export const RANKS = RANK_THEMES.flatMap((t, ti) => t.levels.map(([name, kg, icon], li) => ({ name, kg, theme: t.name, icon: icon || t.icon, ti, level: li + 1 })));

/** Sum of work-set volume over all finished sessions (kg). */
export function lifetimeVolume(sessions, bodyweight = 0) {
  return sessions.reduce((a, s) => (s.status === 'done' ? a + sessionStats(s, bodyweight).volume : a), 0);
}

/** cur = highest rank reached (null before the first), next = the one after (null at the top), pct = progress 0..1 from cur to next. */
export function rankFor(totalKg) {
  let i = -1;
  while (i + 1 < RANKS.length && totalKg >= RANKS[i + 1].kg) i++;
  const cur = i >= 0 ? RANKS[i] : null, next = RANKS[i + 1] || null;
  const from = cur ? cur.kg : 0;
  const pct = next ? Math.max(0, Math.min(1, (totalKg - from) / (next.kg - from))) : 1;
  return { index: i, cur, next, pct, toNext: next ? next.kg - totalKg : 0 };
}

/**
 * Weekly streak. A week (Monday start) counts when it has >= goal distinct workout days.
 * The current week never breaks the streak: if it is not met yet, counting starts from last week.
 * Sessions after `now` are ignored (wrong device clock / restored backup).
 * Returns { weeks, thisWeek (days so far), goal, met (this week reached the goal) }.
 */
/** Weekly goal as an integer 1..7; 3 when missing or unusable (also used when adopting stored/imported data). */
export const normGoal = (g) => { const n = Math.round(+g); return Number.isFinite(n) && n >= 1 ? Math.min(7, n) : 3; };
export function weekStreak(sessions, goal = 3, now = Date.now()) {
  goal = normGoal(goal);
  const days = {};
  for (const s of sessions) if (s.status === 'done' && s.startedAt <= now) (days[weekStart(s.startedAt)] ||= new Set()).add(ymd(s.startedAt));
  const n = (ws) => (days[ws] ? days[ws].size : 0);
  const cw = weekStart(now), thisWeek = n(cw), met = thisWeek >= goal;
  let weeks = met ? 1 : 0;
  for (let ws = weekStart(cw - 1); n(ws) >= goal; ws = weekStart(ws - 1)) weeks++; // cw - 1 = last moment of the previous week (DST-safe)
  return { weeks, thisWeek, goal, met };
}

/**
 * Rule-based recovery advice from recent sessions. Returns [{level:'rest'|'deload', msg}] (empty = nothing to flag).
 * Never changes data; shown as a hint on the Today screen.
 */
export function recoveryAdvice(sessions, now = Date.now()) {
  const done = sessions.filter((s) => s.status === 'done').sort((a, b) => b.startedAt - a.startedAt);
  const out = [];
  if (!done.length) return out;
  const day = 86400000;
  const days = new Set(done.map((s) => ymd(s.startedAt)));
  const ago = (n) => { const d = new Date(now); d.setDate(d.getDate() - n); return ymd(d.getTime()); }; // calendar days, not 24 h steps
  if (!days.has(ago(0)) && [1, 2, 3].every((n) => days.has(ago(n)))) out.push({ level: 'rest', key: 'rest3', msg: '최근 3일 연속 운동했어요. 오늘은 휴식도 좋은 선택이에요.' });
  const last3 = done.slice(0, 3).filter((s) => s.pre);
  if (last3.length >= 2 && last3.filter((s) => s.pre.fatigue >= 4 || s.pre.condition <= 2).length >= 2)
    out.push({ level: 'deload', key: 'fatigue', msg: '최근 운동에서 피로가 높거나 컨디션이 낮았어요. 이번엔 세트·중량을 줄인 디로드를 고려하세요.' });
  const weeks = new Set(done.filter((s) => s.startedAt <= now).map((s) => weekStart(s.startedAt)));
  let ws = weekStart(now), run = 0;
  if (!weeks.has(ws)) ws = weekStart(ws - 1); // this week may still come
  for (; weeks.has(ws); ws = weekStart(ws - 1)) run++;
  if (run >= 6 && !out.some((o) => o.level === 'deload'))
    out.push({ level: 'deload', key: 'sixWeeks', msg: '6주 연속으로 운동했어요. 가볍게 가는 디로드 주를 고려해 보세요.' });
  const sat = done.slice(0, 3).filter((s) => s.post?.satisfaction);
  if (sat.length === 3 && sat.every((s) => s.post.satisfaction <= 2) && !out.length)
    out.push({ level: 'deload', key: 'lowSat', msg: '최근 3회 만족도가 낮았어요. 루틴이나 강도를 점검해 보세요.' });
  return out;
}

// ---------- H4 muscle recovery (spec: docs/superpowers/specs/2026-12-08-h4-muscle-recovery-map-design.md) ----------
const HOUR = 3600e3;
/** Base recovery hours per muscle: large muscles 72 h, small 48 h. */
export const RECOVERY_BASE_H = { 가슴: 72, 등: 72, 대퇴사두: 72, 햄스트링: 72, 둔근: 72, 어깨: 48, 후면삼각근: 48, 이두: 48, 삼두: 48, 전완: 48, 종아리: 48, 복근: 48 };
/** Recovery-time factor for s sets: 0.75 up to 3 sets, 1.5 from 10, linear between. */
export const recoveryK = (s) => (s <= 3 ? 0.75 : s >= 10 ? 1.5 : 0.75 + ((s - 3) * 0.75) / 7);
/** Recovery duration (ms) of one load of s sets on muscle m. */
export const recoveryMs = (m, s) => RECOVERY_BASE_H[m] * recoveryK(s) * HOUR;
/** A timestamp usable for recovery: a finite number that makes a valid Date; otherwise null (Codex H4-03). */
export const usableTime = (t) => (typeof t === 'number' && Number.isFinite(t) && Number.isFinite(new Date(t).getTime()) ? t : null);
const MUSCLE_SET = new Set(MUSCLES);
/** Muscle credits for one exercise: each muscle once, primary (1) over secondary (0.5); junk labels dropped (H4-06, C4-04). */
export function muscleCredits(snap) {
  const list = (x) => (Array.isArray(x) ? x.filter((m) => typeof m === 'string' && MUSCLE_SET.has(m)) : []);
  const w = new Map();
  for (const m of list(snap?.secondary)) w.set(m, 0.5);
  for (const m of list(snap?.primary)) w.set(m, 1);
  return w;
}
/** Load events {t, s} per muscle from finished sessions. One per session and muscle, split where the group so far has
 *  fully recovered before the next set (H4-R3-01). Set time: doneAt; undated sets fall back to endedAt→startedAt, or
 *  startedAt→endedAt when the muscle also has dated sets in that session (H4-R3-02). */
export function recoveryEvents(sessions) {
  const ev = {};
  for (const sess of Array.isArray(sessions) ? sessions : []) {
    if (sess?.status !== 'done' || !Array.isArray(sess.exercises)) continue;
    const st = usableTime(sess.startedAt), en = usableTime(sess.endedAt);
    const per = new Map();
    for (const ex of sess.exercises) {
      if (!ex || ex.skipped || !Array.isArray(ex.sets)) continue;
      const sets = doneCounted(ex);
      if (!sets.length) continue;
      for (const [m, w] of muscleCredits(ex.snap)) {
        const a = per.get(m) || [];
        for (const x of sets) a.push({ t: usableTime(x.doneAt), w });
        per.set(m, a);
      }
    }
    for (const [m, arr] of per) {
      const mixed = arr.some((x) => x.t != null);
      const fb = mixed ? st ?? en : en ?? st;
      const pts = arr.map((x) => ({ t: x.t ?? fb, w: x.w })).filter((x) => x.t != null).sort((a, b) => a.t - b.t);
      let g = null;
      for (const p of pts) {
        if (g && p.t - g.t >= recoveryMs(m, g.s)) { (ev[m] ||= []).push(g); g = null; }
        if (!g) g = { t: p.t, s: 0 };
        g.t = p.t; g.s += p.w; // sorted: the latest set is the group's time
      }
      if (g) (ev[m] ||= []).push(g);
    }
  }
  return ev;
}
export const RECOVERY_WINDOW_MS = 5 * 24 * HOUR; // longest recovery is 72 h × 1.5 = 108 h
/** { [muscle]: { pct, fullInMs, last: {t, sets} | null } } for every muscle in MUSCLES, as of now. */
export function muscleRecovery(sessions, now = Date.now()) {
  const ev = recoveryEvents(sessions), out = {};
  for (const m of MUSCLES) {
    const list = (ev[m] || []).filter((e) => e.t >= now - RECOVERY_WINDOW_MS);
    let fat = 0, full = 0, last = null;
    for (const e of list) {
      const T = recoveryMs(m, e.s), rem = Math.min(1, e.s / 4) * Math.max(0, 1 - Math.max(0, now - e.t) / T);
      if (rem > 0) { fat += rem; full = Math.max(full, e.t + T - now); }
      if (!last || e.t > last.t) last = { t: e.t, sets: e.s };
    }
    const pct = full > 0 ? Math.min(99, Math.round((1 - Math.min(1, fat)) * 100)) : 100; // 100 only when fully recovered (H4-07)
    out[m] = { pct, fullInMs: full, last };
  }
  return out;
}
/** Colour band: 'bad' under 50, 'amber' under 80, else 'ok'. */
export const recoveryBand = (pct) => (pct < 50 ? 'bad' : pct < 80 ? 'amber' : 'ok');
/** Start-sheet warning: muscles under 80 %, lowest first. {shown: [{m, pct}] (max 3), more} or null (H4-R2-06). */
export function recoveryWarning(rec, muscles) {
  const ms = [...new Set((muscles || []).filter((m) => typeof m === 'string' && MUSCLE_SET.has(m)))];
  const low = ms.filter((m) => rec[m] && rec[m].pct < 80).map((m) => ({ m, pct: rec[m].pct })).sort((a, b) => a.pct - b.pct || MUSCLES.indexOf(a.m) - MUSCLES.indexOf(b.m));
  return low.length ? { shown: low.slice(0, 3), more: Math.max(0, low.length - 3) } : null;
}
/** Local calendar-day difference now − t (0 = today; negative = a future date). */
export function localDayDiff(t, now = Date.now()) {
  const a = new Date(t), b = new Date(now);
  return Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 86400000);
}

// ---------- H5: home workouts ----------
const posInt = (v) => Number.isSafeInteger(v) && v > 0;
/** Next-step exercise id for the card, or null (spec "다음 단계 카드"): a built-in source exercise in PROGRESSION whose target
 *  is in the library, a bodyweight / timed entry, an increase suggestion, and a last record that finished its whole
 *  prescription (ex.planned, saved by closeOut; missing or malformed → no card; Codex H5-13, H5-R2-10). */
export function progressionTarget(exerciseId, lib, library, mode, sug, lastEx, map = PROGRESSION) {
  const to = Object.hasOwn(map, exerciseId) ? map[exerciseId] : null;
  if (!to || !lib || lib.custom || !library || !Object.hasOwn(library, to)) return null;
  if (mode !== 'bodyweight' && mode !== 'time') return null;
  if (sug?.type !== 'increase' || !lastEx || !posInt(lastEx.planned)) return null;
  return doneWork(lastEx).length >= lastEx.planned ? to : null;
}
/** Repair H5 values in loaded / restored data without rejecting it (Codex H5-07, H5-R2-04, H5-R2-10, H5-R3-07, H5-R3-08).
 *  Every check looks at the type first, so one odd value never throws. Mutates d; returns true if anything changed. */
export function repairH5(d) {
  let ch = false;
  const set = (o, k, v) => { if (o[k] !== v) { o[k] = v; ch = true; } };
  const num = (v) => typeof v === 'number' && Number.isFinite(v);
  const timeTargets = (o) => { // 1..600 whole seconds, min <= max; a missing or non-number bound takes the default (Codex H5-CR-03)
    if (!o || typeof o !== 'object') return;
    const def = unitDefaults('time');
    const a = clampInt(num(o.repMin) ? o.repMin : def.repMin, 1, TIME_MAX), b = clampInt(num(o.repMax) ? o.repMax : def.repMax, 1, TIME_MAX);
    set(o, 'repMin', Math.min(a, b)); set(o, 'repMax', Math.max(a, b));
  };
  if (d.settings && typeof d.settings === 'object' && d.settings.place !== 'gym' && d.settings.place !== 'home') set(d.settings, 'place', 'gym');
  const lib = d.exercises && typeof d.exercises === 'object' ? d.exercises : {};
  const timed = (id) => typeof id === 'string' && Object.hasOwn(lib, id) && lib[id]?.mode === 'time';
  for (const e of Object.values(lib)) if (e?.mode === 'time') timeTargets(e);
  for (const r of Object.values(d.routines && typeof d.routines === 'object' ? d.routines : {}))
    for (const it of Array.isArray(r?.items) ? r.items : []) if (it && timed(it.exerciseId)) timeTargets(it);
  for (const s of Array.isArray(d.sessions) ? d.sessions : []) {
    for (const ex of Array.isArray(s?.exercises) ? s.exercises : []) {
      if (!ex || typeof ex !== 'object') continue;
      if ('planned' in ex && !posInt(ex.planned)) { delete ex.planned; ch = true; }
      const m = ex.snap?.mode;
      if (m === 'time') timeTargets(ex.snap);
      if (m !== 'time' && m !== 'spring') continue;
      const k = m === 'time' ? 'reps' : 'weight', max = m === 'time' ? TIME_MAX : SPRING_MAX;
      for (const st of Array.isArray(ex.sets) ? ex.sets : []) {
        if (!st || typeof st !== 'object') continue;
        if (m === 'time') set(st, 'weight', 0);
        if (m === 'spring' && 'pr' in st) { delete st.pr; ch = true; }
        if (!st.done) continue;
        const v = st[k];
        if (num(v) && v > 0) set(st, k, clampInt(v, 1, max));
        else { // never invent a second or a spring from null, 0 or less (Codex H5-R3-08, H5-CR-03); the set drops its PR and time too (H5-CR-05)
          set(st, 'done', false); set(st, k, null);
          if ('pr' in st) { delete st.pr; ch = true; }
          if ('doneAt' in st) { delete st.doneAt; ch = true; }
        }
      }
    }
  }
  return ch;
}
