import { S, uid, load, save, status, setErrorHandler, timer, exportJSON, importJSON, resetAll, restoreDefaults, storageUse, restoreCopy, NO_COPY } from './store.js';
import * as L from './logic.js';
import * as R from './session.js';
import { BODY, BODY_SIL, BODY_VIEW } from './body-paths.js';
import { FORM_IMG } from './form-images.js';
import { MUSCLES, EQUIPMENT } from './data.js';
import { icon } from './icons.js';
import { tr, tx, getLang, MONTHS_EN, guideText } from './i18n.js';
const EN = getLang() === 'en';

const { MODES, fmtNum, fmtTime, ymd } = L;
const $app = document.getElementById('app');
const $sheet = document.getElementById('sheet');
const $toast = document.getElementById('toast');
const BUILD = 'pp-v36'; // shown in Settings; keep in sync with sw.js VERSION
const DAYS_LONG_EN = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const DAYS = [tr('월'), tr('화'), tr('수'), tr('목'), tr('금'), tr('토'), tr('일')];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (v) => { const n = parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) ? n : NaN; };
const clamp = (n, a, b) => Math.min(b, Math.max(a, n));

const ui = {
  tab: 'today', inWorkout: false, routineId: null, sessionId: null, sheet: null,
  month: new Date(new Date().getFullYear(), new Date().getMonth(), 1).getTime(), day: null,
  period: '3m', metric: 'e1rm', progEx: null, setIdx: null,
  bwOpen: false, bwAll: false, // H3: bodyweight record list open / showing every record
  recSel: null, // H4: muscle selected on the recovery map
  hold: null, // H5: running hold timer { gen, sessionId, exId, setId, startAt, target, fired }; never saved
};

// ================= helpers =================
const active = () => S.sessions.find((s) => s.id === S.activeId && s.status === 'active') || null;
const nm = (e) => (EN ? e.name || e.ko : e.ko || e.name);
const exName = (e) => (EN ? esc(e.name || e.ko) : `${esc(e.ko)}<small class="en">${esc(e.name)}</small>`);
const snapName = (snap) => (EN ? esc(snap.name || snap.ko) : `${esc(snap.ko || snap.name)}<small class="en">${esc(snap.name)}</small>`);
const doneSets = (sess) => sess.exercises.reduce((a, e) => a + (e.skipped ? 0 : e.sets.filter((s) => s.done).length), 0);
const totalSets = (sess) => sess.exercises.reduce((a, e) => a + (e.skipped ? 0 : e.sets.length), 0);
const finished = () => S.sessions.filter((s) => s.status === 'done').sort((a, b) => b.startedAt - a.startedAt);
const fmtDate = (ts) => { const d = new Date(ts); const w = DAYS[(d.getDay() + 6) % 7]; return EN ? `${w}, ${MONTHS_EN[d.getMonth()]} ${d.getDate()}` : `${d.getMonth() + 1}월 ${d.getDate()}일 (${w})`; };
const fmtMD = (ts) => { const d = new Date(ts); return EN ? `${MONTHS_EN[d.getMonth()]} ${d.getDate()}` : `${d.getMonth() + 1}월 ${d.getDate()}일`; };
const fmtClock = (t) => (L.usableTime(t) == null ? '–' : new Date(t).toTimeString().slice(0, 5)); // a bad time from a backup shows a dash (H4-R2-01)
const fmtVol = (v) => (v >= 10000 ? (v / 1000).toFixed(1) + 't' : Math.round(v) + 'kg');
const range = (e) => `${e.repMin}~${e.repMax}`;
// ---- H5: units by mode (seconds live in reps, springs in weight) ----
const unitR = (m) => (m === 'time' ? tr('초') : tr('회'));
const unitKey = (m) => (m === 'time' ? 'sec' : 'rep');
const fmtLoad = (m, w) => (m === 'spring' ? (EN ? `${fmtNum(w ?? 0)} springs` : `스프링 ${fmtNum(w ?? 0)}개`) : `${fmtNum(w ?? 0)}kg`);
const fmtSet = (m, st) => (m === 'time' ? `${st.reps ?? '–'}${tr('초')}` : `${fmtLoad(m, st.weight)} × ${st.reps}${tr('회')}`);
const modeOf = (id) => S.exercises[id]?.mode;
const placeOf = (r) => (r?.place === 'home' ? 'home' : 'gym'); // a deleted routine counts as the gym (Codex H5-R2-01)
const curPlace = () => (S.settings.place === 'home' ? 'home' : 'gym');
const sessPlace = (s) => { const id = s?.routineId; return placeOf(typeof id === 'string' && Object.hasOwn(S.routines, id) ? S.routines[id] : null); }; // an odd id never throws (Codex H5-CR-01)
// Totals round DOWN and remaining amounts round UP, so nothing looks earned before it is (REV-C-008)
const fmtTon = (kg) => { const t = kg / 1000; return (t >= 100 ? Math.floor(t).toLocaleString('en-US') : String(Math.floor(kg / 100) / 10)) + 't'; };
const fmtLeft = (kg) => (kg < 1000 ? Math.ceil(kg) + 'kg' : (kg >= 100000 ? Math.ceil(kg / 1000).toLocaleString('en-US') : String(Math.ceil(kg / 100) / 10)) + 't');
const rankLabel = (r) => `${r.icon} ${tr(r.theme)} Lv.${r.level} · ${tr(r.name)}`;
const weekGoal = () => L.normGoal(S.settings.weekGoal);

// Home: lifetime-volume rank + weekly streak (C. motivation)
function motivationCard() {
  const total = L.lifetimeVolume(S.sessions, S.bodyLog);
  const r = L.rankFor(total), st = L.weekStreak(S.sessions, weekGoal());
  // D (pp-v20): rank emoji in a round badge, rank name big, "theme Lv.n" small under it
  // F: the whole card is a button that opens the level ladder (spans only: a button may not hold divs)
  return `<button class="card rank" data-a="openRanks">
    <span class="rk-top"><span class="rk-ic" aria-hidden="true">${r.cur ? r.cur.icon : '🏁'}</span>
      <span class="rk-name"><b>${r.cur ? tr(r.cur.name) : tr('첫 등급에 도전 중')}</b>${r.cur ? `<span class="mu small">${tr(r.cur.theme)} Lv.${r.cur.level}</span>` : ''}</span>
      <span class="streak">${st.weeks ? tr('🔥 {w}주 연속', { w: st.weeks }) : tr('🔥 Streak 시작 전')}</span></span>
    <span class="prog"><i style="width:${Math.floor(r.pct * 100)}%"></i></span>
    <span class="rk-sub mu small"><span>${r.next ? tr('누적 {t} · 다음: {n} {k}', { t: fmtTon(total), n: tr(r.next.name), k: fmtTon(r.next.kg) }) : tr('누적 {t} · 최고 등급 달성!', { t: fmtTon(total) })}</span><span>${tr('이번 주 {c}/{g}일', { c: st.thisWeek, g: st.goal })}</span></span>
  </button>`;
}

// F: level ladder sheet — all 20 ranks grouped by theme; reached ones ticked, the current one highlighted,
// the next one shows what is left. Thresholds are the same RANKS the home card uses.
function ranksHTML() {
  const total = L.lifetimeVolume(S.sessions, S.bodyLog), r = L.rankFor(total);
  const row = (k, i) => {
    const st = i < r.index ? 'done' : i === r.index ? 'cur' : i === r.index + 1 ? 'next' : 'future';
    const right = st === 'cur' ? `<span class="tag">${tr('지금')}</span>`
      : st === 'next' ? `<span class="tag">${tr('{k} 남음', { k: fmtLeft(r.toNext) })}</span>`
      : st === 'done' ? `<span class="ok" role="img" aria-label="${tr('달성')}">✓</span>` : '';
    return `<div class="row lad ${st}"><span class="rk-ic" aria-hidden="true">${k.icon}</span><div class="grow"><b>${tr(k.name)}</b><p class="mu small">Lv.${k.level} · ${fmtTon(k.kg)}</p></div>${right}</div>`;
  };
  return `<h3>${tr('등급 사다리')}</h3>
    <p class="mu small">${tr('완료한 운동의 작업 세트 무게 × 횟수를 모두 더한 값으로 등급이 올라가요. 기준 무게는 실제 무게의 대략값이에요.')}</p>
    <p class="lad-total">${tr('지금까지 {t}', { t: fmtTon(total) })}</p>
    ${L.RANK_THEMES.map((t, ti) => `<h2>${t.icon} ${tr(t.name)}</h2><div class="list grp">${L.RANKS.map((k, i) => (k.ti === ti ? row(k, i) : '')).join('')}</div>`).join('')}`;
}

// Finish summary: streak celebration + rank progress, comparing with/without this session.
// Streak is anchored to the week the session STARTED in, so a workout crossing Sunday midnight still celebrates (REV-C-003).
function motivationSummary(sid) {
  const sess = S.sessions.find((s) => s.id === sid); if (!sess) return '';
  const without = S.sessions.filter((s) => s.id !== sid), bw = S.bodyLog, at = sess.startedAt;
  const st = L.weekStreak(S.sessions, weekGoal(), at), st0 = L.weekStreak(without, weekGoal(), at);
  const r = L.rankFor(L.lifetimeVolume(S.sessions, bw)), r0 = L.rankFor(L.lifetimeVolume(without, bw));
  const streak = st.met && !st0.met ? `<b class="big-line">${tr('🔥 {w}주 연속 달성!', { w: st.weeks })}</b><p class="mu small">${tr('이번 주 목표 {g}일을 채웠어요', { g: st.goal })}</p>`
    : st.met ? `<b>${tr('🔥 {w}주 연속', { w: st.weeks })}</b><p class="mu small">${tr('이번 주 운동한 날: {c}일', { c: st.thisWeek })}</p>`
    : `<b>${tr('이번 주 {c}/{g}일', { c: st.thisWeek, g: st.goal })}</b><p class="mu small">${tr('{n}일 더 하면 {w}주 연속', { n: st.goal - st.thisWeek, w: st.weeks + 1 })}</p>`;
  const rank = r.index > r0.index ? `<b class="big-line">${tr('🎉 새 등급!')}</b><p>${rankLabel(r.cur)}</p>`
    : r.next ? `<p class="mu small">${tr('다음 등급 {n}까지 {k}', { n: tr(r.next.name), k: fmtLeft(r.toNext) })}</p>` : '';
  return `<section class="card cheer center">${streak}${rank}</section>`;
}

function toast(msg, kind = '') {
  $toast.textContent = msg; $toast.className = 'show ' + kind;
  clearTimeout(toast.t); toast.t = setTimeout(() => ($toast.className = ''), 2600);
}
setErrorHandler(() => toast(tr('저장 실패: 저장 공간이 부족합니다. 설정에서 백업 후 정리하세요.'), 'bad'));

// ================= audio / vibration / wake lock =================
let actx = null;
function unlockAudio() {
  // iOS 17+: a 'transient' audio session plays over (and briefly ducks) music from other apps / earphones.
  try { if (!actx && navigator.audioSession) navigator.audioSession.type = 'transient'; } catch (_) {}
  try { actx ||= new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') actx.resume(); } catch (_) {}
}
['pointerdown', 'keydown'].forEach((ev) => document.addEventListener(ev, unlockAudio, { passive: true }));
// Rest-over alarm: track-timer style "삑·삑·삑—" (square wave, two short beeps + one long). Volume 1–10 from Settings
// (default 6, chosen on the device test); 4 = the original loudness, higher levels go through a compressor so they get louder without clipping.
const alarmGain = () => (clamp(Math.round(S.settings.alarmVol ?? 6), 1, 10) / 10) * 0.9;
function beep() {
  if (!S.settings.sound || !actx) return;
  try {
    const peak = alarmGain();
    const comp = actx.createDynamicsCompressor();
    comp.threshold.value = -10; comp.ratio.value = 6; comp.attack.value = 0.003; comp.release.value = 0.1;
    comp.connect(actx.destination);
    [[0, 0.12], [0.3, 0.12], [0.6, 0.6]].forEach(([d, len]) => {
      const o = actx.createOscillator(), g = actx.createGain(), t0 = actx.currentTime + d;
      o.type = 'square'; o.frequency.value = 1568;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(peak, t0 + 0.008);
      g.gain.setValueAtTime(peak, t0 + len - 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + len);
      o.connect(g).connect(comp); o.start(t0); o.stop(t0 + len + 0.02);
    });
  } catch (_) {}
}
const buzz = (p) => { if (S.settings.vibrate && navigator.vibrate) try { navigator.vibrate(p); } catch (_) {} };
let wake = null;
async function wakeLock(on) {
  try {
    if (on && S.settings.wakeLock && 'wakeLock' in navigator && !wake && !document.hidden) {
      wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => (wake = null));
    } else if (!on && wake) { await wake.release(); wake = null; }
  } catch (_) { wake = null; }
}

// ---- messages that logic.js produces in Korean: rebuilt in English when needed ----
function sugMsg(g) {
  if (!EN) return g.msg;
  const w = (n) => (g.mode === 'spring' ? `${fmtNum(n)} springs` : fmtNum(n) + 'kg');
  return ({
    manual: 'Manual mode: no weight suggestions for this exercise.',
    tAll: `All sets hit ${g.repMax}s → try holding a little longer next time`,
    tAvg: `First set hit ${g.repMax}s and the average is close → try holding a little longer next time`,
    tForm: 'Top of range, but your form slipped → keep this time',
    tRir: 'Top of range, but RIR was low → keep this time',
    tBelow: `Under ${g.repMin}s → fill this time first`,
    tAim: `Aim for ${g.repMax}s on every set`,
    tMax: 'Keep it · this is the longest time you can record',
    sMax: 'Keep it · this is the most springs',
    all: `All sets hit the top of the range, RIR OK → try ${w(g.to)}`,
    avg: `First set hit the top and the average is close, RIR OK → try ${w(g.to)}`,
    form: `Top of range, but your form slipped → stay at ${w(g.to)}`,
    rir: `Top of range, but RIR was low → stay at ${w(g.to)}`,
    reduce: `Below the rep floor twice in a row → drop to ${w(g.to)}`,
    below: `Below the rep floor → stay at ${w(g.to)} and fill the reps`,
    aim: `Stay at ${w(g.to)} · aim for the top of the range on every set`,
  })[g.why] || g.msg;
}
function advMsg(a) {
  if (!EN) return a.msg;
  return ({
    rest3: 'You trained 3 days in a row. A rest day is a good call today.',
    fatigue: 'Recent sessions showed high fatigue or low condition. Consider a lighter deload session.',
    sixWeeks: 'Six straight weeks of training. Consider an easier deload week.',
    lowSat: 'Your last 3 sessions felt unsatisfying. Review the routine or the intensity.',
  })[a.key] || a.msg;
}

// ================= session engine =================
const lastHist = (exerciseId, mode) => L.history(S.sessions, exerciseId, mode, S.activeId);
const lastRec = (exerciseId, mode) => L.historyWithSession(S.sessions, exerciseId, mode, S.activeId)[0]; // { ex, sess } or undefined

const newSet = (type, weight, reps, rir) => R.newSet(uid(), type, weight, reps, rir);
const buildExercise = (exerciseId, cfg) => R.buildExercise(S.exercises[exerciseId], exerciseId, cfg, lastHist(exerciseId, S.exercises[exerciseId].mode)[0], uid);

function startSession(routineId, o) {
  if (active()) { ui.inWorkout = true; ui.sheet = null; ui.startDraft = null; ui.pickCtx = null; return render(); } // started in another tab (REV-B-002)
  const r = S.routines[routineId];
  if (!r || !r.items.length) return toast(tr('루틴에 운동이 없습니다. 먼저 운동을 추가하세요.'), 'bad');
  // o.plan: today's list from the start sheet (swapped / skipped there, the routine itself is untouched)
  const items = (o.plan || r.items).filter((i) => !i.skipped && S.exercises[i.exerciseId]);
  if (!items.length) return toast(o.plan ? tr('운동을 하나 이상 남겨 두세요') : tr('루틴의 운동 정보를 찾을 수 없습니다.'), 'bad');
  // a draft made before another tab switched an exercise between seconds and reps must not start (Codex H5-R3-05)
  if (o.plan && staleDraft(o.plan)) { ui.sheet = null; ui.startDraft = null; render(); return toast(tr('운동 설정이 바뀌어 다시 열어 주세요'), 'bad'); }
  const fit = L.fitToTime(items, o.minutes, 40, modeOf);
  const sess = {
    id: uid(), routineId, routineName: r.name, startedAt: Date.now(), endedAt: null, status: 'active',
    pre: { condition: o.cond, fatigue: o.fat }, post: null, pain: [], curEx: 0, timeLimit: o.minutes || 0,
    exercises: fit.items.map((i) => { const ex = buildExercise(i.exerciseId, i); if (i.from) ex.replacedFrom = i.from; return ex; }),
  };
  ui.startDraft = null;
  S.sessions.push(sess); S.activeId = sess.id; S.timer = null; save();
  ui.inWorkout = true; ui.setIdx = null; ui.sheet = null; ui.focusPanel = true;
  wakeLock(true);
  if (fit.removedSets || fit.dropped.length) toast(tr('{m}분 제한: 세트 {s}개 감소', { m: o.minutes, s: fit.removedSets }) + (fit.dropped.length ? tr(', 운동 {d}개 제외', { d: fit.dropped.length }) : ''));
  render();
}

// stale when today's exercise or the routine's own one (swapped away, maybe swapped back later) changed unit elsewhere (Codex H5-CR-06)
const unitMoved = (id, unit) => unit && S.exercises[id] && unit !== unitKey(modeOf(id));
const staleDraft = (plan) => plan.some((p) => (!p.skipped && unitMoved(p.exerciseId, p.unit)) || unitMoved(p.base?.exerciseId, p.baseUnit));
function selectedSet(ex) {
  if (ui.setIdx != null && ex.sets[ui.setIdx]) return ui.setIdx;
  const i = ex.sets.findIndex((s) => !s.done);
  return i >= 0 ? i : -1;
}
// H2 set types: label in the set column, name in the panel / timer, and the "last time" comparison group
const setGroup = (s) => (L.isMain(s) ? 'main' : s.type);
const TYPE_LETTER = { warmup: 'W', drop: 'D', failure: 'F' };
const setLabel = (sets, i) => TYPE_LETTER[sets[i].type] || sets.slice(0, i + 1).filter((s) => s.type === 'work').length;
const setName = (sets, i) => ({ warmup: tr('워밍업 세트'), drop: tr('드롭 세트'), failure: tr('실패 세트') })[sets[i].type] || `${tr('세트')} ${setLabel(sets, i)}`;
function prevFor(ex, idx) {
  const st = ex.sets[idx];
  const rec = lastRec(ex.exerciseId, ex.snap.mode);
  if (!rec) return null;
  const sess = rec.sess;
  const grp = setGroup(st);
  // main sets compare with that session's first entry (as before); drop/warm-up sets with every matching entry,
  // because the same exercise can appear twice and the drop may be in the second one (IR-04)
  const entries = grp === 'main' ? [rec.ex] : sess.exercises.filter((x) => x.exerciseId === ex.exerciseId && !x.skipped && x.snap.mode === ex.snap.mode);
  const list = entries.flatMap((x) => x.sets).filter((s) => s.done && setGroup(s) === grp && s.reps > 0);
  const k = ex.sets.slice(0, idx).filter((s) => setGroup(s) === grp).length;
  const hit = list[k] || (grp === 'main' && list.length ? list[list.length - 1] : null); // more sets than last time: compare with last time's final set
  if (!hit) return null;
  return { ...hit, date: `${new Date(sess.startedAt).getMonth() + 1}/${new Date(sess.startedAt).getDate()}` };
}
// "지난번 22.5kg × 10 · 12/1": the heaviest work set of the last finished session with this exercise
// (every entry of it in that session: the same exercise can appear twice, REV-B-005)
function lastLine(e) {
  const rec = lastRec(e.id, e.mode);
  if (!rec) return tr('기록 없음');
  const sess = rec.sess;
  const sets = sess.exercises.filter((x) => x.exerciseId === e.id && !x.skipped && x.snap.mode === e.mode).flatMap(L.doneWork);
  const time = e.mode === 'time'; // H5: the longest hold, not the heaviest set (Codex H5-18)
  const top = sets.reduce((a, s) => (time ? s.reps > a.reps : (s.weight ?? 0) > (a.weight ?? 0)) ? s : a);
  const d = new Date(sess.startedAt), md = `${d.getMonth() + 1}/${d.getDate()}`;
  if (time) return `${tr('지난번')} ${top.reps}${tr('초')} · ${md}`;
  const w = e.mode === 'bodyweight' ? (top.weight > 0 ? `${tr('맨몸')} + ${fmtNum(top.weight)}kg` : tr('맨몸')) : fmtLoad(e.mode, top.weight); // REV-B-006
  return `${tr('지난번')} ${w} × ${top.reps} · ${md}`;
}
function suggestionFor(ex) {
  const h = lastHist(ex.exerciseId, ex.snap.mode);
  return L.suggest(h, { repMin: ex.snap.repMin, repMax: ex.snap.repMax, rir: ex.snap.rir, inc: ex.snap.inc, ladder: ladderOf(ex), mode: ex.snap.mode }, L.ruleOf(ex.snap));
}

const ladderOf = (ex) => (ex.snap.mode === 'perHand' && S.settings.dumbbells?.length ? S.settings.dumbbells : null);
/** A library exercise's default plan: sets, rep range, RIR, rest. */
const itemDefaults = (ex) => ({ sets: ex.sets, repMin: ex.repMin, repMax: ex.repMax, rir: ex.rir, rest: ex.rest });
const restFor = (ex, st) => R.restFor(ex, st, S.settings.warmupRest);
function completeSet(ex, idx) {
  const st = ex.sets[idx], sess = active();
  if (!st || st.done) return; // never re-complete a finished set (doneAt, PR, carry, drop transition would rerun)
  // H5: a running hold on this very set writes its seconds first; a hold on any other set is dropped unwritten (Codex H5-R3-01)
  if (ui.hold) { const h = holdTarget(); if (h && h.st === st) { st.reps = holdSecs(); st.touched = true; } ui.hold = null; }
  const bad = R.setInvalid(ex, st);
  if (bad) return toast(bad === 'reps' ? (ex.snap.mode === 'time' ? tr('초를 입력하세요') : tr('반복수를 입력하세요')) : ex.snap.mode === 'spring' ? tr('스프링 개수를 입력하세요') : tr('중량을 입력하세요'), 'bad');
  if (ex.snap.mode === 'bodyweight' && st.weight == null) st.weight = 0;
  R.clampDone(ex, st); // H5: seconds 1..600, springs 1..20, whole numbers
  st.done = true; st.doneAt = Date.now();
  st.pr = R.isPR(S.sessions, sess, ex, st);
  if (st.pr) { toast(tr('개인 최고 기록 달성!'), 'pr'); buzz([40, 60, 40]); }
  R.carryWeight(ex, idx);
  const sess2 = active(), i = sess2.exercises.indexOf(ex);
  const go = R.afterSet(sess2, ex, idx);
  if (go.select != null) { // a drop set straight after: no rest, and an earlier countdown must not ring during it
    S.timer = null;
    if (ui.sheet?.type === 'timer') ui.sheet = null;
    ui.setIdx = go.select; ui.focusPanel = true;
    save(); render(); return;
  }
  if (go.rest) timer.start(restFor(ex, st), nm(ex.snap), false);
  if (go.next >= 0) sess2.curEx = go.next;
  if (go.superset) toast(tr('슈퍼세트 · 바로 다음 운동으로'));
  // full-screen timer: close it when the workout moves to another exercise (or this one is finished)
  if (ui.sheet?.type === 'timer' && (sess2.curEx !== i || selectedSet(ex) < 0)) ui.sheet = null;
  ui.setIdx = null; ui.focusPanel = true;
  save(); render();
}

