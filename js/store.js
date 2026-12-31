import { DEFAULT_EXERCISES, DEFAULT_ROUTINES, HOME_ROUTINES, NEW_V31 } from './data.js';
import { APP_ID, SCHEMA, validateBackup, normGoal, normalizeSets, normalizeBodyLog, latestBodyweight, earliestDayKey, validKg, usableTime, repairH5 } from './logic.js';

const KEY = 'pp:v1';
const DB_DEFAULT = Array.from({ length: 20 }, (_, i) => (i + 1) * 2); // 2..40 kg, editable in Settings
export const uid = () => (globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2, 10));
const clone = (o) => JSON.parse(JSON.stringify(o));
const defaultSettings = () => ({ sound: true, vibrate: true, wakeLock: true, barWeight: 20, plates: [25, 20, 15, 10, 5, 2.5, 1.25], dumbbells: [...DB_DEFAULT], bodyweight: 0, warmupRest: 45, alarmVol: 6, weekGoal: 3, theme: 'apple', place: 'gym' });

/** The whole persisted document. Shaped so a future cloud sync can diff by id + updatedAt. */
export const S = {
  schema: SCHEMA,
  settings: defaultSettings(),
  exercises: {},      // id -> exercise definition (library)
  routines: {},       // id -> {id,name,desc,items:[{id,exerciseId,sets,repMin,repMax,rir,rest}]}
  routineOrder: [],
  sessions: [],       // finished + the one active session. Each holds snapshots => immune to routine edits
  bodyLog: [],        // H3: [{ date: 'YYYY-MM-DD', kg }], one per date, oldest first. settings.bodyweight mirrors the latest
  activeId: null,
  timer: null,        // {endAt, duration, paused, remaining, label, fired}
  meta: { createdAt: Date.now(), updatedAt: Date.now() },
};

/** locked = the stored text the app could not read (else null). While set, nothing is saved over it. */
export const status = { memoryOnly: false, lastError: null, locked: null, fails: 0 };
let loading = false, saveWanted = false; // load() writes once, and only after the whole read worked
let onError = () => {};
export const setErrorHandler = (f) => (onError = f);

/** A fresh copy of a built-in routine (new item ids). Keeps its place (Codex H5-01). Items whose exercise is not in the
 *  library are left out, so the list, the estimate and the started workout agree (Codex H5-15). When the user changed
 *  an exercise between seconds and reps, its own targets replace the shipped ones (Codex H5-R3-04). */
const builtinRoutine = (r) => ({ id: r.id, name: r.name, desc: r.desc, builtin: true, addon: !!r.addon, ...(r.place === 'home' ? { place: 'home' } : {}), updatedAt: Date.now(),
  items: r.items.filter((i) => Object.hasOwn(S.exercises, i.exerciseId)).map((i) => {
    const it = { id: uid(), ...i }, cur = S.exercises[i.exerciseId], def = DEFAULT_EXERCISES.find((e) => e.id === i.exerciseId);
    if (def && cur && (cur.mode === 'time') !== (def.mode === 'time')) { it.repMin = cur.repMin; it.repMax = cur.repMax; }
    return it;
  }) });

function seed() {
  S.meta = { ...(S.meta || {}), absV11: true, exV19b: true, assistV25: true, bwLogV27: true, homeV31: true }; // fresh installs already get the abs session and the pp-v19 exercises
  S.exercises = {};
  for (const e of DEFAULT_EXERCISES) S.exercises[e.id] = clone(e);
  S.routines = {}; S.routineOrder = [];
  for (const r of DEFAULT_ROUTINES) {
    S.routines[r.id] = builtinRoutine(r);
    S.routineOrder.push(r.id);
  }
}

/** Add missing built-in exercises/routines without touching user edits. Returns #added. */
export function restoreDefaults() {
  let n = 0;
  for (const e of DEFAULT_EXERCISES) if (!S.exercises[e.id]) { S.exercises[e.id] = clone(e); n++; }
  for (const r of DEFAULT_ROUTINES) if (!S.routines[r.id]) {
    const nr = builtinRoutine(r);
    if (!nr.items.length) continue;
    S.routines[r.id] = nr;
    S.routineOrder.push(r.id); n++;
  }
  save();
  return n;
}

