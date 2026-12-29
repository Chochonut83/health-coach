// Hevy workouts: from the export file, or straight from Hevy's API with the owner's own key (Hevy Pro).
import { addDays, dayKey, daysBetween, LB } from './calc.js';
import { friendly } from './media.js';

// ---------------------------------------------------------------- export file
export function parseCsv(text) {
  const t = String(text).replace(/^﻿/, ''); const head = t.split(/\r?\n/, 1)[0];
  const sep = [',', ';', '\t'].sort((a, b) => head.split(b).length - head.split(a).length)[0];
  const rows = []; let row = []; let cell = ''; let q = false;
  for (let i = 0; i < t.length; i += 1) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { cell += '"'; i += 1; } else q = false; } else cell += c; } else if (c === '"') q = true;
    else if (c === sep) { row.push(cell); cell = ''; } else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i += 1; row.push(cell); cell = ''; if (row.some((x) => x !== '')) rows.push(row); row = []; } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
const MON = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
/** "18 Nov 2026, 18:22", "Jan 5, 2026, 6:30 AM", "2026-03-02 07:05:00" or ISO, as local time. */
export function parseTime(s) {
  const v = String(s || '').trim(); let m;
  const clock = (h, mi, ap) => { let H = Number(h) % (ap ? 12 : 24); if (/p/i.test(ap || '')) H += 12; return [H, Number(mi)]; };
  const TIME = /(\d{1,2}):(\d\d)(?::\d\d)?\s*([ap]\.?\s?m\.?)?/i;
  if ((m = v.match(/^(\d{1,2})\s+([a-zé]{3})[a-z.]*\s+(\d{4})/i)) && m[2].toLowerCase() in MON) { const t = v.match(TIME); const [h, mi] = t ? clock(t[1], t[2], t[3]) : [12, 0]; return new Date(+m[3], MON[m[2].toLowerCase()], +m[1], h, mi); }
  if ((m = v.match(/^([a-zé]{3})[a-z.]*\s+(\d{1,2}),?\s+(\d{4})/i)) && m[1].toLowerCase() in MON) { const t = v.slice(m[0].length).match(TIME); const [h, mi] = t ? clock(t[1], t[2], t[3]) : [12, 0]; return new Date(+m[3], MON[m[1].toLowerCase()], +m[2], h, mi); }
  if ((m = v.match(/^(\d{4})-(\d\d)-(\d\d)[ T](\d\d):(\d\d)(?::\d\d)?$/))) return new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5]);
  const d = new Date(v); return v && !Number.isNaN(d.getTime()) ? d : null;
}
const num = (v) => { const n = Number(String(v ?? '').replace(',', '.')); return v === '' || v == null || Number.isNaN(n) ? null : n; };
export const e1rm = (kg, reps) => (kg && reps ? (reps === 1 ? kg : kg * (1 + Math.min(reps, 15) / 30)) : 0);

/** raw: { title, start: Date, end: Date, exercises: [{ name, sets: [{ type, kg, reps, sec, meters }] }] } */
export function summarise(raw) {
  const date = dayKey(raw.start); const p = (x) => String(x).padStart(2, '0');
  const minutes = raw.end && raw.end > raw.start ? Math.min(360, Math.round((raw.end - raw.start) / 60000)) : null;
  const exercises = raw.exercises.map((e) => {
    const work = e.sets.filter((s) => !/warm/i.test(s.type || '')); const top = [...work].sort((a, b) => e1rm(b.kg, b.reps) - e1rm(a.kg, a.reps) || (b.reps || 0) - (a.reps || 0))[0];
    return { name: e.name, sets: work.length, kg: top?.kg ?? null, reps: top?.reps ?? null, volume: Math.round(work.reduce((a, s) => a + (s.kg || 0) * (s.reps || 0), 0)), sec: work.reduce((a, s) => a + (s.sec || 0), 0) || null, meters: work.reduce((a, s) => a + (s.meters || 0), 0) || null };
  }).filter((e) => e.sets);
  return { id: `${date}-${p(raw.start.getHours())}${p(raw.start.getMinutes())}`, date, at: raw.start.getTime(), title: raw.title || 'Workout', minutes, sets: exercises.reduce((a, e) => a + e.sets, 0), volume: exercises.reduce((a, e) => a + e.volume, 0), exercises };
}

