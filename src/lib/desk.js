// What the desktop dashboard shows, worked out from the same saved data as the phone app.
import { LB, addDays, dayKey, dayTotals, keyToDate } from './calc.js';
import { e1rm } from './hevy.js';
import { bodyFacts, phoneDay } from './samsung.js';

// ---------------------------------------------------------------- lifting
const trim = (n) => String(Math.round(n * 10) / 10);
const inUnit = (kg, unit) => (unit === 'kg' ? kg : kg / LB);
export const weightText = (kg, unit = 'lb') => `${Number(trim(inUnit(kg, unit))).toLocaleString('en-CA')} ${unit}`;

/** Best estimated strength for each exercise: weight and reps together, the same sum the Trends tab uses. */
export function bestLifts(workouts, before) {
  const best = {};
  for (const w of workouts) if (!before || w.date < before) for (const e of w.exercises || []) { const v = e1rm(e.kg, e.reps); if (v > (best[e.name] || 0)) best[e.name] = v; }
  return best;
}
export function bestSet(e, unit) {
  if (e.kg && e.reps) return `${weightText(e.kg, unit)} × ${e.reps}`;
  if (e.reps) return `${e.reps} ${e.reps === 1 ? 'rep' : 'reps'}`;
  if (e.meters) return `${(e.meters / 1000).toFixed(1)} km`;
  if (e.sec) return e.sec < 90 ? `${Math.round(e.sec)} s` : `${Math.round(e.sec / 60)} min`;
  return e.kg ? weightText(e.kg, unit) : '';
}
function since(e, old, unit) {
  if (!old) return 'First time';
  const sign = (n) => (n > 0 ? '+' : '−');
  if (e.kg && old.kg) { const d = Number(trim(inUnit(e.kg, unit) - inUnit(old.kg, unit))); if (d) return `${sign(d)}${trim(Math.abs(d))} ${unit}`; }
  if (e.reps && old.reps) { const d = e.reps - old.reps; return d ? `${sign(d)}${Math.abs(d)} ${Math.abs(d) === 1 ? 'rep' : 'reps'}` : 'Same'; }
  return '';
}
/**
 * The latest day with a workout. A PR beats every earlier day's best for that exercise.
 * `records` holds the bests from the whole Hevy history, since the app itself keeps only the last 120 days.
 * Null means it hasn't been read yet, so nothing is called a first time.
 */
export function trainingDay(workouts, today, unit = 'lb', records = {}) {
  const past = workouts.filter((w) => w.date <= today); if (!past.length) return null;
  const date = past.reduce((a, w) => (w.date > a ? w.date : a), ''); const on = past.filter((w) => w.date === date).sort((a, b) => a.at - b.at);
  const earlier = past.filter((w) => w.date < date).sort((a, b) => b.at - a.at); const best = bestLifts(earlier);
  const merged = []; // the same exercise twice in a day is one row
  for (const e of on.flatMap((w) => w.exercises || [])) {
    const m = merged.find((x) => x.name === e.name); if (!m) { merged.push({ ...e }); continue; }
    m.sets += e.sets; if (e1rm(e.kg, e.reps) > e1rm(m.kg, m.reps)) { m.kg = e.kg; m.reps = e.reps; }
  }
  const rows = merged.map((e) => {
    const old = earlier.flatMap((w) => w.exercises || []).find((x) => x.name === e.name); const prior = Math.max(best[e.name] || 0, records?.[e.name] || 0); const v = e1rm(e.kg, e.reps);
    return { name: e.name, sets: e.sets, best: bestSet(e, unit), pr: prior > 0 && v > prior * 1.0005, since: old || (records && !prior) ? since(e, old, unit) : '' };
  });
  const sum = (k) => on.reduce((a, w) => a + (w[k] || 0), 0);
  return { date, isToday: date === today, title: on.map((w) => w.title).join(' and '), minutes: sum('minutes') || null, sets: sum('sets'), volume: sum('volume') ? `${Math.round(inUnit(sum('volume'), unit)).toLocaleString('en-CA')} ${unit}` : null, rows, prs: rows.filter((r) => r.pr).length };
}