/** After editing a completed set: PR marks of this exercise again, without a new cheer (H5-R2-09). */
const recheck = (ex) => { const s = active(); if (s) R.recheckPR(S.sessions, s, ex); };
const ckHTML = (st) => (st.done ? (L.isPRSet(st) ? 'PR' : icon('check')) : '');

function finishSession(post) {
  const sess = active(); if (!sess) return null;
  // copy BEFORE closeOut: a failed save must bring the undone sets back too, or a retry would shrink `planned` (Codex H5-R2-02)
  const before = JSON.stringify(sess), prevId = S.activeId, prevTimer = S.timer;
  R.closeOut(sess);
  sess.status = 'done'; sess.endedAt = Date.now(); sess.post = post;
  S.activeId = null; S.timer = null;
  if (!save()) {
    // Storage full / blocked: keep the workout open exactly as it was, never claim it was saved.
    Object.assign(sess, JSON.parse(before)); S.activeId = prevId; S.timer = prevTimer;
    return { error: true };
  }
  ui.inWorkout = false; wakeLock(false);
  return sess;
}

// ================= rendering: shell =================
const NAV = [['today', 'Today', tr('오늘')], ['routines', 'Routines', tr('루틴')], ['history', 'History', tr('기록')], ['progress', 'Progress', tr('성장')], ['settings', 'Settings', tr('설정')]];

// Themes (pp-v23): css/apple.css is the default look, css/iron.css replaces it, css/light.css sits on top of apple.css,
// css/pink.css (princess) sits on top of light.css.
// index.html applies the saved theme before the first paint with the same rule; this keeps it in step afterwards
// (setting changed, backup restored, another tab).
const THEMES = ['apple', 'iron', 'light', 'pink'];
const themeOf = () => (THEMES.includes(S.settings.theme) ? S.settings.theme : 'apple');
let themeOn = null;
function applyTheme() {
  const t = themeOf();
  if (t === themeOn) return;
  themeOn = t;
  const lit = t === 'light' || t === 'pink';
  const on = { apple: t !== 'iron', iron: t === 'iron', light: lit, pink: t === 'pink' };
  for (const k of THEMES) { const l = document.getElementById('th-' + k); if (l) l.media = on[k] ? 'all' : 'not all'; }
  document.documentElement.dataset.theme = t;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'pink' ? '#fff0f6' : lit ? '#f2f2f7' : '#121417');
  document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', lit ? 'light' : 'dark');
}

// The set-type sheet remembers session / exercise / set ids. Find that set again (another tab may have changed the
// workout); exactly one match, still undone, on the current exercise → keep the sheet and point the selection at it.
function typeTarget() {
  const sh = ui.sheet, s = active();
  if (sh?.type !== 'setType' || !s || s.id !== sh.sessId || (S.meta?.restoreId ?? null) !== sh.gen) return null;
  const ex = cur(); if (!ex || ex.skipped || ex.id !== sh.exId || s.exercises.filter((e) => e.id === sh.exId).length !== 1) return null;
  const hits = ex.sets.flatMap((st, idx) => (st.id === sh.setId ? [idx] : []));
  return hits.length === 1 ? { ex, idx: hits[0], st: ex.sets[hits[0]] } : null;
}
function reconcileTypeSheet() {
  if (ui.sheet?.type !== 'setType') return;
  const t = typeTarget();
  if (t && !t.st.done && ui.inWorkout) ui.setIdx = t.idx;
  else { ui.sheet = null; ui.setIdx = null; }
}

// ---- H5 hold timer: counts up on a timed set. Bound to the restore generation, session, exercise entry and set (Codex H5-04);
// gone as soon as any of them changes, the set is done, or the panel shows another set. ----
function holdTarget() {
  const h = ui.hold, s = active();
  if (!h || !s || !ui.inWorkout || s.id !== h.sessionId || (S.meta?.restoreId ?? null) !== h.gen) return null;
  const ex = cur(); if (!ex || ex.id !== h.exId || ex.skipped || ex.snap.mode !== 'time') return null;
  const st = ex.sets.find((x) => x.id === h.setId);
  return st && !st.done && ex.sets[selectedSet(ex)] === st ? { ex, st } : null;
}
const holdSecs = () => clamp(Math.floor((Date.now() - ui.hold.startAt) / 1000), 1, L.TIME_MAX);
function holdHTML(ex, st) {
  if (st.done) return '';
  const on = ui.hold && holdTarget()?.st === st;
  return on ? `<button class="btn primary big hold on" data-a="holdStop"><b id="hold">${fmtTime(Math.min(L.TIME_MAX, (Date.now() - ui.hold.startAt) / 1000))}</b> · ${tr('멈춤')}</button>`
    : `<button class="btn big hold" data-a="holdStart">${icon('play')} ${tr('타이머 시작')}</button>`;
}
function holdTick() { // numbers only, never a full render: focus and scroll stay (Claude C4-04)
  if (!ui.hold) return;
  const h = holdTarget(), box = document.getElementById('holdBox');
  if (!h) { ui.hold = null; holdRedraw(); return; }
  const sec = Math.floor((Date.now() - ui.hold.startAt) / 1000);
  const el = document.getElementById('hold'); if (el) el.textContent = fmtTime(Math.min(sec, L.TIME_MAX));
  if (!ui.hold.fired && ui.hold.target > 0 && sec >= ui.hold.target) { ui.hold.fired = true; if (!document.hidden) { beep(); buzz([200, 100, 200]); } }
  if (sec >= L.TIME_MAX) holdCap();
}
/** Redraw only the hold button and the selected set's numbers: a note being typed or an open sheet stays as it is
 *  (Codex H5-CR-08, H5-CR-09). With no workout on screen any more, the stale button goes. */
function holdRedraw() {
  const box = document.getElementById('holdBox');
  const ex = ui.inWorkout && active() ? cur() : null, i = ex ? selectedSet(ex) : -1, st = i >= 0 ? ex.sets[i] : null;
  if (box) box.innerHTML = st ? holdHTML(ex, st) : '';
  if (!st) return;
  const cell = document.querySelector('.srow.sel .cur'); if (cell) cell.innerHTML = setCur(st, ex.snap.mode);
  const inp = document.querySelector('[data-c=rInput]'); if (inp && document.activeElement !== inp) inp.value = st.reps ?? '';
}
// 600 s reached: store it and stop, without a full render that would rebuild an open finish sheet (Codex H5-CR-09)
function holdCap() { const h = holdTarget(); if (h) { h.st.reps = L.TIME_MAX; h.st.touched = true; save(); } ui.hold = null; holdRedraw(); }

/** The saved data could not be read: show nothing but a way to take it out. */
function lockedView() {
  ui.sheet = null; ui.inWorkout = false; $sheet.innerHTML = '';
  $app.innerHTML = `<main class="pg"><div class="advice"><b>${tr('저장된 데이터를 읽지 못했어요')}</b><p>${tr('기록은 지우거나 덮어쓰지 않고 그대로 두었어요. 원본을 파일로 내보내 보관해 주세요. 읽지 못하는 동안에는 앱을 쓸 수 없어요.')}</p></div>
    <button class="btn primary big" data-a="exportRaw">${tr('원본 파일로 내보내기')}</button></main>`;
}
function render() {
  if (status.locked != null) return lockedView();
  applyTheme();
  if (ui.hold && !holdTarget()) ui.hold = null;
  const sc = document.querySelector('main')?.scrollTop || 0;
  if (ui.sheet?.type === 'timer' && !timerOpenable()) ui.sheet = null; // workout/timer gone (e.g. finished in another tab)
  reconcileTypeSheet();
  // the workout ended elsewhere (another tab): its sheets would read a workout that is gone
  const sh = ui.sheet;
  if (sh && !active() && (['finish', 'pain', 'exlist', 'alt', 'plate', 'saveFail'].includes(sh.type) || (['picker', 'exedit'].includes(sh.type) && ui.pickCtx?.startsWith('session-')))) ui.sheet = null;
  // start sheet no longer valid: the routine was deleted or a workout started in another tab (REV-B-001/002)
  if (ui.startDraft && (!S.routines[ui.startDraft.rid] || active())) { ui.sheet = null; ui.startDraft = null; ui.pickCtx = null; ui.parentEx = null; }
  else if (ui.startDraft && staleDraft(ui.startDraft.plan)) { ui.sheet = null; ui.startDraft = null; ui.pickCtx = null; toast(tr('운동 설정이 바뀌어 다시 열어 주세요'), 'bad'); } // Codex H5-R3-05
  let body;
  if (ui.inWorkout && active()) body = workoutView();
  else {
    ui.inWorkout = false;
    body = ({ today: todayView, routines: routinesView, history: historyView, progress: progressView, settings: settingsView }[ui.tab])();
  }
  const inW = ui.inWorkout;
  $app.innerHTML = `<main class="${inW ? 'wo' : 'pg'}">${status.memoryOnly ? tr('<div class="banner bad">이 브라우저는 저장소를 막고 있어 새로고침하면 기록이 사라집니다.</div>') : ''}${body}</main>
  ${inW ? '' : `<nav>${NAV.map(([k, en, ko]) => `<button data-a="tab" data-id="${k}" class="${ui.tab === k ? 'on' : ''}" aria-label="${en}">${icon(k)}<span>${en}</span><em>${ko}</em></button>`).join('')}</nav>`}`;
  const m = document.querySelector('main'); if (m) m.scrollTop = sc;
  if (ui.focusPanel) { ui.focusPanel = false; revealPanel(); }
  renderSheet();
  const lad = document.getElementById('ladder'), on = lad?.querySelector('.on');
  if (lad && on) lad.scrollLeft = on.offsetLeft - lad.clientWidth / 2 + on.clientWidth / 2;
  fillPersist();
  tick(true);
}
// Scroll so the current-set panel sits just above the (fixed) timer bar, measured, not guessed.
// If the panel is taller than the visible area, keep its bottom (the "세트 완료" button) in view.
function revealPanel() {
  const m = document.querySelector('main'), pn = document.querySelector('.panel') || document.querySelector('.ex .card.center') || document.querySelector('.exhead');
  if (!m || !pn) return;
  const barH = document.getElementById('tbar')?.offsetHeight || 0;
  const mr = m.getBoundingClientRect(), r = pn.getBoundingClientRect();
  const top = mr.top + 6, bottom = mr.bottom - barH - 8;
  if (r.bottom > bottom) m.scrollTop += r.bottom - bottom;          // bring the complete button above the bar
  const r2 = pn.getBoundingClientRect();
  if (r2.top < top && r2.height <= bottom - top) m.scrollTop -= top - r2.top; // whole panel fits: show its top too
}
async function fillPersist() {
  const el = document.getElementById('persist'); if (!el) return;
  let t = tr('저장소 상태를 확인할 수 없는 브라우저예요. 주기적으로 JSON 백업을 하세요.');
  try {
    if (status.memoryOnly) t = tr('저장소: 사용할 수 없음 — 이 브라우저는 저장을 막고 있어요. 새로고침하면 기록이 사라집니다.');
    else if (navigator.storage?.persisted) t = (await navigator.storage.persisted()) ? tr('저장소: 영구 보존이 허용되어 있어요 (브라우저가 임의로 지우지 않아요).') : tr('저장소: 브라우저가 공간이 부족하면 지울 수 있어요. 홈 화면에 추가하고 주기적으로 JSON 백업을 하세요.');
    else t = tr('저장소: 이 기기의 브라우저에 저장 중이에요. 영구 보존 여부는 이 브라우저에서 확인할 수 없어요. 주기적으로 JSON 백업을 하세요.');
  } catch (_) {}
  const again = document.getElementById('persist'); if (again) again.textContent = t;
}

// ================= Today =================
// add-on sessions of one place: Today passes the switch, a running workout its own routine's place (Codex H5-14)
const addons = (place) => S.routineOrder.filter((id) => S.routines[id]?.addon && S.routines[id].items.length && placeOf(S.routines[id]) === place);
function nextRoutineId(place = curPlace()) { // the rotation runs within one place (H5)
  const order = S.routineOrder.filter((id) => S.routines[id] && !S.routines[id].addon && placeOf(S.routines[id]) === place);
  if (!order.length) return null;
  const last = finished().find((s) => order.includes(s.routineId));
  if (!last) return order[0];
  return order[(order.indexOf(last.routineId) + 1) % order.length];
}
/** Before the storage is full (then new sets can't be saved): say so while there is still time to back up. */
function fullHTML() {
  const n = storageUse(); if (n == null || n < 80) return '';
  const c = storageUse(':before-restore'); // the copy kept before a restore can be half of it: name it, or workouts get deleted for nothing (S33-CR-04)
  return `<div class="advice" id="full"><b>${tr('저장 공간이 거의 찼어요')}</b><p>${tr('약 {n}% 썼어요. 가득 차면 새 기록을 저장할 수 없어요. 설정에서 JSON 백업을 먼저 내보낸 뒤, 기록 탭에서 오래된 운동을 지워 주세요.', { n })}${c >= 10 ? ' ' + tr('백업을 복원할 때 남겨 둔 복사본이 전체 공간의 약 {c}%를 차지해요.', { c }) : ''}</p></div>`;
}
function todayView() {
  const a = active();
  const now = Date.now(), ws = L.weekStart(now);
  const week = finished().filter((s) => s.startedAt >= ws);
  const wk = week.reduce((acc, s) => { const t = L.sessionStats(s, S.bodyLog); acc.v += t.volume; acc.s += t.sets; return acc; }, { v: 0, s: 0 });
  const place = curPlace(), adPlace = a ? sessPlace(a) : place; // a running workout keeps its own add-ons (Codex H5-14)
  const next = nextRoutineId(place);
  const last = finished()[0];
  const d = new Date();
  const wd = (d.getDay() + 6) % 7;
  // D (pp-v20): iOS-style large title "오늘" with the date as a small caption above it
  return `<div class="home"><header class="top"><div><p class="cap">${EN ? `${DAYS_LONG_EN[wd]}, ${fmtMD(d)}` : `${fmtMD(d)} ${DAYS[wd]}요일`}</p><h1>${tr('오늘')}</h1></div></header>
  ${motivationCard()}
  ${a ?`<section class="card resume"><div><b>${tr('진행 중인 운동')}</b><p class="mu">${esc(a.routineName)} · ${tr('{d}/{n}세트 · {c} 시작', { d: doneSets(a), n: totalSets(a), c: fmtClock(a.startedAt) })}</p></div><button class="btn primary" data-a="resume">${tr('이어하기')}</button></section>` : ''}
  ${fullHTML()}${L.recoveryAdvice(S.sessions).map((r) => `<div class="advice ${r.level}"><b>${r.level === 'deload' ? termBtn('deload', tr('디로드 제안')) : tr('휴식 제안')}</b><p>${esc(advMsg(r))}</p></div>`).join('')}
  <section class="week">
    <div><span class="big">${week.length}</span><span class="mu">${tr('이번 주 운동')}</span></div>
    <div><span class="big">${wk.s}</span><span class="mu">${tr('완료 세트')}</span></div>
    <div><span class="big">${fmtVol(wk.v)}</span>${termBtn('volume', tr('총 볼륨'), tr('총 볼륨'), 'mu')}</div>
  </section>
  <div class="seg place" role="group" aria-label="${tr('운동 장소')}">${[['gym', tr('헬스장')], ['home', tr('집')]].map(([k, n]) => `<button class="${place === k ? 'on' : ''}" data-a="setPlace" data-id="${k}" aria-pressed="${place === k}">${n}</button>`).join('')}</div>
  <h2>${tr('루틴 선택')}</h2>
  <div class="list grp">${S.routineOrder.filter((id) => !S.routines[id].addon && placeOf(S.routines[id]) === place).map((id) => { const r = S.routines[id]; return `<button class="row routine ${id === next ? 'next' : ''}" data-a="openStart" data-id="${esc(id)}" ${a ? 'disabled' : ''}>
      <div><b>${esc(r.name)}</b><p class="mu">${esc(tx(r.desc || ''))} · ${r.items.length}${tr('종목 · 약')} ${Math.round(L.estimateSec(r.items, 40, modeOf) / 60)}${tr('분')}</p></div>
      ${id === next ? tr('<span class="tag">다음 순서</span>') : icon('chev')}</button>`; }).join('') || (place === 'home' ? tr('<p class="empty">집 루틴이 없습니다. 루틴 탭에서 만들거나 설정의 \'기본 운동 다시 넣기\'를 누르세요.</p>') : tr('<p class="empty">루틴이 없습니다. Routines 탭에서 새 루틴을 만드세요.</p>'))}</div>
  ${addons(adPlace).length ? `<h2>${tr('추가 세션')}</h2><div class="list grp">${addons(adPlace).map((id) => { const r = S.routines[id]; return `<button class="row routine addon" data-a="${a ? 'addAddon' : 'openStart'}" data-id="${esc(id)}"><div><b>${esc(r.name)}</b><p class="mu">${esc(tx(r.desc || ''))} · ${r.items.length}${tr('종목 · 약')} ${Math.round(L.estimateSec(r.items, 40, modeOf) / 60)}${tr('분')}</p></div><span class="tag">${a ? tr('진행 중인 운동에 추가') : tr('따로 하기')}</span></button>`; }).join('')}</div>` : ''}
  ${a ? tr('<p class="mu small">진행 중인 운동을 끝내면 새 운동을 시작할 수 있습니다.</p>') : ''}
  ${last ? `<h2>${tr('최근 운동')}</h2><div class="list grp"><button class="row" data-a="openSession" data-id="${esc(last.id)}"><div><b>${esc(last.routineName)}</b><p class="mu">${fmtDate(last.startedAt)} · ${fmtVol(L.sessionStats(last, S.bodyLog).volume)}</p></div>${icon('chev')}</button></div>` : tr('<p class="empty">아직 기록이 없습니다. 루틴을 선택해 첫 운동을 시작하세요.<br>첫 운동에서는 중량을 직접 입력하고, 다음부터 지난 기록이 자동으로 채워집니다.</p>')}</div>`;
}

// ================= H6 glossary =================
// Texts must match what the code really does: e1rm, setVolume, isCounted/isMain, afterSet, recoveryAdvice (spec §1).
const TERMS = {
  rir: { t: tr("RIR (여유 반복)"), p: [
    tr("세트를 끝냈을 때 몇 회 더 할 수 있었는지예요. 2는 '2회쯤 더 할 수 있었다', 0은 '더는 못 했다'는 뜻이에요."),
    tr("숫자가 미리 골라져 있으면 누르지 않아도 그 값이 기록돼요(보통 목표 RIR). 실제와 다르면 바꿔 주세요. 증량 제안을 켠 운동은 이 값을 봐요."),
    tr("버티는 운동은 '몇 초 더 버틸 수 있었는지'를 느낌으로 골라 주세요. 세트 줄의 @2는 RIR 2예요."),
  ] },
  warmup: { t: tr("워밍업 세트 (W)"), p: [
    tr("본 세트 전에 가볍게 몸을 푸는 세트예요. 운동 기록의 볼륨, 완료 세트 수, 신기록에는 들어가지 않아요. 운동 중 진행 표시(예: 1/6세트)에는 들어가요."),
  ] },
  drop: { t: tr("드롭 세트 (D)"), p: [
    tr("앞 세트를 끝내고 무게를 낮춰 쉬지 않고 바로 이어서 하는 세트예요. 볼륨과 세트 수에는 들어가고, 신기록과 증량 제안에는 들어가지 않아요."),
  ] },
  failure: { t: tr("실패 세트 (F)"), p: [
    tr("더는 못 할 때까지 하는 세트예요. RIR은 0으로 기록되고, 볼륨과 신기록에 모두 들어가요."),
  ] },
  superset: { t: tr("슈퍼세트"), p: [
    tr("두 운동을 번갈아 하는 방법이에요. 첫 운동 세트 뒤에는 쉬지 않고 둘째 운동으로 넘어가고, 둘째 운동 뒤에 쉬어요."),
  ] },
  e1rm: { t: tr("추정 1RM"), p: [
    tr("딱 한 번 들 수 있는 최대 무게를 계산으로 추정한 값이에요. 직접 들어 본 기록이 아니에요."),
    tr("무게 × (1 + 반복 ÷ 30)으로 계산해요. 예: 60kg × 10회 → 80kg. 12회를 넘는 세트는 정확하지 않아 계산하지 않아요."),
    tr("덤벨은 한 손 무게로, 맨몸 운동은 체중을 빼고 추가한 무게로만 계산해요. 추가한 무게가 없으면 표에는 '–'로 나오고 그래프에는 0으로 그려져요. 보조 무게를 쓰는 어시스트 머신에서는 맞지 않으니 참고하지 마세요."),
  ] },
  volume: { t: tr("볼륨"), p: [
    tr("무게 × 반복을 모두 더한 값이에요. 60kg × 10회를 3세트 하면 1,800kg이에요."),
    tr("덤벨처럼 한 손 무게로 적는 운동은 양손을 더해 2배로 세요. 맨몸 운동은 기록한 체중을 더해요. 시간·스프링 운동과 워밍업 세트는 들어가지 않아요. 보조 무게를 쓰는 어시스트 머신은 보조 무게로 계산되니 참고하지 마세요."),
  ] },
  deload: { t: tr("디로드"), p: [
    tr("피로를 풀려고 며칠에서 한 주쯤 일부러 가볍게 하는 기간이에요. 평소보다 무게나 세트 수를 줄여요."),
    tr("최근 피로·컨디션·만족도 기록이나 몇 주 연속으로 운동했는지를 보고 제안해요. 꼭 따라야 하는 건 아니에요."),
  ] },
};
const termIds = (ids) => String(ids ?? '').split(',').filter((k) => Object.hasOwn(TERMS, k));
/** A term on the page: the word itself is the button; opens the `term` sheet. `html` is trusted markup, `name` its plain text. */
const termBtn = (ids, name, html = name, cls = '') => `<button class="tb ${cls}" data-a="term" data-id="${ids}" aria-label="${tr('{t} 설명', { t: name })}">${html}${icon('info')}</button>`;
const termText = (id, head) => `${head ? `<h4>${TERMS[id].t}</h4>` : ''}${TERMS[id].p.map((x) => `<p>${x}</p>`).join('')}`;
/** Inside a sheet: unfolds in place, because opening another sheet would drop what is typed. */
const termTip = (sh, title, ids) => `<details class="tip" data-i="tip" ${sh.tip ? 'open' : ''}><summary>${icon('info')}<span>${title}</span></summary><div class="terms">${ids.map((id) => termText(id, ids.length > 1)).join('')}</div></details>`;

