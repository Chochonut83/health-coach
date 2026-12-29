import { useEffect, useMemo, useRef, useState } from 'react';
import { AUTH_MSG } from '../lib/authmsg.js';
import { computeTargets, dayKey, keyToDate, weightTrend } from '../lib/calc.js';
import { calendarSpan, dayItems, deskDay, monthGrid, nextEvent, plainEvents, readCode, shiftMonth, short, taskList, trainingDay } from '../lib/desk.js';
import { hm } from '../lib/samsung.js';
import { isConfigured, storeReady } from '../lib/store.js';
import { useHevySync } from '../components/Hevy.jsx';
import { useSamsungSync } from '../components/Samsung.jsx';
import { useCalendar, useKeepSyncing, useNightlyRefresh, useNow, useRecords, useTasks, useWeather } from './sync.js';
import Falling from './Falling.jsx';
import Settings from './Settings.jsx';
import { readMotion, useFit } from './fit.js';

const pic = (f) => `${import.meta.env.BASE_URL}desktop/${f}`;
const time = (t) => new Date(t).toLocaleTimeString('en-CA', { hour: 'numeric', minute: '2-digit', hour12: true }).replace(/\./g, '');
const n0 = (n) => n.toLocaleString('en-CA');

// ---------------------------------------------------------------- sign-in and data
// A wallpaper app opens the page with its own sign-in after the #. Read once, then taken out of the address.
const startCode = readCode(window.location.hash); if (/^#w=/.test(window.location.hash)) window.history.replaceState(null, '', window.location.pathname);
let leaving = false; // the owner pressed sign out, so don't use the link to come straight back
export const signOutHere = (store) => { leaving = true; return store.signOut(); };
function useAccount() {
  const [linkErr, setLinkErr] = useState(startCode || !window.location.hash ? '' : AUTH_MSG['auth/invalid-credential']);
  const [store, setStore] = useState(null); const [user, setUser] = useState(undefined); const [gate, setGate] = useState(''); const [st, setSt] = useState(null); const [tries, setTries] = useState(0);
  useEffect(() => { let un; storeReady.then((s) => { setStore(s); s.onError((e) => console.error(e)); const code = startCode; let t; let refused = false;
    const enter = () => s.signInPassword(code.email, code.pw).catch((e) => { if (e.code === 'auth/network-request-failed') { t = setTimeout(enter, 10000); return; } refused = true; setLinkErr(AUTH_MSG[e.code] ?? 'The wallpaper link didn’t work. Make a new one in Settings, in Chrome or Edge.'); setUser(null); }); // the network can be late when a PC starts
    const off = s.onAuth((u) => { setGate(''); setSt(null); if (!u && code && !refused && !leaving) { setUser(undefined); enter(); } else setUser(u); }); // a sign-in that expires later is renewed from the link too
    un = () => { off(); clearTimeout(t); }; }); return () => un?.(); }, []);
  // Asks for the data again each new day, so the 120 days it covers keep moving on a page that never closes.
  const now = useNow(); const day = dayKey(now);
  useEffect(() => {
    if (!store || !user) return undefined; let un; let dead = false;
    store.checkOwner(user).then((ok) => { if (dead) return; if (!ok) { setGate('denied'); return; } setGate('ok'); un = store.subscribe(user.uid, (s) => !dead && setSt(s)); }).catch(() => !dead && setGate('problem'));
    return () => { dead = true; un?.(); };
  }, [store, user, tries, day]);
  return { store, user, gate, st, now, day, linkErr, retry: () => { setGate(''); setTries((n) => n + 1); } };
}

export default function Desktop() {
  useFit();
  const acct = useAccount(); const { store, user, gate, st, now, day } = acct;
  const targets = useMemo(() => {
    if (!st) return null; const w = weightTrend(st.weights).pop(); const a = [...st.assessments].filter((x) => x.bodyFat).sort((x, y) => (x.date < y.date ? 1 : -1))[0];
    return computeTargets(st.profile, { weightKg: w?.trend, bodyFat: a?.bodyFat ?? null });
  }, [st]);
  const live = useLive(store, st ? user : null); const place = st?.profile?.desk?.place; const weather = useWeather(place); const [preview, setPreview] = useState(null); const sky = preview || weather; const [motion, setMotion] = useState(readMotion);
  useEffect(() => { if (!preview) return undefined; const t = setTimeout(() => setPreview(null), 20000); return () => clearTimeout(t); }, [preview]);
  const ready = !!(st && targets && st.profile.setupAt);
  const waiting = !store || user === undefined || (user && !st && gate !== 'denied' && gate !== 'problem');
  return <div className={`desk ${sky?.scene === 'sunny' || sky?.scene === 'snow' ? 'is-bright' : ''}`}>
    <Scene now={now} sky={sky} />{sky?.fall && motion ? <Falling kind={sky.fall} amount={sky.amount} /> : null}
    {waiting ? <p className="desk__wait" role="status">Opening Health Coach</p>
      : !ready ? <Door acct={acct} setup={!!(user && st)} />
        : <Board store={store} st={st} targets={targets} now={now} today={day} weather={weather} live={live} onPreview={setPreview} motion={motion} setMotion={setMotion} />}
  </div>;
}

/** The clock stands behind the peak: sky, then time, then the mountain cut out on top. Each weather has its own pair. */
function Scene({ now, sky }) {
  const t = now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(/\s?[AP]M/, ''); const name = sky?.scene || 'cloudy'; const [shown, setShown] = useState([name]);
  useEffect(() => { // the new picture loads first, then fades in over the old one
    if (shown[shown.length - 1] === name) return undefined; let live = true; const load = (f) => new Promise((ok, no) => { const i = new Image(); i.onload = ok; i.onerror = no; i.src = pic(f); });
    Promise.all([load(`${name}.jpg`), load(`${name}-peak.webp`)]).then(() => live && setShown((s) => [s[s.length - 1], name])).catch(() => {}); return () => { live = false; };
  }, [name, shown]);
  useEffect(() => { if (shown.length < 2) return undefined; const x = setTimeout(() => setShown((s) => s.slice(-1)), 2200); return () => clearTimeout(x); }, [shown]);
  return <div className={`scene ${sky?.night && name !== 'night' ? 'is-dark' : ''}`} data-scene={shown[shown.length - 1]}>{shown.map((n) => <img key={n} src={pic(`${n}.jpg`)} alt="" />)}<time className={`scene__clock ${t.length > 4 ? 'is-long' : ''}`} dateTime={now.toISOString()} aria-label={time(now)}>{t}</time>{shown.map((n) => <img key={`${n}-p`} src={pic(`${n}-peak.webp`)} alt="" />)}</div>;
}

function Door({ acct, setup }) {
  const { store, gate, retry, linkErr } = acct; const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [blocked, setBlocked] = useState(false); const [code, setCode] = useState('');
  async function go() { setErr(''); setBusy(true); try { await store.signInGoogle(); } catch (e) { if (e.code === 'auth/popup-blocked') setBlocked(true); setErr(AUTH_MSG[e.code] ?? 'Sign-in didn’t work. Try again.'); } finally { setBusy(false); } }
  async function useLink(e) {
    e.preventDefault(); const c = readCode(code); if (!c) { setErr('That isn’t a complete wallpaper link. Copy it again.'); return; } setErr(''); setBusy(true);
    try { await store.signInPassword(c.email, c.pw); } catch (x) { setErr(AUTH_MSG[x.code] ?? 'Sign-in didn’t work. Try again.'); } finally { setBusy(false); }
  }
  return <main className="door glass"><h1>Health Coach</h1>
    {setup ? <><p>Finish setting up Health Coach first, then come back here.</p><a className="btn" href={import.meta.env.BASE_URL}>Open Health Coach</a></>
      : gate === 'denied' ? <><p>This app belongs to someone else, so this account can’t open it.</p><button className="btn" onClick={() => signOutHere(store)}>Use another account</button></>
        : gate === 'problem' ? <><p>Couldn’t reach your data. Check your connection and try again.</p><button className="btn" onClick={retry}>Try again</button></>
          : <><p>Sign in with the same Google account you use on your phone.</p><button className="btn btn--main" disabled={busy} onClick={go}>{isConfigured ? 'Continue with Google' : 'Try it on this device'}</button>
            {blocked || linkErr ? <form onSubmit={useLink}><p>Using this as a wallpaper? Open this page in Chrome or Edge, then Settings, Wallpaper, and copy the link from there.</p><div><input aria-label="Wallpaper link" placeholder="Or paste it here" value={code} onChange={(e) => setCode(e.target.value)} /><button className="btn" disabled={busy}>Sign in</button></div></form> : null}</>}
    {linkErr && !err ? <p className="bad" role="alert">{linkErr}</p> : null}{err ? <p className="bad" role="alert">{err}</p> : null}</main>;
}

// ---------------------------------------------------------------- the board
/** Whether changes made on the phone are really arriving. Reconnects after sleep, after a pause, and when the network is back. */
function useLive(store, user) {
  const [live, setLive] = useState(true); const since = useRef(0); const [late, setLate] = useState(false);
  useEffect(() => {
    if (!store || !user) return undefined; const off = store.watchLive(user.uid, (ok) => { setLive(ok); since.current = ok ? 0 : since.current || Date.now(); if (ok) setLate(false); });
    let last = Date.now(); let made = 0; const again = () => { if (navigator.onLine && Date.now() - made > 5000) { made = Date.now(); store.reconnect().catch(() => {}); } };
    const t = setInterval(() => { const gap = Date.now() - last; last = Date.now(); if (gap > 60000) again(); else if (since.current && Date.now() - since.current > 45000) { setLate(true); if (Date.now() - made > 60000) again(); } }, 10000);
    const wake = () => { if (document.visibilityState === 'visible' && Date.now() - last > 15000) again(); }; window.addEventListener('online', again); document.addEventListener('visibilitychange', wake); document.addEventListener('resume', again);
    return () => { off(); clearInterval(t); window.removeEventListener('online', again); document.removeEventListener('visibilitychange', wake); document.removeEventListener('resume', again); };
  }, [store, user]);
  return !late || live;
}

function Board({ store, st, targets, now, today, weather, live, onPreview, motion, setMotion }) {
  const hevy = useHevySync({ ready: true, st, store }); const samsung = useSamsungSync({ ready: true, st, store }); useKeepSyncing({ hevy, samsung, st });
  const desk = st.profile.desk || {}; const calendar = useCalendar({ ready: true, st, store }); const tasks = useTasks({ store, note: calendar.note, today }); const records = useRecords({ ready: true, st, store });
  const [settings, setSettings] = useState(false); useNightlyRefresh(settings);
  const d = useMemo(() => deskDay({ st, today, targets }), [st, today, targets]);
  const lift = useMemo(() => trainingDay(st.workouts, today, st.profile.units || 'lb', records.best), [st.workouts, today, st.profile.units, records.best]);
  return <>
    <header className="today"><div><h1>{now.toLocaleDateString('en-CA', { weekday: 'long' })}</h1><p>{now.toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}</p>{live ? null : <p className="today__late" role="status">Not live right now. Reconnecting.</p>}</div>
      {weather ? <div className="today__sky"><Sky name={weather.icon} /><div><b>{weather.temp}</b><p>{weather.text}</p></div>{weather.range ? <span className="sr">{weather.range}</span> : null}</div>
        : !desk.place ? <button className="quiet" onClick={() => setSettings(true)}>Add your city for the weather</button> : null}</header>
    <main className="board">
      <Food food={d.food} /><Sleep sleep={d.sleep} linked={!!st.profile.samsung?.on} /><Steps steps={d.steps} linked={!!st.profile.samsung?.on} />
      <Workout lift={lift} today={today} linked={!!st.profile.hevy?.on} /><Tasks tasks={tasks} hide={!!desk.hideNames} /><Agenda calendar={calendar} hide={!!desk.hideNames} now={now} today={today} onSetup={() => setSettings(true)} />
    </main>
    <Tools onSettings={() => setSettings(true)} />
    {settings ? <Settings live={live} signOut={() => signOutHere(store)} store={store} st={st} calendar={calendar} hevy={hevy} samsung={samsung} records={records} motion={motion} setMotion={setMotion} onPreview={(x) => { onPreview(x); setSettings(false); }} onClose={() => setSettings(false)} /> : null}
  </>;
}

function Food({ food }) {
  const over = food.left < 0;
  return <section className="card glass food" aria-labelledby="h-food"><h2 id="h-food">Food</h2><img src={pic('bowl.webp')} alt="" />
    <div className="food__n"><strong>{n0(Math.abs(food.left))}</strong><span>{over ? 'calories over' : 'calories left'}</span><small>{n0(food.eaten)} of {n0(food.target)} eaten</small>
      <ul>{food.macros.map((m) => <li key={m.k}><div><span>{m.name}</span><span>{m.value} <small>/ {m.target} g</small></span></div><i className="bar"><i className={m.k} style={{ width: `${Math.min(100, (m.value / Math.max(1, m.target)) * 100)}%` }} /></i></li>)}</ul></div></section>;
}

function Sleep({ sleep, linked }) {
  return <section className="card glass mid" aria-labelledby="h-sleep"><div className="card__top"><h2 id="h-sleep">Sleep</h2><small>Last night</small></div><img className={`moon ${sleep ? '' : 'is-dim'}`} src={pic('moon.webp')} alt="" />
    {sleep ? <><strong>{hm(sleep.min)}</strong><small>{time(sleep.start)} to {time(sleep.end)}</small>
      {sleep.stages ? <><div className="stages" aria-hidden="true">{sleep.stages.map(([n, m]) => <i key={n} className={n.toLowerCase()} style={{ flexGrow: Math.max(m, 1) }} />)}</div><p className="stages__l">{sleep.stages.map(([n, m]) => <span key={n}>{n} {short(m)}</span>)}</p></> : null}</>
      : <p className="none">{linked ? 'Nothing from your phone yet today' : 'Connect Samsung Health in the phone app to see your sleep'}</p>}</section>;
}

function Steps({ steps, linked }) {
  return <section className="card glass mid" aria-labelledby="h-steps"><h2 id="h-steps">Steps</h2><img className="shoe" src={pic('shoe.webp')} alt="" />
    {steps.today != null ? <strong>{n0(steps.today)}</strong> : <p className="none">{linked ? 'Nothing from your phone yet today' : 'Connect Samsung Health in the phone app, or type your steps there'}</p>}
    {steps.average ? <small>{n0(steps.average)} on average</small> : null}</section>;
}

const MAX_ROWS = 8;
function Workout({ lift, today, linked }) {
  const rows = lift?.rows || []; const shown = rows.length > MAX_ROWS ? rows.slice(0, MAX_ROWS - 1) : rows; const away = lift ? Math.round((keyToDate(today) - keyToDate(lift.date)) / 86400000) : 0;
  const day = !lift ? '' : away === 1 ? 'yesterday' : away < 7 ? keyToDate(lift.date).toLocaleDateString('en-CA', { weekday: 'long' }) : keyToDate(lift.date).toLocaleDateString('en-US', { month: 'long', day: 'numeric' });
  return <section className={`card glass lift ${rows.length > 5 ? 'is-tight' : ''}`} aria-labelledby="h-lift"><img src={pic('barbell.webp')} alt="" />
    <div className="lift__state"><h2 id="h-lift">{lift?.isToday ? 'Workout done' : 'No workout yet today'}</h2>{lift?.isToday ? <Tick /> : null}</div>
    {!lift ? <p className="none">{linked ? 'Your next Hevy workout will show here' : 'Connect Hevy in the phone app to see your workouts'}</p> : <>
      <p className="lift__title">{lift.title}{lift.isToday ? null : <small> {day}</small>}</p>
      <dl>{lift.minutes ? <div><dd>{lift.minutes} min</dd><dt>time</dt></div> : null}<div><dd>{lift.sets}</dd><dt>{lift.sets === 1 ? 'set' : 'sets'}</dt></div>{lift.volume ? <div><dd>{lift.volume}</dd><dt>total lifted</dt></div> : null}{lift.prs ? <div className="gold"><dd>{lift.prs} {lift.prs === 1 ? 'PR' : 'PRs'}</dd><dt>{lift.isToday ? 'today' : 'that day'}</dt></div> : null}</dl>
      {rows.length ? <table><thead><tr><th scope="col">Exercise</th><th scope="col">Sets</th><th scope="col">Best set</th><th scope="col">Since last time</th></tr></thead>
        <tbody>{shown.map((r) => <tr key={r.name} className={r.pr ? 'is-pr' : ''}><th scope="row"><span>{r.name}</span>{r.pr ? <b>PR</b> : null}</th><td>{r.sets}</td><td>{r.best}</td><td>{r.since}</td></tr>)}
          {rows.length > shown.length ? <tr><th scope="row"><span className="soft">and {rows.length - shown.length} more</span></th><td /><td /><td /></tr> : null}</tbody></table> : null}</>}</section>;
}

/** Click a day to see it. It goes back to today by itself after a few quiet minutes, or at midnight. */
function Agenda({ calendar, hide, now, today, onSetup }) {
  const [day, setDay] = useState(today); const [month, setMonth] = useState(today); const note = calendar.note; const span = calendarSpan(note, today); const isToday = day === today;
  const home = () => { setDay(today); setMonth(today); }; useEffect(home, [today]);
  useEffect(() => { if (isToday && month.slice(0, 7) === today.slice(0, 7)) return undefined; let t; const wait = () => { clearTimeout(t); t = setTimeout(home, 4 * 60000); }; wait(); window.addEventListener('pointermove', wait); return () => { clearTimeout(t); window.removeEventListener('pointermove', wait); }; }, [day, month, today]);
  const busy = useMemo(() => new Set(monthGrid(month).filter((k) => k && k !== today && dayItems(note, k).length)), [note, month, today]);
  const list = dayItems(note, day); const over = (e) => !!e.end && e.end <= now.getTime(); const next = isToday && list.every(over) ? nextEvent(plainEvents(note), today) : null;
  const name = (e) => (!hide ? e.title : e.due ? 'Task' : 'Busy'); const label = (e) => (e.due ? 'Task' : e.from ? 'All day' : e.start < keyToDate(day).setHours(0, 0, 0, 0) ? 'Earlier' : time(e.start));
  const long = (k) => keyToDate(k).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }); const edge = (n) => { const k = shiftMonth(month, n); return Math.abs((keyToDate(k) - keyToDate(shiftMonth(today, 0))) / 86400000) > 400; };
  const known = day >= span.from && day <= span.to; const other = month.slice(0, 4) !== today.slice(0, 4);
  return <section className="card glass agenda" aria-labelledby="h-month">
    <div className="agenda__nav"><h2 id="h-month" aria-live="polite">{keyToDate(month).toLocaleDateString('en-US', { month: 'long', ...(other ? { month: 'short', year: 'numeric' } : {}) })}</h2>{isToday && month.slice(0, 7) === today.slice(0, 7) ? null : <button className="agenda__home" onClick={home}>Today</button>}
      <button aria-label="Previous month" disabled={edge(-1)} onClick={() => setMonth(shiftMonth(month, -1))}><Arrow /></button><button aria-label="Next month" disabled={edge(1)} onClick={() => setMonth(shiftMonth(month, 1))}><Arrow right /></button></div>
    <div className="month">{['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((x, i) => <span key={i} className="month__d" aria-hidden="true">{x}</span>)}
      {monthGrid(month).map((k, i) => (k ? <button key={k} aria-label={`${long(k)}${busy.has(k) ? ', something planned' : ''}`} aria-current={k === today ? 'date' : undefined} aria-pressed={k === day} className={k < today ? 'soft' : ''} onClick={() => setDay(k)}>{Number(k.slice(8))}{busy.has(k) ? <i /> : null}</button> : <span key={i} />))}</div>
    <h3 id="h-day" className="agenda__top">{isToday ? 'Today' : keyToDate(day).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}</h3>
    <div className="agenda__list" tabIndex={0} role="group" aria-labelledby="h-day">
      {list.length ? <ul className="events">{list.map((e, i) => <li key={i} className={isToday && over(e) ? 'is-over' : ''}><small>{label(e)}</small><span title={hide ? undefined : e.title}>{name(e)}</span></li>)}</ul> : null}
      {!calendar.on ? <button className="quiet" onClick={onSetup}>Connect Google Calendar</button> : !note ? <p className="none">Waiting for your calendar</p>
        : list.length ? null : isToday ? <p>Nothing in your calendar today</p> : known ? <p className="none">Nothing planned</p> : span.full ? <p className="none">Too far away to show</p> : <><p className="none">Not loaded. Your calendar script sends only two weeks.</p><button className="quiet" onClick={onSetup}>Update the script</button></>}
      {next ? <button className="agenda__next" onClick={() => { setDay(next.day); setMonth(next.day); }}>Next: {keyToDate(next.day).toLocaleDateString('en-CA', { weekday: 'long' })}, {name(next)}</button> : null}</div></section>;
}
const Arrow = ({ right }) => <svg viewBox="0 0 20 20" aria-hidden="true"><path d={right ? 'm8 5 5 5-5 5' : 'm12 5-5 5 5 5'} /></svg>;

/** Your own list. Ticking crosses a task out and brings up its garbage can; only that deletes it. */
function Tasks({ tasks, hide }) {
  const [text, setText] = useState(''); const list = taskList(tasks.list); const done = list.filter((t) => t.done).length; const name = (t) => (hide ? 'Task' : t.title);
  const add = (e) => { e.preventDefault(); if (!text.trim()) return; tasks.add(text); setText(''); };
  return <section className="card glass todo" aria-labelledby="h-tasks"><div className="card__top"><h2 id="h-tasks">Tasks</h2>{list.length ? <small>{done} of {list.length} done</small> : null}</div>
    <form onSubmit={add}><input aria-label="Add a task" placeholder="Add a task" maxLength={140} value={text} onChange={(e) => setText(e.target.value)} /><button aria-label="Add"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 4v12M4 10h12" /></svg></button></form>
    <div className="todo__list" tabIndex={0} role="group" aria-labelledby="h-tasks">{list.length ? <ul className="tasks">{list.map((t) => <li key={t.id} className={t.done ? 'is-done' : ''}><label><input type="checkbox" checked={t.done} onChange={() => tasks.tick(t)} /><span>{name(t)}</span></label>
      {t.done ? <button aria-label={`Delete ${name(t)}`} title="Delete for good" onClick={() => tasks.remove(t.id)}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3.500 5.500h13M8 5.500V3.500h4v2M5 5.500l.8 11h8.400l.8-11M8.300 8.500v5M11.700 8.500v5" /></svg></button> : null}</li>)}</ul> : <p className="none">Nothing on your list</p>}</div></section>;
}

/** Buttons fade away when the mouse has been still for a few seconds, along with the pointer in full screen. */
function Tools({ onSettings }) {
  const [full, setFull] = useState(false); const [awake, setAwake] = useState(true); const t = useRef(0);
  useEffect(() => {
    const stir = () => { setAwake(true); clearTimeout(t.current); t.current = setTimeout(() => setAwake(false), 3500); }; stir(); const f = () => setFull(!!document.fullscreenElement);
    ['pointermove', 'keydown'].forEach((e) => window.addEventListener(e, stir)); document.addEventListener('fullscreenchange', f);
    return () => { clearTimeout(t.current); ['pointermove', 'keydown'].forEach((e) => window.removeEventListener(e, stir)); document.removeEventListener('fullscreenchange', f); };
  }, []);
  useEffect(() => { document.documentElement.classList.toggle('is-still', full && !awake); }, [full, awake]);
  const flip = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});
  return <div className={`tools ${awake ? '' : 'is-away'}`}>{document.fullscreenEnabled ? <button onClick={flip}>{full ? 'Leave full screen' : 'Full screen'}</button> : null}<button onClick={onSettings}>Settings</button></div>;
}

const Tick = () => <svg className="tick" viewBox="0 0 26 26" aria-hidden="true"><circle cx="13" cy="13" r="11" /><path d="m8 13.500 3.500 3.500 6.500-7.500" /></svg>;
const CLOUD = 'M14 30a8 8 0 0 1 .6-16A11 11 0 0 1 35.500 16.500 7 7 0 0 1 35 30Z';
const SKIES = {
  sun: <><circle cx="24" cy="24" r="8" /><path d="M24 7v4M24 37v4M7 24h4M37 24h4M12 12l3 3M33 33l3 3M12 36l3-3M33 15l3-3" /></>, moon: <path d="M34 29A13 13 0 1 1 20 12a11 11 0 0 0 14 17Z" />,
  part: <><path d="M31 11a7 7 0 0 1 9 9M34 5v2M44 14h-2M41 7l-2 2" /><g transform="translate(-2 6)"><path d={CLOUD} /></g></>, cloud: <g transform="translate(0 4)"><path d={CLOUD} /></g>,
  fog: <><path d={CLOUD} /><path d="M12 36h24M16 42h16" /></>, rain: <><path d={CLOUD} /><path d="M17 35l-2 5M25 35l-2 5M33 35l-2 5" /></>, snow: <><path d={CLOUD} /><path className="dots" d="M16 37v.1M24 36v.1M32 37v.1M20 42v.1M28 42v.1" /></>, storm: <><path d={CLOUD} /><path d="M25 33l-4 6h6l-4 6" /></>,
};
const Sky = ({ name }) => <svg className="sky" viewBox="0 0 48 48" aria-hidden="true">{SKIES[name] || SKIES.cloud}</svg>;
