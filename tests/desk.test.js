import { describe, it, expect } from 'vitest';
import { bestLifts, bestSet, calendarScript, calendarSpan, dayItems, deskDay, eventsOn, monthGrid, nextEvent, oldMarkers, readCalendar, readCode, readPlaces, readWeather, shiftMonth, taskList, tasksToAdd, trainingDay, wallpaperCode } from '../src/lib/desk.js';
import { LB } from '../src/lib/calc.js';

const T = '2026-12-29';
const W = (date, exs, o = {}) => ({ id: date, date, at: new Date(`${date}T12:00:00`).getTime(), title: 'Push day', minutes: 52, sets: exs.reduce((a, e) => a + e[3], 0), volume: 1000, exercises: exs.map(([name, lb, reps, sets]) => ({ name, kg: lb == null ? null : lb * LB, reps, sets })), ...o });

describe('desktop: workouts and PRs', () => {
  const old = W('2026-12-22', [['Bench', 180, 6, 4], ['Fly', 40, 12, 3], ['Dips', null, 10, 3]]);
  it('calls a PR when weight and reps together beat every earlier day', () => {
    const t = trainingDay([W(T, [['Bench', 185, 6, 4], ['Fly', 40, 12, 3], ['Dips', null, 12, 3]]), old], T);
    expect(t.rows.map((r) => [r.name, r.best, r.since, r.pr])).toEqual([['Bench', '185 lb × 6', '+5 lb', true], ['Fly', '40 lb × 12', 'Same', false], ['Dips', '12 reps', '+2 reps', false]]);
    expect([t.isToday, t.prs, t.sets]).toEqual([true, 1, 10]);
  });
  it('heavier for far fewer reps isn’t a PR', () => { expect(trainingDay([W(T, [['Bench', 185, 2, 1]]), old], T).prs).toBe(0); });
  it('an older best from the full Hevy history blocks a false PR', () => {
    const now = W(T, [['Bench', 185, 6, 4]]); const records = bestLifts([W('2025-06-01', [['Bench', 200, 6, 1]])], T);
    expect(trainingDay([now, old], T, 'lb', records).prs).toBe(0); expect(trainingDay([now, old], T, 'lb', {}).prs).toBe(1);
  });
  it('a first time isn’t a PR', () => { const r = trainingDay([W(T, [['Squat', 225, 5, 3]])], T).rows[0]; expect([r.pr, r.since]).toEqual([false, 'First time']); expect(trainingDay([W(T, [['Squat', 225, 5, 3]])], T, 'lb', null).rows[0].since).toBe(''); });
  it('records leave out the day they were read on', () => { expect(bestLifts([W(T, [['Bench', 300, 5, 1]])], T)).toEqual({}); });
  it('joins two workouts on one day, and the same lift done twice', () => {
    const t = trainingDay([W(T, [['Bench', 185, 6, 4]]), { ...W(T, [['Bench', 190, 5, 2], ['Row', 100, 10, 3]]), at: Date.parse(`${T}T20:00:00`), title: 'Pull day' }], T);
    expect(t.title).toBe('Push day and Pull day'); expect(t.rows.map((r) => [r.name, r.sets])).toEqual([['Bench', 6], ['Row', 3]]); expect(t.minutes).toBe(104);
  });
  it('shows the last workout on a rest day', () => { const t = trainingDay([old], T); expect([t.isToday, t.date]).toEqual([false, '2026-12-22']); expect(trainingDay([], T)).toBe(null); });
  it('uses kilograms when the profile does', () => { expect(trainingDay([W(T, [['Bench', 185, 6, 4]]), old], T, 'kg').rows[0].since).toBe('+2.3 kg'); });
  it('names timed and distance work', () => { expect([bestSet({ sec: 60 }), bestSet({ sec: 1200 }), bestSet({ meters: 5000, sec: 1500 }), bestSet({ reps: 1 })]).toEqual(['60 s', '20 min', '5.0 km', '1 rep']); });
});