function adopt(d) {
  // missing keys come from the defaults, not from this device's current settings, so a backup restores the same everywhere (REV-C-005);
  // only the UI language stays when the backup has none
  const keep = { settings: { ...defaultSettings(), lang: S.settings?.lang, theme: S.settings?.theme ?? 'apple', ...(d.settings || {}) } };
  keep.settings.weekGoal = normGoal(keep.settings.weekGoal); // REV-C-006
  // equipment / sound settings of the wrong type (an old backup, or null) fall back to the defaults: they are drawn
  // into the workout screens and Settings (Codex H3-IR-03, H3-IR-05)
  const def = defaultSettings(), ks = keep.settings;
  for (const k of ['barWeight', 'warmupRest', 'alarmVol']) if (!Number.isFinite(ks[k])) ks[k] = def[k];
  for (const k of ['plates', 'dumbbells']) if (!Array.isArray(ks[k]) || !ks[k].every(Number.isFinite)) ks[k] = def[k];
  for (const k of Object.keys(S)) delete S[k];
  Object.assign(S, {
    schema: SCHEMA, exercises: {}, routines: {}, routineOrder: [], sessions: [], bodyLog: [], activeId: null, timer: null,
    meta: { createdAt: Date.now(), updatedAt: Date.now() }, ...d, ...keep,
  });
  S.routineOrder = (S.routineOrder || []).filter((id) => S.routines[id]);
  for (const id of Object.keys(S.routines)) if (!S.routineOrder.includes(id)) S.routineOrder.push(id);
  // the active session must hold at least one exercise: the workout screen draws the current one (Codex H3-IR-04)
  // and a whole-number cursor within them (Codex LB-09); a dropped workout takes its rest timer with it (LB-08)
  const act = S.activeId && S.sessions.find((s) => s.id === S.activeId && s.status === 'active');
  if (act && !act.exercises?.length) S.sessions = S.sessions.filter((s) => s !== act);
  if (!act || !act.exercises?.length) { S.activeId = null; S.timer = null; }
  else act.curEx = Number.isFinite(act.curEx) ? Math.min(Math.max(Math.floor(act.curEx), 0), act.exercises.length - 1) : 0; // check before Math.floor: an object can throw there (Codex R2-07)
  // a library entry that is not an exercise (no Korean name or muscle list) breaks the library screen and exports a backup
  // that can't be restored: drop it, keep everything else (Codex R2-06)
  // (a muscle field that is not a list is repaired below, not a reason to drop the exercise: Codex V30-R2-01)
  for (const [id, e] of Object.entries(S.exercises)) if (!e || typeof e !== 'object' || typeof e.ko !== 'string') delete S.exercises[id];
  // alternatives that are not a list of ids (data saved before backups checked them) stop the migration (Codex H3-IR-02)
  for (const e of Object.values(S.exercises)) if (e && typeof e === 'object' && 'alts' in e && !(Array.isArray(e.alts) && e.alts.every((a) => typeof a === 'string'))) e.alts = [];
  // muscle labels that are not text and end times that are not timestamps (data saved before these were checked)
  // break the Today and Progress tabs: keep the text labels, and a finished workout without a usable end lasts 0 min (H4-R2-01, H4-R2-02)
  // anything that is not a list becomes an empty one: the workout screen and starting a workout read both as lists (Codex V30-02)
  const textOnly = (o, k) => { o[k] = Array.isArray(o[k]) ? o[k].filter((m) => typeof m === 'string') : []; };
  for (const e of Object.values(S.exercises)) { textOnly(e, 'primary'); textOnly(e, 'secondary'); }
  for (const s of Array.isArray(S.sessions) ? S.sessions : []) {
    if (!s || typeof s !== 'object') continue;
    if (!Array.isArray(s.pain)) s.pain = []; // the workout screen counts them (V30-P); a backup with a wrong value was already refused
    // a finished workout must never be measured up to now (Codex V30-03); an undatable start then counts 0 min in sessionStats
    if (s.status === 'done' && usableTime(s.endedAt) == null && Number.isFinite(s.startedAt)) s.endedAt = s.startedAt;
    for (const ex of Array.isArray(s.exercises) ? s.exercises : []) if (ex?.snap && typeof ex.snap === 'object') { textOnly(ex.snap, 'primary'); textOnly(ex.snap, 'secondary'); }
  }
  repairH5(S); // H5: place, seconds / springs in range, no spring PR marks, planned counts (never rejects the data)
  S.schema = SCHEMA;
}