export function readHevyFile(text) {
  const rows = parseCsv(text); const h = (rows[0] || []).map((x) => x.trim().toLowerCase()); const at = (n) => h.indexOf(n);
  if (at('exercise_title') < 0 || at('start_time') < 0) throw friendly(h.includes('fat_percent') || h.includes('weight_kg') ? 'That’s Hevy’s measurements file. Choose “Export Workouts” instead.' : 'That doesn’t look like a Hevy workout export. In Hevy: Profile, Settings, Export & Import Data, Export Data, Export Workouts.');
  const map = new Map(); let bad = 0;
  for (const r of rows.slice(1)) {
    const start = parseTime(r[at('start_time')]); if (!start) { bad += 1; continue; }
    const key = `${r[at('start_time')]}|${r[at('title')]}`;
    if (!map.has(key)) map.set(key, { title: r[at('title')], start, end: parseTime(r[at('end_time')]), exercises: [] });
    const w = map.get(key); const name = r[at('exercise_title')]; let e = w.exercises[w.exercises.length - 1]; if (!e || e.name !== name) { e = { name, sets: [] }; w.exercises.push(e); }
    const kg = num(r[at('weight_kg')]) ?? (num(r[at('weight_lbs')]) != null ? num(r[at('weight_lbs')]) * LB : null);
    const m = num(r[at('distance_km')]) != null ? num(r[at('distance_km')]) * 1000 : num(r[at('distance_miles')]) != null ? num(r[at('distance_miles')]) * 1609.34 : null;
    e.sets.push({ type: r[at('set_type')], kg, reps: num(r[at('reps')]), sec: num(r[at('duration_seconds')]), meters: m });
  }
  if (!map.size) throw friendly(bad ? 'The dates in that file couldn’t be read. Switch Hevy’s language to English and export again.' : 'There are no workouts in that file.');
  return [...map.values()].map(summarise).sort((a, b) => b.at - a.at);
}

// ---------------------------------------------------------------- direct connection
const API = 'https://api.hevyapp.com/v1/workouts';
export function fromApi(w) {
  return summarise({ title: w.title, start: new Date(w.start_time), end: w.end_time ? new Date(w.end_time) : null, exercises: (w.exercises || []).map((e) => ({ name: e.title, sets: (e.sets || []).map((s) => ({ type: s.type, kg: s.weight_kg, reps: s.reps, sec: s.duration_seconds, meters: s.distance_meters })) })) });
}
/** Newest first, stopping once a whole page is already saved or older than `since`. */
export async function fetchHevy(key, { known = new Set(), since, pages = 20 } = {}) {
  const out = [];
  for (let page = 1; page <= pages; page += 1) {
    let r; try { r = await fetch(`${API}?page=${page}&pageSize=10`, { headers: { 'api-key': key, accept: 'application/json' } }); } catch { throw friendly('Couldn’t reach Hevy. Check your connection and try again.'); }
    if (r.status === 401 || r.status === 403) throw Object.assign(friendly('Hevy didn’t accept that key. Copy it again from hevy.com, Settings, Developer. It needs an active Hevy Pro plan.'), { badKey: true });
    if (r.status === 404) break;
    if (!r.ok) throw friendly('Hevy isn’t answering right now. Try again later.');
    const d = await r.json(); const list = (d.workouts || []).map(fromApi); out.push(...list);
    if (!list.length || page >= (d.page_count || 1) || list.every((w) => known.has(w.id) || w.date < since)) break;
  }
  return out.filter((w) => !since || w.date >= since);
}

// ---------------------------------------------------------------- what it means
export function training(workouts, today, others = []) {
  const on = workouts.filter((w) => w.date === today); const any = [...workouts, ...others]; const week = any.filter((w) => w.date > addDays(today, -7) && w.date <= today);
  const month = any.filter((w) => w.date > addDays(today, -28) && w.date <= today); const first = any.reduce((a, w) => (w.date < a ? w.date : a), today);
  const days = new Set(month.map((w) => w.date)).size; const span = Math.min(28, daysBetween(first, today) + 1);
  return { today: on.length ? { title: on.map((w) => w.title).join(' and '), minutes: on.reduce((a, w) => a + (w.minutes || 0), 0) || null, sets: on.reduce((a, w) => a + w.sets, 0) } : null, week: new Set(week.map((w) => w.date)).size, perWeek: span >= 21 ? days / (span / 7) : null };
}
/** Suggest a different activity setting when a month of workouts says otherwise. */
export function activityFromWorkouts(perWeek, current) {
  if (perWeek == null || current === '1.9') return null;
  const fit = perWeek < 0.8 ? '1.2' : perWeek < 2.75 ? '1.375' : perWeek < 5.5 ? '1.55' : '1.725';
  return fit === current ? null : fit;
}
/** Change in estimated strength for lifts done in both the last 4 weeks and the 8 weeks before that. */
export function liftProgress(workouts, today) {
  const best = {}; const cut = addDays(today, -28); const old = addDays(today, -84);
  for (const w of workouts) if (w.date >= old && w.date <= today) for (const e of w.exercises) { const v = e1rm(e.kg, e.reps); if (!v) continue; const b = (best[e.name] ||= { now: 0, then: 0, n: 0 }); b.n += 1; if (w.date > cut) b.now = Math.max(b.now, v); else b.then = Math.max(b.then, v); }
  return Object.entries(best).filter(([, b]) => b.now && b.then && b.n >= 3).map(([name, b]) => ({ name, now: b.now, pct: ((b.now - b.then) / b.then) * 100, n: b.n })).sort((a, b) => b.n - a.n).slice(0, 4);
}
