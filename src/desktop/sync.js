// Everything the dashboard keeps up to date by itself while it stays open all day.
import { useCallback, useEffect, useRef, useState } from 'react';
import { dayKey, daysBetween } from '../lib/calc.js';
import { bestLifts, oldMarkers, readCalendar, readWeather, tasksToAdd, weatherUrl } from '../lib/desk.js';
import { fetchHevy } from '../lib/hevy.js';
import { newKey } from '../lib/samsung.js';
import { newId } from '../lib/store.js';

const MIN = 60000;
/** Runs now, then on a timer, and again when the PC wakes up or comes back online. */
function useEvery(ms, f, deps) {
  const run = useRef(f); run.current = f;
  useEffect(() => {
    const go = () => { if (navigator.onLine) run.current(); }; go();
    const wake = () => { if (document.visibilityState === 'visible') go(); }; const t = setInterval(go, ms);
    document.addEventListener('visibilitychange', wake); window.addEventListener('online', go);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', wake); window.removeEventListener('online', go); };
  }, deps);
}

/** The time, to the minute. Ticks on the minute, not up to 59 seconds late. */
export function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { let t; const tick = () => { setNow(new Date()); t = setTimeout(tick, MIN - (Date.now() % MIN) + 20); }; tick(); const wake = () => { clearTimeout(t); tick(); }; document.addEventListener('visibilitychange', wake); return () => { clearTimeout(t); document.removeEventListener('visibilitychange', wake); }; }, []);
  return now;
}

/** Hevy and Samsung Health have their own limits on how often they really ask. */
export function useKeepSyncing({ hevy, samsung, st }) {
  useEvery(MIN, () => { if (st?.profile?.hevy?.on) hevy.sync().catch(() => {}); if (st?.profile?.samsung?.on) samsung.check().catch(() => {}); }, [!!st?.profile?.hevy?.on, !!st?.profile?.samsung?.on]);
}

export function useWeather(place) {
  const id = place ? `${place.lat},${place.lon}` : '';
  const [w, setW] = useState(null);
  useEffect(() => { setW((x) => (x?.id === id ? x : null)); }, [id]);
  const last = useRef({ id: '', at: 0 });
  useEvery(5 * MIN, async () => {
    if (!place || (last.current.id === id && Date.now() - last.current.at < 20 * MIN)) return;
    try { const r = await fetch(weatherUrl(place)); if (!r.ok) return; const v = readWeather(await r.json()); if (v) { last.current = { id, at: Date.now() }; setW({ id, at: Date.now(), ...v }); } } catch { /* try again in five minutes */ }
  }, [id]);
  const now = useNow();
  return w && w.id === id && now - w.at < 180 * MIN ? w : null; // never show this morning's weather tonight
}

/** Reads the calendar drop box and keeps the newest list with the rest of the owner's data, so every PC has it. */
export function useCalendar({ ready, sync = true, st, store }) {
  const on = !!st?.profile?.desk?.calendar; const [note, setNote] = useState(null); const cur = useRef(null); cur.current = note; const [error, setError] = useState('');
  useEffect(() => (ready && on ? store.watchNote('agenda', setNote) : setNote(null) || undefined), [ready, on, store]);
  const check = useCallback(async () => {
    const key = await store.getSecret('calendar'); if (!key) return 0; let best = null;
    const n = await store.readInbox(key, async (m) => { const r = readCalendar(m); if (r && r.at >= (best?.at || 0)) best = r; if (best && best.at > (cur.current?.at || 0)) store.putNote('agenda', best); });
    setError(''); return best ? n : 0;
  }, [store]);
  useEvery(2 * MIN, () => { if (ready && sync && on) check().catch(() => setError('Couldn’t check your calendar. It will try again.')); }, [ready, sync, on]);
  return {
    on, note, error, check,
    async connect() { const k = newKey(); await store.openInbox(k); store.setSecret('calendar', k); store.setProfile({ desk: { calendar: true } }); return store.inboxUrl(k); },
    async link() { const k = await store.getSecret('calendar'); return k ? store.inboxUrl(k) : ''; },
    async disconnect() { const k = await store.getSecret('calendar'); if (k) await store.closeInbox(k); store.setSecret('calendar', ''); store.putNote('agenda', null); store.setProfile({ desk: { calendar: false } }); },
  };
}

/**
 * Best lifts from the whole Hevy history. The app keeps 120 days, so without this a lift could be called a PR
 * when it was beaten last year. Read once, then again every 90 days, always before the 120 days run out.
 */
export function useRecords({ ready, sync = true, st, store }) {
  const on = !!st?.profile?.hevy?.on; const [rec, setRec] = useState(undefined); const busy = useRef(false);
  useEffect(() => (ready ? store.watchNote('records', setRec) : undefined), [ready, store]);
  useEvery(60 * MIN, async () => {
    const today = dayKey(); if (!ready || !sync || !on || rec === undefined || busy.current || (rec?.built && daysBetween(rec.built, today) < 90)) return; busy.current = true;
    try { const key = await store.getSecret('hevy'); if (key) store.putNote('records', { built: today, best: bestLifts(await fetchHevy(key, { pages: 300 }), today) }); } catch { /* Hevy is busy or offline: next hour */ } finally { busy.current = false; }
  }, [ready, sync, on, rec === undefined, rec?.built]);
  return { best: rec?.best || null, full: !!rec?.built };
}

/** The typed task list, shared by all your PCs. A task goes only when its garbage can is clicked. */
export function useTasks({ store, sync = true, note, today }) {
  const [list, setList] = useState(null); useEffect(() => store.watchNote('tasks', (n) => setList(n?.list || {})), [store]);
  useEffect(() => { // "Task: ..." entries from the calendar, once the saved list is known
    if (!list || !sync) return; tasksToAdd(note, list, today).forEach((t, i) => store.patchNote('tasks', t.id, { title: t.title, done: '', at: Date.now() + i })); oldMarkers(list, today).forEach((id) => store.patchNote('tasks', id, null));
  }, [list, sync, note, today]);
  return {
    list: list || {}, add: (title) => store.patchNote('tasks', newId(), { title: title.trim().slice(0, 140), done: '', at: Date.now() }),
    tick: (t) => store.patchNote('tasks', t.id, { done: t.done ? '' : dayKey() }), remove: (id) => store.patchNote('tasks', id, id.startsWith('g') ? { title: '', done: '', gone: today } : null),
  };
}

/** A page left open for days picks up new versions overnight. */
export function useNightlyRefresh(blocked) {
  const born = useRef(Date.now()); const now = useNow();
  useEffect(() => { if (!blocked && navigator.onLine && now.getHours() === 4 && Date.now() - born.current > 6 * 60 * MIN) window.location.reload(); }, [now, blocked]);
}