export function load() {
  let raw = null;
  status.locked = null;
  try { raw = localStorage.getItem(KEY); } catch (e) { status.memoryOnly = true; }
  if (raw) {
    try {
      const d = JSON.parse(raw);
      if (!d || typeof d !== 'object' || !d.exercises || !d.routines || !Array.isArray(d.sessions)) throw new Error('shape');
      loading = true; saveWanted = false;
      adopt(d);
      migrate();
      loading = false;
      if (saveWanted) save();
    } catch (e) {
      // S may be half filled now: leave the stored text exactly as it is (no defaults, no copy that may not fit)
      loading = false;
      status.locked = raw;
    }
    return;
  }
  seed();
  save();
}

const NEW_V19 = ['barbell-bench-press', 'incline-barbell-press', 'overhead-press', 'close-grip-bench', 'conventional-deadlift', 'barbell-row', 'smith-squat', 'hip-abduction', 'cable-kickback', 'straight-arm-pulldown', 'cable-rear-delt-fly', 'preacher-curl', 'reverse-curl', 'wrist-curl', 'db-shrug',
  'front-squat', 'bulgarian-split-squat', 'back-extension', 'leg-press-calf-raise', 't-bar-row', 'low-to-high-cable-fly', 'dips', 'machine-lateral-raise', 'skull-crusher', 'incline-db-curl',
  'machine-crunch', 'decline-crunch', 'captains-chair-knee-raise'];
const ABS_ALTS = ['cable-crunch', 'hanging-leg-raise', 'ab-wheel-rollout', 'reverse-crunch'];
/** H3: tidy the bodyweight log, move the old single Settings value into it once (meta.bwLogV27), then make
 *  settings.bodyweight mirror the latest record. Idempotent, never saves: runs before anything that saves (Codex H3-08).
 *  Returns true when it set the migration flag. */
export function prepareBodyLog() {
  S.meta ||= {}; S.settings ||= {};
  S.bodyLog = normalizeBodyLog(S.bodyLog);
  let flagged = false;
  if (!S.meta.bwLogV27) {
    const v = S.settings.bodyweight;
    if (!S.bodyLog.length && validKg(v)) { // a string "72", 400 or NaN is not moved (Codex H3-03)
      // the earliest usable start of any session, finished or in progress (Codex H3-05, H3-09); none: now
      let t = Infinity; // one loop, no Math.min(...): a huge backup must not hit the argument limit (Codex H3-IR-09)
      for (const x of S.sessions || []) if (x?.startedAt < t && earliestDayKey(x.startedAt)) t = x.startedAt;
      if (t === Infinity) t = Date.now();
      S.bodyLog = [{ date: earliestDayKey(t), kg: v }];
    }
    S.meta.bwLogV27 = true; flagged = true;
  }
  S.settings.bodyweight = latestBodyweight(S.bodyLog);
  return flagged;
}