// ================= Workout =================
function workoutView() {
  const s = active();
  const ci = clamp(s.curEx, 0, s.exercises.length - 1); s.curEx = ci;
  const ex = s.exercises[ci];
  const done = doneSets(s), total = totalSets(s);
  const pct = total ? Math.round((done / total) * 100) : 0;
  const lib = S.exercises[ex.exerciseId];
  const sel = selectedSet(ex);
  const sug = ex.skipped ? null : suggestionFor(ex);
  const hist = lastHist(ex.exerciseId, ex.snap.mode);
  const md = ex.snap.mode, nextId = sug ? L.progressionTarget(ex.exerciseId, lib, S.exercises, md, sug, hist[0]) : null; // H5 next step
  const anyHistOtherMode = !hist.length && S.sessions.some((x) => x.status === 'done' && x.exercises.some((e) => e.exerciseId === ex.exerciseId && e.snap.mode !== ex.snap.mode));
  return `<header class="wtop">
    <button class="icon-btn" data-a="exitWorkout" aria-label="${tr('닫기 (기록은 저장됨)')}">${icon('down')}</button>
    <div class="wtitle"><b>${esc(s.routineName)}</b><span class="mu" id="elapsed">${fmtTime((Date.now() - s.startedAt) / 1000)}</span></div>
    <button class="btn small" data-a="openFinish">${tr('종료')}</button></header>
  <div class="prog"><i style="width:${pct}%"></i></div>
  <div class="strip" role="tablist"><button class="chip lst" data-a="openExList" aria-label="${tr('운동 목록 · 순서 변경 · 추가')}">${icon('list')}</button>${s.exercises.map((e, i) => { const d = e.sets.filter((x) => x.done).length; const cls = e.skipped ? 'skip' : d === e.sets.length && d ? 'full' : d ? 'part' : ''; return `<button class="chip ${i === ci ? 'on' : ''} ${cls} ${e.link ? 'lnk' : ''}" data-a="selEx" data-id="${i}" aria-label="${i + 1}. ${esc(nm(e.snap))}">${i + 1}</button>`; }).join('')}</div>
  <section class="ex">
    <div class="exhead"><h2>${snapName(ex.snap)}</h2>
      <p class="target">${ex.snap.primary.map((m) => esc(tx(m))).join(', ')}${ex.snap.secondary.length ? `<span class="dim"> +${ex.snap.secondary.map((m) => esc(tx(m))).join(', ')}</span>` : ''} · ${ex.sets.filter(L.isMain).length}×${range(ex.snap)}${md === 'time' ? tr('초 · 휴식') : tr('회 · 휴식')} ${esc(ex.snap.rest)}${tr('초')} <span class="tag">${tx(MODES[ex.snap.mode])}</span></p></div>
    ${ex.skipped ? `<div class="card center"><p class="mu">${tr('이 운동은 건너뛰었습니다.')}</p><button class="btn" data-a="unskip">${tr('건너뛰기 취소')}</button></div>` : `
    ${nextId ? `<div class="sug increase next"><div><b>${tr('다음 단계')}</b><p>${esc(EN ? `Next step: try ${nm(S.exercises[nextId])}` : `다음 단계: ${nm(S.exercises[nextId])}(으)로 바꿔 보세요`)}</p></div><button class="btn small" data-a="openNext">${tr('바꾸기')}</button></div>`
      : sug && (sug.type === 'increase' || sug.type === 'reduce') ? `<div class="sug ${sug.type}"><div><b>${md === 'time' ? tr('목표 달성') : sug.type === 'increase' ? tr('증량 제안') : tr('중량 조정 제안')}</b><p>${esc(sugMsg(sug))}</p></div>${sug.to == null ? '' : `<button class="btn small" data-a="applySug">${ex.sugApplied ? tr('적용됨') : tr('적용')}</button>`}</div>` : ''}
    ${sel >= 0 ? setPanel(ex, sel) : `<div class="card center"><p><b>${tr('모든 세트 완료')}</b></p>${s.exercises.some((e, i) => i > ci && !e.skipped && e.sets.some((x) => !x.done)) ? tr('<button class="btn primary big" data-a="nextEx">다음 운동</button>') : tr('<button class="btn primary big" data-a="openFinish">운동 마무리</button>') + addonButtons(s)}</div>`}
    <div class="sets" role="list" aria-label="${tr('세트 목록')}"><div class="shead" aria-hidden="true"><span>${tr('세트')}</span><span>${tr('지난 기록')}</span><span>${tr('이번 세트')}</span><span></span></div>${ex.sets.map((st, i) => setRow(ex, st, i, sel)).join('')}</div>
    ${sug && (sug.type === 'hold' || sug.type === 'manual') ? `<p class="mu small nohist"><b>${sug.type === 'manual' ? tr('수동 모드') : tr('이번엔 유지')}</b> · ${esc(sugMsg(sug))}</p>` : ''}
    ${!sug ? `<p class="mu small nohist">${anyHistOtherMode ? tr('운동 방식(중량 기준)이 바뀌어 지난 기록과 비교하지 않습니다.') : md === 'time' ? tr('지난 기록이 없습니다. 초를 입력하거나 타이머를 쓰면 다음 운동부터 기준이 됩니다.') : md === 'spring' ? tr('지난 기록이 없습니다. 스프링 개수를 입력하면 다음 운동부터 기준이 됩니다.') : tr('지난 기록이 없습니다. 중량을 직접 입력하면 다음 운동부터 기준이 됩니다.')}</p>` : ''}
    <div class="tools">
      <button class="btn" data-a="addSet">${icon('plus')} ${tr('세트')}</button>
      <button class="btn" data-a="delSet" ${ex.sets.length < 2 ? 'disabled' : ''}>${icon('minus')} ${tr('세트')}</button>
      ${R.warmKind(ex.snap, S.exercises[ex.exerciseId], ex.exerciseId) ? `<button class="btn" data-a="calcWarm">${tr('워밍업 계산')}</button>` : ''}
      <button class="btn" data-a="skipEx">${tr('건너뛰기')}</button></div>`}
    <details class="acc" ${ui.guideOpen ? 'open' : ''} data-i="guide"><summary>${tr('자세 가이드')}</summary>${lib ? guideHTML(lib) : tr('<p class="mu">운동 정보가 삭제되었습니다.</p>')}</details>
    <details class="acc"><summary>${tr('메모 · 컨디션')}</summary>
      <textarea data-i="note" rows="3" placeholder="${tr('이 운동 메모 (세팅, 느낀 점)')}">${esc(ex.note)}</textarea>
      <label class="check"><input type="checkbox" data-c="formBreak" ${ex.formBreak ? 'checked' : ''}> ${tr('자세가 흔들렸어요')} <span class="mu small">${tr('(증량 제안에서 제외)')}</span></label>
      <div class="tools"><button class="btn" data-a="openPain">${tr('통증/불편함 기록')} ${s.pain.length ? `(${s.pain.length})` : ''}</button></div></details>
    <div class="tools">
      <button class="btn" data-a="openAlt">${icon('swap')} ${tr('대체 운동')}</button>
      ${ex.snap.mode === 'total' ? `<button class="btn" data-a="openPlate">${tr('플레이트 계산')}</button>` : ''}
      <button class="btn" data-a="nextEx" ${ci >= s.exercises.length - 1 ? 'disabled' : ''}>${tr('다음')} ${icon('chev')}</button></div>
  </section>
  <div class="tbar" id="tbar">${ui.sheet?.type === 'timer' ? '' : timerBarHTML()}</div>`;
}

// add-on sessions not yet appended to this workout
function addonButtons(s) {
  return addons(sessPlace(s)).filter((id) => !(s.addons || []).includes(id)).map((id) => `<button class="btn big" data-a="addAddon" data-id="${esc(id)}">${icon('plus')} ${tr('{n} 세션 추가', { n: esc(S.routines[id].name) })}</button>`).join('');
}
/** H7: start and end pictures, built-in exercises only. Lazy: nothing is fetched before the guide is opened. */
function formFigure(e) {
  const f = !e.custom && Object.hasOwn(FORM_IMG, e.id) && FORM_IMG[e.id];
  if (!f) return '';
  return `<div class="fimg">${f.map((src, i) => `<figure><img src="${src}" loading="lazy" alt="${esc(tr(i ? '{n} 끝 자세' : '{n} 시작 자세', { n: nm(e) }))}"><figcaption>${i ? tr('끝') : tr('시작')}</figcaption></figure>`).join('')}</div>`;
}
function guideHTML(e) {
  const rows = [[tr('기구 세팅'), guideText(e, 'setup')], [tr('올바른 자세'), guideText(e, 'form')], [tr('호흡'), guideText(e, 'breath')], [tr('반복 속도'), guideText(e, 'tempo')], [tr('자주 하는 실수'), guideText(e, 'mistakes')]].filter((r) => r[1]);
  const alts = (e.alts || []).map((id) => S.exercises[id]).filter(Boolean);
  return `${formFigure(e)}${muscleFigure(e)}<dl class="guide">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}${alts.length ? `<dt>${tr('대체 운동')}</dt><dd>${alts.map((a) => esc(nm(a))).join(' · ')}</dd>` : ''}</dl>`;
}

// springs: the English dictionary maps the Korean counter 개 to nothing, so springs name their own unit (Codex H5-CR-14)
const sprU = () => (EN ? 'springs' : '개'), sprN = (n) => `${fmtNum(n)}${EN ? ' springs' : '개'}`;
const setCur = (st, m) => (m === 'time' ? `${st.reps || '–'}<i>${tr('초')}</i>` : `${st.weight != null ? `${fmtNum(st.weight)}<i>${m === 'spring' ? (EN ? ' springs' : '개') : 'kg'}</i>` : '<i>–</i>'} × ${st.reps || '–'}`) + (st.rir != null ? `<i> @${esc(st.rir)}</i>` : '');
function setRow(ex, st, i, sel) {
  const p = prevFor(ex, i);
  // two buttons side by side (a button cannot hold another): the set number opens the type menu, the rest selects the set
  return `<div class="srow ${st.done ? 'done' : ''} ${i === sel ? 'sel' : ''} ${esc(st.type)}" role="listitem">
    <button class="sn" data-a="setType" data-id="${i}" aria-label="${esc(setName(ex.sets, i))} · ${tr('세트 종류')}">${setLabel(ex.sets, i)}</button>
    <button class="srest" data-a="selSet" data-id="${i}"><span class="prev">${p ? (ex.snap.mode === 'time' ? `${p.reps}${tr('초')}` : `${fmtNum(p.weight)}×${p.reps}`) : '–'}</span>
    <span class="cur">${setCur(st, ex.snap.mode)}</span>
    <span class="ck">${ckHTML(st)}</span></button></div>`;
}

// the button sits inside the span: a button directly under .rir would take the first number's rounded corner (apple.css)
const rirLab = () => `<span class="rirlab"><button class="tb" data-a="term" data-id="rir" aria-label="${tr('{t} 설명', { t: 'RIR' })}"><span>RIR${icon('info')}</span><small>${tr('여유 반복')}</small></button></span>`;
function setPanel(ex, idx) {
  const st = ex.sets[idx];
  const step = ex.snap.inc;
  const p = prevFor(ex, idx);
  const m = ex.snap.mode, bw = m === 'bodyweight', time = m === 'time', spring = m === 'spring';
  const lastHTML = p ? (st.weight === p.weight && st.reps === p.reps
      ? `<div class="last same" role="status"><span>${tr('지난번')}</span><b>${fmtSet(m, p)}</b><em>${tr('지난번과 같음')}</em></div>`
      : `<button class="last" data-a="useLast" aria-label="${tr('지난번')} ${fmtSet(m, p)} ${tr('적용')}"><span>${tr('지난번')}</span><b>${fmtSet(m, p)}</b><em>${tr('탭해서 적용')}</em></button>`)
      : `<div class="last none" title="${tr('오늘 무게가 다음 기준이 돼요')}"><span>${tr('지난번')}</span><b>${tr('기록 없음')}</b></div>`;
  return `<div class="panel">
    <div class="phead"><div class="pl">${setName(ex.sets, idx)}${p?.date ? `<small class="mu">${tr('· 지난번')} ${p.date}</small>` : ''}</div>${lastHTML}</div>
    <div class="duo${time ? ' one' : ''}">
      ${time ? '' : `<div class="stepper"><button class="step" data-a="wStep" data-id="-1" aria-label="${spring ? tr('스프링 감소') : tr('중량 감소')}">${icon('minus')}</button>
        <label class="val"><input data-c="wInput" inputmode="${spring ? 'numeric' : 'decimal'}" value="${st.weight != null ? fmtNum(st.weight) : ''}" placeholder="${bw ? '0' : '–'}" aria-label="${spring ? tr('스프링 개수') : tr('중량 kg')}"><span>${spring ? tr('개 · 스프링') : `kg · ${tx(MODES[m])}`}</span></label>
        <button class="step" data-a="wStep" data-id="1" aria-label="${spring ? tr('스프링 증가') : tr('중량 증가')}">${icon('plus')}</button></div>`}
      <div class="stepper small"><button class="step" data-a="rStep" data-id="-1" aria-label="${time ? tr('시간 감소') : tr('반복 감소')}">${icon('minus')}</button>
        <label class="val"><input data-c="rInput" inputmode="numeric" value="${st.reps ?? ''}" aria-label="${time ? tr('시간(초)') : tr('반복수')}"><span>${unitR(m)}</span></label>
        <button class="step" data-a="rStep" data-id="1" aria-label="${time ? tr('시간 증가') : tr('반복 증가')}">${icon('plus')}</button></div>
    </div>
    ${time ? `<div id="holdBox">${holdHTML(ex, st)}</div>` : ''}
    ${ladderOf(ex) ? `<div class="ladder" id="ladder" role="listbox" aria-label="${tr('보유 덤벨 무게 선택')}">${[...new Set(ladderOf(ex))].sort((a, b) => a - b).map((w) => `<button class="chip ${st.weight === w ? 'on' : ''}" data-a="pickW" data-id="${esc(w)}" role="option" aria-selected="${st.weight === w}">${fmtNum(w)}</button>`).join('')}</div>` : ''}
    ${st.type === 'failure' ? `<div class="rir">${rirLab()}<span class="rirfail">${tr('실패 · RIR 0')}</span></div>` : `<div class="rir">${rirLab()}${[0, 1, 2, 3, 4].map((v) => `<button class="chip ${st.rir === v ? 'on' : ''}" data-a="setRir" data-id="${v}">${v === 4 ? '4+' : v}</button>`).join('')}</div>`}
    ${st.done ? `<button class="btn big" data-a="uncomplete">${tr('완료 취소')}</button>` : `<div class="restrow"><span class="mu">${tr('이 세트 휴식')}</span><button class="chip" data-a="restAdj" data-id="-15" aria-label="${tr('휴식 15초 감소')}">−15</button><b>${esc(restFor(ex, st))}${tr('초')}</b><button class="chip" data-a="restAdj" data-id="15" aria-label="${tr('휴식 15초 증가')}">+15</button></div><button class="btn primary big" data-a="complete">${ex.link || active().exercises[active().exercises.indexOf(ex) - 1]?.link ? tr('세트 완료 · 슈퍼세트') : tr('세트 완료')}</button>`}
    </div>`;
}

// ---- timer bar ----
const RING = 2 * Math.PI * 22;
function timerBarHTML() {
  const t = S.timer;
  const warn = `<button class="info" data-a="timerInfo" aria-label="${tr('타이머 알림 제한 안내')}">${icon('info')}</button>`;
  if (!t) return `<div class="tidle"><span class="mu">${tr('세트를 완료하면 휴식 타이머가 자동으로 시작됩니다')}</span>${warn}</div>`;
  const rem = timer.remaining();
  return `<div class="tmr ${rem === 0 ? 'end' : ''}"><button class="tring" data-a="openTimer" tabindex="-1" aria-hidden="true">${ringSVG(rem, t, 46)}</button>
    <button class="tt" data-a="openTimer" aria-label="${tr('전체 화면 타이머 열기')}"><b id="tleft">${fmtTime(rem)}</b><span class="mu small" id="tlabel">${esc(timerLabel(rem, t))}</span></button>
    <div class="tbtn"><button data-a="tAdj" data-id="-15" aria-label="${tr('15초 감소')}">−15</button><button data-a="${t.paused ? 'tResume' : 'tPause'}" aria-label="${t.paused ? tr('재개') : tr('일시정지')}">${icon(t.paused ? 'play' : 'pause')}</button><button data-a="tReset" aria-label="${tr('초기화')}">${icon('reset')}</button><button data-a="tAdj" data-id="15" aria-label="${tr('15초 추가')}">+15</button><button data-a="tStop" aria-label="${tr('건너뛰기')}">${icon('skip')}</button></div></div>
  <button class="tinfo" data-a="timerInfo">${tr('잠금 중에는 알림이 울리지 않아요 · 자세히')}</button>`;
}
const ringSVG = (rem, t, size) => `<svg class="ringsvg" viewBox="0 0 52 52" width="${size}" height="${size}"><circle cx="26" cy="26" r="22" class="bg"/><circle cx="26" cy="26" r="22" class="fg" id="ring" stroke-dasharray="${RING}" stroke-dashoffset="${RING * (1 - rem / Math.max(1, t.duration))}"/></svg>`;
const timerLabel = (rem, t) => (rem === 0 ? tr('휴식 끝 ') + (timer.overtime() ? '+' + fmtTime(timer.overtime()) : '') : t.label || tr('휴식')) + (t.paused ? tr(' · 일시정지') : '');
const timerOpenable = () => !!(ui.inWorkout && active() && S.timer);
// Full-screen rest timer (a sheet of type 'timer'): big countdown, next-set weight/reps, pause, ±15s,
// and once the rest is over a "세트 완료" button so the workout can go on from here.
function timerFullHTML() {
  const t = S.timer, rem = timer.remaining(), ex = cur(), sel = selectedSet(ex), st = sel >= 0 && !ex.skipped ? ex.sets[sel] : null;
  const setNo = st ? setName(ex.sets, sel) : tr('모든 세트 완료');
  const w = st ? (st.weight != null ? fmtNum(st.weight) : '–') : '', m = ex.snap.mode; // H5: ± and units by mode (Claude C4-03)
  return `<div class="tfull ${rem === 0 ? 'end' : ''}">
    <h3>${snapName(ex.snap)}</h3><p class="mu tnext">${tr('다음')} · ${setNo}</p>
    <div class="tbig">${ringSVG(rem, t, 240)}<div class="tbigtxt"><b id="tleft">${fmtTime(rem)}</b><span class="mu" id="tlabel">${esc(timerLabel(rem, t))}</span></div></div>
    ${st ? `<div class="tnextset">
      ${m === 'time' ? '' : `<div class="stepper"><button class="step" data-a="wStep" data-id="-1" aria-label="${m === 'spring' ? tr('스프링 감소') : tr('중량 감소')}">${icon('minus')}</button><span class="val"><b>${w}</b><span>${m === 'spring' ? sprU() : 'kg'}</span></span><button class="step" data-a="wStep" data-id="1" aria-label="${m === 'spring' ? tr('스프링 증가') : tr('중량 증가')}">${icon('plus')}</button></div>`}
      <div class="stepper small"><button class="step" data-a="rStep" data-id="-1" aria-label="${m === 'time' ? tr('시간 감소') : tr('반복 감소')}">${icon('minus')}</button><span class="val"><b>${st.reps || '–'}</b><span>${unitR(m)}</span></span><button class="step" data-a="rStep" data-id="1" aria-label="${m === 'time' ? tr('시간 증가') : tr('반복 증가')}">${icon('plus')}</button></div></div>` : ''}
    <div class="tfbtn"><button class="btn" data-a="tAdj" data-id="-15" aria-label="${tr('15초 감소')}">−15</button><button class="btn" data-a="${t.paused ? 'tResume' : 'tPause'}" aria-label="${t.paused ? tr('재개') : tr('일시정지')}">${icon(t.paused ? 'play' : 'pause')}</button><button class="btn" data-a="tAdj" data-id="15" aria-label="${tr('15초 추가')}">+15</button></div>
    ${rem === 0 && st && !st.done ? `<button class="btn primary big" data-a="complete">${tr('세트 완료')}</button>` : ''}
  </div>`;
}
let lastShown = null;
function tick(force) {
  if (status.locked != null) return;
  const el = document.getElementById('tleft');
  const t = S.timer;
  const el2 = document.getElementById('elapsed');
  const s = active();
  if (el2 && s) el2.textContent = fmtTime((Date.now() - s.startedAt) / 1000);
  holdTick();
  if (!t) return;
  const rem = timer.remaining();
  if (rem === 0 && !t.paused && !t.fired) {
    t.fired = true; save();
    if (timer.overtime() <= 5 && !document.hidden) { beep(); buzz([200, 100, 200]); toast(tr('휴식 끝! 다음 세트를 시작하세요'), 'pr'); }
    if (ui.sheet?.type === 'timer') renderSheet(); // shows the "세트 완료" button right away
    else if (document.getElementById('tbar')) document.getElementById('tbar').innerHTML = timerBarHTML();
    return;
  }
  if (!el) return;
  if (!force && lastShown === rem + ':' + t.paused + ':' + (rem === 0 ? timer.overtime() : 0)) return;
  lastShown = rem + ':' + t.paused + ':' + (rem === 0 ? timer.overtime() : 0);
  el.textContent = fmtTime(rem);
  const ring = document.getElementById('ring');
  if (ring) ring.setAttribute('stroke-dashoffset', RING * (1 - rem / Math.max(1, t.duration)));
  const lab = document.getElementById('tlabel');
  if (lab) lab.textContent = timerLabel(rem, t);
  document.querySelector('.tmr, .tfull')?.classList.toggle('end', rem === 0);
}
setInterval(() => tick(false), 250);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) {
    // a redraw would empty what is typed in an open sheet: then only the numbers move
    if (ui.inWorkout) wakeLock(true);
    if (ui.inWorkout && !ui.sheet) render(); else tick(true);
    // H3: the bodyweight form shows "today": after midnight, redraw it unless the user is typing in it (Codex H3-R08)
    const bw = document.getElementById('bwIn');
    // H4-R2-04 / R3-03: a typed (or focused) weight is never thrown away; otherwise redraw and put a muscle's focus back
    if (!ui.inWorkout && bw && bw.dataset.day !== todayKey() && document.activeElement !== bw && bw.value === bw.defaultValue) {
      const f = document.activeElement?.closest?.('[data-a="recMuscle"]');
      render();
      if (f) document.querySelector(`[data-a="recMuscle"][data-id="${CSS.escape(f.dataset.id)}"][data-v="${f.dataset.v}"]`)?.focus({ preventScroll: true });
    } else if (!ui.inWorkout) recPaint();
  }
});

// ================= Routines =================
function routinesView() {
  if (ui.routineId && S.routines[ui.routineId]) return routineEditor(S.routines[ui.routineId]);
  return `<header class="top lg"><h1>Routines</h1><button class="btn small" data-a="newRoutine">${icon('plus')} ${tr('새 루틴')}</button></header>
  <div class="list grp">${S.routineOrder.map((id) => { const r = S.routines[id]; return `<button class="row" data-a="openRoutine" data-id="${esc(id)}"><div><b>${esc(r.name)}</b>${placeOf(r) === 'home' ? ` <span class="tag">${tr('집')}</span>` : ''}<p class="mu">${esc(tx(r.desc || ''))} · ${r.items.length}${tr('종목')}</p><p class="mu small">${r.items.slice(0, 4).map((i) => esc(S.exercises[i.exerciseId] ? nm(S.exercises[i.exerciseId]) : '?')).join(' · ')}${r.items.length > 4 ? ' …' : ''}</p></div>${icon('chev')}</button>`; }).join('') || tr('<p class="empty">루틴이 없습니다.</p>')}</div>
  <h2>${tr('운동 라이브러리')}</h2>
  <div class="list grp"><button class="row" data-a="openLib"><div><b>${tr('운동 정보 보기 · 편집')}</b><p class="mu">${Object.keys(S.exercises).length}${tr('개 운동 · 직접 만든 운동')} ${Object.values(S.exercises).filter((e) => e.custom).length}${tr('개')}</p></div>${icon('chev')}</button></div>`;
}
function routineEditor(r) {
  return `<header class="top"><button class="icon-btn" data-a="backRoutines" aria-label="${tr('뒤로')}">${icon('back')}</button><h1>${tr('루틴 편집')}</h1><button class="btn small danger" data-a="delRoutine">${tr('삭제')}</button></header>
  <label class="field">${tr('이름')}<input data-c="rName" value="${esc(r.name)}" maxlength="40"></label>
  <label class="field">${tr('설명')}<input data-c="rDesc" value="${esc(tx(r.desc || ''))}" maxlength="60"></label>
  <label class="lab">${tr('장소')}</label><div class="seg small" role="group" aria-label="${tr('장소')}">${[['gym', tr('헬스장')], ['home', tr('집')]].map(([k, n]) => `<button class="${placeOf(r) === k ? 'on' : ''}" data-a="rPlace" data-id="${k}" aria-pressed="${placeOf(r) === k}">${n}</button>`).join('')}</div>
  <label class="check"><input type="checkbox" data-c="rAddon" ${r.addon ? 'checked' : ''}> ${tr('추가 세션')} <span class="mu small">${tr('(다른 운동 끝에 붙여서 하는 루틴 · 순서 로테이션에서 제외)')}</span></label>
  <h2>${tr('운동')} ${r.items.length}${tr('개')} <span class="mu small">${tr('· 약')} ${Math.round(L.estimateSec(r.items, 40, modeOf) / 60)}${tr('분')}</span></h2>
  <div class="list grp">${r.items.map((it, i) => { const e = S.exercises[it.exerciseId]; return `<div class="row item"><div class="grow" data-a="editItem" data-id="${i}"><b>${e ? exName(e) : tr('삭제된 운동')}</b><p class="mu">${it.sets} × ${it.repMin}~${it.repMax}${modeOf(it.exerciseId) === 'time' ? tr('초 · RIR') : tr('회 · RIR')} ${esc(it.rir)} ${tr('· 휴식')} ${it.rest}${tr('초')}</p></div>
    <div class="mv"><button data-a="itemUp" data-id="${i}" ${i === 0 ? 'disabled' : ''} aria-label="${tr('위로')}">${icon('up')}</button><button data-a="itemDown" data-id="${i}" ${i === r.items.length - 1 ? 'disabled' : ''} aria-label="${tr('아래로')}">${icon('down')}</button><button data-a="itemDel" data-id="${i}" aria-label="${tr('삭제')}">${icon('x')}</button></div></div>`; }).join('') || tr('<p class="empty">운동을 추가하세요.</p>')}</div>
  <button class="btn primary big" data-a="addToRoutine">${icon('plus')} ${tr('운동 추가')}</button>
  <p class="mu small center">${tr('루틴을 수정해도 이미 저장된 운동 기록은 바뀌지 않습니다.')}</p>`;
}