// ---------------------------------------------------------------- the day
export function deskDay({ st, today, targets }) {
  const t = dayTotals(st.days[today]).total; const kcal = Math.round(t.kcal || 0); const left = Math.round(targets.kcal - (t.kcal || 0));
  const body = bodyFacts(st.phone, st.workouts, today, st.days); const s = phoneDay(st.phone.find((r) => r.date === today), st.workouts)?.sleep || null;
  const staged = s && s.deep + s.rem > 0;
  return {
    food: { eaten: kcal, target: targets.kcal, left, macros: [['p', 'Protein'], ['c', 'Carbs'], ['f', 'Fat']].map(([k, name]) => ({ k, name, value: Math.round(t[k] || 0), target: targets[k] })) },
    steps: { today: body.steps, average: body.avgSteps },
    sleep: s && { min: s.min, start: s.start, end: s.end, stages: staged ? [['Deep', s.deep], ['REM', s.rem], ['Light', Math.max(0, s.min - s.deep - s.rem)]] : null },
  };
}
export const short = (min) => `${Math.floor(min / 60)}:${String(Math.round(min % 60)).padStart(2, '0')}`;

/** Six rows at most, Sunday first. Blank cells before the 1st are null. */
export function monthGrid(today) {
  const d = keyToDate(today); const first = new Date(d.getFullYear(), d.getMonth(), 1, 12); const n = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  return [...Array(first.getDay()).fill(null), ...Array.from({ length: n }, (_, i) => dayKey(new Date(d.getFullYear(), d.getMonth(), i + 1, 12)))];
}

// ---------------------------------------------------------------- calendar
const MAX_EVENTS = 600; const DATE = /^\d{4}-\d\d-\d\d$/;
/** Newest valid message wins: each one holds everything from `from` to `to`. Anything malformed is dropped. */
export function readCalendar(messages) {
  let out = null;
  for (const m of messages) {
    if (m?.app_version !== 'calendar-1' || !Array.isArray(m.events)) continue;
    const at = Number(m.timestamp); if (!(at > 0) || (out && at < out.at)) continue;
    const events = m.events.slice(0, MAX_EVENTS).map((e) => {
      const title = String(e?.title || 'Busy').trim().slice(0, 140);
      if (e?.from && /^\d{4}-\d\d-\d\d$/.test(e.from) && /^\d{4}-\d\d-\d\d$/.test(e.to)) return { title, from: e.from, to: e.to };
      return Number(e?.start) > 0 && Number(e?.end) >= Number(e.start) ? { title, start: Number(e.start), end: Number(e.end) } : null;
    }).filter(Boolean);
    const tasks = (Array.isArray(m.tasks) ? m.tasks : []).slice(0, 200).filter((t) => t?.title && /^\d{4}-\d\d-\d\d$/.test(t.due)).map((t) => ({ title: String(t.title).trim().slice(0, 140), due: t.due }));
    out = { at, events, tasks, ...(DATE.test(m.from) && DATE.test(m.to) ? { from: m.from, to: m.to } : {}) };
  }
  return out;
}
/** Events on one day, all-day ones first. `to` is the day after the last one, as Google counts it. */
export function eventsOn(events, day) {
  const a = keyToDate(day); a.setHours(0, 0, 0, 0); const b = new Date(a); b.setDate(b.getDate() + 1);
  return events.filter((e) => (e.from ? e.from <= day && day < e.to : e.start < b.getTime() && (e.end > a.getTime() || e.start >= a.getTime())))
    .sort((x, y) => (x.from ? 0 : x.start) - (y.from ? 0 : y.start));
}
/** The days the calendar covers. Scripts copied before dates could be clicked sent only two weeks. */
export function calendarSpan(note, today) { return note?.from ? { from: note.from, to: note.to, full: true } : { from: today, to: addDays(today, 13), full: false }; }
/** The first day of the month `n` months away. */
export function shiftMonth(day, n) { const d = keyToDate(day); return dayKey(new Date(d.getFullYear(), d.getMonth() + n, 1, 12)); }
export function nextEvent(events, day) {
  for (let i = 1; i <= 13; i += 1) { const d = addDays(day, i); const e = eventsOn(events, d)[0]; if (e) return { ...e, day: d }; }
  return null;
}
// ---------------------------------------------------------------- today's tasks
/** A short, safe name for one item on one day, so a tick finds it again after the next calendar update. */
export function tickId(day, x) {
  let h = 5381; for (const c of `${x.title}|${x.start || x.from || x.due}`) h = ((h * 33) ^ c.codePointAt(0)) >>> 0;
  return `t${day.replace(/-/g, '')}${h.toString(36)}`;
}
/**
 * One day's calendar as a list to tick off: all-day events, then by time, then Google Tasks due that day. Today also
 * has the late ones.
 * `typed` holds tasks typed on the dashboard before the list came from the calendar. They stay until removed.
 */
