import { useEffect, useRef, useState } from 'react';
import { Busy, ConfirmButton, Field, Icon, Notice, Sheet, errorText, useApp } from './ui.jsx';
import { PhotoButton } from './FoodForm.jsx';
import { addDays, dayKey, LB } from '../lib/calc.js';
import { aiAvailable, readWorkout } from '../lib/ai.js';
import { fetchHevy, readHevyFile, summarise } from '../lib/hevy.js';
import { HISTORY_DAYS } from '../lib/store.js';
import { friendly, imagePart } from '../lib/media.js';

/** Pulls new workouts when the app opens or comes back to the front, at most every 15 minutes. */
export function useHevySync({ ready, st, store }) {
  const [state, setState] = useState({ busy: false, error: '' }); const last = useRef(0); const cur = useRef(st); cur.current = st; const on = !!st?.profile?.hevy?.on;
  async function sync({ key, force } = {}) {
    if (!force && Date.now() - last.current < 15 * 60000) return 0;
    if (!navigator.onLine) { if (force) throw friendly('You’re offline. Try again when you’re connected.'); return 0; }
    last.current = Date.now(); setState({ busy: true, error: '' });
    try {
      const k = key || await store.getSecret('hevy'); if (!k) throw friendly('Your Hevy key is missing. Connect again.');
      const have = new Map(cur.current.workouts.map((w) => [w.id, w]));
      const list = await fetchHevy(k, { known: new Set(have.keys()), since: addDays(dayKey(), -HISTORY_DAYS) });
      const fresh = list.filter((w) => { const h = have.get(w.id); return !h || h.sets !== w.sets || h.volume !== w.volume || h.title !== w.title || h.minutes !== w.minutes; });
      if (fresh.length) store.putMany('workouts', fresh);
      store.setProfile({ hevy: { on: true, at: Date.now() } }); setState({ busy: false, error: '' });
      return fresh.filter((w) => !have.has(w.id)).length;
    } catch (e) { setState({ busy: false, error: errorText(e) }); throw e; }
  }
  useEffect(() => {
    if (!ready || !on) return undefined;
    const go = () => { if (document.visibilityState === 'visible') sync().catch(() => {}); };
    go(); document.addEventListener('visibilitychange', go); return () => document.removeEventListener('visibilitychange', go);
  }, [ready, on]);
  return { ...state, sync };
}

/** A file sent from Android's share menu, if there is one waiting. */
export async function takeShared() {
  if (!/[?&]shared=1/.test(window.location.search)) return null;
  window.history.replaceState(null, '', window.location.pathname);
  try { const c = await caches.open('health-coach-shared'); const url = new URL('shared-file', window.location.href).href; const r = await c.match(url); if (!r) return null; await c.delete(url); const b = await r.blob(); return new File([b], 'shared', { type: b.type }); } catch { return null; }
}