// ================= History =================
function historyView() {
  if (ui.sessionId) return sessionDetail();
  const all = finished();
  const m = new Date(ui.month), y = m.getFullYear(), mo = m.getMonth();
  const first = new Date(y, mo, 1), startOff = (first.getDay() + 6) % 7, dim = new Date(y, mo + 1, 0).getDate();
  const byDay = {};
  for (const s of all) (byDay[ymd(s.startedAt)] ||= []).push(s);
  let cells = '';
  for (let i = 0; i < startOff; i++) cells += '<i></i>';
  for (let d = 1; d <= dim; d++) {
    const key = `${y}-${L.pad(mo + 1)}-${L.pad(d)}`, n = byDay[key]?.length || 0;
    cells += `<button class="day ${n ? 'has' : ''} ${ui.day === key ? 'sel' : ''} ${key === ymd(Date.now()) ? 'today' : ''}" data-a="pickDay" data-id="${key}" ${n ? '' : 'tabindex="-1"'}>${d}${n ? '<b></b>' : ''}</button>`;
  }
  const list = ui.day ? byDay[ui.day] || [] : all.filter((s) => { const d = new Date(s.startedAt); return d.getFullYear() === y && d.getMonth() === mo; });
  const monthCount = all.filter((s) => { const d = new Date(s.startedAt); return d.getFullYear() === y && d.getMonth() === mo; }).length;
  return `<header class="top lg"><h1>History</h1></header>
  <section class="cal"><div class="calh"><button class="icon-btn" data-a="calMonth" data-id="-1" aria-label="${tr('이전 달')}">${icon('back')}</button><b>${EN ? `${MONTHS_EN[mo]} ${y}` : `${y}년 ${mo + 1}월`} <span class="mu">· ${tr('{n}회', { n: monthCount })}</span></b><button class="icon-btn" data-a="calMonth" data-id="1" aria-label="${tr('다음 달')}">${icon('chev')}</button></div>
  <div class="cg">${DAYS.map((d) => `<span>${d}</span>`).join('')}${cells}</div></section>
  ${ui.day ? `<p class="mu small">${ui.day} <button class="link" data-a="pickDay" data-id="">${tr('전체 보기')}</button></p>` : ''}
  <div class="list grp">${list.map((s) => { const t = L.sessionStats(s, S.bodyLog); return `<button class="row" data-a="openSession" data-id="${esc(s.id)}"><div><b>${esc(s.routineName)}</b> ${t.prs ? `<span class="tag pr">PR ${t.prs}</span>` : ''}<p class="mu">${fmtDate(s.startedAt)} ${fmtClock(s.startedAt)} · ${Math.round(t.durationSec / 60)}${tr('분 ·')} ${t.sets}${tr('세트 ·')} ${fmtVol(t.volume)}</p></div>${icon('chev')}</button>`; }).join('') || `<p class="empty">${all.length ? tr('이 기간에 기록이 없습니다.') : tr('아직 완료한 운동이 없습니다.')}</p>`}</div>`;
}
function sessionDetail() {
  const s = S.sessions.find((x) => x.id === ui.sessionId);
  if (!s) { ui.sessionId = null; return historyView(); }
  const t = L.sessionStats(s, S.bodyLog);
  return `<header class="top"><button class="icon-btn" data-a="backHistory" aria-label="${tr('뒤로')}">${icon('back')}</button><h1>${esc(s.routineName)}</h1><button class="btn small danger" data-a="delSession" data-id="${esc(s.id)}">${tr('삭제')}</button></header>
  <p class="mu">${fmtDate(s.startedAt)} ${fmtClock(s.startedAt)} – ${s.endedAt == null ? '' : fmtClock(s.endedAt)}</p>
  <section class="week"><div><span class="big">${Math.round(t.durationSec / 60)}${tr('분')}</span><span class="mu">${tr('운동 시간')}</span></div><div><span class="big">${t.sets}</span><span class="mu">${tr('완료 세트')}</span></div><div><span class="big">${fmtVol(t.volume)}</span>${termBtn('volume', tr('총 볼륨'), tr('총 볼륨'), 'mu')}</div></section>
  ${s.pre ? `<p class="mu small">${tr('운동 전 컨디션')} ${esc(s.pre.condition)}${tr('/5 · 피로도')} ${esc(s.pre.fatigue)}/5${s.timeLimit ? ` ${tr('· 시간 제한')} ${esc(s.timeLimit)}${tr('분')}` : ''}${s.post?.satisfaction ? ` ${tr('· 만족도')} ${esc(s.post.satisfaction)}/5` : ''}</p>` : ''}
  ${s.post?.note ? `<p class="note">${esc(s.post.note)}</p>` : ''}
  ${(s.pain || []).length ? `<div class="card warn"><b>${tr('통증/불편함')}</b>${s.pain.map((p) => `<p>${esc(p.part)} ${tr('· 강도')} ${esc(p.level)}/3${p.note ? ' · ' + esc(p.note) : ''}</p>`).join('')}</div>` : ''}
  <button class="btn small tball" data-a="term" data-id="rir,e1rm,warmup,drop,failure">${tr('용어 설명')} ${icon('info')}</button>
  ${s.exercises.map((e) => `<section class="card"><h3>${snapName(e.snap)} <span class="tag">${tx(MODES[e.snap.mode])}</span></h3>${e.skipped ? tr('<p class="mu">건너뜀</p>') : setTable(e)}${e.note ? `<p class="note">${esc(e.note)}</p>` : ''}${e.formBreak ? tr('<p class="mu small">자세 흔들림 표시됨</p>') : ''}</section>`).join('')}`;
}

// one exercise's sets in the history detail; columns by mode (Claude C4-02)
function setTable(e) {
  const m = e.snap.mode, pr = (st) => (L.isPRSet(st) ? ' <b class="pr">PR</b>' : ''), rows = (f) => e.sets.map((st, i) => `<tr class="${esc(st.type)}"><td>${setLabel(e.sets, i)}</td>${f(st)}</tr>`).join('');
  if (m === 'time') return `<table class="tbl"><tr><th>${tr('세트')}</th><th>${tr('시간')}</th><th>RIR</th></tr>${rows((st) => `<td>${esc(st.reps)}${tr('초')}${pr(st)}</td><td>${esc(st.rir ?? '–')}</td>`)}</table>`;
  if (m === 'spring') return `<table class="tbl"><tr><th>${tr('세트')}</th><th>${tr('스프링')}</th><th>${tr('반복')}</th><th>RIR</th></tr>${rows((st) => `<td>${sprN(st.weight)}</td><td>${esc(st.reps)}</td><td>${esc(st.rir ?? '–')}</td>`)}</table>`;
  return `<table class="tbl"><tr><th>${tr('세트')}</th><th>${tr('중량')}</th><th>${tr('반복')}</th><th>RIR</th><th>${tr('추정 1RM')}</th></tr>${rows((st) => `<td>${fmtNum(st.weight)}kg</td><td>${st.reps}</td><td>${esc(st.rir ?? '–')}</td><td>${L.e1rm(st.weight, st.reps) ? fmtNum(L.e1rm(st.weight, st.reps)) : '–'}${pr(st)}</td>`)}</table>`;
}