// One-time additions for people who installed an earlier version (deleted items are not re-added later).
function migrate() {
  S.meta ||= {};
  // H2: in memory only, never saved by itself (two tabs could overwrite each other); the next real save carries it.
  // First, so a save made by a migration below already holds clean data.
  normalizeSets(S);
  const bwMoved = prepareBodyLog(); // H3: before any step below saves
  if (!S.meta.absV11) {
    for (const id of ['hanging-leg-raise', 'ab-wheel-rollout', 'reverse-crunch']) if (!S.exercises[id]) S.exercises[id] = clone(DEFAULT_EXERCISES.find((e) => e.id === id));
    const r = DEFAULT_ROUTINES.find((x) => x.id === 'r-abs');
    if (r && !S.routines[r.id]) { S.routines[r.id] = builtinRoutine(r); S.routineOrder.push(r.id); }
    S.meta.absV11 = true;
    save();
  }
  if (!S.meta.exV19b) { // pp-v19: 28 more built-in exercises; the 4 built-in abs exercises get their new alternatives added
    for (const id of NEW_V19) if (!S.exercises[id]) S.exercises[id] = clone(DEFAULT_EXERCISES.find((e) => e.id === id));
    for (const id of ABS_ALTS) { const x = S.exercises[id], d = DEFAULT_EXERCISES.find((e) => e.id === id); if (x && !x.custom) x.alts = [...new Set([...(x.alts || []), ...d.alts.filter((a) => S.exercises[a])])]; }
    S.meta.exV19b = true;
    save();
  }
  if (!S.meta.assistV25) { // pp-v25: assisted pull-up is marked assist (no % warm-ups: lower weight = harder)
    const x = S.exercises['assisted-pull-up'];
    if (x && !x.custom) x.assist = true;
    S.meta.assistV25 = true;
    save();
  }
  if (!S.meta.homeV31) { // pp-v31 (H5): 20 home exercises, then the 4 home routines built from what the library now has
    for (const id of NEW_V31) if (!S.exercises[id]) S.exercises[id] = clone(DEFAULT_EXERCISES.find((e) => e.id === id));
    for (const id of HOME_ROUTINES) {
      if (S.routines[id]) continue;
      const r = builtinRoutine(DEFAULT_ROUTINES.find((x) => x.id === id));
      if (r.items.length) { S.routines[id] = r; S.routineOrder.push(id); }
    }
    S.meta.homeV31 = true;
    save();
  }
  if (bwMoved) save(); // the moved bodyweight must survive a reload (an earlier step may already have saved it)
}

export function save() {
  if (status.locked != null) return false;
  if (loading) { saveWanted = true; return true; }
  S.meta.updatedAt = Date.now();
  try {
    localStorage.setItem(KEY, JSON.stringify(S));
    status.lastError = null;
    return true;
  } catch (e) {
    status.lastError = e;
    status.fails++; // a failure the update button must notice even if a later save works (Codex V30-R2-03)
    onError(e);
    return false;
  }
}

/** Share of the browser's storage in use, 0..100, or null when it can't be read. An estimate on the safe side: 5 MB per
 *  address (iPhone Safari) and 2 bytes per character. Other apps on the same address share the limit, so every key counts.
 *  With `own` only this app's key of that ending. */
export function storageUse(own = null) {
  try {
    let n = 0;
    for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (own == null || k === KEY + own) n += k.length + (localStorage.getItem(k)?.length || 0); }
    return Math.min(100, Math.round((n * 2 * 100) / (5 * 1024 * 1024)));
  } catch (_) { return null; }
}

export function exportJSON(data = S) {
  return JSON.stringify({ app: APP_ID, schema: SCHEMA, exportedAt: new Date().toISOString(), data }, null, 1);
}

/** The data kept at an earlier restore (not the last one if that one had no room), as a backup file ({ at, json }), or null. */
export function restoreCopy() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY + ':before-restore'));
    return d ? { at: d.meta?.updatedAt, json: exportJSON(d) } : null;
  } catch (_) { return null; }
}

export const NO_COPY = 'no-copy';
/** Replace all data from a backup string. Returns error message or null. Keeps a safety copy of current data;
 *  when that copy can't be stored, nothing changes and it returns NO_COPY unless withoutCopy is set. */
