// Samsung Health data, read on the phone by the HC Webhook app (through Android's Health Connect) and
// posted to a private drop box. This file turns those messages into one tidy record per day.
import { addDays, dayKey } from './calc.js';

// Health Connect's exercise type numbers.
const TYPES = { 0: 'Workout', 2: 'Badminton', 4: 'Baseball', 5: 'Basketball', 8: 'Bike ride', 9: 'Stationary bike', 10: 'Boot camp', 11: 'Boxing', 13: 'Calisthenics', 16: 'Dancing', 25: 'Elliptical', 26: 'Exercise class', 32: 'Golf', 33: 'Breathing', 36: 'HIIT', 37: 'Hike', 38: 'Hockey', 39: 'Skating', 44: 'Martial arts', 46: 'Paddling', 48: 'Pilates', 51: 'Climbing', 53: 'Rowing', 54: 'Rowing machine', 56: 'Run', 57: 'Treadmill run', 60: 'Skating', 61: 'Skiing', 62: 'Snowboarding', 63: 'Snowshoeing', 64: 'Soccer', 66: 'Squash', 68: 'Stairs', 69: 'Stair machine', 70: 'Weight training', 71: 'Stretching', 73: 'Swim', 74: 'Swim', 75: 'Table tennis', 76: 'Tennis', 78: 'Volleyball', 79: 'Walk', 81: 'Weight training', 83: 'Yoga' };
const LIFTING = new Set([13, 70, 81]); const GENTLE = new Set([33, 71, 83, 48]);
const SAMSUNG = /shealth|samsung/i; const HEVY = /hevy/i;
const ms = (t) => { const v = Date.parse(t); return Number.isNaN(v) ? null : v; };
const day = (t) => dayKey(new Date(t));
const blank = (date) => ({ date, steps: null, raw: {}, sleep: {}, moves: {} });
const keyOf = (r, t) => String(r.metadata?.id || t).replace(/[^\w-]/g, '').slice(0, 64);

/** Folds messages into { date: record }. Records with the same id replace each other, so resends are harmless. */
export function mergeMessages(saved, messages) {
  const days = Object.fromEntries(saved.map((d) => [d.date, d])); const changed = new Set(); let test = false;
  const edit = (date) => { if (!changed.has(date)) { const d = { ...blank(date), ...days[date] }; days[date] = { ...d, raw: { ...d.raw }, sleep: { ...d.sleep }, moves: { ...d.moves } }; changed.add(date); } return days[date]; };
  const list = (x) => (Array.isArray(x) ? x : x && typeof x === 'object' ? Object.values(x) : []); // the database returns sparse lists as objects
  for (const m of messages) {
    if (!m || typeof m !== 'object') continue;
    if (m.test === true) { test = true; continue; } // the app's Test button sends made-up numbers
    for (const r of list(m.steps)) {
      const a = ms(r.start_time); const b = ms(r.end_time); const n = Number(r.count); if (a == null || b == null || !(n >= 0 && n < 200000)) continue;
      if (!r.metadata) edit(day(a)).steps = Math.round(n); // a whole-day total, already counted once across apps
      else edit(day(a)).raw[keyOf(r, a)] = [Math.round(n), SAMSUNG.test(r.metadata.data_origin) ? 's' : 'o'];
    }
    for (const r of list(m.sleep)) {
      const end = ms(r.session_end_time); const sec = Number(r.duration_seconds); if (end == null || !(sec > 600 && sec < 86400)) continue;
      const by = { deep: 0, rem: 0, awake: 0 }; for (const s of list(r.stages)) { const t = Number(s.stage); const d = Number(s.duration_seconds) || 0; if (t === 5) by.deep += d; else if (t === 6) by.rem += d; else if ([1, 3, 7].includes(t)) by.awake += d; }
      const id = keyOf(r, end); for (const d of Object.values(days)) if (d.sleep?.[id] && d.date !== day(end)) delete edit(d.date).sleep[id];
      edit(day(end)).sleep[id] = { start: end - sec * 1000, end, min: Math.round((sec - by.awake) / 60), deep: Math.round(by.deep / 60), rem: Math.round(by.rem / 60), src: SAMSUNG.test(r.metadata?.data_origin) ? 's' : 'o' };
    }
    for (const r of list(m.exercise)) {
      const a = ms(r.start_time); const b = ms(r.end_time); if (a == null || b == null || b - a < 60000 || b - a > 86400000) continue;
      if (HEVY.test(r.metadata?.data_origin || '')) continue; // Hevy's own copy: it already comes in from Hevy
      const t = Number(r.type); const out = { t: Number.isFinite(t) ? t : 0, start: a, end: b, min: Math.round((b - a) / 60000), src: SAMSUNG.test(r.metadata?.data_origin) ? 's' : 'o' };
      if (r.title) out.title = String(r.title).slice(0, 60); if (r.distance_meters > 0) out.m = Math.round(r.distance_meters);
      edit(day(a)).moves[keyOf(r, a)] = out;
    }
    for (const r of list(m.deleted)) { const id = keyOf({ metadata: { id: r.id } }); for (const d of Object.values(days)) for (const k of ['sleep', 'moves', 'raw']) if (d[k]?.[id]) delete edit(d.date)[k][id]; }
  }
  const floor = addDays(dayKey(), -400);
  return { changed: [...changed].filter((d) => d >= floor).map((d) => days[d]), test };
}