// ================= Progress =================
// H3 bodyweight. Day keys are shown from their own parts (no time-zone conversion).
const keyMD = (k) => { const [, m, d] = k.split('-').map(Number); return `${m}/${d}`; };
const fmtKey = (k) => { const [, m, d] = k.split('-').map(Number); return EN ? `${MONTHS_EN[m - 1]} ${d}` : `${m}월 ${d}일`; };
const todayKey = () => L.ymd(Date.now());
// list rows: with the year when it is not this year, so two Dec 7 rows can't look the same (Codex H3-R12)
const fmtKeyY = (k) => { const y = +k.slice(0, 4); return y === new Date().getFullYear() ? fmtKey(k) : (EN ? `${fmtKey(k)}, ${y}` : `${y}년 ${fmtKey(k)}`); };
function bwChart(pts) {
  if (pts.length < 2) return pts.length ? '' : `<p class="empty">${tr('이 기간에 체중 기록이 없습니다.')}</p>`;
  const W = 320, H = 150, P = 28;
  let lo = Infinity, hi = -Infinity; // a loop, not Math.min(...): a long log must not hit the argument limit (Codex H3-R09)
  for (const p of pts) { lo = Math.min(lo, p.kg, p.avg); hi = Math.max(hi, p.kg, p.avg); }
  if (hi - lo < 1) { lo -= 0.5; hi += 0.5; }
  const o0 = L.dayOrdinal(pts[0].date), o1 = L.dayOrdinal(pts[pts.length - 1].date);
  const X = (k) => P + ((L.dayOrdinal(k) - o0) / Math.max(1, o1 - o0)) * (W - P - 8);
  const Y = (v) => H - 22 - ((v - lo) / (hi - lo)) * (H - 40);
  const avg = pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.date).toFixed(1)},${Y(p.avg).toFixed(1)}`).join(' ');
  return `<svg class="chart bwc" viewBox="0 0 ${W} ${H}" role="img" aria-label="${tr('체중 추이 그래프')}"><text x="2" y="${Y(hi) + 4}">${fmtNum(+hi.toFixed(1))}</text><text x="2" y="${Y(lo) + 4}">${fmtNum(+lo.toFixed(1))}</text>
  <line x1="${P}" x2="${W - 8}" y1="${Y(hi)}" y2="${Y(hi)}" class="grid"/><line x1="${P}" x2="${W - 8}" y1="${Y(lo)}" y2="${Y(lo)}" class="grid"/>
  <path d="${avg}" class="ln avg"/>${pts.map((p) => `<circle cx="${X(p.date).toFixed(1)}" cy="${Y(p.kg).toFixed(1)}" r="3" class="pt"/>`).join('')}
  <text x="${P}" y="${H - 4}" class="ax">${keyMD(pts[0].date)}</text><text x="${W - 8}" y="${H - 4}" class="ax" text-anchor="end">${keyMD(pts[pts.length - 1].date)}</text></svg><p class="mu small center">${tr('점: 기록 · 선: 7일 평균 · 단위: kg')}</p>`;
}
function bodyCard() {
  const log = S.bodyLog || [], last = log[log.length - 1], today = log.find((e) => e.date === todayKey());
  const days = { '1m': 30, '3m': 91, '6m': 182 }[ui.period];
  const from = days ? L.dayKeyAdd(todayKey(), -days) : '';
  const pts = L.bodyweightTrend(log).filter((p) => p.date >= from);
  const rows = [...log].reverse(), shown = ui.bwAll ? rows : rows.slice(0, 10);
  return `<h2>${tr('체중')}</h2><section class="card bw">
  ${last ? `<p class="bwnow"><b class="big">${fmtNum(last.kg)}kg</b> <span class="mu">· ${fmtKey(last.date)}</span></p>` : `<p class="mu">${tr('아직 체중 기록이 없습니다')}</p>`}
  <div class="bwin"><input id="bwIn" class="mini" inputmode="decimal" data-day="${todayKey()}" value="${today ? String(today.kg) : ''}" placeholder="kg" aria-label="${tr('오늘 체중 (kg)')}"><span class="mu">kg</span><button class="btn primary" data-a="bwAdd">${tr('기록하기')}</button></div>
  ${bwChart(pts)}
  ${log.length ? `<details class="bwlist" data-t="bwOpen" ${ui.bwOpen ? 'open' : ''}><summary>${tr('체중 기록 {n}개', { n: log.length })}</summary>
    ${shown.map((e) => `<div class="row"><span>${fmtKeyY(e.date)}</span><b>${fmtNum(e.kg)}kg</b><button class="icon-btn" data-a="bwDel" data-id="${esc(e.date)}" aria-label="${tr('{d} 체중 기록 삭제', { d: fmtKeyY(e.date) })}">${icon('x')}</button></div>`).join('')}
    ${!ui.bwAll && rows.length > 10 ? `<button class="btn" data-a="bwAll">${tr('전체 보기 ({n}개)', { n: rows.length })}</button>` : ''}</details>` : ''}
  </section>`;
}
/** Change the bodyweight log and its Settings mirror; if saving fails, put both back and say nothing (the storage
 *  error toast stays visible: Codex H3-06). */
// field: the Settings input. It is updated in place instead of redrawing the page, because this runs on blur and a
// redraw would swallow the tap that caused it, e.g. on the Progress tab (Codex H3-IR-11).
function bwWrite(change, okMsg, field) {
  const before = S.bodyLog.map((e) => ({ ...e })), mirror = S.settings.bodyweight;
  change();
  S.bodyLog = L.normalizeBodyLog(S.bodyLog); S.settings.bodyweight = L.latestBodyweight(S.bodyLog);
  const ok = save();
  if (!ok) { S.bodyLog = before; S.settings.bodyweight = mirror; }
  if (field) field.value = S.settings.bodyweight ? String(S.settings.bodyweight) : ''; else render();
  if (ok && okMsg) toast(okMsg);
  return ok;
}
const bwSetToday = (kg, field) => {
  const k = todayKey(), had = S.bodyLog.some((e) => e.date === k);
  return bwWrite(() => { S.bodyLog = S.bodyLog.filter((e) => e.date !== k).concat({ date: k, kg }); }, had ? tr('오늘 체중을 바꿨어요') : tr('체중을 기록했어요'), field);
};
function lineChart(pts, key, unit) {
  if (pts.length < 2) return `<p class="empty">${pts.length ? tr('기록이 2회 이상 쌓이면 그래프가 표시됩니다.') : tr('이 기간에 기록이 없습니다.')}</p>`;
  const W = 320, H = 150, P = 28;
  const vals = pts.map((p) => p[key]);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (lo === hi) { lo -= 1; hi += 1; }
  const t0 = pts[0].t, t1 = pts[pts.length - 1].t;
  const X = (t) => P + ((t - t0) / Math.max(1, t1 - t0)) * (W - P - 8);
  const Y = (v) => H - 22 - ((v - lo) / (hi - lo)) * (H - 40);
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.t).toFixed(1)},${Y(p[key]).toFixed(1)}`).join(' ');
  const md = (t) => { const x = new Date(t); return `${x.getMonth() + 1}/${x.getDate()}`; };
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${key} ${tr('추이 그래프')}"><text x="2" y="${Y(hi) + 4}">${fmtNum(hi)}</text><text x="2" y="${Y(lo) + 4}">${fmtNum(lo)}</text>
  <line x1="${P}" x2="${W - 8}" y1="${Y(hi)}" y2="${Y(hi)}" class="grid"/><line x1="${P}" x2="${W - 8}" y1="${Y(lo)}" y2="${Y(lo)}" class="grid"/>
  <path d="${d}" class="ln"/>${pts.map((p) => `<circle cx="${X(p.t).toFixed(1)}" cy="${Y(p[key]).toFixed(1)}" r="3.5" class="pt"/>`).join('')}
  <text x="${P}" y="${H - 4}" class="ax">${md(t0)}</text><text x="${W - 8}" y="${H - 4}" class="ax" text-anchor="end">${md(t1)}</text></svg><p class="mu small center">${tr('단위:')} ${unit}</p>`;
}
// ================= H4 muscle recovery map =================
// Body shapes: js/body-paths.js. Each muscle is one <g> per view (its paths inside).
const recLabel = (m, r) => `${tx(m)} ${r.pct}%`;
const bodySil = (v) => `<path class="sil" d="${BODY_SIL[v]}"/>`;
const musPaths = (ds) => ds.map((d) => `<path d="${d}"/>`).join('');
function recFigure(v, rec) {
  const mus = BODY[v].map(([m, ds]) => `<g class="rm rb-${L.recoveryBand(rec[m].pct)}" data-a="recMuscle" data-id="${m}" data-v="${v}" role="button" tabindex="0" aria-pressed="${ui.recSel === m}" aria-label="${esc(recLabel(m, rec[m]))}">${musPaths(ds)}</g>`).join('');
  const name = v === 'front' ? tr('앞') : tr('뒤');
  return `<figure><svg viewBox="${BODY_VIEW}" role="group" aria-label="${tr('근육 회복 지도 ({v})', { v: name })}"><title>${tr('근육 회복 지도 ({v})', { v: name })}</title>${bodySil(v)}${mus}</svg><figcaption>${name}</figcaption></figure>`;
}
/** H6: the muscles one exercise uses, front and back, main ones solid and helpers light with an outline. Not tappable. */
function muscleFigure(e) {
  const w = L.muscleCredits(e); if (!w.size) return '';
  const names = (credit) => [...w].filter(([, c]) => c === credit).map(([m]) => tx(m)).join(', ');
  const fig = (v) => {
    const on = BODY[v].filter(([m]) => w.has(m)), side = v === 'front' ? tr('앞') : tr('뒤');
    return `<figure><svg viewBox="${BODY_VIEW}" role="img" aria-label="${tr('쓰는 근육 ({v}): {m}', { v: side, m: on.map(([m]) => tx(m)).join(', ') || tr('없음') })}">${bodySil(v)}${on.map(([m, ds]) => `<g class="mf${w.get(m) === 1 ? '' : ' sub'}" data-m="${m}">${musPaths(ds)}</g>`).join('')}</svg><figcaption>${side}</figcaption></figure>`;
  };
  const leg = [[1, '', tr('주 근육')], [0.5, ' sub', tr('보조 근육')]].map(([c, cls, n]) => { const x = names(c); return x ? `<span><i class="${cls.trim()}"></i>${n}: ${x}</span>` : ''; }).join('');
  return `<div class="mfig"><div class="mfigs">${fig('front')}${fig('back')}</div><p class="mleg">${leg}</p></div>`;
}
/** The line under the map for the selected muscle (spec "누르면"). */
function recLine(rec, now = Date.now()) {
  const m = ui.recSel, r = m && rec[m];
  if (!r) return tr('근육을 누르면 자세히 볼 수 있어요');
  if (!r.last) return tr('{m} 100% · 최근 5일 기록 없음', { m: tx(m) });
  const dd = L.localDayDiff(r.last.t, now), day = dd <= 0 ? tr('오늘') : dd === 1 ? tr('어제') : tr('{n}일 전', { n: dd });
  const s = r.last.sets, head = EN // English: lower-case day word mid-line, "1 set" (I1-03)
    ? `${tx(m)} ${r.pct}% · ${day.toLowerCase()} ${fmtNum(s)} ${s === 1 ? 'set' : 'sets'}`
    : tr('{m} {p}% · {d} {s}세트', { m: tx(m), p: r.pct, d: day, s: fmtNum(s) });
  if (!r.fullInMs) return `${head} · ${tr('회복됨')}`;
  const h = r.fullInMs / 3600e3, nd = Math.round(h / 24);
  return `${head} · ${r.fullInMs < 1800e3 ? tr('곧 회복') : h < 24 ? tr('약 {n}시간 뒤 회복', { n: Math.max(1, Math.round(h)) }) : nd === 1 ? tr('약 1일 뒤 회복') : tr('약 {n}일 뒤 회복', { n: nd })}`;
}
function recCard() {
  const rec = L.muscleRecovery(S.sessions), any = S.sessions.some((s) => s.status === 'done');
  return `<h2>${tr('근육 회복')}</h2><section class="card rec" id="recCard"><div class="recfig">${recFigure('front', rec)}${recFigure('back', rec)}</div>
  <p class="recline" id="recLine" aria-live="polite">${esc(recLine(rec))}</p>
  <p class="recleg">${[['bad', tr('회복 중')], ['amber', tr('거의 회복')], ['ok', tr('대부분 회복')]].map(([b, n]) => `<span><i class="rb-${b}"></i>${n}</span>`).join('')}</p>
  ${any ? '' : `<p class="mu small center">${tr('운동을 마치면 근육별 회복 정도가 표시됩니다')}</p>`}<p class="mu small center">${tr('최근 세트 수와 지난 시간으로 계산한 추정치예요')}</p></section>`;
}
/** Start sheet: main muscles of what will actually start (same filter + time fit as startSession) under 80 %. */
function recAdvHTML(sh, rec = L.muscleRecovery(S.sessions)) {
  const on = sh.plan.filter((p) => !p.skipped && S.exercises[p.exerciseId]);
  const items = sh.min ? L.fitToTime(on, sh.min, 40, modeOf).items : on; // the same fitted plan as the start (Codex H5-R2-12)
  const w = L.recoveryWarning(rec, items.flatMap((p) => { const pr = S.exercises[p.exerciseId]?.primary; return Array.isArray(pr) ? pr : []; }));
  if (!w) return '';
  return `<p class="advice recadv"><b>${tr('아직 회복 중:')}</b> ${w.shown.map((x) => esc(`${tx(x.m)} ${x.pct}%`)).join(' · ')}${w.more ? ' ' + tr('외 {n}개', { n: w.more }) : ''}</p>`;
}
/** Update the recovery map and the start-sheet warning in place: no render(), so focus, scroll and typed values stay. */
function recPaint() {
  const card = document.getElementById('recCard'), box = ui.sheet?.type === 'start' ? $sheet.querySelector('#recAdv') : null;
  if (!card && !box) return;
  const rec = L.muscleRecovery(S.sessions);
  if (card) {
    for (const g of card.querySelectorAll('[data-a="recMuscle"]')) {
      const m = g.dataset.id, r = rec[m]; if (!r) continue;
      g.setAttribute('class', `rm rb-${L.recoveryBand(r.pct)}`); g.setAttribute('aria-label', recLabel(m, r)); g.setAttribute('aria-pressed', String(ui.recSel === m));
    }
    const ln = document.getElementById('recLine'), t = recLine(rec);
    if (ln && ln.textContent !== t) ln.textContent = t;
  }
  if (box) { const h = recAdvHTML(ui.sheet, rec); if (box.dataset.h !== h) { box.dataset.h = h; box.innerHTML = h; } }
}
setInterval(() => { if (!document.hidden && !ui.inWorkout) recPaint(); }, 5 * 60e3); // H4-08: keep "now" current

function progressView() {
  const sessions = L.inPeriod(S.sessions, ui.period);
  const allDone = finished();
  const counts = {};
  for (const s of allDone) for (const e of s.exercises) if (!e.skipped && e.sets.length) counts[e.exerciseId] = (counts[e.exerciseId] || 0) + 1;
  const exIds = Object.keys(counts).sort((a, b) => counts[b] - counts[a]); // most-logged first
  if (!ui.progEx || !exIds.includes(ui.progEx)) ui.progEx = exIds[0] || null;
  // a deleted exercise takes its newest record with finished main sets, the same ones the chart draws (Codex H5-CR-12)
  const recSnap = (id) => { const xs = allDone.flatMap((s) => s.exercises).filter((e) => e.exerciseId === id); return (xs.find((e) => !e.skipped && L.doneWork(e).length) || xs[0])?.snap; };
  const label = (id) => (S.exercises[id] ? nm(S.exercises[id]) : null) || (() => { const sn = recSnap(id); return sn ? nm(sn) : id; })();
  const total = sessions.reduce((a, s) => { const t = L.sessionStats(s, S.bodyLog); a.v += t.volume; a.s += t.sets; a.d += t.durationSec; return a; }, { v: 0, s: 0, d: 0 });
  // H5: one mode per chart, the library's (or the latest record's for a deleted exercise), metrics by mode (Codex H5-03)
  const pm = ui.progEx ? S.exercises[ui.progEx]?.mode ?? recSnap(ui.progEx)?.mode : null;
  const pts = ui.progEx ? L.exerciseSeries(sessions, ui.progEx, S.bodyLog, pm) : [];
  const M = pm === 'time' ? { reps: [tr('최장 시간(초)'), tr('초')] }
    : pm === 'spring' ? { maxW: [tr('스프링'), sprU()], reps: [tr('최고 반복'), tr('회')] }
    : { e1rm: [tr('추정 1RM'), 'kg'], maxW: [tr('최고 중량'), 'kg'], volume: [tr('볼륨'), 'kg'], totalReps: [tr('총 반복수'), tr('회')] };
  if (!M[ui.metric]) ui.metric = Object.keys(M)[0];
  const wk = L.weeklyMuscleSets(allDone);
  const thisWk = wk[L.weekStart(Date.now())] || {};
  const prevWk = wk[L.weekStart(L.weekStart(Date.now()) - 1)] || {}; // not minus 7 x 24 h: DST
  const musc = MUSCLES.filter((m) => thisWk[m] || prevWk[m]);
  const maxSets = Math.max(10, ...musc.map((m) => Math.max(thisWk[m] || 0, prevWk[m] || 0)));
  const prs = allDone.flatMap((s) => s.exercises.flatMap((e) => e.sets.filter(L.isPRSet).map((x) => ({ s, e, x })))).slice(0, 8);
  const best = pts.length ? { w: Math.max(...pts.map((p) => p.maxW)), r: Math.max(...pts.map((p) => p.e1rm)), reps: Math.max(...pts.map((p) => p.reps)) } : null;
  const bestLine = !best ? '' : pm === 'time' ? `${tr('기간 내 최장 시간')} ${best.reps}${tr('초')}` : pm === 'spring' ? `${tr('기간 내 최다 스프링')} ${sprN(best.w)}`
    : `${tr('기간 내 최고 중량')} ${fmtNum(best.w)}${tr('kg · 최고 추정 1RM')} ${best.r ? fmtNum(best.r) + 'kg' : '–'}`;
  const ptsTable = !pts.length ? '' : pm === 'time' ? `<table class="tbl"><tr><th>${tr('날짜')}</th><th>${tr('최장 시간')}</th></tr>${[...pts].reverse().slice(0, 8).map((p) => `<tr><td>${fmtMD(p.t)}</td><td>${p.reps}${tr('초')}</td></tr>`).join('')}</table>`
    : `<table class="tbl"><tr><th>${tr('날짜')}</th><th>${pm === 'spring' ? tr('스프링') : tr('최고 중량')}</th><th>${tr('최고 반복')}</th><th>${tr('총 반복')}</th></tr>${[...pts].reverse().slice(0, 8).map((p) => `<tr><td>${fmtMD(p.t)}</td><td>${pm === 'spring' ? sprN(p.maxW) : fmtNum(p.maxW) + 'kg'}</td><td>${p.reps}</td><td>${p.totalReps}</td></tr>`).join('')}</table>`;
  return `<header class="top lg"><h1>Progress</h1></header>
  <div class="seg">${[['1m', tr('1개월')], ['3m', tr('3개월')], ['6m', tr('6개월')], ['all', tr('전체')]].map(([k, n]) => `<button class="${ui.period === k ? 'on' : ''}" data-a="period" data-id="${k}">${n}</button>`).join('')}</div>
  ${bodyCard()}
  ${recCard()}
  <section class="week"><div><span class="big">${sessions.length}</span><span class="mu">${tr('운동 횟수')}</span></div><div><span class="big">${fmtVol(total.v)}</span>${termBtn('volume', tr('총 볼륨'), tr('총 볼륨'), 'mu')}</div><div><span class="big">${Math.round(total.d / 60)}${tr('분')}</span><span class="mu">${tr('총 운동 시간')}</span></div></section>
  ${exIds.length ? `<div class="h2r"><h2>${tr('운동별 추이')}</h2>${M.e1rm ? termBtn('e1rm,volume', `${tr('추정 1RM')} · ${tr('볼륨')}`) : ''}</div>
  <select data-c="progEx" aria-label="${tr('운동 선택')}">${exIds.map((id) => `<option value="${esc(id)}" ${id === ui.progEx ? 'selected' : ''}>${esc(label(id))}</option>`).join('')}</select>
  <div class="seg small">${Object.entries(M).map(([k, [n]]) => `<button class="${ui.metric === k ? 'on' : ''}" data-a="metric" data-id="${k}">${n}</button>`).join('')}</div>
  <section class="card">${lineChart(pts, ui.metric, M[ui.metric][1])}${best ? `<p class="mu small center">${bestLine}</p>` : ''}</section>
  ${ptsTable}
  <h2>${tr('부위별 주간 세트 수')}</h2>
  <section class="card">${musc.length ? musc.map((m) => `<div class="bar"><span>${tx(m)}</span><div><i class="a" style="width:${((thisWk[m] || 0) / maxSets) * 100}%"></i><i class="b" style="width:${((prevWk[m] || 0) / maxSets) * 100}%"></i></div><b>${fmtNum(thisWk[m] || 0)}<small class="mu"> / ${fmtNum(prevWk[m] || 0)}</small></b></div>`).join('') + tr('<p class="mu small">이번 주(밝은 막대) / 지난주 · 주요 근육 1세트, 보조 근육 0.5세트로 계산</p>') : tr('<p class="empty">이번 주/지난주 기록이 없습니다.</p>')}</section>
  ${prs.length ? `<h2>${tr('개인 최고 기록')}</h2><div class="list grp">${prs.map(({ s, e, x }) => `<div class="row"><div><b>${snapName(e.snap)}</b><p class="mu">${fmtSet(e.snap.mode, x)} · ${fmtDate(s.startedAt)}</p></div><span class="tag pr">PR</span></div>`).join('')}</div>` : ''}`
    : tr('<p class="empty">운동을 완료하면 성장 그래프가 여기에 표시됩니다.</p>')}`;
}

// ================= Settings =================
function settingsView() {
  const st = S.settings;
  const nS = S.sessions.filter((s) => s.status === 'done').length;
  return `<header class="top lg"><h1>Settings</h1></header>
  <h2>${EN ? 'Language' : '언어 · Language'}</h2>
  <div class="seg" role="radiogroup" aria-label="Language">${[['ko', '한국어'], ['en', 'English']].map(([k, n]) => `<button role="radio" aria-checked="${getLang() === k}" class="${getLang() === k ? 'on' : ''}" data-a="setLang" data-id="${k}" lang="${k}">${n}</button>`).join('')}</div>
  <h2>${tr('테마')}</h2>
  <div class="seg" role="group" aria-label="${tr('테마')}">${[['apple', tr('기본')], ['iron', 'IRON'], ['light', tr('라이트')], ['pink', tr('핑크')]].map(([k, n]) => `<button aria-pressed="${themeOf() === k}" class="${themeOf() === k ? 'on' : ''}" data-a="setTheme" data-id="${k}">${n}</button>`).join('')}</div>
  <h2>${tr('타이머 · 화면')}</h2>
  <div class="list grp">
    ${toggle('sound', tr('휴식 종료 알림음'))}<div class="row vol"><div><b>${tr('알람 크기')}</b><p class="mu small">${tr('바꾸면 바로 들려줘요 · 6 = 기본')}</p></div><input type="range" min="1" max="10" step="1" data-c="sVol" value="${esc(S.settings.alarmVol ?? 6)}" aria-label="${tr('알람 크기')}"><b class="volv" id="volv">${esc(S.settings.alarmVol ?? 6)}</b></div><button class="row" data-a="testAlarm"><div><b>${tr('알람 미리 듣기')}</b><p class="mu small">${tr('무음 스위치가 꺼져 있고 볼륨이 켜져 있어야 들려요')}</p></div>${icon('play')}</button>${toggle('vibrate', tr('휴식 종료 진동'), navigator.vibrate ? '' : tr('이 기기/브라우저는 진동을 지원하지 않습니다 (iPhone Safari 등)'))}${toggle('wakeLock', tr('운동 중 화면 켜짐 유지'), 'wakeLock' in navigator ? '' : tr('이 브라우저는 지원하지 않습니다'))}
    <div class="row"><div><b>${tr('워밍업 휴식(최대)')}</b></div><input class="mini" data-c="sWarm" inputmode="numeric" value="${esc(st.warmupRest)}"><span class="mu">${tr('초')}</span></div></div>
  <p class="mu small pad">${tr('웹앱 제한: 화면이 잠기거나 앱이 백그라운드에 있으면 소리·진동·알림이 울리지 않을 수 있습니다. 대신 앱으로 돌아오면 남은 시간이 정확히 복원되고, 종료된 경우 경과 시간이 표시됩니다.')}</p>
  <h2>${tr('목표')}</h2>
  <div class="list grp"><div class="row goal"><div><b>${tr('주간 목표')}</b><p class="mu small">${tr('한 주(월~일)에 이만큼 운동한 날이 있으면 Streak이 이어져요')}</p></div>
    <div class="chips">${[1, 2, 3, 4, 5, 6, 7].map((n) => `<button class="chip ${weekGoal() === n ? 'on' : ''}" data-a="setGoal" data-id="${n}" aria-pressed="${weekGoal() === n}">${n}</button>`).join('')}</div></div></div>
  <h2>${tr('바벨 · 체중')}</h2>
  <div class="list grp"><div class="row"><div><b>${tr('바 무게')}</b></div><input class="mini" data-c="sBar" inputmode="decimal" value="${esc(st.barWeight)}"><span class="mu">kg</span></div>
    <div class="row"><div><b>${tr('보유 플레이트 (한쪽, kg)')}</b><p class="mu small">${tr('쉼표로 구분')}</p></div><input class="mid" data-c="sPlates" value="${esc(st.plates.join(', '))}"></div>
    <div class="row"><div><b>${tr('보유 덤벨 (개당, kg)')}</b><p class="mu small">${tr('쉼표로 구분 · 덤벨 운동에서 이 목록으로 선택하고 ± 도 이 목록을 따라 이동')}</p></div><input class="mid" data-c="sDb" value="${esc((st.dumbbells || []).join(', '))}"></div>
    <div class="row"><div><b>${tr('체중 (선택)')}</b><p class="mu small">${tr('맨몸 운동 볼륨 계산용 · 날짜별 기록은 성장 탭')}</p></div><input class="mini" data-c="sBw" inputmode="decimal" value="${esc(st.bodyweight || '')}" placeholder="0"><span class="mu">kg</span></div></div>
  <h2>${tr('데이터')}</h2>
  <p class="mu small pad">${tr('운동')} ${nS}${tr('회 · 이 기기의 브라우저에만 저장됩니다. 기기 변경·브라우저 데이터 삭제 전에 꼭 백업하세요.')}</p>
  <div class="list grp"><button class="row" data-a="exportJson"><div><b>${tr('JSON 백업 내보내기')}</b><p class="mu small">${tr('모든 데이터 (복원 가능)')}</p></div>${icon('chev')}</button>
    <button class="row" data-a="importPick"><div><b>${tr('JSON 백업 복원')}</b><p class="mu small">${tr('현재 데이터를 백업 파일로 교체')}</p></div>${icon('chev')}</button>
    ${((c) => (c ? `<button class="row" data-a="exportBefore"><div><b>${tr('복원 전 기록 내보내기')}</b><p class="mu small">${tr('이전에 복원할 때 남긴 데이터')}${c.at ? ' · ' + fmtMD(new Date(c.at)) : ''}</p></div>${icon('chev')}</button>` : ''))(restoreCopy())}
    <button class="row" data-a="exportCsv"><div><b>${tr('CSV 기록 내보내기')}</b><p class="mu small">${tr('세트 단위, Excel/Numbers에서 열기')}</p></div>${icon('chev')}</button>
    <button class="row" data-a="restoreDef"><div><b>${tr('기본 운동/루틴 복원')}</b><p class="mu small">${tr('삭제한 기본 항목만 다시 추가 (수정한 항목은 유지)')}</p></div>${icon('chev')}</button>
    <button class="row danger" data-a="resetAll"><div><b>${tr('모든 데이터 초기화')}</b></div>${icon('chev')}</button></div>
  <input type="file" id="file" accept="application/json,.json" hidden>
  <p class="mu small pad" id="persist">${tr('저장소: 상태 확인 중…')}</p>${((n) => (n == null ? '' : `<p class="mu small pad" id="usage">${tr('저장 공간: 약 {n}% 사용 (5MB 기준 추정)', { n })}</p>`))(storageUse())}
  <h2>${tr('앱 버전')}</h2>
  <div class="list grp"><button class="row" data-a="checkUpdate"><div><b>${tr('업데이트 확인')}</b><p class="mu small">${tr('현재 {v} · 새 버전이 있으면 바로 적용 (운동 기록은 그대로)', { v: BUILD })}</p></div>${icon('reset')}</button></div>
  <p class="mu small pad" id="credits">${tr('자세 그림')}: <a href="https://github.com/everkinetic/data" target="_blank" rel="noopener">Everkinetic</a> (<a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener">CC BY-SA 4.0</a>), ${tr('일부 수정')} · ${tr('근육 그림')}: <a href="https://github.com/Jsplice/MuscleMap" target="_blank" rel="noopener">MuscleMap</a> (MIT)</p>
  <p class="mu small pad" id="build">${tr('Push &amp; Pull v1 · kg 단위')} · ${BUILD}</p>`;
}
function toggle(k, label, note) {
  return `<label class="row tg"><div><b>${label}</b>${note ? `<p class="mu small">${note}</p>` : ''}</div><input type="checkbox" data-c="tg" data-k="${k}" ${S.settings[k] ? 'checked' : ''}><span class="sw"></span></label>`;
}

// ================= Sheets =================
function closeSheet() {
  // picking an alternative for an exercise being edited: cancel goes back to that editor (REV-B-004)
  if (ui.pickCtx === 'alt-add' && ui.parentEx) { ui.pickCtx = ui.prevCtx || 'lib'; ui.editEx = ui.parentEx; ui.sheet = { type: 'exedit', ex: ui.editEx }; return renderSheet(); }
  // swapping an exercise on the start sheet: closing goes back to the start sheet, not out of it
  if (ui.startDraft && (ui.sheet?.type === 'startAlt' || ui.pickCtx === 'start-replace')) { ui.pickCtx = null; ui.sheet = ui.startDraft; return renderSheet(); }
  const wasTimer = ui.sheet?.type === 'timer'; ui.sheet = null; ui.startDraft = null; if (wasTimer) render(); else renderSheet();
}
function renderSheet() {
  // summary of a session deleted in another tab: close instead of crashing (REV-C-004)
  if (ui.sheet?.type === 'summary' && !S.sessions.some((x) => x.id === ui.sheet.sid)) ui.sheet = null;
  const sh = ui.sheet;
  if (!sh) {
    const wasOpen = $sheet.className === 'open';
    $sheet.className = ''; $sheet.innerHTML = ''; document.body.classList.remove('locked'); $app.inert = false;
    // the opener may have been re-rendered (e.g. the timer bar): find its replacement by the same selector
    const back = opener?.isConnected ? opener : openerKey && document.querySelector(openerKey);
    if (wasOpen && back) back.focus({ preventScroll: true });
    opener = null; openerKey = null; return;
  }
  const opening = $sheet.className !== 'open';
  if (opening) { opener = document.activeElement !== document.body ? document.activeElement : null; openerKey = sh.type === 'timer' ? '#tbar .tt' : sh.type === 'setType' ? '.srow.sel .sn' : opener?.dataset?.a ? `[data-a="${opener.dataset.a}"]` : null; }
  // remember what had focus inside the sheet so a re-render doesn't throw keyboard users out
  const fa = $sheet.contains(document.activeElement) ? document.activeElement : null;
  const key = fa ? (fa.id ? '#' + fa.id : fa.dataset?.a ? `[data-a="${fa.dataset.a}"]${fa.dataset.id != null ? `[data-id="${CSS.escape(fa.dataset.id)}"]` : ''}` : null) : null;
  const f = SHEETS[sh.type];
  $sheet.className = 'open';
  document.body.classList.add('locked');
  $app.inert = true; // background can't be tabbed to or read while the sheet is open
  // animate only when a sheet appears; replaying it on every re-render flashes the screen behind
  const fresh = opening || $sheet.dataset.type !== sh.type, anim = fresh ? ' anim' : '';
  const scrolled = fresh ? sh.scroll || 0 : $sheet.querySelector('.sheetbox')?.scrollTop || 0;
  $sheet.dataset.type = sh.type;
  $sheet.innerHTML = `<div class="scrim${anim}" data-a="closeSheet"></div><div class="sheetbox${sh.type === 'timer' ? ' full' : ''}${anim}" role="dialog" aria-modal="true" aria-labelledby="sheetTitle" tabindex="-1"><div class="grab"></div><button class="xbtn" data-a="closeSheet" aria-label="${tr('닫기')}">${icon('x')}</button>${f(sh)}</div>`;
  $sheet.querySelector('.sheetbox').scrollTop = scrolled;
  const h = $sheet.querySelector('h3'); if (h) h.id = 'sheetTitle';
  const back = key && $sheet.querySelector(key);
  if (back) back.focus({ preventScroll: true });
  else if (opening || !$sheet.contains(document.activeElement)) $sheet.querySelector('.sheetbox').focus({ preventScroll: true });
}
let opener = null, openerKey = null;
const chips = (name, n, cur, labels) => `<div class="chips">${Array.from({ length: n }, (_, i) => i + 1).map((v) => `<button class="chip ${cur === v ? 'on' : ''}" data-a="${name}" data-id="${v}">${labels ? labels[v - 1] : v}</button>`).join('')}</div>`;

const SHEETS = {
  timer: () => timerFullHTML(),
  ranks: () => ranksHTML(),
  start(sh) {
    // only exercises that still exist (another tab may have restored a backup, REV-B-003): rows, counts and the start all use this
    const r = S.routines[sh.rid], on = sh.plan.filter((p) => !p.skipped && S.exercises[p.exerciseId]);
    return `<h3>${tr('{r} 시작', { r: esc(r.name) })}</h3>
    <p class="mu small">${on.length}${tr('종목 · 약')} ${Math.round(L.estimateSec(on, 40, modeOf) / 60)}${tr('분')}</p>
    <div class="list plan">${sh.plan.map((p, i) => { const e = S.exercises[p.exerciseId]; if (!e) return ''; return `<div class="row item pre ${p.skipped ? 'skip' : ''}"><div class="grow"><b>${i + 1}. ${exName(e)}</b><p class="mu small">${p.skipped ? tr('건너뜀') : lastLine(e)}${p.from && S.exercises[p.from] ? ' · ' + tr('{n} 대신', { n: esc(nm(S.exercises[p.from])) }) : ''}</p></div>
      <div class="pbtn"><button class="btn small" data-a="pSwap" data-id="${i}" ${p.skipped ? 'disabled' : ''}>${tr('바꾸기')}</button><button class="btn small" data-a="pSkip" data-id="${i}">${p.skipped ? tr('되돌리기') : tr('건너뛰기')}</button></div></div>`; }).join('')}</div>
    <p class="mu small">${tr('바꾸기·건너뛰기는 오늘 운동에만 적용돼요. 루틴은 그대로예요.')}</p>
    <div id="recAdv" aria-live="polite">${recAdvHTML(sh)}</div>
    <label class="lab">${tr('운동 전 컨디션')} <span class="mu">${tr('(1 나쁨 – 5 최고)')}</span></label>${chips('sCond', 5, sh.cond)}
    <label class="lab">${tr('피로도')} <span class="mu">${tr('(1 없음 – 5 매우 피곤)')}</span></label>${chips('sFat', 5, sh.fat)}
    <label class="lab">${tr('시간 제한')}</label><div class="chips">${[[0, tr('없음')], [30, tr('30분')], [45, tr('45분')], [60, tr('60분')]].map(([v, n]) => `<button class="chip ${sh.min === v ? 'on' : ''}" data-a="sMin" data-id="${v}">${n}</button>`).join('')}</div>
    ${sh.min ? `<p class="mu small">${(() => { const f = L.fitToTime(on, sh.min, 40, modeOf); return f.over ? tr('최소 구성도 약 {m}분 걸려요', { m: Math.round(f.estSec / 60) }) : f.removedSets || f.dropped.length ? tr('세트 {s}개 줄이고 운동 {d}개 제외 (후반 운동부터)', { s: f.removedSets, d: f.dropped.length }) : tr('조정 없이 시간 안에 끝낼 수 있어요'); })()}</p>` : ''}
    ${sh.cond <= 2 || sh.fat >= 4 ? tr('<p class="warnline">컨디션이 좋지 않아요. 무리한 증량은 피하고 RIR을 여유 있게 잡으세요.</p>') : ''}
    <button class="btn primary big" data-a="doStart">${tr('운동 시작')}</button>`;
  },
  finish(sh) {
    const s = active(); const t = L.sessionStats({ ...s, endedAt: Date.now() }, S.bodyLog);
    const left = totalSets(s) - doneSets(s);
    if (!t.sets && !s.exercises.some((e) => e.sets.some((x) => x.done)))
      return `<h3>${tr('기록된 세트가 없어요')}</h3><p class="mu">${tr('완료한 세트가 없습니다. 운동을 계속하거나 기록 없이 종료할 수 있어요.')}</p><button class="btn big" data-a="closeSheet">${tr('계속하기')}</button><button class="btn big danger" data-a="discard">${tr('기록 없이 종료')}</button>`;
    return `<h3>${tr('운동 종료')}</h3>
    <section class="week"><div><span class="big">${t.sets}</span><span class="mu">${tr('완료 세트')}</span></div><div><span class="big">${fmtVol(t.volume)}</span><span class="mu">${tr('볼륨')}</span></div><div><span class="big">${Math.round(t.durationSec / 60)}${tr('분')}</span><span class="mu">${tr('시간')}</span></div></section>
    ${left ? `<p class="mu small">${tr('완료하지 않은')} ${left}${tr('세트는 기록에서 제외됩니다.')}</p>` : ''}
    <label class="lab">${tr('만족도')}</label>${chips('sSat', 5, sh.sat, [tr('별로'), tr('아쉬움'), tr('보통'), tr('좋음'), tr('최고')])}
    <textarea id="postNote" rows="3" placeholder="${tr('오늘 운동 메모 (선택)')}">${esc(sh.note || '')}</textarea>
    <button class="btn primary big" data-a="doFinish">${tr('저장하고 종료')}</button><button class="btn big" data-a="closeSheet">${tr('계속 운동하기')}</button>`;
  },
  summary(sh) {
    const s = S.sessions.find((x) => x.id === sh.sid); const t = L.sessionStats(s, S.bodyLog);
    return `<h3>${tr('수고했어요')}</h3><section class="week"><div><span class="big">${t.sets}</span><span class="mu">${tr('완료 세트')}</span></div><div><span class="big">${fmtVol(t.volume)}</span><span class="mu">${tr('볼륨')}</span></div><div><span class="big">${t.prs}</span><span class="mu">${tr('신기록')}</span></div></section>
    ${motivationSummary(s.id)}
    <p class="mu center">${Math.round(t.durationSec / 60)}${tr('분 · 기록이 저장되었습니다')}</p><button class="btn primary big" data-a="closeSheet">${tr('확인')}</button>`;
  },
  term(sh) {
    return `<h3>${sh.ids.length > 1 ? tr('용어 설명') : TERMS[sh.ids[0]].t}</h3><div class="terms">${sh.ids.map((id) => termText(id, sh.ids.length > 1)).join('')}</div><button class="btn big" data-a="closeSheet">${tr('확인')}</button>`;
  },
  exlist(sh) {
    const s = active();
    return `<h3>${tr('운동 순서')}</h3><p class="mu small">${tr('↔ 버튼으로 바로 다음 운동과 슈퍼세트를 묶으면 두 운동을 번갈아 하고 휴식은 둘째 운동 뒤에만 시작해요.')}</p>${termTip(sh, tr('슈퍼세트가 뭔가요?'), ['superset'])}<div class="list" style="margin-top:10px">${s.exercises.map((e, i) => `<div class="row item"><div class="grow" data-a="jumpEx" data-id="${i}"><b>${i + 1}. ${snapName(e.snap)}</b><p class="mu small">${e.skipped ? tr('건너뜀') : tr('{d}/{n}세트', { d: e.sets.filter((x) => x.done).length, n: e.sets.length })}${e.link ? tr(' · 슈퍼세트 ↔ 다음') : ''}</p></div>
      <div class="mv">${i < s.exercises.length - 1 ? `<button class="lk ${e.link ? 'on' : ''}" data-a="linkEx" data-id="${i}" aria-label="${tr('다음 운동과 슈퍼세트')}" aria-pressed="${!!e.link}">${icon('swap')}</button>` : ''}<button data-a="moveEx" data-id="${i}" data-d="-1" ${i === 0 ? 'disabled' : ''} aria-label="${tr('위로')}">${icon('up')}</button><button data-a="moveEx" data-id="${i}" data-d="1" ${i === s.exercises.length - 1 ? 'disabled' : ''} aria-label="${tr('아래로')}">${icon('down')}</button></div></div>`).join('')}</div>
    <button class="btn big" data-a="addToSession">${icon('plus')} ${tr('운동 추가')}</button>${addonButtons(s)}`;
  },
  alt(sh) {
    const s = active(), ex = s.exercises[s.curEx], lib = S.exercises[ex.exerciseId];
    const alts = (lib?.alts || []).map((id) => S.exercises[id]).filter(Boolean);
    return `<h3>${tr('대체 운동')}</h3><p class="mu small">${tr('기구가 혼잡하거나 불편할 때 교체하세요. 서로 다른 운동의 중량은 비교하지 않고, 각 운동의 기록을 따로 불러옵니다.')}</p>
    <div class="list">${alts.map((a) => `<button class="row" data-a="replaceWith" data-id="${esc(a.id)}"><div><b>${exName(a)}</b><p class="mu small">${tx(MODES[a.mode])} · ${a.sets}×${range(a)}${unitR(a.mode)}</p></div>${icon('chev')}</button>`).join('') || tr('<p class="empty">등록된 대체 운동이 없습니다.</p>')}</div>
    <button class="btn big" data-a="pickReplace">${tr('라이브러리에서 선택')}</button>`;
  },
  // H5 next step: the one target, swapped like an alternative for this workout only (routine and alts untouched, Codex H5-12)
  next(sh) {
    const a = S.exercises[sh.to];
    return `<h3>${tr('다음 단계')}</h3><p class="mu small">${tr('오늘 운동만 바뀌어요. 루틴은 그대로예요.')}</p>
    <div class="list">${a ? `<button class="row" data-a="pickNext"><div><b>${exName(a)}</b><p class="mu small">${tx(MODES[a.mode])} · ${a.sets}×${range(a)}${unitR(a.mode)}</p></div>${icon('chev')}</button>` : tr('<p class="empty">운동 정보가 삭제되었습니다.</p>')}</div>`;
  },
  // swap one exercise on the start sheet (today only)
  startAlt(sh) {
    const p = ui.startDraft.plan[sh.idx], base = S.exercises[p.base.exerciseId];
    const ids = [...new Set([p.base.exerciseId, ...(base?.alts || [])])].filter((id) => id !== p.exerciseId && S.exercises[id]);
    return `<h3>${tr('대체 운동')}</h3><p class="mu small">${tr('오늘 운동에만 적용돼요. 루틴은 그대로예요.')}</p>
    <div class="list">${ids.map((id) => { const a = S.exercises[id]; return `<button class="row" data-a="pAlt" data-id="${esc(id)}"><div><b>${exName(a)}</b><p class="mu small">${id === p.base.exerciseId ? tr('원래 운동') : lastLine(a)}</p></div>${icon('chev')}</button>`; }).join('') || tr('<p class="empty">등록된 대체 운동이 없습니다.</p>')}</div>
    <button class="btn big" data-a="pLib">${tr('라이브러리에서 선택')}</button>`;
  },
  plate(sh) {
    const s = active(), ex = s.exercises[s.curEx];
    const w = sh.w ?? ex.sets[selectedSet(ex)]?.weight ?? '';
    const r = L.plateCalc(num(w), S.settings.barWeight, S.settings.plates);
    return `<h3>${tr('플레이트 계산기')}</h3><label class="field">${tr('목표 총중량 (kg)')}<input id="plW" inputmode="decimal" data-i="plate" value="${esc(w)}"></label>
    <div id="plOut">${plateOut(r)}</div><p class="mu small">${tr('바')} ${esc(S.settings.barWeight)}${tr('kg · 한쪽 플레이트')} ${esc(S.settings.plates.join(', '))}${tr('kg (설정에서 변경)')}</p>`;
  },
  pain() {
    const s = active();
    const parts = [tr('목'), tr('어깨'), tr('팔꿈치'), tr('손목'), tr('등'), tr('허리'), tr('엉덩이'), tr('무릎'), tr('발목'), tr('기타')];
    return `<h3>${tr('통증 · 불편함 기록')}</h3>${s.pain.map((p, i) => `<div class="row"><div><b>${esc(p.part)}</b> <span class="mu">${tr('강도')} ${esc(p.level)}/3</span><p class="mu small">${esc(p.note || '')}</p></div><button class="icon-btn" data-a="delPain" data-id="${i}" aria-label="${tr('삭제')}">${icon('x')}</button></div>`).join('')}
    <label class="lab">${tr('부위')}</label><div class="chips wrap">${parts.map((p) => `<button class="chip ${sheetState.pp === p ? 'on' : ''}" data-a="pickPart" data-id="${p}">${p}</button>`).join('')}</div>
    <label class="lab">${tr('강도')}</label>${chips('pickLvl', 3, sheetState.pl, [tr('약간'), tr('불편'), tr('심함')])}
    <input id="painNote" placeholder="${tr('메모 (선택) 예: 내릴 때 찌릿함')}" maxlength="120" value="${esc(sheetState.note || '')}"><button class="btn primary big" data-a="addPain">${tr('기록 추가')}</button>
    <p class="mu small">${tr('통증이 계속되거나 심하면 운동을 중단하고 전문가와 상담하세요.')}</p>`;
  },
  picker(sh) {
    return `<h3>${tr('운동 선택')}</h3><input id="pickQ" data-i="pickQ" placeholder="${tr('이름·근육·기구 검색')}" value="${esc(sh.q || '')}"><div class="list" id="pickList">${pickList(sh.q || '')}</div>
    <button class="btn big" data-a="newExercise">${icon('plus')} ${tr('새 운동 만들기')}</button>`;
  },
  item(sh) {
    const r = S.routines[sh.rid], it = r.items[sh.idx], e = S.exercises[it.exerciseId], tm = e?.mode === 'time';
    sh.exId = it.exerciseId; sh.unit = unitKey(modeOf(it.exerciseId)); // what this form was drawn for: checked again on save (Codex H5-CR-07)
    return `<h3>${e ? exName(e) : tr('삭제된 운동')}</h3>
    <div class="grid2"><label class="field">${tr('세트 수')}<input id="fSets" inputmode="numeric" value="${it.sets}"></label><label class="field">${tr('휴식(초)')}<input id="fRest" inputmode="numeric" value="${it.rest}"></label>
    <label class="field">${tm ? tr('목표 최소(초)') : tr('반복 최소')}<input id="fMin" inputmode="numeric" value="${it.repMin}"></label><label class="field">${tm ? tr('목표 최대(초)') : tr('반복 최대')}<input id="fMax" inputmode="numeric" value="${it.repMax}"></label>
    <label class="field">${tr('목표 RIR')}<input id="fRir" inputmode="numeric" value="${esc(it.rir)}"></label></div>
    ${termTip(sh, tr('RIR이 뭔가요?'), ['rir'])}
    <button class="btn primary big" data-a="saveItem">${tr('저장')}</button>
    <div class="tools"><button class="btn" data-a="replaceItem">${icon('swap')} ${tr('운동 교체')}</button>${e ? tr('<button class="btn" data-a="editExFromItem">운동 정보 편집</button>') : ''}</div>`;
  },
  lib(sh) {
    return `<h3>${tr('운동 라이브러리')}</h3><input id="pickQ" data-i="libQ" placeholder="${tr('검색')}" value="${esc(sh.q || '')}"><div class="list" id="pickList">${pickList(sh.q || '', true)}</div><button class="btn big" data-a="newExercise">${icon('plus')} ${tr('새 운동 만들기')}</button>`;
  },
  exedit(sh) {
    const e = sh.ex;
    const tm = e.mode === 'time', nl = L.noLoad(e.mode);
    const sel = (id, opts, v, c) => `<select id="${id}"${c ? ` data-c="${c}"` : ''}>${opts.map(([k, n]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${n}</option>`).join('')}</select>`;
    const mus = (id, arr) => `<div class="chips wrap" id="${id}">${MUSCLES.map((m) => `<button type="button" class="chip ${arr.includes(m) ? 'on' : ''}" data-a="togMuscle" data-id="${id}" data-m="${m}">${tx(m)}</button>`).join('')}</div>`;
    return `<h3>${e.isNew ? tr('새 운동') : tr('운동 정보')}</h3>
    ${!e.isNew && S.exercises[e.id] ? `<details class="acc" data-i="libguide" ${sh.guide ? 'open' : ''}><summary>${tr('자세 가이드')}</summary>${guideHTML(S.exercises[e.id])}</details>` : ''}
    <label class="field">${tr('한글 이름')}<input id="xKo" value="${esc(e.ko)}" maxlength="40"></label><label class="field">${tr('영문 이름')}<input id="xName" value="${esc(e.name)}" maxlength="50"></label>
    <div class="grid2"><label class="field">${tr('기구')}${sel('xEq', EQUIPMENT.map((q) => [q, tx(q)]), e.equipment)}</label><label class="field">${tr('중량 기준')}${sel('xMode', Object.entries(MODES).map(([k, v]) => [k, tx(v)]), e.mode, 'xMode')}</label></div>
    <label class="lab">${tr('주요 근육')}</label>${mus('xP', e.primary)}<label class="lab">${tr('보조 근육')}</label>${mus('xS', e.secondary)}
    <div class="grid2"><label class="field">${tr('기본 세트')}<input id="xSets" inputmode="numeric" value="${esc(e.sets)}"></label><label class="field">${tr('휴식(초)')}<input id="xRest" inputmode="numeric" value="${esc(e.rest)}"></label>
    <label class="field">${tm ? tr('목표 최소(초)') : tr('반복 최소')}<input id="xMin" inputmode="numeric" value="${esc(e.repMin)}"></label><label class="field">${tm ? tr('목표 최대(초)') : tr('반복 최대')}<input id="xMax" inputmode="numeric" value="${esc(e.repMax)}"></label>
    <label class="field">${tr('목표 RIR')}<input id="xRir" inputmode="numeric" value="${esc(e.rir)}"></label>${nl ? `<input id="xInc" type="hidden" value="${esc(e.mode === 'spring' ? 1 : e.inc)}">` : `<label class="field">${tr('증량 단위(kg)')}<input id="xInc" inputmode="decimal" value="${esc(e.inc)}"></label>`}</div>
    ${termTip(sh, tr('RIR이 뭔가요?'), ['rir'])}
    <label class="field">${tr('증량 제안 방식')}${sel('xRule', Object.entries(L.RULES).map(([k, v]) => [k, tx(v)]), L.ruleOf(e))}</label>
    ${[['xSetup', tr('기구 세팅 방법'), 'setup'], ['xForm', tr('올바른 자세'), 'form'], ['xBreath', tr('호흡법'), 'breath'], ['xTempo', tr('반복 속도'), 'tempo'], ['xMis', tr('자주 발생하는 실수'), 'mistakes']].map(([id, n, k]) => `<label class="field">${n}<textarea id="${id}" rows="2">${esc(guideText(e, k) || '')}</textarea></label>`).join('')}
    <label class="lab">${tr('대체 운동')}</label><div class="chips wrap">${(e.alts || []).map((id) => `<button type="button" class="chip on" data-a="rmAlt" data-id="${esc(id)}">${esc(S.exercises[id] ? nm(S.exercises[id]) : id)} ✕</button>`).join('')}<button type="button" class="chip" data-a="addAlt">${icon('plus')}</button></div>
    <button class="btn primary big" data-a="saveEx">${tr('저장')}</button>${!e.isNew && e.custom ? tr('<button class="btn big danger" data-a="delEx">이 운동 삭제</button>') : ''}`;
  },
  saveFail(sh) {
    return `<h3>${tr('저장하지 못했어요')}</h3><p class="mu">${tr('기기 저장 공간이 부족하거나 브라우저가 저장을 막았습니다. 운동은')} <b>${tr('종료되지 않았고')}</b> ${tr('지금까지의 기록은 화면에 그대로 있어요.')}</p>
    <button class="btn primary big" data-a="exportJson">${tr('JSON 백업 내보내기 (권장)')}</button><button class="btn big" data-a="retryFinish">${tr('다시 저장 시도')}</button><button class="btn big" data-a="closeSheet">${tr('운동 계속하기')}</button>`;
  },
  setType(sh) {
    const t = typeTarget(), cur = t?.st.type;
    const opt = [['work', tr('일반'), ''], ['warmup', tr('워밍업'), 'W'], ['drop', tr('드롭'), 'D'], ['failure', tr('실패'), 'F']];
    return `<h3>${tr('세트 종류')}</h3><div class="list grp">${opt.map(([k, n, l]) => `<button class="row ${cur === k ? 'on' : ''}" data-a="pickType" data-id="${k}" aria-pressed="${cur === k}"><b>${n}</b><span class="mu">${l}</span></button>`).join('')}</div>${termTip(sh, tr('세트 종류 설명'), ['warmup', 'drop', 'failure'])}`;
  },
  confirm(sh) {
    return `<h3>${esc(sh.title)}</h3><p class="mu">${esc(sh.msg)}</p><button class="btn big ${sh.danger ? 'danger' : 'primary'}" data-a="confirmOk">${esc(sh.ok || tr('확인'))}</button><button class="btn big" data-a="closeSheet">${tr('취소')}</button>`;
  },
  info() {
    return `<h3>${tr('타이머 알림 안내')}</h3><ul class="info"><li><b>${tr('화면이 켜져 있을 때')}</b>${tr(': 종료 시 알림음')}${navigator.vibrate ? tr('·진동') : ''}${tr('이 울립니다 (설정에서 끌 수 있어요).')}</li>
    <li><b>${tr('화면 잠금/앱 전환')}</b>${tr(': 웹앱은 백그라운드에서 소리를 낼 수 없습니다. 다시 열면 실제 경과 시간 기준으로')} <b>${tr('남은 시간이 정확히 복원')}</b>${tr('됩니다.')}</li>
    <li>${navigator.vibrate ? tr('이 기기는 진동을 지원합니다.') : tr('이 기기(iPhone Safari 등)는 웹 진동을 지원하지 않습니다.')}</li>
    <li>${tr('운동 중에는 화면 켜짐 유지(Wake Lock)를 사용해 잠김을 줄입니다.')} ${'wakeLock' in navigator ? '' : tr('(이 브라우저는 미지원)')}</li></ul><button class="btn big" data-a="closeSheet">${tr('확인')}</button>`;
  },
};
const sheetState = { pp: null, pl: 2, note: '' };
const keepPainNote = () => { const el = document.getElementById('painNote'); if (el) sheetState.note = el.value; };
const fmtKg = (n) => String(+(+n).toFixed(3)); // plates such as 1.125 kg: fmtNum's 2 decimals would show 1.13 (Codex R2-10)
function plateOut(r) {
  if (r.error) return `<p class="mu">${tr(r.error)}</p>`;
  const lst = r.perSide.length ? r.perSide.map((p) => `<span class="plate p${String(p.plate).replace('.', '_')}"><b>${fmtKg(p.plate)}</b> × ${p.count}</span>`).join('') : tr('<span class="mu">바만 사용</span>');
  return `<div class="plates">${lst}</div><p>${r.ok ? `${tr('한쪽 합계')} ${fmtKg((r.achieved - S.settings.barWeight) / 2)}${tr('kg · 총')} <b>${fmtKg(r.achieved)}kg</b>` : `<span class="warnline">${tr('정확히 맞출 수 없어요. 가장 가까운 무게는')} <b>${fmtKg(r.achieved)}kg</b> ${tr('(남는')} ${fmtKg(r.remainder * 2)}kg)</span>`}</p>`;
}
function pickList(q, lib) {
  const k = q.trim().toLowerCase();
  const arr = Object.values(S.exercises).filter((e) => !k || [e.ko, e.name, e.equipment, ...e.primary].join(' ').toLowerCase().includes(k)).sort((a, b) => a.ko.localeCompare(b.ko, 'ko'));
  return arr.map((e) => `<button class="row" data-a="${lib ? 'editEx' : 'pick'}" data-id="${esc(e.id)}"><div><b>${exName(e)}</b><p class="mu small">${e.primary.map((m) => esc(tx(m))).join(', ')} · ${esc(tx(e.equipment))}${e.custom ? tr(' · 직접 만듦') : ''}</p></div>${icon('chev')}</button>`).join('') || tr('<p class="empty">검색 결과가 없습니다.</p>');
}
const confirmSheet = (title, msg, ok, run, danger = true) => { ui.sheet = { type: 'confirm', title, msg, ok, run, danger }; renderSheet(); };

// ================= Actions =================
const cur = () => { const s = active(); return s ? s.exercises[clamp(s.curEx, 0, s.exercises.length - 1)] : null; };
function blankExercise() {
  return { isNew: true, id: 'c-' + uid(), custom: true, name: '', ko: '', primary: [], secondary: [], equipment: tr('덤벨'), mode: 'total', sets: 3, repMin: 8, repMax: 12, rir: 2, rest: 90, inc: 2.5, rule: 'strict', setup: '', form: '', breath: '', tempo: '', mistakes: '', alts: [] };
}
function readMuscles(id) { return [...document.querySelectorAll(`#${id} .chip.on`)].map((b) => b.dataset.m); }
function pickerReturn(exId) {
  const p = ui.pickCtx;
  const s = active();
  if (p === 'session-add') {
    const ex = S.exercises[exId];
    s.exercises.push(buildExercise(exId, itemDefaults(ex)));
    s.curEx = s.exercises.length - 1; ui.setIdx = null; closeSheet(); save(); render(); toast(tr('운동을 추가했습니다'));
  } else if (p === 'session-replace') replaceCurrent(exId);
  else if (p === 'start-replace') swapPlan(exId);
  else if (p === 'routine-add') {
    const r = S.routines[ui.routineId], ex = S.exercises[exId];
    r.items.push({ id: uid(), exerciseId: exId, ...itemDefaults(ex) }); r.updatedAt = Date.now();
    save(); closeSheet(); render();
  } else if (p === 'routine-replace') {
    const r = S.routines[ui.routineId], it = r.items[ui.itemIdx], ex = S.exercises[exId];
    Object.assign(it, { exerciseId: exId, ...itemDefaults(ex) }); r.updatedAt = Date.now();
    save(); closeSheet(); render();
  } else if (p === 'alt-add') {
    const parent = ui.parentEx; ui.pickCtx = ui.prevCtx || 'lib';
    ui.editEx = { ...parent, alts: [...new Set([...(parent.alts || []), exId])].filter((i) => i !== parent.id) };
    ui.sheet = { type: 'exedit', ex: ui.editEx }; renderSheet();
  }
}
function replaceCurrent(newId) {
  const s = active(), i = s.curEx, old = s.exercises[i], ex = S.exercises[newId];
  if (!ex) return;
  const fresh = buildExercise(newId, { ...itemDefaults(ex), sets: old.sets.filter(L.isMain).length || ex.sets });
  if (old.sets.some((x) => x.done)) { old.link = false; s.exercises.splice(i + 1, 0, fresh); s.curEx = i + 1; fresh.replacedFrom = old.exerciseId; }
  else { s.exercises[i] = fresh; fresh.replacedFrom = old.exerciseId; }
  ui.setIdx = null; closeSheet(); save(); render(); toast(EN ? `Switched to ${nm(ex)}` : `${ex.ko}(으)로 변경`);
}
// Start sheet: today's plan. Each entry keeps the routine item it came from (base), so swapping back restores it.
function openStartSheet(rid) {
  const r = S.routines[rid];
  const plan = r.items.filter((i) => S.exercises[i.exerciseId]).map((i) => ({ ...i, skipped: false, from: null, base: i, unit: unitKey(modeOf(i.exerciseId)), baseUnit: unitKey(modeOf(i.exerciseId)) }));
  ui.startDraft = { type: 'start', rid, cond: 3, fat: 3, min: 0, plan };
  ui.sheet = ui.startDraft; renderSheet();
}
function swapPlan(newId) {
  const d = ui.startDraft, idx = ui.swapIdx, p = d?.plan[idx], ex = S.exercises[newId];
  if (!p || !ex) return;
  if (staleDraft(d.plan)) { ui.sheet = null; ui.startDraft = null; ui.pickCtx = null; render(); return toast(tr('운동 설정이 바뀌어 다시 열어 주세요'), 'bad'); } // Codex H5-CR-06
  const keep = { skipped: false, base: p.base, baseUnit: p.baseUnit, unit: unitKey(ex.mode) };
  d.plan[idx] = newId === p.base.exerciseId ? { ...p.base, ...keep, from: null }
    : { ...p.base, exerciseId: newId, repMin: ex.repMin, repMax: ex.repMax, rir: ex.rir, rest: ex.rest, from: p.base.exerciseId, ...keep };
  ui.pickCtx = null; ui.sheet = d; renderSheet();
  toast(EN ? `Today: ${nm(ex)}` : `오늘은 ${ex.ko}(으)로 해요`);
}
const keepGuide = (e, f, v) => (v === (guideText(e, f) || '').trim() ? e[f] || '' : v);
function saveExerciseFromSheet() {
  const sh = ui.sheet, e = sh.ex, g = (id) => document.getElementById(id).value.trim();
  const out = { ...e, ko: g('xKo'), name: g('xName'), equipment: g('xEq'), mode: g('xMode'), primary: readMuscles('xP'), secondary: readMuscles('xS'),
    sets: Math.round(num(g('xSets'))), rest: Math.round(num(g('xRest'))), repMin: Math.round(num(g('xMin'))), repMax: Math.round(num(g('xMax'))), rir: Math.round(num(g('xRir'))), inc: num(g('xInc')), rule: g('xRule') || L.ruleOf({ mode: g('xMode') }),
    setup: keepGuide(e, 'setup', g('xSetup')), form: keepGuide(e, 'form', g('xForm')), breath: keepGuide(e, 'breath', g('xBreath')), tempo: keepGuide(e, 'tempo', g('xTempo')), mistakes: keepGuide(e, 'mistakes', g('xMis')) };
  if (!out.ko && !out.name) return toast(tr('운동 이름을 입력하세요'), 'bad');
  if (!out.ko) out.ko = out.name; if (!out.name) out.name = out.ko;
  if (!out.primary.length) return toast(tr('주요 근육을 하나 이상 선택하세요'), 'bad');
  if (![out.sets, out.rest, out.repMin, out.repMax, out.rir, out.inc].every(Number.isFinite) || out.sets < 1 || out.sets > 12 || out.rest < 0 || out.rest > 900 || out.repMin < 1 || out.repMax < out.repMin || out.repMax > (out.mode === 'time' ? L.TIME_MAX : 100) || out.rir < 0 || out.rir > 10 || out.inc <= 0 || out.inc > 100) return toast(tr('세트·반복·RIR·휴식·증량 값을 확인하세요 (반복 최소 ≤ 최대)'), 'bad');
  const isNew = out.isNew; delete out.isNew;
  if (out.mode === 'spring') out.inc = 1;
  // H5: seconds ↔ reps against the SAVED definition: routine items take the new targets, an open start draft closes (Codex H5-R2-05, H5-R3-03)
  const base = ui.editBase?.id === out.id ? ui.editBase : null;
  // another tab changed this exercise's mode while the editor was open: never write the old mode back (Codex H5-R2C-02)
  if (base && S.exercises[out.id] && S.exercises[out.id].mode !== base.mode) { ui.sheet = { type: 'lib', q: '' }; render(); return toast(tr('운동 설정이 바뀌어 다시 열어 주세요'), 'bad'); }
  const prev = S.exercises[out.id], unitChanged = prev && (prev.mode === 'time') !== (out.mode === 'time');
  // the exercise and its routine items are one save: if storing fails, all of it goes back and the editor stays open (Codex H5-CR-11)
  const undo = [], draft = ui.startDraft; // the same item objects are put back, so anything holding them stays in step
  S.exercises[out.id] = out;
  if (unitChanged) {
    for (const r of Object.values(S.routines)) for (const it of r.items) if (it.exerciseId === out.id) {
      undo.push([it, it.repMin, it.repMax, r, r.updatedAt]); it.repMin = out.repMin; it.repMax = out.repMax; r.updatedAt = Date.now();
    }
    ui.startDraft = null;
  }
  if (!save()) {
    if (prev) S.exercises[out.id] = prev; else delete S.exercises[out.id];
    // newest first: a routine holding the exercise twice ends at its first time (Codex H5-R2C-07)
    for (const [it, a, b, r, t] of undo.reverse()) { it.repMin = a; it.repMax = b; r.updatedAt = t; }
    ui.startDraft = draft; return; // save() already showed the storage error
  }
  if (isNew && ui.pickCtx && ui.pickCtx !== 'lib') { pickerReturn(out.id); return; }
  ui.sheet = { type: 'lib', q: '' }; if (unitChanged) render(); else renderSheet(); // the routine editor underneath shows the new targets (Codex H5-CR-15)
  toast(tr('저장했습니다'));
}

const A = {
  tab: (id) => { ui.tab = id; ui.routineId = null; ui.sessionId = null; render(); },
  closeSheet: () => closeSheet(),
  // today
  openStart: (id) => openStartSheet(id),
  sCond: (id) => { ui.sheet.cond = +id; renderSheet(); }, sFat: (id) => { ui.sheet.fat = +id; renderSheet(); }, sMin: (id) => { ui.sheet.min = +id; renderSheet(); },
  doStart: () => { const sh = ui.sheet; startSession(sh.rid, { cond: sh.cond, fat: sh.fat, minutes: sh.min, plan: sh.plan }); },
  recMuscle: (id) => { ui.recSel = id; recPaint(); }, // in place, no render (H4-09)
  pSkip: (id) => { const p = ui.sheet.plan[+id]; p.skipped = !p.skipped; renderSheet(); },
  pSwap: (id) => { ui.startDraft.scroll = $sheet.querySelector('.sheetbox')?.scrollTop || 0; ui.swapIdx = +id; ui.sheet = { type: 'startAlt', idx: +id }; renderSheet(); },
  pAlt: (id) => swapPlan(id),
  pLib: () => { ui.pickCtx = 'start-replace'; ui.sheet = { type: 'picker', q: '' }; renderSheet(); },
  resume: () => { ui.inWorkout = true; ui.focusPanel = true; wakeLock(true); render(); },
  exitWorkout: () => { ui.inWorkout = false; ui.hold = null; wakeLock(false); render(); },
  // H5 hold timer
  holdStart: () => {
    const ex = cur(), i = ex ? selectedSet(ex) : -1, st = ex?.sets[i];
    if (!st || st.done || ex.snap.mode !== 'time') return;
    if (S.timer) timer.stop(); // one sound at a time
    ui.hold = { gen: S.meta?.restoreId ?? null, sessionId: active().id, exId: ex.id, setId: st.id, startAt: Date.now(), target: st.reps > 0 ? st.reps : 0, fired: false };
    render();
  },
  holdStop: () => { const h = holdTarget(); if (h) { h.st.reps = holdSecs(); h.st.touched = true; save(); } ui.hold = null; render(); },
  // H5 next step
  openNext: () => {
    const ex = cur(); if (!ex) return;
    const to = L.progressionTarget(ex.exerciseId, S.exercises[ex.exerciseId], S.exercises, ex.snap.mode, suggestionFor(ex), lastHist(ex.exerciseId, ex.snap.mode)[0]);
    if (!to) return;
    ui.sheet = { type: 'next', sessId: active().id, exId: ex.id, to }; renderSheet();
  },
  pickNext: () => {
    const sh = ui.sheet, s = active(), ex = cur();
    if (sh?.type !== 'next' || !s || s.id !== sh.sessId || ex?.id !== sh.exId || !S.exercises[sh.to]) { ui.sheet = null; return render(); }
    A.replaceWith(sh.to);
  },
  setPlace: (id) => { // a failed save keeps the old place, like the language switch
    if ((id !== 'gym' && id !== 'home') || id === curPlace()) return;
    const prev = S.settings.place; S.settings.place = id;
    if (!save()) { S.settings.place = prev; toast(tr('저장하지 못했어요'), 'bad'); }
    render(); document.querySelector(`[data-a="setPlace"][data-id="${curPlace()}"]`)?.focus({ preventScroll: true });
  },
  rPlace: (id) => { const r = S.routines[ui.routineId]; if (!r) return; if (id === 'home') r.place = 'home'; else delete r.place; r.updatedAt = Date.now(); save(); render(); },
  // workout
  selEx: (id) => { ui.focusPanel = true; const s = active(); s.curEx = +id; ui.setIdx = null; save(); render(); },
  jumpEx: (id) => { ui.focusPanel = true; const s = active(); s.curEx = +id; ui.setIdx = null; save(); closeSheet(); render(); },
  nextEx: () => { ui.focusPanel = true; const s = active(); let i = s.curEx + 1; while (i < s.exercises.length && s.exercises[i].skipped) i++; if (i < s.exercises.length) s.curEx = i; ui.setIdx = null; save(); render(); },
  selSet: (id) => { ui.focusPanel = true; ui.setIdx = +id; render(); },
  wStep: (id) => {
    const ex = cur(), i = selectedSet(ex), st = ex.sets[i], lad = ladderOf(ex);
    st.touched = true;
    if (ex.snap.mode === 'time') return;
    if (ex.snap.mode === 'spring') st.weight = clamp(Math.round(st.weight ?? 0) + Math.sign(+id), 1, L.SPRING_MAX); // whole springs, 1..20 (Codex H5-08)
    else if (lad) { const nw = L.ladderStep(lad, st.weight, +id > 0 ? 1 : -1); if (nw == null) return toast(+id > 0 ? tr('보유한 덤벨 중 가장 무거운 무게예요') : tr('보유한 덤벨 중 가장 가벼운 무게예요')); st.weight = nw; }
    else st.weight = Math.max(0, L.round025((st.weight ?? 0) + +id * ex.snap.inc));
    if (st.done) recheck(ex);
    save(); render();
  },
  useLast: () => {
    const ex = cur(), i = selectedSet(ex), st = ex.sets[i], p = prevFor(ex, i); if (!p) return;
    st.weight = p.weight; st.reps = p.reps; st.touched = true; if (st.done) recheck(ex); save(); render(); toast(`${tr('지난번')} ${fmtSet(ex.snap.mode, p)} ${tr('적용')}`);
  },
  pickW: (id) => { const ex = cur(), st = ex.sets[selectedSet(ex)]; st.weight = +id; st.touched = true; if (st.done) recheck(ex); save(); render(); },
  rStep: (id) => { const ex = cur(), st = ex.sets[selectedSet(ex)], t = ex.snap.mode === 'time'; st.reps = clamp((st.reps || 0) + (t ? 5 * Math.sign(+id) : +id), t && st.done ? 1 : 0, t ? L.TIME_MAX : 200); if (st.done) recheck(ex); save(); render(); }, // H5: holds step 5 s up to 600 (Codex H5-10); a completed hold keeps at least 1 s (H5-CR-02)
  setRir: (id) => { const ex = cur(), st = ex.sets[selectedSet(ex)]; if (!st || st.type === 'failure') return; st.rir = +id; save(); render(); },
  complete: () => { const ex = cur(); completeSet(ex, selectedSet(ex)); },
  restAdj: (id) => { const ex = cur(), st = ex.sets[selectedSet(ex)]; st.rest = clamp(restFor(ex, st) + +id, 0, 900); save(); render(); },
  linkEx: (id) => { const s = active(), i = +id; if (s.exercises[i + 1]) { s.exercises[i].link = !s.exercises[i].link; if (s.exercises[i].link && s.exercises[i + 1]) s.exercises[i + 1].link = false; if (s.exercises[i].link && s.exercises[i - 1]) s.exercises[i - 1].link = false; save(); renderSheet(); render(); } },
  uncomplete: () => { const ex = cur(), st = ex.sets[selectedSet(ex)]; st.done = false; st.pr = false; delete st.doneAt; recheck(ex); save(); render(); },
  addSet: () => { // copies the last main set: never a drop's lighter weight, never a failure's forced RIR 0
    const ex = cur(), l = ex.sets.filter(L.isMain).at(-1);
    ex.sets.push(newSet('work', ex.snap.mode === 'time' ? 0 : l ? l.weight : null, l ? l.reps : ex.snap.repMin, l && l.type !== 'failure' ? l.rir : ex.snap.rir));
    ui.setIdx = ex.sets.length - 1; save(); render();
  },
  delSet: () => {
    const ex = cur(); if (ex.sets.length < 2) return;
    const i = selectedSet(ex) >= 0 ? selectedSet(ex) : ex.sets.length - 1;
    const del = () => { const [gone] = ex.sets.splice(i, 1); if (gone?.done) recheck(ex); ui.setIdx = null; save(); closeSheet(); render(); };
    if (ex.sets[i].done) confirmSheet(tr('완료한 세트를 삭제할까요?'), { time: tr('기록된 시간이 사라집니다.'), spring: tr('기록된 스프링 개수와 반복수가 사라집니다.') }[ex.snap.mode] || tr('기록된 중량과 반복수가 사라집니다.'), tr('삭제'), del); else del();
  },
  calcWarm: () => {
    const ex = cur(), kind = R.warmKind(ex.snap, S.exercises[ex.exerciseId], ex.exerciseId);
    if (!kind) return;
    const r = R.insertWarmups(ex, kind, S.settings, uid);
    if (r === 'noWeight') return toast(tr('첫 세트 무게를 입력하세요'), 'bad');
    if (r === 'none') { save(); render(); return toast(tr('추가할 워밍업이 없어요')); }
    ui.setIdx = ex.sets.findIndex((s) => s.type === 'warmup' && !s.done);
    save(); render(); toast(tr('워밍업 {n}세트 추가', { n: r }));
  },
  setType: (id) => { // tap on a set number: select it and open the type menu (bound to ids, not to the row's index)
    const ex = cur(), st = ex.sets[+id]; if (!st) return;
    ui.setIdx = +id; ui.focusPanel = true;
    if (st.done) { render(); return toast(tr('완료 취소 후 변경하세요'), 'bad'); }
    ui.sheet = { type: 'setType', sessId: active().id, exId: ex.id, setId: st.id, gen: S.meta?.restoreId ?? null };
    render(); // render() draws the sheet too
  },
  pickType: (type) => {
    const t = typeTarget();
    if (!t || t.st.done) { ui.sheet = null; ui.setIdx = null; render(); return; }
    ui.setIdx = t.idx;
    R.setType(t.ex, t.idx, type);
    ui.sheet = null; save(); render();
  },
  applySug: () => {
    const ex = cur(), sug = suggestionFor(ex); if (!sug || (sug.type !== 'increase' && sug.type !== 'reduce') || sug.to == null) return;
    const h = lastHist(ex.exerciseId, ex.snap.mode)[0], pw = L.doneWork(h);
    let k = 0;
    const lad = ladderOf(ex);
    for (const st of ex.sets) if (L.isMain(st)) {
      if (!st.done) {
        const base = pw[Math.min(k, pw.length - 1)].weight;
        const nw = lad ? L.ladderStep(lad, base, sug.delta > 0 ? 1 : -1) : null;
        st.weight = ex.snap.mode === 'spring' ? clamp(Math.round(base + sug.delta), 1, L.SPRING_MAX) : Math.max(0, nw ?? L.round025(base + sug.delta)); // springs stay 1..20 (Codex H5-09, H5-R2-03)
        if (ex.snap.mode === 'spring') st.touched = true; // per-set springs are not flattened by the next completed set (Codex H5-R2C-01)
      }
      k++;
    }
    ex.sugApplied = true; save(); render(); toast(tr('미완료 세트에 제안 중량을 적용했습니다'));
  },
  skipEx: () => { const ex = cur(); const go = () => { ex.skipped = true; ui.setIdx = null; save(); closeSheet(); A.nextEx(); }; if (ex.sets.some((s) => s.done)) confirmSheet(tr('운동을 건너뛸까요?'), tr('이미 완료한 세트는 기록에 남습니다.'), tr('건너뛰기'), go, false); else go(); },
  unskip: () => { cur().skipped = false; save(); render(); },
  openExList: () => { ui.sheet = { type: 'exlist' }; renderSheet(); },
  moveEx: (id, el) => { const s = active(), i = +id, d = +el.dataset.d, j = i + d; if (j < 0 || j >= s.exercises.length) return; const curId = s.exercises[s.curEx].id; for (const k of [i - 1, i, j - 1, j]) if (s.exercises[k]) s.exercises[k].link = false; [s.exercises[i], s.exercises[j]] = [s.exercises[j], s.exercises[i]]; s.curEx = s.exercises.findIndex((e) => e.id === curId); save(); renderSheet(); render(); },
  addToSession: () => { ui.pickCtx = 'session-add'; ui.sheet = { type: 'picker', q: '' }; renderSheet(); },
  openAlt: () => { ui.sheet = { type: 'alt' }; renderSheet(); },
  replaceWith: (id) => { const ex = cur(); if (ex.sets.some((s) => s.done)) confirmSheet(tr('대체 운동으로 바꿀까요?'), tr('이미 완료한 세트가 있어 기존 운동은 유지하고, 선택한 운동을 바로 다음에 추가합니다.'), tr('추가'), () => replaceCurrent(id), false); else replaceCurrent(id); },
  pickReplace: () => { ui.pickCtx = 'session-replace'; ui.sheet = { type: 'picker', q: '' }; renderSheet(); },
  openPlate: () => { ui.sheet = { type: 'plate' }; renderSheet(); },
  openTimer: () => { if (!timerOpenable()) return; ui.sheet = { type: 'timer' }; render(); },
  timerInfo: () => { ui.sheet = { type: 'info' }; renderSheet(); },
  // H6: only the sheet is drawn, so typed values and scroll stay; the tapped word gets the focus back (see REV-F-002 below)
  term: (id, el) => { const ids = termIds(id); if (!ids.length) return; ui.sheet = { type: 'term', ids }; renderSheet(); if (el) { opener = el; openerKey = `[data-a="term"][data-id="${CSS.escape(id)}"]`; } },
  // the tapped card is the opener even when the tap did not focus it (iPhone Safari), so closing returns focus there (REV-F-002)
  openRanks: (id, el) => { ui.sheet = { type: 'ranks' }; renderSheet(); opener = el; openerKey = '[data-a="openRanks"]';
    // open with the current rank (or the first goal) in the middle; scroll only the sheet, never the page behind
    const box = $sheet.querySelector('.sheetbox'), hit = box?.querySelector('.lad.cur, .lad.next');
    if (hit) box.scrollTop = hit.offsetTop - box.clientHeight / 2 + hit.offsetHeight / 2; },
  openPain: () => { sheetState.pp = null; sheetState.pl = 2; sheetState.note = ''; ui.sheet = { type: 'pain' }; renderSheet(); },
  pickPart: (id) => { keepPainNote(); sheetState.pp = id; renderSheet(); }, pickLvl: (id) => { keepPainNote(); sheetState.pl = +id; renderSheet(); },
  addPain: () => { if (!sheetState.pp) return toast(tr('부위를 선택하세요'), 'bad'); active().pain.push({ part: sheetState.pp, level: sheetState.pl, note: document.getElementById('painNote').value.trim(), at: Date.now() }); sheetState.pp = null; sheetState.note = ''; save(); renderSheet(); render(); },
  delPain: (id) => { active().pain.splice(+id, 1); save(); renderSheet(); render(); },
  openFinish: () => { ui.sheet = { type: 'finish', sat: 3, note: '' }; renderSheet(); },
  sSat: (id) => { ui.sheet.note = document.getElementById('postNote')?.value ?? ''; ui.sheet.sat = +id; renderSheet(); },
  doFinish: () => {
    const note = document.getElementById('postNote').value.trim();
    const s = finishSession({ satisfaction: ui.sheet.sat, note });
    if (!s) return;
    if (s.error) { ui.sheet = { type: 'saveFail', sat: ui.sheet.sat, note }; renderSheet(); return; }
    ui.sheet = { type: 'summary', sid: s.id }; render();
  },
  retryFinish: () => { ui.sheet = { type: 'finish', sat: ui.sheet.sat, note: ui.sheet.note }; renderSheet(); },
  discard: () => confirmSheet(tr('기록 없이 종료할까요?'), tr('이번 운동은 저장되지 않습니다.'), tr('종료'), () => { ui.hold = null; S.sessions = S.sessions.filter((s) => s.id !== S.activeId); S.activeId = null; S.timer = null; save(); ui.inWorkout = false; wakeLock(false); closeSheet(); render(); }),
  // timer
  tPause: () => { timer.pause(); render(); }, tResume: () => { timer.resume(); render(); }, tReset: () => { timer.reset(); render(); },
  tAdj: (id) => { timer.adjust(+id); render(); }, tStop: () => { timer.stop(); render(); },
  // routines
  openRoutine: (id) => { ui.routineId = id; render(); }, backRoutines: () => { ui.routineId = null; render(); },
  newRoutine: () => { const id = 'r-' + uid(); S.routines[id] = { id, name: tr('새 루틴'), desc: '', items: [], updatedAt: Date.now(), ...(curPlace() === 'home' ? { place: 'home' } : {}) }; S.routineOrder.push(id); save(); ui.routineId = id; render(); },
  delRoutine: () => { const id = ui.routineId; confirmSheet(tr('루틴을 삭제할까요?'), tr('과거 운동 기록은 그대로 유지됩니다.'), tr('삭제'), () => { delete S.routines[id]; S.routineOrder = S.routineOrder.filter((x) => x !== id); save(); ui.routineId = null; closeSheet(); render(); }); },
  itemUp: (id) => moveItem(+id, -1), itemDown: (id) => moveItem(+id, 1),
  itemDel: (id) => { const r = S.routines[ui.routineId]; r.items.splice(+id, 1); r.updatedAt = Date.now(); save(); render(); },
  addToRoutine: () => { ui.pickCtx = 'routine-add'; ui.sheet = { type: 'picker', q: '' }; renderSheet(); },
  editItem: (id) => { ui.itemIdx = +id; ui.sheet = { type: 'item', rid: ui.routineId, idx: +id }; renderSheet(); },
  saveItem: () => {
    // another tab may have changed this exercise's unit (or the item) while the form was open: never save old targets over it (Codex H5-CR-07)
    const sh = ui.sheet, now = S.routines[sh.rid]?.items[sh.idx];
    if (!now || now.exerciseId !== sh.exId || unitKey(modeOf(now.exerciseId)) !== sh.unit) { closeSheet(); render(); return toast(tr('운동 설정이 바뀌어 다시 열어 주세요'), 'bad'); }
    const g = (id) => num(document.getElementById(id).value);
    const v = { sets: Math.round(g('fSets')), rest: Math.round(g('fRest')), repMin: Math.round(g('fMin')), repMax: Math.round(g('fMax')), rir: Math.round(g('fRir')) };
    const maxR = modeOf(S.routines[ui.sheet.rid]?.items[ui.sheet.idx]?.exerciseId) === 'time' ? L.TIME_MAX : 100; // H5: seconds up to 600
    if (!Object.values(v).every(Number.isFinite) || v.sets < 1 || v.sets > 12 || v.rest < 0 || v.rest > 900 || v.repMin < 1 || v.repMax < v.repMin || v.repMax > maxR || v.rir < 0 || v.rir > 10) return toast(tr('값을 확인하세요 (세트 1~12, 반복 최소 ≤ 최대)'), 'bad');
    const r = S.routines[ui.sheet.rid]; Object.assign(r.items[ui.sheet.idx], v); r.updatedAt = Date.now(); save(); closeSheet(); render();
  },
  replaceItem: () => { ui.pickCtx = 'routine-replace'; ui.sheet = { type: 'picker', q: '' }; renderSheet(); },
  editExFromItem: () => { const it = S.routines[ui.sheet.rid].items[ui.sheet.idx]; A.editEx(it.exerciseId); },
  pick: (id) => pickerReturn(id),
  // library
  openLib: () => { ui.pickCtx = 'lib'; ui.sheet = { type: 'lib', q: '' }; renderSheet(); },
  editEx: (id) => { if (ui.pickCtx !== 'lib' && ui.sheet?.type !== 'lib') ui.pickCtx = 'lib'; ui.editEx = JSON.parse(JSON.stringify(S.exercises[id])); ui.editBase = { id, mode: S.exercises[id].mode }; ui.sheet = { type: 'exedit', ex: ui.editEx }; renderSheet(); },
  newExercise: () => { ui.editBase = null; ui.editEx = blankExercise(); ui.sheet = { type: 'exedit', ex: ui.editEx }; renderSheet(); },
  togMuscle: (id, el) => el.classList.toggle('on'),
  addAlt: () => { ui.parentEx = { ...ui.sheet.ex, ...snapshotForm() }; ui.prevCtx = ui.pickCtx; ui.pickCtx = 'alt-add'; ui.sheet = { type: 'picker', q: '' }; renderSheet(); },
  rmAlt: (id) => { ui.sheet.ex = { ...ui.sheet.ex, ...snapshotForm(), alts: ui.sheet.ex.alts.filter((x) => x !== id) }; ui.editEx = ui.sheet.ex; renderSheet(); },
  saveEx: () => saveExerciseFromSheet(),
  delEx: () => { const e = ui.sheet.ex; confirmSheet(tr('운동을 삭제할까요?'), tr('루틴에서도 제거됩니다. 과거 기록은 유지됩니다.'), tr('삭제'), () => { delete S.exercises[e.id]; for (const r of Object.values(S.routines)) r.items = r.items.filter((i) => i.exerciseId !== e.id); for (const x of Object.values(S.exercises)) x.alts = (x.alts || []).filter((i) => i !== e.id); save(); ui.sheet = { type: 'lib', q: '' }; render(); }); },
  confirmOk: () => { const f = ui.sheet.run; if (typeof f === 'function') f(); },
  // history
  calMonth: (id) => { const d = new Date(ui.month); ui.month = new Date(d.getFullYear(), d.getMonth() + +id, 1).getTime(); ui.day = null; render(); },
  pickDay: (id) => { ui.day = id && ui.day !== id ? id : null; render(); },
  openSession: (id) => { ui.tab = 'history'; ui.sessionId = id; render(); }, backHistory: () => { ui.sessionId = null; render(); },
  delSession: (id) => confirmSheet(tr('이 운동 기록을 삭제할까요?'), tr('삭제하면 복구할 수 없습니다. (JSON 백업이 있다면 복원 가능)'), tr('삭제'), () => { S.sessions = S.sessions.filter((s) => s.id !== id); save(); ui.sessionId = null; closeSheet(); render(); }),
  // progress
  bwAdd: () => {
    const el = document.getElementById('bwIn');
    // drawn yesterday and untouched: that is yesterday's value, not today's weigh-in (Codex H3-R08)
    if (el && el.dataset.day !== todayKey() && el.value === el.defaultValue) { render(); return toast(tr('날짜가 바뀌었어요. 오늘 체중을 입력하세요'), 'bad'); }
    const r = L.parseBodyweight(el?.value); if (r.kind !== 'set') return toast(tr('체중을 확인하세요'), 'bad'); bwSetToday(r.kg); },
  bwDel: (k) => { ui.bwOpen = true; bwWrite(() => { S.bodyLog = S.bodyLog.filter((e) => e.date !== k); }, tr('체중 기록을 지웠어요')); },
  bwAll: () => { ui.bwAll = true; ui.bwOpen = true; render(); },
  period: (id) => { ui.period = id; render(); }, metric: (id) => { ui.metric = id; render(); },
  // settings
  checkUpdate: async () => {
    if (!navigator.onLine) return toast(tr('오프라인이라 확인할 수 없어요. 인터넷 연결 후 다시 시도하세요.'), 'bad');
    toast(tr('업데이트 확인 중…'));
    let latest = null, txt = '';
    try { // ask the server directly, bypassing the service worker and every HTTP cache
      txt = await (await fetch(`sw.js?check=${Date.now()}`, { cache: 'no-store' })).text();
      latest = txt.match(/const VERSION = '([^']+)'/)?.[1] || null;
    } catch (_) {}
    if (!latest) return toast(tr('서버에 연결하지 못했어요. 잠시 후 다시 시도하세요.'), 'bad');
    if (latest === BUILD) return toast(tr('최신 버전이에요 ({v})', { v: BUILD }));
    // New version. The workout data in localStorage is never touched. With a service worker in charge, take the normal
    // update path: the new worker installs fresh files (cache: 'reload'), takes over, and the page reloads itself on
    // controllerchange. Clearing caches and reloading by hand loaded the old files from the HTTP cache (Codex LB-05)
    // and could remove other apps' workers and caches on the same origin (Codex H3-IR-06).
    // the reload would drop what could not be saved: stop and say so (LB-04)
    if (!save()) return toast(tr('저장하지 못해 업데이트를 멈췄어요. 설정에서 백업한 뒤 저장 공간을 정리하고 다시 시도하세요.'), 'bad');
    toast(tr('{v}(으)로 업데이트하는 중…', { v: latest }));
    try {
      // only this app's own worker: a worker of a parent path can control the page too (Codex R2-04)
      const reg = navigator.serviceWorker?.controller && (await navigator.serviceWorker.getRegistration());
      if (reg && reg.scope === new URL('./', location.href).href) {
        // failed: stay and say so. The fallback below would only reload the old files from this worker's cache (S33-CR-03)
        try { await reg.update(); } catch (_) { return toast(tr('업데이트를 끝내지 못했어요. 앱을 닫았다가 다시 열어 보세요.'), 'bad'); }
        // the reload comes only from the takeover (it waits for typing to end); no forced reload that could drop an edit (Codex R2-05)
        setTimeout(() => { if (!swTookOver) toast(tr('업데이트를 끝내지 못했어요. 앱을 닫았다가 다시 열어 보세요.'), 'bad'); }, 15000);
        return;
      }
    } catch (_) {}
    const fails = status.fails; // any save that fails from here on cancels the reload, even if a later one works (Codex V30-R2-03)
    try { // no worker in charge: refresh the browser's HTTP cache (GitHub Pages: max-age=600) using the NEW file list
      const shell = JSON.parse((txt.match(/const SHELL = (\[[^\]]*\])/)?.[1] || '[]').replace(/'/g, '"'));
      await Promise.all(shell.map((u) => fetch(u, { cache: 'reload' }).catch(() => null)));
    } catch (_) {}
    // the page stayed usable during the downloads: an edit made meanwhile must be saved too, or no reload (Codex V30-01)
    document.activeElement?.blur?.(); // a field still being edited commits its change first
    if (status.fails !== fails || !save()) return toast(tr('저장하지 못해 업데이트를 멈췄어요. 설정에서 백업한 뒤 저장 공간을 정리하고 다시 시도하세요.'), 'bad');
    location.replace(location.pathname + `?v=${encodeURIComponent(latest)}`);
  },
  testAlarm: () => { unlockAudio(); if (!S.settings.sound) return toast(tr('휴식 종료 알림음이 꺼져 있어요'), 'bad'); beep(); buzz([200, 100, 200]); },
  addAddon: (id) => {
    const s = active(), r = S.routines[id]; if (!s || !r) return;
    const items = r.items.filter((i) => S.exercises[i.exerciseId]);
    const first = s.exercises.length;
    for (const i of items) s.exercises.push(buildExercise(i.exerciseId, i));
    s.addons = [...new Set([...(s.addons || []), id])];
    s.curEx = first; ui.setIdx = null; ui.inWorkout = true; ui.focusPanel = true; closeSheet(); save(); render();
    toast(tr('{n} {k}종목을 추가했어요', { n: r.name, k: items.length }));
  },
  // plain toggle buttons (aria-pressed, like the weekly-goal chips); keep keyboard focus on the chosen one (REV-D4-007)
  setTheme: (id) => { if (!THEMES.includes(id) || id === themeOf()) return; S.settings.theme = id; save(); render(); document.querySelector(`[data-a="setTheme"][data-id="${id}"]`)?.focus(); },
  setGoal: (id) => { S.settings.weekGoal = clamp(Math.round(+id) || 3, 1, 7); save(); render(); },
  setLang: (id) => { // a failed save keeps the language and the page: the reload would drop unsaved data (LB-04)
    if (id === getLang()) return; const prev = S.settings.lang; S.settings.lang = id;
    if (!save()) { S.settings.lang = prev; return render(); }
    location.reload();
  },
  exportJson: () => download(exportJSON(), `push-and-pull-backup-${ymd(Date.now())}.json`, 'application/json'),
  exportCsv: () => { if (!finished().length) return toast(tr('내보낼 운동 기록이 없습니다'), 'bad'); download(L.toCSV(S.sessions, S.bodyLog), `push-and-pull-${ymd(Date.now())}.csv`, 'text/csv;charset=utf-8'); },
  exportRaw: () => download(status.locked, `push-and-pull-original-${ymd(Date.now())}.json`, 'application/json'),
  exportBefore: () => { const c = restoreCopy(); if (c) download(c.json, `push-and-pull-before-restore-${ymd(Date.now())}.json`, 'application/json'); },
  importPick: () => document.getElementById('file').click(),
  restoreDef: () => { const n = restoreDefaults(); toast(n ? `${tr('기본 항목')} ${n}${tr('개를 복원했습니다')}` : tr('복원할 기본 항목이 없습니다')); render(); },
  resetAll: () => confirmSheet(tr('모든 데이터를 초기화할까요?'), tr('운동 기록, 루틴, 설정이 모두 삭제됩니다. 먼저 JSON 백업을 권장합니다.'), tr('다음'), () => confirmSheet(tr('정말 삭제할까요?'), tr('이 작업은 되돌릴 수 없습니다.'), tr('모두 삭제'), () => { ui.sheet = null; const r = resetAll(); if (!r) { render(); return; } ui.inWorkout = false; ui.tab = 'today'; render(); if (r.leftover) toast(tr('초기화했지만 이전 데이터 복사본을 다 지우지 못했어요. 한 번 더 초기화해 보세요.'), 'bad'); else toast(tr('초기화했습니다')); })),
};
function snapshotForm() {
  const g = (id) => document.getElementById(id)?.value ?? '';
  if (!document.getElementById('xKo')) return {};
  const n = (id) => { const v = num(g(id)); return Number.isFinite(v) ? v : g(id); };
  // an untouched guide keeps its source text, never the translation on screen (Codex H5-CR-10)
  const src = ui.sheet?.ex || {}, gd = (id, f) => keepGuide(src, f, g(id).trim());
  return { ko: g('xKo'), name: g('xName'), equipment: g('xEq'), mode: g('xMode'), primary: readMuscles('xP'), secondary: readMuscles('xS'), sets: n('xSets'), rest: n('xRest'), repMin: n('xMin'), repMax: n('xMax'), rir: n('xRir'), inc: n('xInc'), rule: g('xRule'), setup: gd('xSetup', 'setup'), form: gd('xForm', 'form'), breath: gd('xBreath', 'breath'), tempo: gd('xTempo', 'tempo'), mistakes: gd('xMis', 'mistakes') };
}
function moveItem(i, d) { const r = S.routines[ui.routineId], j = i + d; if (j < 0 || j >= r.items.length) return; [r.items[i], r.items[j]] = [r.items[j], r.items[i]]; r.updatedAt = Date.now(); save(); render(); }
function download(text, name, type) {
  try {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast(tr('파일을 내보냈습니다'));
  } catch (e) { toast(tr('내보내기에 실패했습니다'), 'bad'); }
}

// ================= events =================
document.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-a]');
  if (!el || el.disabled) return;
  const fn = A[el.dataset.a];
  if (!fn) return;
  fn(el.dataset.id, el);
});

