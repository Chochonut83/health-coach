import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Busy, Ctx, Icon, Notice } from './components/ui.jsx';
import Today, { Activity, NutrientsSheet, WeighIn, mealForHour } from './components/Today.jsx';
import Home from './components/Home.jsx';
import Foods from './components/Foods.jsx';
import Trends from './components/Trends.jsx';
import Coach, { Evening } from './components/Coach.jsx';
import Profile, { Assessment, Onboarding } from './components/Profile.jsx';
import Log from './components/Log.jsx';
import Hevy, { useHevySync, takeShared } from './components/Hevy.jsx';
import Samsung, { useSamsungSync } from './components/Samsung.jsx';
import { SuppForm } from './components/FoodForm.jsx';
import { LB, computeTargets, dayKey, weighInDue, weightTrend } from './lib/calc.js';
import { STARTER_FOODS, loadFoods } from './lib/foods.js';
import { isConfigured, storeReady } from './lib/store.js';
import { AUTH_MSG } from './lib/authmsg.js';


function Welcome({ store, denied, problem, onRetry }) {
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  async function go() { setErr(''); setBusy(true); try { await store.signInGoogle(); } catch (e) { setErr(AUTH_MSG[e.code] ?? 'Sign-in didn’t work. Try again.'); } finally { setBusy(false); } }
  return <main className="welcome"><img src={`${import.meta.env.BASE_URL}icons/icon-512.png`} alt="" /><h1>Health Coach</h1>
    {denied ? <><p>This app belongs to someone else, so this account can’t open it.</p><button className="btn btn--light" onClick={() => store.signOut()}>Use another account</button></>
      : problem ? <><p>Couldn’t reach your data. Check your connection and try again.</p><button className="btn btn--light" onClick={onRetry}>Try again</button></>
        : <><p>Log what you eat by voice, photo or barcode, and finish each day knowing what to do next.</p><button className="btn btn--light" disabled={busy} onClick={go}>{isConfigured ? <GoogleMark /> : null}{isConfigured ? 'Continue with Google' : 'Try it on this device'}</button><small>{isConfigured ? 'Private. Only the owner’s account can open it.' : 'Nothing leaves this device until Firebase is connected.'}</small></>}
    {err ? <Notice tone="error">{err}</Notice> : null}</main>;
}
const GoogleMark = () => <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.100l5.7-5.700C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.500z" /><path fill="#FF3D00" d="M6.3 14.700l6.6 4.800C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.100l5.7-5.700C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.700z" /><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.200l-6.2-5.200C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" /><path fill="#1976D2" d="M43.6 20.500H42V20H24v8h11.300c-.8 2.2-2.2 4.2-4.1 5.600l6.2 5.200C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.500z" /></svg>;

const TABS = [['home', 'Home'], ['today', 'Today'], ['foods', 'Foods'], ['trends', 'Trends'], ['coach', 'Coach']];