export function importJSON(text, withoutCopy = false) {
  let o;
  try { o = JSON.parse(text); } catch { return '파일을 읽을 수 없습니다. JSON 형식이 아닙니다.'; }
  const err = validateBackup(o);
  if (err) return err;
  const prev = JSON.stringify(S);
  try { localStorage.setItem(KEY + ':before-restore', prev); } catch (_) { if (!withoutCopy) return NO_COPY; }
  adopt(clone(o.data));
  normalizeSets(S); // before restoreDefaults(), which saves (H2-20)
  prepareBodyLog(); // same: the first write already has the right log and mirror (Codex H3-02, H3-08)
  S.meta ||= {}; S.meta.restoreId = uid(); // every restore is a new generation: an open set-type menu in another tab closes (H2-R09)
  if (!Object.keys(S.exercises).length) restoreDefaults();
  migrate(); // an older backup gets the same one-time additions now, not only after the next app start
  if (save()) return null;
  rollback(prev); // the restore failed: keep using (and try to keep storing) the data from before it (Codex H3-R02)
  return '저장 공간이 부족해 복원에 실패했습니다.';
}
/** Put S back to a serialized earlier state and try to store it again (best effort: storage may still be full). */
function rollback(prev) {
  for (const k of Object.keys(S)) delete S[k];
  Object.assign(S, JSON.parse(prev));
  try { localStorage.setItem(KEY, prev); } catch (_) {}
}

/** Erase everything. false (data unchanged; a plain false so an older caller's `if (!resetAll())` still sees it, Codex R2-03) when the empty document can't be stored (Codex H3-R03).
 *  On success the app's own recovery copies go too, so no workout or bodyweight history stays behind (Codex H3-R04);
 *  leftover = how many of them are still there afterwards, so the user can be told (Codex H3-IR-07). */
export function resetAll() {
  const prev = JSON.stringify(S);
  for (const k of Object.keys(S)) delete S[k];
  Object.assign(S, { schema: SCHEMA, settings: defaultSettings(), sessions: [], bodyLog: [], activeId: null, timer: null, meta: { createdAt: Date.now(), updatedAt: Date.now() } });
  seed();
  if (!save()) { rollback(prev); return false; }
  const own = () => {
    const out = [];
    for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k === KEY + ':before-restore' || k?.startsWith(KEY + ':corrupt-')) out.push(k); }
    return out;
  };
  let leftover = 0;
  try {
    for (const k of own()) try { localStorage.removeItem(k); } catch (_) {}
    leftover = own().length;
  } catch (_) { leftover = 1; } // storage can't even be listed: not sure the copies are gone (Codex LB-10)
  return { leftover };
}

// ---------- Rest timer (timestamp based => survives lock screen / app switch / reload) ----------
export const timer = {
  start(seconds, label, persist = true) { S.timer = { endAt: Date.now() + seconds * 1000, duration: seconds, paused: false, remaining: seconds, label, fired: false }; if (persist) save(); },
  remaining() {
    const t = S.timer; if (!t) return 0;
    return t.paused ? t.remaining : Math.max(0, Math.ceil((t.endAt - Date.now()) / 1000));
  },
  /** seconds past zero (0 while running/paused) */
  overtime() { const t = S.timer; return t && !t.paused && Date.now() > t.endAt ? Math.floor((Date.now() - t.endAt) / 1000) : 0; },
  pause() { const t = S.timer; if (!t || t.paused) return; t.remaining = this.remaining(); t.paused = true; save(); },
  resume() { const t = S.timer; if (!t || !t.paused) return; t.endAt = Date.now() + t.remaining * 1000; t.paused = false; t.fired = t.remaining <= 0; save(); },
  adjust(delta) {
    const t = S.timer; if (!t) return;
    const rem = Math.max(0, this.remaining() + delta);
    t.duration = Math.max(1, t.duration + delta);
    if (t.paused) t.remaining = rem; else t.endAt = Date.now() + rem * 1000;
    if (rem > 0) t.fired = false;
    save();
  },
  reset() { const t = S.timer; if (!t) return; t.paused = false; t.endAt = Date.now() + t.duration * 1000; t.remaining = t.duration; t.fired = false; save(); },
  stop() { S.timer = null; save(); },
};