export function tasksOn({ events = [], tasks = [], typed = {}, ticks = {} }, day, today = day) {
  const google = [...eventsOn(events, day).map((e) => ({ title: e.title, start: e.start, from: e.from, kind: 'event' })), ...tasks.filter((t) => (day === today ? t.due <= today : t.due === day)).map((t) => ({ title: t.title, due: t.due, kind: 'task', late: t.due < today }))]
    .map((x) => { const id = tickId(day, x); return { ...x, id, done: !!ticks[id] }; });
  const own = day !== today ? [] : Object.entries(typed).filter(([, t]) => t?.title && (t.daily || !t.done || t.done >= today)).sort((a, b) => (a[1].at || 0) - (b[1].at || 0)).map(([id, t]) => ({ id, title: t.title, kind: 'typed', done: t.done === today }));
  return [...google, ...own].sort((a, b) => a.done - b.done);
}
export const finishedTasks = (typed, today) => Object.entries(typed || {}).filter(([, t]) => !t?.daily && t?.done && t.done < today).map(([id]) => id);
/** Ticks are kept as long as the calendar shows the day they belong to. */
export const oldTicks = (ticks, today) => Object.entries(ticks || {}).filter(([, t]) => !(t?.day >= addDays(today, -62))).map(([id]) => id);

/** The script that runs in the owner's own Google account and sends events to the private link. */
export const calendarScript = (url) => `// Sends your Google Calendar events to Health Coach: last month, this month and the next two.
// It only reads your calendar and Google Tasks. Keep it to yourself: the link below is private.
const LINK = '${url}';

function start() {
  ScriptApp.getProjectTriggers().forEach((t) => ScriptApp.deleteTrigger(t));
  PropertiesService.getScriptProperties().deleteProperty('last');
  send();
  ScriptApp.newTrigger('send').timeBased().everyMinutes(15).create();
}

function send() {
  const now = new Date();
  const from = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const to = new Date(now.getFullYear(), now.getMonth() + 3, 1);
  const zone = Session.getScriptTimeZone();
  const day = (d) => Utilities.formatDate(d, zone, 'yyyy-MM-dd');
  const events = [];
  CalendarApp.getAllCalendars().filter((c) => c.isSelected()).forEach((c) => {
    c.getEvents(from, to).forEach((e) => {
      if (e.getMyStatus() === CalendarApp.GuestStatus.NO) return;
      events.push(e.isAllDayEvent()
        ? { title: e.getTitle(), from: day(e.getAllDayStartDate()), to: day(e.getAllDayEndDate()) }
        : { title: e.getTitle(), start: e.getStartTime().getTime(), end: e.getEndTime().getTime() });
    });
  });
  const tasks = [];
  if (typeof Tasks !== 'undefined') {
    (Tasks.Tasklists.list({ maxResults: 20 }).items || []).forEach((l) => {
      (Tasks.Tasks.list(l.id, { showCompleted: false, maxResults: 100 }).items || []).forEach((t) => {
        if (t.title && t.due) tasks.push({ title: t.title, due: t.due.slice(0, 10) });
      });
    });
  }
  const near = (e) => Math.abs((e.start || new Date(e.from).getTime()) - now.getTime());
  const list = events.sort((a, b) => near(a) - near(b)).slice(0, ${MAX_EVENTS});
  // Nothing is sent unless something changed, or a new day began.
  const mark = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, day(now) + JSON.stringify([list, tasks]), Utilities.Charset.UTF_8));
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty('last') === mark) return;
  const r = UrlFetchApp.fetch(LINK, { method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    payload: JSON.stringify({ timestamp: now.getTime(), app_version: 'calendar-1', from: day(from), to: day(new Date(to.getTime() - 43200000)), events: list, tasks: tasks }) });
  if (r.getResponseCode() === 401 || r.getResponseCode() === 403) { // disconnected in Health Coach
    ScriptApp.getProjectTriggers().forEach((t) => ScriptApp.deleteTrigger(t));
    throw new Error('Health Coach turned this link off. Copy a new script from the dashboard settings.');
  }
  if (r.getResponseCode() !== 200) throw new Error('Health Coach did not answer. It will try again.');
  props.setProperty('last', mark);
}
`;