export default function App() {
  const [store, setStore] = useState(null); const [user, setUser] = useState(undefined); const [gate, setGate] = useState(''); const [st, setSt] = useState(null); const [tab, setTab] = useState('home'); const [date, setDate] = useState(dayKey()); const [sheet, setSheet] = useState(null); const [msg, setMsg] = useState(null); const [tries, setTries] = useState(0); const asked = useRef('');
  const toast = useCallback((t) => setMsg({ t, k: Date.now() }), []);
  useEffect(() => { if (!msg) return undefined; const t = setTimeout(() => setMsg(null), 2600); return () => clearTimeout(t); }, [msg]);
  useEffect(() => { let un; storeReady.then((s) => { setStore(s); s.onError((e) => { console.error(e); toast(e.code === 'permission-denied' ? 'That wasn’t saved. Sign out and back in.' : 'Something didn’t save. Check your connection.'); }); un = s.onAuth((u) => { setGate(''); setSt(null); setSheet(null); setUser(u); }); }); return () => un?.(); }, []);
  useEffect(() => {
    if (!store || !user) return undefined; let un; let dead = false;
    store.checkOwner(user).then((ok) => { if (dead) return; if (!ok) { setGate('denied'); return; } setGate('ok'); un = store.subscribe(user.uid, (s) => !dead && setSt(s)); }).catch(() => !dead && setGate('problem'));
    return () => { dead = true; un?.(); };
  }, [store, user, tries]);
  // Roll over at midnight or when the phone wakes up on a new day.
  const day = useRef(dayKey());
  useEffect(() => { const f = () => { const n = dayKey(); if (document.visibilityState === 'visible' && n !== day.current) { day.current = n; setDate(n); } }; document.addEventListener('visibilitychange', f); const t = setInterval(f, 60000); return () => { document.removeEventListener('visibilitychange', f); clearInterval(t); }; }, []);
  useEffect(() => { window.scrollTo(0, 0); }, [tab]);
  // Opening the app again after a while starts at Home, unless something is half done.
  const busy = useRef(false); busy.current = !!sheet; const left = useRef(0);
  useEffect(() => { const f = () => { if (document.visibilityState !== 'visible') { left.current = Date.now(); return; } if (left.current && Date.now() - left.current > 30 * 60000 && !busy.current && !document.querySelector('.scrim')) { setTab('home'); setDate(dayKey()); } left.current = 0; }; document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f); }, []);
  const go = (k) => { if (k === 'home' || tab === 'home') setDate(dayKey()); setTab(k); };

  const latest = useMemo(() => {
    if (!st) return {}; const w = weightTrend(st.weights).pop(); const a = [...st.assessments].filter((x) => x.bodyFat).sort((x, y) => (x.date < y.date ? 1 : -1))[0];
    return { weightKg: w?.trend, bodyFat: a?.bodyFat ?? null };
  }, [st]);
  const targets = useMemo(() => (st ? computeTargets(st.profile, latest) : null), [st, latest]);
  const ready = !!(st && targets && st.profile.setupAt);

  useEffect(() => { // first run: add the starter food once
    if (ready && !st.profile.seeded) { STARTER_FOODS.forEach((f) => { if (!st.foods.some((x) => x.id === f.id)) store.put('foods', f.id, f); }); store.setProfile({ seeded: true }); }
    if (ready) loadFoods().catch(() => {});
  }, [ready]);
  useEffect(() => { // ask for a weigh-in once when the app opens on a weigh-in day
    const t = dayKey(); if (!ready || asked.current === t || sheet) return; asked.current = t;
    let seen = false; try { seen = localStorage.getItem('hc-weigh-asked') === t; localStorage.setItem('hc-weigh-asked', t); } catch { /* private mode */ }
    if (!seen && weighInDue(st.weights, t, st.profile.weighDays)) setSheet({ name: 'weigh' });
  }, [ready, date]);

  const hevy = useHevySync({ ready, st, store }); const samsung = useSamsungSync({ ready, st, store });
  useEffect(() => { if (ready) takeShared().then((f) => f && setSheet({ name: 'hevy', props: { file: f } })); }, [ready]);

  if (!store || user === undefined || (user && !st && (gate === '' || gate === 'ok'))) return <main className="welcome"><img src={`${import.meta.env.BASE_URL}icons/icon-512.png`} alt="" /><Busy>Opening Health Coach</Busy></main>;
  if (!user || gate === 'denied' || gate === 'problem') return <Welcome store={store} denied={gate === 'denied'} problem={gate === 'problem'} onRetry={() => { setGate(''); setTries(tries + 1); }} />;

  const unit = st.profile.units || 'lb'; const close = () => setSheet(null);
  const ctx = { hevy, samsung, st, store, user, date, setDate, targets, latest, unit, toast, toKg: (v) => (unit === 'kg' ? v : v * LB), fromKg: (v) => (unit === 'kg' ? v : v / LB), open: (name, props) => setSheet({ name, props }), openCoach: (d) => setSheet({ name: 'evening', props: { date: d } }),
    takeSupp: (s, qty = 1) => store.setDay(date, { supps: { [s.id]: { suppId: s.id, name: s.name, n: s.n || {}, qty, at: Date.now(), ...(s.med ? { med: true } : {}) } } }) };
  if (!ready) return <Ctx.Provider value={ctx}><Onboarding />{msg ? <div className="toast" role="status">{msg.t}</div> : null}</Ctx.Provider>;
  const S = sheet?.name;
  return (
    <Ctx.Provider value={ctx}>
      <main className={`app app--${tab}`}>{tab === 'home' ? <Home go={go} /> : tab === 'today' ? <Today /> : tab === 'foods' ? <Foods /> : tab === 'trends' ? <Trends /> : <Coach />}</main>
      <nav className={`tabs ${tab === 'home' ? 'tabs--home' : ''}`} aria-label="Main">
        {TABS.slice(0, 3).map(([k, l]) => <button key={k} aria-current={tab === k ? 'page' : undefined} onClick={() => go(k)}><Icon name={k} size={25} />{l}</button>)}
        <button className="tabs__add" aria-label="Add food" onClick={() => setSheet({ name: 'log', props: { meal: mealForHour(new Date().getHours()) } })}><Icon name="plus" size={30} /></button>
        {TABS.slice(3).map(([k, l]) => <button key={k} aria-current={tab === k ? 'page' : undefined} onClick={() => go(k)}><Icon name={k} size={25} />{l}</button>)}
      </nav>
      {S === 'log' ? <Log key={JSON.stringify(sheet.props)} start={sheet.props} onClose={close} /> : null}
      {S === 'weigh' ? <WeighIn onClose={close} /> : null}{S === 'activity' ? <Activity onClose={close} /> : null}{S === 'nutrients' ? <NutrientsSheet onClose={close} /> : null}
      {S === 'profile' ? <Profile onClose={close} /> : null}{S === 'assess' ? <Assessment onClose={close} /> : null}{S === 'evening' ? <Evening date={sheet.props.date} onClose={close} /> : null}
      {S === 'samsung' ? <Samsung onClose={close} /> : null}{S === 'hevy' ? <Hevy {...sheet.props} onClose={close} /> : null}
      {S === 'supp' ? <SuppForm onClose={close} onSave={(s) => { store.put('supps', s.id, s); toast('Supplement saved'); close(); }} /> : null}
      {msg ? <div className="toast" role="status">{msg.t}</div> : null}
    </Ctx.Provider>
  );
}