document.addEventListener('change', (ev) => {
  const el = ev.target, c = el.dataset.c;
  if (!c) return;
  if (c === 'wInput' || c === 'rInput') {
    // NOTE: no full render here. This handler runs on blur, i.e. between touchstart and click of whatever
    // the user tapped next (usually "세트 완료"); replacing the DOM would swallow that tap.
    const ex = cur(), i = selectedSet(ex); if (i < 0) return;
    const key = c === 'wInput' ? 'weight' : 'reps', m = ex.snap.mode;
    // the whole text must be a number: "12abc" is refused, not read as 12 (Codex H5-CR-02)
    let v = /^\s*(?:\d+(?:[.,]\d*)?|[.,]\d+)\s*$/.test(el.value) ? num(el.value) : el.value.trim() === '' ? NaN : -1;
    // a completed hold or spring set must keep a measurement: no blank, no 0 (Codex H5-CR-02)
    const needs = ex.sets[i].done && ((m === 'time' && key === 'reps') || (m === 'spring' && key === 'weight'));
    if (needs && !(v >= 1)) v = -1;
    if (key === 'weight' && m === 'spring' && Number.isFinite(v) && v > 0) { v = clamp(Math.round(v), 1, L.SPRING_MAX); el.value = String(v); } // 2.5 → 3 (Codex H5-08)
    const max = key === 'weight' ? (m === 'spring' ? L.SPRING_MAX : 1000) : m === 'time' ? L.TIME_MAX : 200;
    const next = el.value.trim() === '' ? (key === 'weight' ? null : 0) : key === 'weight' ? v : Math.round(v);
    if (next === ex.sets[i][key] || (Number.isNaN(next) && el.value.trim() === '')) return; // unchanged: no write
    if (el.value.trim() === '' && !needs) ex.sets[i][key] = key === 'weight' ? null : 0;
    else if (!Number.isFinite(v) || v < 0 || v > max) { toast(tr('올바른 숫자를 입력하세요'), 'bad'); el.value = ex.sets[i][key] != null && ex.sets[i][key] !== 0 ? fmtNum(ex.sets[i][key]) : ''; return; }
    else ex.sets[i][key] = key === 'weight' ? v : Math.round(v);
    if (key === 'weight') ex.sets[i].touched = true;
    if (ex.sets[i].done) recheck(ex);
    save();
    // patch only the text of the selected row's value; never replace a tappable element
    const cell = document.querySelector('.srow.sel .cur'); if (cell) cell.innerHTML = setCur(ex.sets[i], m);
    document.querySelectorAll('.srow .ck').forEach((e, k) => { const st = ex.sets[k], h = st ? ckHTML(st) : ''; if ((e.textContent.trim() === 'PR') !== (h === 'PR')) e.innerHTML = h; }); // only marks that changed
  } else if (c === 'xMode') { // H5: the editor follows the chosen mode at once
    const sh = ui.sheet; if (sh?.type !== 'exedit') return;
    const before = sh.ex.mode, m = el.value, ex = { ...sh.ex, ...snapshotForm(), mode: m };
    if ((before === 'time') !== (m === 'time')) Object.assign(ex, L.unitDefaults(m)); // new unit: its default targets, editable before saving
    if (m === 'spring' && before !== 'spring') { ex.rule = 'manual'; ex.inc = 1; } // more springs is not always harder
    sh.ex = ex; ui.editEx = ex; renderSheet();
  }
  else if (c === 'formBreak') { cur().formBreak = el.checked; save(); }
  else if (c === 'rName') { S.routines[ui.routineId].name = el.value.trim() || tr('이름 없는 루틴'); S.routines[ui.routineId].updatedAt = Date.now(); save(); }
  else if (c === 'sVol') { S.settings.alarmVol = clamp(Math.round(num(el.value)), 1, 10); save(); unlockAudio(); if (Date.now() - (beep.last || 0) > 400) { beep.last = Date.now(); beep(); } }
  else if (c === 'rAddon') { S.routines[ui.routineId].addon = el.checked; S.routines[ui.routineId].updatedAt = Date.now(); save(); }
  else if (c === 'rDesc') { S.routines[ui.routineId].desc = el.value.trim(); save(); }
  else if (c === 'progEx') { ui.progEx = el.value; render(); }
  else if (c === 'tg') { S.settings[el.dataset.k] = el.checked; save(); if (el.dataset.k === 'wakeLock') wakeLock(false); }
  else if (c === 'sBar') { const v = num(el.value); if (v >= 0 && v < 100) S.settings.barWeight = v; else toast(tr('바 무게를 확인하세요'), 'bad'); save(); render(); }
  else if (c === 'sBw') { // H3: a change here is today's record; blank / 0 removes only today's record (Codex H3-11: whole input checked)
    const r = L.parseBodyweight(el.value);
    const show = () => { el.value = S.settings.bodyweight ? String(S.settings.bodyweight) : ''; };
    if (r.kind === 'set') bwSetToday(r.kg, el);
    else if (r.kind === 'clear') { const k = todayKey(); if (S.bodyLog.some((e) => e.date === k)) bwWrite(() => { S.bodyLog = S.bodyLog.filter((e) => e.date !== k); }, tr('오늘 체중 기록을 지웠어요'), el); else show(); }
    else { toast(tr('체중을 확인하세요'), 'bad'); show(); }
  }
  else if (c === 'sWarm') { const v = num(el.value); if (v >= 0 && v <= 600) S.settings.warmupRest = Math.round(v); save(); render(); }
  else if (c === 'sDb') { const p = el.value.split(/[,\s]+/).map(num).filter((n) => n > 0 && n <= 200); if (p.length) S.settings.dumbbells = [...new Set(p)].sort((a, b) => a - b); else toast(tr('덤벨 무게를 한 개 이상 입력하세요'), 'bad'); save(); render(); }
  else if (c === 'sPlates') { const p = el.value.split(/[,\s]+/).map(num).filter((n) => n > 0); if (p.length) S.settings.plates = [...new Set(p)].sort((a, b) => b - a); else toast(tr('플레이트 무게를 입력하세요'), 'bad'); save(); render(); }
  if (el.id === 'file') return;
});
function restoreBackup(text, withoutCopy = false) {
  const e = importJSON(text, withoutCopy);
  if (e === NO_COPY) return confirmSheet(tr('지금 기록의 복사본을 남길 수 없어요'), tr('저장 공간이 부족해요. 그대로 복원하면 지금 기록은 되돌릴 수 없어요. 취소하고 JSON 백업을 먼저 내보내는 것을 권장해요.'), tr('그래도 복원'), () => restoreBackup(text, true));
  if (e) return toast(tr(e), 'bad');
  ui.sheet = null; ui.inWorkout = !!active(); ui.tab = 'today'; render(); toast(tr('복원했습니다'));
}
document.addEventListener('change', async (ev) => {
  if (ev.target.id !== 'file') return;
  const f = ev.target.files[0]; ev.target.value = '';
  if (!f) return;
  if (f.size > 20e6) return toast(tr('파일이 너무 큽니다'), 'bad');
  const text = await f.text();
  let o; try { o = JSON.parse(text); } catch { return toast(tr('JSON 파일을 읽을 수 없습니다'), 'bad'); }
  const err = L.validateBackup(o); if (err) return toast(tr(err), 'bad');
  const n = o.data.sessions.filter((s) => s.status === 'done').length;
  confirmSheet(tr('백업으로 복원할까요?'), tr('백업 파일: 운동 {n}회, 루틴 {r}개. 현재 데이터는 교체됩니다.', { n, r: Object.keys(o.data.routines).length }), tr('복원'), () => restoreBackup(text));
});
// a memo is saved after a pause in typing, and at once when the app is left
let noteT = 0;
const flushNote = () => { if (!noteT) return; clearTimeout(noteT); noteT = 0; save(); };
window.addEventListener('pagehide', flushNote);
document.addEventListener('visibilitychange', () => { if (document.hidden) flushNote(); });
document.addEventListener('input', (ev) => {
  const el = ev.target, i = el.dataset.i;
  if (el.dataset.c === 'sVol') { const v = document.getElementById('volv'); if (v) v.textContent = el.value; }
  if (i === 'note') { const ex = cur(); if (ex) { ex.note = el.value; clearTimeout(noteT); noteT = setTimeout(flushNote, 500); } }
  else if (i === 'pickQ' || i === 'libQ') { ui.sheet.q = el.value; document.getElementById('pickList').innerHTML = pickList(el.value, i === 'libQ'); }
  else if (i === 'plate') { ui.sheet.w = el.value; document.getElementById('plOut').innerHTML = plateOut(L.plateCalc(num(el.value), S.settings.barWeight, S.settings.plates)); }
});
// Number fields: first tap selects the whole value so typing replaces it (caret placement is suppressed once).
const NUMF = 'input[data-c=wInput], input[data-c=rInput]';
document.addEventListener('focusin', (ev) => { const el = ev.target; if (el.matches?.(NUMF)) { el.dataset.fresh = '1'; setTimeout(() => { try { el.select(); } catch (_) {} }, 0); } });
document.addEventListener('focusout', (ev) => { if (ev.target.matches?.(NUMF)) delete ev.target.dataset.fresh; });
for (const t of ['mouseup', 'touchend', 'click']) document.addEventListener(t, (ev) => { const el = ev.target; if (el.matches?.(NUMF) && el.dataset.fresh) { if (t !== 'click') ev.preventDefault(); try { el.select(); } catch (_) {} if (t === 'click') delete el.dataset.fresh; } }, { capture: true, passive: false });
document.addEventListener('toggle', (ev) => { if (ev.target.dataset?.i === 'guide') ui.guideOpen = ev.target.open; if (ev.target.dataset?.i === 'libguide' && ui.sheet) ui.sheet.guide = ev.target.open; if (ev.target.dataset?.t === 'bwOpen') ui.bwOpen = ev.target.open; if (ev.target.dataset?.i === 'tip' && ui.sheet) ui.sheet.tip = ev.target.open; }, true); // H3-IR-12
// a picture that can't be loaded hides the picture row; the text stays ('error' does not bubble, so capture)
document.addEventListener('error', (ev) => { const box = ev.target.closest?.('.fimg'); if (box) box.hidden = true; }, true);
document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Tab' && ui.sheet) { // keep Tab inside the open sheet
    const f = [...$sheet.querySelectorAll('button:not([disabled]), input, textarea, select, summary, [tabindex="0"]')].filter((e) => e.offsetParent !== null);
    if (f.length) { const first = f[0], last = f[f.length - 1]; if (ev.shiftKey && (document.activeElement === first || !f.includes(document.activeElement))) { ev.preventDefault(); last.focus(); } else if (!ev.shiftKey && document.activeElement === last) { ev.preventDefault(); first.focus(); } }
  }
  if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches?.('[data-a="recMuscle"]')) { ev.preventDefault(); A.recMuscle(ev.target.dataset.id); } // H4-09
  if (ev.key === 'Escape' && ui.sheet) closeSheet(); if (ev.key === 'Enter' && ev.target.matches('input[data-c]')) ev.target.blur(); });