export default function Hevy({ file, onClose }) {
  const { st, store, hevy, toast } = useApp(); const [busy, setBusy] = useState(''); const [err, setErr] = useState(''); const [done, setDone] = useState(''); const [key, setKey] = useState(''); const [shot, setShot] = useState(null); const ran = useRef(false);
  const on = !!st.profile.hevy?.on; const at = st.profile.hevy?.at; const have = new Set(st.workouts.map((w) => w.id));
  const said = (n) => setDone(n ? `${n} new ${n === 1 ? 'workout' : 'workouts'} added.` : 'You’re up to date. Nothing new to add.');
  async function run(label, f) { setErr(''); setDone(''); setBusy(label); try { await f(); } catch (e) { setErr(errorText(e)); } finally { setBusy(''); } }
  const take = ([f]) => run(f.type.startsWith('image/') ? 'Reading your workout' : 'Adding your workouts', async () => {
    if (f.type.startsWith('image/')) {
      const r = await readWorkout([await imagePart(f, 1800)], dayKey()); const k = r.unit === 'lb' ? LB : 1; const d = /^\d{4}-\d\d-\d\d$/.test(r.date || '') && r.date <= dayKey() && r.date >= addDays(dayKey(), -HISTORY_DAYS) ? r.date : dayKey();
      const start = new Date(`${d}T12:00:00`); setShot(summarise({ title: r.title, start, end: r.minutes ? new Date(start.getTime() + r.minutes * 60000) : null, exercises: r.exercises.map((e) => ({ name: e.name, sets: e.sets.map((s) => ({ kg: s.weight ? s.weight * k : null, reps: s.reps || null, sec: s.seconds || null })) })) })); return;
    }
    if (f.size > 15e6) throw friendly('That file is too big to be a Hevy export.');
    const list = readHevyFile(await f.text()).filter((w) => w.date >= addDays(dayKey(), -HISTORY_DAYS) && w.date <= dayKey()); const fresh = list.filter((w) => !have.has(w.id)); if (fresh.length) store.putMany('workouts', fresh); said(fresh.length);
  });
  useEffect(() => { if (file && !ran.current) { ran.current = true; take([file]); } }, [file]);
  const connect = (e) => { e.preventDefault(); const k = key.trim(); run('Connecting to Hevy', async () => { const n = await hevy.sync({ key: k, force: true }); store.setSecret('hevy', k); setKey(''); said(n); }); };
  if (shot) return <Sheet title="Check your workout" onClose={onClose} back={() => setShot(null)} footer={<button className="btn btn--primary grow" onClick={() => { store.put('workouts', shot.id, shot); toast('Workout saved'); onClose(); }}>Save workout</button>}>
    <div className="grid2"><Field label="Name"><input value={shot.title} onChange={(e) => setShot({ ...shot, title: e.target.value })} /></Field><Field label="Date"><input type="date" value={shot.date} max={dayKey()} onChange={(e) => { const d = e.target.value; if (d) setShot({ ...shot, date: d, id: d + shot.id.slice(10), at: new Date(`${d}T12:00:00`).getTime() }); }} /></Field></div>
    <table className="tbl"><thead><tr><th>Exercise</th><th>Sets</th></tr></thead><tbody>{shot.exercises.map((e, i) => <tr key={i}><th scope="row">{e.name}</th><td>{e.sets}</td></tr>)}</tbody></table></Sheet>;
  return <Sheet full title="Hevy workouts" onClose={onClose}>
    {busy || hevy.busy ? <Busy>{busy || 'Checking Hevy'}</Busy> : null}{err || (on && hevy.error) ? <Notice tone="error">{err || hevy.error}</Notice> : null}{done ? <Notice tone="good" icon="check">{done}</Notice> : null}
    {on ? <><p>Connected. New workouts come in by themselves when you open Health Coach.{at ? <span className="muted"> Last checked: {new Date(at).toLocaleString('en-CA', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</span> : null}</p><button className="btn btn--primary wide" disabled={!!busy || hevy.busy} onClick={() => run('Checking Hevy', async () => said(await hevy.sync({ force: true })))}>Sync now</button></>
      : <><h3>Sync automatically (Hevy Pro)</h3><p className="muted">On hevy.com, open Settings, then Developer, and create an API key. Paste it here once.</p>
        <form className="inline" onSubmit={connect}><input type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} placeholder="Hevy API key" aria-label="Hevy API key" /><button className="btn btn--primary" disabled={key.trim().length < 20 || !!busy}>Connect</button></form><p className="muted small">The key is saved in your private database and only ever sent to Hevy.</p></>}
    <h3>{on ? 'Or add one yourself' : 'Upload from Hevy (free plan)'}</h3>
    <p className="muted">In Hevy: Profile, Settings, Export &amp; Import Data, Export Data, Export Workouts. The file holds everything, and only new workouts get added. On Android you can also share it straight to Health Coach.</p>
    <PhotoButton accept=".csv,text/csv,text/comma-separated-values,text/plain" className="btn wide" onFiles={take}><Icon name="file" size={20} /> Upload a Hevy file</PhotoButton>
    {aiAvailable ? <PhotoButton className="btn wide" onFiles={take}><Icon name="camera" size={20} /> Read a workout screenshot</PhotoButton> : null}
    <p className="muted small">{st.workouts.length ? `${st.workouts.length} workouts saved from the last ${HISTORY_DAYS} days. See them under Trends.` : `The last ${HISTORY_DAYS} days are brought in.`} Workouts don’t add calories to your day, because your target already counts your training.</p>
    {on ? <ConfirmButton className="linkbtn danger" confirm="Tap again to disconnect" onConfirm={() => { store.setSecret('hevy', ''); store.setProfile({ hevy: { on: false, at: null } }); toast('Hevy disconnected'); }}>Disconnect Hevy</ConfirmButton> : null}</Sheet>;
}