describe('desktop: the day', () => {
  const targets = { kcal: 2400, p: 180, c: 240, f: 80 }; const base = { days: {}, phone: [], workouts: [] };
  it('works with nothing logged', () => { const d = deskDay({ st: base, today: T, targets }); expect([d.food.left, d.steps.today, d.sleep]).toEqual([2400, null, null]); });
  it('splits sleep into stages that add up', () => {
    const end = Date.parse(`${T}T06:58:00`); const s = { start: end - 460 * 60000, end, min: 444, deep: 80, rem: 102, src: 's' };
    const d = deskDay({ st: { ...base, phone: [{ date: T, steps: 7420, sleep: { a: s }, moves: {}, raw: {} }] }, today: T, targets });
    expect(d.sleep.stages).toEqual([['Deep', 80], ['REM', 102], ['Light', 262]]); expect(d.steps.today).toBe(7420);
    expect(deskDay({ st: { ...base, phone: [{ date: T, sleep: { a: { ...s, deep: 0, rem: 0 } } }] }, today: T, targets }).sleep.stages).toBe(null);
  });
  it('uses typed steps when the phone sent none', () => { expect(deskDay({ st: { ...base, days: { [T]: { activity: { steps: 5000 } } } }, today: T, targets }).steps.today).toBe(5000); });
  it('lays out December 2026 from a Tuesday', () => { const g = monthGrid(T); expect(g.slice(0, 3)).toEqual([null, null, '2026-12-01']); expect(g.length).toBe(33); });
});