// Full-screen timer: drag down to close (besides the X button).
let drag = null;
const dragCancel = () => { if (drag?.on) { drag.box.style.transition = 'transform .18s ease-out'; drag.box.style.transform = ''; } drag = null; };
$sheet.addEventListener('touchstart', (ev) => {
  const box = $sheet.querySelector('.sheetbox.full'), p = ev.touches[0];
  drag = box && ev.touches.length === 1 && box.scrollTop <= 0 ? { box, x: p.clientX, y: p.clientY, dy: 0, on: false } : null;
}, { passive: true });
$sheet.addEventListener('touchmove', (ev) => {
  if (!drag) return;
  const dx = ev.touches[0].clientX - drag.x, dy = ev.touches[0].clientY - drag.y;
  if (!drag.on && (dy < 0 || Math.abs(dx) > Math.abs(dy))) { drag = null; return; } // not a downward drag
  if (ev.cancelable) ev.preventDefault(); // from the first move, or iOS starts rubber-band scrolling
  if (!drag.on && dy < 8) return; // still a tap
  drag.on = true; drag.dy = Math.max(0, dy);
  drag.box.style.transition = 'none'; drag.box.style.transform = `translateY(${drag.dy}px)`;
}, { passive: false });
$sheet.addEventListener('touchend', () => {
  if (drag?.on && drag.dy > 100 && drag.box.isConnected) { drag = null; closeSheet(); } else dragCancel();
});
$sheet.addEventListener('touchcancel', dragCancel);