const overlap = (a, b) => Math.max(0, Math.min(a.end, b.end) - Math.max(a.start, b.start)) / Math.max(1, Math.min(a.end - a.start, b.end - b.start));
const unique = (list) => { const out = []; for (const x of [...list].sort((a, b) => (a.src === 's' ? 0 : 1) - (b.src === 's' ? 0 : 1) || b.min - a.min)) if (!out.some((y) => overlap(x, y) > 0.5)) out.push(x); return out.sort((a, b) => a.start - b.start); };

/**
 * One day, ready to show. Anything Hevy already covers is moved to `skipped`:
 * - a session that overlaps a Hevy workout in time, whatever Samsung called it
 * - weight training on a day that has a Hevy workout, even if the times don't line up
 * Checked each time it's shown, so it stays right even when Hevy syncs hours later.
 */
export function phoneDay(rec, workouts = []) {
  if (!rec) return null;
  const hevy = workouts.filter((w) => w.date === rec.date).map((w) => ({ start: w.at, end: w.at + (w.minutes || 60) * 60000 }));
  const all = unique(Object.values(rec.moves || {})).map((x) => ({ ...x, name: x.title && x.t === 0 ? x.title : TYPES[x.t] || x.title || 'Workout', lifting: LIFTING.has(x.t), gentle: GENTLE.has(x.t) }));
  const dupe = (x) => hevy.length > 0 && (x.lifting || hevy.some((h) => overlap(x, h) > 0.3)); const moves = all.filter((x) => !dupe(x));
  const raw = Object.values(rec.raw || {}); const sumOf = (s) => raw.filter((r) => r[1] === s).reduce((a, r) => a + r[0], 0);
  const sleeps = unique(Object.values(rec.sleep || {})); const night = sleeps.reduce((a, s) => (s.min > (a?.min || 0) ? s : a), null);
  return { date: rec.date, steps: rec.steps ?? (raw.length ? sumOf('s') || sumOf('o') : null), moves, skipped: all.filter(dupe), cardio: moves.filter((x) => !x.lifting && !x.gentle).reduce((a, x) => a + x.min, 0), sleep: sleeps.length ? { min: sleeps.reduce((a, s) => a + s.min, 0), deep: sleeps.reduce((a, s) => a + s.deep, 0), rem: sleeps.reduce((a, s) => a + s.rem, 0), start: night.start, end: night.end, naps: sleeps.length - 1 } : null };
}

/** Sessions of 20+ minutes count as active days, from Samsung or typed in; Hevy days are already there. */
export function activeDays(phone, workouts, days = {}) {
  const seen = phone.flatMap((r) => phoneDay(r, workouts).moves.filter((x) => x.min >= 20 && !x.gentle).slice(0, 1).map((x) => ({ date: r.date, title: x.name, minutes: x.min, sets: 0, volume: 0, exercises: [], at: x.start })));
  const have = new Set(seen.map((x) => x.date)); const typed = Object.entries(days).filter(([d, v]) => v.activity?.minutes >= 20 && !have.has(d)).map(([date, v]) => ({ date, title: v.activity.note || 'Cardio', minutes: v.activity.minutes, sets: 0, volume: 0, exercises: [], at: 0 }));
  return [...seen, ...typed];
}
/** Steps, cardio and sleep for the coach. Typed-in steps fill in when the phone has none; typed-in cardio is added. */
export function bodyFacts(phone, workouts, today, days = {}) {
  const at = (d) => { const p = phoneDay(phone.find((r) => r.date === d), workouts); const a = days[d]?.activity; if (!p && !a) return null; return { steps: p?.steps || a?.steps || null, sleep: p?.sleep || null, cardio: [...(p?.moves || []).filter((x) => !x.lifting).map((x) => `${x.name}, ${x.min} min${x.m ? `, ${(x.m / 1000).toFixed(1)} km` : ''}`), ...(a?.minutes ? [`${a.note || 'Cardio'}, ${a.minutes} min`] : [])] }; };
  const t = at(today); const week = Array.from({ length: 7 }, (_, i) => at(addDays(today, -1 - i))).filter(Boolean);
  const avg = (f) => { const v = week.map(f).filter((x) => x > 0); return v.length >= 3 ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null; };
  return { steps: t?.steps ?? null, avgSteps: avg((d) => d.steps), cardio: t?.cardio || [], sleepMin: t?.sleep?.min ?? null, avgSleepMin: avg((d) => d.sleep?.min), deepMin: t?.sleep?.deep || null, remMin: t?.sleep?.rem || null, avgDeepMin: avg((d) => d.sleep?.deep), avgRemMin: avg((d) => d.sleep?.rem) };
}
export const hm = (min) => `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}`;

// ---------------------------------------------------------------- setup
export function newKey() { const b = crypto.getRandomValues(new Uint8Array(24)); return [...b].map((x) => x.toString(16).padStart(2, '0')).join(''); }
/** A settings file HC Webhook can import, so nothing has to be typed on the phone. */
export function syncSettings(url) {
  return JSON.stringify({ appVersion: 1, exportedAt: Date.now(), webhookConfigs: [{ url, name: 'Health Coach', isEnabled: true, notifyMode: 'FAILURE_AND_RECOVERY' }], enabledDataTypes: ['STEPS', 'SLEEP', 'EXERCISE'], syncMode: 'INTERVAL', syncIntervalMinutes: 180, stepsResolutionMinutes: -1, dataTypeResolutions: { STEPS: -1, SLEEP: 0 }, localTcpEnabled: false, bucketDedup: true }, null, 1);
}