describe('desktop: calendar', () => {
  const at = (d, h) => Date.parse(`${d}T${String(h).padStart(2, '0')}:00:00`);
  const msg = (timestamp, events) => ({ timestamp, app_version: 'calendar-1', events });
  it('keeps the newest message and drops anything malformed', () => {
    const r = readCalendar([msg(2, [{ title: 'New', start: 5, end: 6 }, { title: 'bad', start: 'x' }, null, { from: '2026-12-31', to: '2027-01-01' }]), msg(1, [{ title: 'Old', start: 5, end: 6 }]), { app_version: '1', steps: [] }]);
    expect(r).toEqual({ at: 2, events: [{ title: 'New', start: 5, end: 6 }, { title: 'Busy', from: '2026-12-31', to: '2027-01-01' }], tasks: [] }); expect(readCalendar([{ steps: [] }])).toBe(null);
  });
  const ev = [{ title: 'Dentist', start: at(T, 15), end: at(T, 16) }, { title: 'Trip', from: '2026-12-28', to: '2026-12-30' }, { title: 'Bills', from: '2026-12-31', to: '2027-01-01' }, { title: 'Late', start: at('2026-12-28', 23), end: at(T, 0) }];
  it('puts events on the right days', () => { expect(eventsOn(ev, T).map((e) => e.title)).toEqual(['Trip', 'Dentist']); expect(eventsOn(ev, '2026-12-30')).toEqual([]); expect(eventsOn(ev, '2026-12-28').map((e) => e.title)).toEqual(['Trip', 'Late']); });
  it('finds what’s next', () => { expect(nextEvent(ev, T)).toMatchObject({ title: 'Bills', day: '2026-12-31' }); });
  it('the script runs, reads only, and sends once until something changes', () => {
    const sent = []; const props = {}; const triggers = []; let title = 'Dentist'; let made = 0; const code = calendarScript('https://x.invalid/inbox/k.json');
    const d = (n) => new Date(n); const e = (o) => ({ getMyStatus: () => 'OWNER', getTitle: () => title, isAllDayEvent: () => false, ...o });
    const cal = { isSelected: () => true, getEvents: () => [e({ getStartTime: () => d(at(T, 15)), getEndTime: () => d(at(T, 16)) }), e({ getMyStatus: () => 'NO' }), e({ isAllDayEvent: () => true, getAllDayStartDate: () => d(at('2026-12-31', 0)), getAllDayEndDate: () => d(at('2027-01-01', 0)) })] };
    let status = 200;
    const g = { ScriptApp: { getProjectTriggers: () => triggers, deleteTrigger: () => triggers.pop(), newTrigger: () => ({ timeBased: () => ({ everyMinutes: (n) => ({ create: () => { made = n; triggers.push(1); } }) }) }) }, PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] ?? null, setProperty: (k, v) => { props[k] = v; }, deleteProperty: (k) => { delete props[k]; } }) }, Session: { getScriptTimeZone: () => 'America/Toronto' }, Utilities: { formatDate: (x) => x.toLocaleDateString('en-CA'), computeDigest: (_, s) => s, base64Encode: (s) => s, DigestAlgorithm: {}, Charset: {} }, CalendarApp: { GuestStatus: { NO: 'NO' }, getAllCalendars: () => [cal, { isSelected: () => false }] }, UrlFetchApp: { fetch: (u, o) => { if (status === 200) sent.push(JSON.parse(o.payload)); return { getResponseCode: () => status }; } } };
    const s = new Function(...Object.keys(g), `${code}; return { start, send };`)(...Object.values(g));
    s.start(); s.send(); expect(sent.length).toBe(1); expect(made).toBe(15); expect(readCalendar(sent).events.length).toBe(2); const nowD = new Date(); expect(readCalendar(sent).from).toBe(new Date(nowD.getFullYear(), nowD.getMonth() - 1, 1).toLocaleDateString('en-CA')); expect(readCalendar(sent).to).toBe(new Date(nowD.getFullYear(), nowD.getMonth() + 3, 0).toLocaleDateString('en-CA')); expect(eventsOn(readCalendar(sent).events, '2026-12-31').length).toBe(1);
    const T2 = { Tasklists: { list: () => ({ items: [{ id: 'l' }] }) }, Tasks: { list: () => ({ items: [{ title: 'Renew plates', due: '2026-12-29T00:00:00.000Z' }, { title: 'Someday' }] }) } };
    new Function(...Object.keys(g), 'Tasks', `${code}; return send;`)(...Object.values(g), T2)(); expect(readCalendar(sent).tasks).toEqual([{ title: 'Renew plates', due: T }]); sent.pop();
    title = 'Moved'; s.send(); expect(sent.length).toBe(2); title = 'Again'; status = 401; expect(() => s.send()).toThrow(); expect(triggers.length).toBe(0);
    expect(code).not.toMatch(/create(AllDay)?Event|setTitle|deleteEvent/);
  });
});