// Another tab / the installed app changed the data: adopt it instead of overwriting it with our stale copy.
window.addEventListener('storage', (ev) => {
  if (ev.key !== 'pp:v1' || !ev.newValue) return;
  const typing = document.activeElement?.matches?.('input, textarea');
  const shown = status.locked == null ? active()?.id : null;
  ui.hold = null; // H5: another tab changed the data: drop the hold timer rather than guess which set it meant (Codex H5-R2-07)
  load(); applyTheme(); // the theme follows at once, even while this tab is typing (REV-D4-002)
  if (status.locked != null) return render();
  // the shown workout ended or was replaced: redraw even while typing, or its controls act on nothing (Codex H5-R2C-05)
  if (!typing || (ui.inWorkout && active()?.id !== shown)) render(); else { const a = active(); ui.inWorkout = ui.inWorkout && !!a; holdRedraw(); } // no frozen Stop button (Codex H5-CR-08)
});

// ================= boot =================
load();
if (!S.settings.lang) { S.settings.lang = getLang(); save(); }
// tell the user whether storage is durable
(async () => {
  try { if (navigator.storage?.persist) await navigator.storage.persist(); } catch (_) {}
})();
render();
if (status.locked == null && active()) { ui.inWorkout = true; ui.focusPanel = true; wakeLock(true); render(); }

let swTookOver = false; // a new worker took over: the update button's wait is over
if ('serviceWorker' in navigator) {
  // When a new version takes over, reload once so the new files are used right away
  // (only for updates: on the very first install there was no previous controller).
  const hadController = !!navigator.serviceWorker.controller;
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    swTookOver = true;
    if (!hadController || reloading) return;
    reloading = true;
    const typing = document.activeElement?.matches?.('input, textarea');
    if (typing) document.addEventListener('focusout', () => location.reload(), { once: true }); else location.reload();
  });
  navigator.serviceWorker.register('./sw.js').then((r) => r.update()).catch(() => {});
  // the worker stores the pose pictures for the gym; it takes the list even before it controls this first visit (H7)
  navigator.serviceWorker.ready.then((r) => r.active?.postMessage({ img: Object.values(FORM_IMG).flat() })).catch(() => {});
}
window.__pp = { S, ui, A, render, L }; // test hook