// ---------------------------------------------------------------- weather (Open-Meteo, no key)
const SKY = [[[0], 'Clear', 'sun'], [[1], 'Mostly clear', 'sun'], [[2], 'Partly cloudy', 'part'], [[3], 'Cloudy', 'cloud'], [[45, 48], 'Fog', 'fog'], [[51, 53, 55], 'Drizzle', 'rain'], [[56, 57, 66, 67], 'Freezing rain', 'rain'], [[61], 'Light rain', 'rain'], [[63], 'Rain', 'rain'], [[65], 'Heavy rain', 'rain'], [[71, 77], 'Light snow', 'snow'], [[73], 'Snow', 'snow'], [[75], 'Heavy snow', 'snow'], [[80, 81, 82], 'Showers', 'rain'], [[85, 86], 'Snow showers', 'snow'], [[95, 96, 97, 99], 'Thunderstorm', 'storm']];
export const degrees = (n) => `${Math.round(n) < 0 ? '−' : ''}${Math.abs(Math.round(n))}°`;
export function readWeather(d) {
  const c = d?.current; if (typeof c?.temperature_2m !== 'number') return null;
  const [, text, icon] = SKY.find(([codes]) => codes.includes(c.weather_code)) || [0, '', 'cloud']; const hi = d.daily?.temperature_2m_max?.[0]; const lo = d.daily?.temperature_2m_min?.[0];
  const night = c.is_day === 0; const fall = { rain: 'rain', storm: 'rain', snow: 'snow' }[icon] || null;
  return { temp: degrees(c.temperature_2m), text, night, scene: fall || (['sun', 'part'].includes(icon) ? (night ? 'night' : 'sunny') : 'cloudy'), fall, amount: fall ? (/Heavy|Thunder/.test(text) ? 3 : /Light|Drizzle/.test(text) ? 1 : 2) : 0, icon: c.is_day === 0 && icon === 'sun' ? 'moon' : icon, range: typeof hi === 'number' && typeof lo === 'number' ? `High ${degrees(hi)}, low ${degrees(lo)}` : '' };
}
export const weatherUrl = ({ lat, lon }) => `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code,is_day&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=1`;
export const placeUrl = (name) => `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=6&language=en&format=json`;
/** Two decimals is about a kilometre: plenty for weather. */
export const readPlaces = (d) => (d?.results || []).map((r) => ({ name: [r.name, r.admin1, r.country].filter((x, i, a) => x && a.indexOf(x) === i).join(', '), lat: Math.round(r.latitude * 100) / 100, lon: Math.round(r.longitude * 100) / 100 }));

// ---------------------------------------------------------------- wallpaper link
// Everything after # stays in the browser: it is never sent to the website's server.
const enc = (s) => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const dec = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)));
export const wallpaperCode = (email, pw) => enc(`${email}\n${pw}`);
/** Takes the whole link or just the part after #w= */
export function readCode(text) {
  try { const [email, pw, more] = dec(String(text).trim().split('#w=').pop()).split('\n'); return email.includes('@') && pw?.length >= 40 && more === undefined ? { email, pw } : null; } catch { return null; }
}