describe('desktop: one day and the task list', () => {
  const at = (h) => Date.parse(`${T}T${h}:00:00`); const note = { events: [{ title: 'Dentist', start: at('15'), end: at('16') }, { title: 'Trip', from: T, to: '2026-12-30' }, { title: 'Gym', start: at('09'), end: at('10') }], tasks: [{ title: 'Plates', due: T }, { title: 'Later', due: '2027-01-02' }] };
  it('shows a day as the calendar has it', () => { expect(dayItems(note, T).map((t) => t.title)).toEqual(['Trip', 'Gym', 'Dentist', 'Plates']); expect(dayItems(note, '2027-01-02').map((t) => t.title)).toEqual(['Later']); expect(dayItems(null, T)).toEqual([]); });
  it('knows which days it has, and steps through months', () => {
    expect(calendarSpan({ from: '2026-11-01', to: '2027-02-28' }, T)).toEqual({ from: '2026-11-01', to: '2027-02-28', full: true }); expect(calendarSpan({ at: 1 }, T)).toEqual({ from: T, to: '2027-01-11', full: false }); expect([shiftMonth(T, 1), shiftMonth('2026-01-31', 1), shiftMonth('2026-01-15', -1)]).toEqual(['2027-01-01', '2026-02-01', '2025-12-01']);
  });
  it('“Task:” entries join the list once, on their day, and stay out of the calendar', () => {
    const n = { events: [{ title: 'Task: Buy milk', from: T, to: '2026-12-30' }, { title: 'task:Call bank', start: at('15'), end: at('16') }, { title: 'Task: Friday thing', from: '2027-01-01', to: '2027-01-02' }, { title: 'Task:', from: T, to: '2026-12-30' }, { title: 'Task force meeting', start: at('10'), end: at('11') }] };
    const add = tasksToAdd(n, {}, T); expect(add.map((t) => t.title)).toEqual(['Buy milk', 'Call bank']); expect(dayItems(n, T).map((e) => e.title)).toEqual(['Task:', 'Task force meeting']);
    const gone = { [add[0].id]: { title: '', gone: T }, [add[1].id]: { title: 'Call bank', done: T } }; expect(tasksToAdd(n, gone, T)).toEqual([]); expect(taskList(gone).map((t) => t.title)).toEqual(['Call bank']); expect(tasksToAdd(n, gone, '2027-01-01').map((t) => t.title)).toEqual(['Friday thing']); expect(oldMarkers(gone, T)).toEqual([]); expect(oldMarkers(gone, '2027-09-01')).toEqual([add[0].id]);
  });
  it('finished tasks go to the bottom and never leave by themselves', () => { expect(taskList({ a: { title: 'Old', done: '2025-01-01', at: 1 }, b: { title: 'Second', done: '', at: 3 }, c: { title: 'First', done: '', at: 2 }, d: null }).map((t) => [t.title, t.done])).toEqual([['First', false], ['Second', false], ['Old', true]]); });
});

describe('desktop: wallpaper link', () => {
  it('survives the trip through an address, and refuses anything else', () => {
    const pw = 'a1'.repeat(24); const c = wallpaperCode('ownér+x@example.com', pw); expect(c).toMatch(/^[\w-]+$/); expect(readCode(`https://x.invalid/desktop/#w=${c}`)).toEqual({ email: 'ownér+x@example.com', pw }); expect(readCode(c).pw).toBe(pw);
    for (const bad of ['', '#w=', 'hello', c.slice(0, 20), wallpaperCode('a@b.c', 'short')]) expect(readCode(bad)).toBe(null);
  });
});

describe('desktop: weather', () => {
  it('reads the current sky', () => { expect(readWeather({ current: { temperature_2m: -2.6, weather_code: 71, is_day: 1 }, daily: { temperature_2m_max: [-0.4], temperature_2m_min: [-9.2] } })).toEqual({ temp: '−3°', text: 'Light snow', icon: 'snow', night: false, scene: 'snow', fall: 'snow', amount: 1, range: 'High 0°, low −9°' }); });
  it('shows a moon on a clear night, and nothing for a broken answer', () => { expect(readWeather({ current: { temperature_2m: 4, weather_code: 0, is_day: 0 } }).icon).toBe('moon'); expect(readWeather({})).toBe(null); });
  it('picks a mountain for every kind of weather', () => {
    const at = (weather_code, is_day = 1) => { const w = readWeather({ current: { temperature_2m: 1, weather_code, is_day } }); return [w.scene, w.fall, w.amount]; };
    expect([at(0), at(2), at(3), at(45), at(51), at(63), at(65), at(95), at(73), at(75), at(0, 0), at(3, 0), at(73, 0)]).toEqual([['sunny', null, 0], ['sunny', null, 0], ['cloudy', null, 0], ['cloudy', null, 0], ['rain', 'rain', 1], ['rain', 'rain', 2], ['rain', 'rain', 3], ['rain', 'rain', 3], ['snow', 'snow', 2], ['snow', 'snow', 3], ['night', null, 0], ['cloudy', null, 0], ['snow', 'snow', 2]]);
  });
  it('rounds the location before it is saved', () => { expect(readPlaces({ results: [{ name: 'Testville', admin1: 'Ontario', country: 'Canada', latitude: 45.12345, longitude: -75.98765 }] })).toEqual([{ name: 'Testville, Ontario, Canada', lat: 45.12, lon: -75.99 }]); });
});
