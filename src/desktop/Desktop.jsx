import { useEffect, useMemo, useRef, useState } from 'react';
import { AUTH_MSG } from '../lib/authmsg.js';
import { computeTargets, dayKey, keyToDate, weightTrend } from '../lib/calc.js';
import { deskDay, eventsOn, monthGrid, nextEvent, short, tasksOn, trainingDay } from '../lib/desk.js';
import { hm } from '../lib/samsung.js';
import { isConfigured, storeReady } from '../lib/store.js';
import { useHevySync } from '../components/Hevy.jsx';
import { useSamsungSync } from '../components/Samsung.jsx';
import { useCalendar, useKeepSyncing, useNightlyRefresh, useNow, useRecords, useTasks, useWeather } from './sync.js';
import Settings from './Settings.jsx';

const pic = (f) => `${import.meta.env.BASE_URL}desktop/${f}`;
const time = (t) => new Date(t).toLocaleTimeString('en-CA', { hour: 'numeric', minute: '2-digit', hour12: true }).replace(/\./g, '');
const n0 = (n) => n.toLocaleString('en-CA');

// ---------------------------------------------------------------- sign-in and data
function useAccount() {
  const [store, setStore] = useState(null); const [user, setUser] = useState(undefined); const [gate, setGate] = useState(''); const [st, setSt] = useState(null); const [tries, setTries] = useState(0);
  useEffect(() => { let un; storeReady.then((s) => { setStore(s); s.onError((e) => console.error(e)); un = s.onAuth((u) => { setGate(''); setSt(null); setUser(u); }); }); return () => un?.(); }, []);
  // Asks for the data again each new day, so the 120 days it covers keep moving on a page that never closes.
  const now = useNow(); const day = dayKey(now);
  useEffect(() => {
    if (!store || !user) return undefined; let un; let dead = false;
    store.checkOwner(user).then((ok) => { if (dead) return; if (!ok) { setGate('denied'); return; } setGate('ok'); un = store.subscribe(user.uid, (s) => !dead && setSt(s)); }).catch(() => !dead && setGate('problem'));
    return () => { dead = true; un?.(); };
  }, [store, user, tries, day]);
  return { store, user, gate, st, now, day, retry: () => { setGate(''); setTries((n) => n + 1); } };
}

export default function Desktop() {
  const acct = useAccount(); const { store, user, gate, st, now, day } = acct;
  const targets = useMemo(() => {
    if (!st) return null; const w = weightTrend(st.weights).pop(); const a = [...st.assessments].filter((x) => x.bodyFat).sort((x, y) => (x.date < y.date ? 1 : -1))[0];
    return computeTargets(st.profile, { weightKg: w?.trend, bodyFat: a?.bodyFat ?? null });
  }, [st]);
  const ready = !!(st && targets && st.profile.setupAt);
  const waiting = !store || user === undefined || (user && !st && gate !== 'denied' && gate !== 'problem');
  return <div className="desk">
    <Scene now={now} />
    {waiting ? <p className="desk__wait" role="status">Opening Health Coach</p>
      : !ready ? <Door acct={acct} setup={!!(user && st)} />
        : <Board store={store} st={st} targets={targets} now={now} today={day} />}
  </div>;
}

/** The clock stands behind the peak: sky, then time, then the mountain cut out on top. */
function Scene({ now }) {
  const t = now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(/\s?[AP]M/, '');
  return <div className="scene"><img src={pic('mountain.jpg')} alt="" /><time className={`scene__clock ${t.length > 4 ? 'is-long' : ''}`} dateTime={now.toISOString()} aria-label={time(now)}>{t}</time><img src={pic('peak.webp')} alt="" /></div>;
}

function Door({ acct, setup }) {
  const { store, gate, retry } = acct; const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  async function go() { setErr(''); setBusy(true); try { await store.signInGoogle(); } catch (e) { setErr(AUTH_MSG[e.code] ?? 'Sign-in didn’t work. Try again.'); } finally { setBusy(false); } }
  return <main className="door glass"><h1>Health Coach</h1>
    {setup ? <><p>Finish setting up Health Coach first, then come back here.</p><a className="btn" href={import.meta.env.BASE_URL}>Open Health Coach</a></>
      : gate === 'denied' ? <><p>This app belongs to someone else, so this account can’t open it.</p><button className="btn" onClick={() => store.signOut()}>Use another account</button></>
        : gate === 'problem' ? <><p>Couldn’t reach your data. Check your connection and try again.</p><button className="btn" onClick={retry}>Try again</button></>
          : <><p>Sign in with the same Google account you use on your phone.</p><button className="btn btn--main" disabled={busy} onClick={go}>{isConfigured ? 'Continue with Google' : 'Try it on this device'}</button></>}
    {err ? <p className="bad" role="alert">{err}</p> : null}</main>;
}

// ---------------------------------------------------------------- the board
function Board({ store, st, targets, now, today }) {
  const hevy = useHevySync({ ready: true, st, store }); const samsung = useSamsungSync({ ready: true, st, store }); useKeepSyncing({ hevy, samsung, st });
  const desk = st.profile.desk || {}; const weather = useWeather(desk.place); const calendar = useCalendar({ ready: true, st, store }); const records = useRecords({ ready: true, st, store });
  const tasks = useTasks({ store, today }); const [settings, setSettings] = useState(false); useNightlyRefresh(settings);
  const d = useMemo(() => deskDay({ st, today, targets }), [st, today, targets]);
  const lift = useMemo(() => trainingDay(st.workouts, today, st.profile.units || 'lb', records.best), [st.workouts, today, st.profile.units, records.best]);
  return <>
    <header className="today"><div><h1>{now.toLocaleDateString('en-CA', { weekday: 'long' })}</h1><p>{now.toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}</p></div>
      {weather ? <div className="today__sky"><Sky name={weather.icon} /><div><b>{weather.temp}</b><p>{weather.text}</p></div>{weather.range ? <span className="sr">{weather.range}</span> : null}</div>
        : !desk.place ? <button className="quiet" onClick={() => setSettings(true)}>Add your city for the weather</button> : null}</header>
    <main className="board">
      <Food food={d.food} /><Sleep sleep={d.sleep} linked={!!st.profile.samsung?.on} /><Steps steps={d.steps} linked={!!st.profile.samsung?.on} />
      <Workout lift={lift} today={today} linked={!!st.profile.hevy?.on} /><Agenda calendar={calendar} tasks={tasks} hide={!!desk.hideNames} now={now} today={today} onSetup={() => setSettings(true)} />
    </main>
    <Tools onSettings={() => setSettings(true)} />
    {settings ? <Settings store={store} st={st} calendar={calendar} hevy={hevy} samsung={samsung} records={records} onClose={() => setSettings(false)} /> : null}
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

function Agenda({ calendar, tasks, hide, now, today, onSetup }) {
  const events = calendar.note?.events || []; const list = eventsOn(events, today); const next = nextEvent(events, today); const name = (e) => (hide ? 'Busy' : e.title);
  const ended = (e) => !e.from && e.end <= now.getTime() && e.start < now.getTime(); const upcoming = list.filter((e) => !ended(e)); const max = 3; const todo = tasksOn(tasks.list, calendar.note?.tasks, today);
  const rows = todo.length ? upcoming.slice(0, max) : list.length <= max ? list : [...list.filter(ended).slice(-Math.max(0, max - upcoming.length)), ...upcoming].slice(0, max); const more = upcoming.filter((e) => !rows.includes(e)).length;
  return <section className="card glass agenda" aria-labelledby="h-month"><h2 id="h-month">{now.toLocaleDateString('en-CA', { month: 'long' })}</h2>
    <div className="month">{['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((x, i) => <span key={i} className="month__d" aria-hidden="true">{x}</span>)}
      {monthGrid(today).map((k, i) => (k ? <span key={k} aria-current={k === today ? 'date' : undefined} className={k < today ? 'soft' : ''}>{Number(k.slice(8))}{k > today && eventsOn(events, k).length ? <i title="Something planned" /> : null}</span> : <span key={i} />))}</div>
    <div className="agenda__list" tabIndex={0} role="group" aria-label="Today">{!calendar.on ? <button className="quiet" onClick={onSetup}>Connect Google Calendar</button>
      : !calendar.note ? <p className="none">Waiting for your calendar</p>
        : <>{rows.length ? <ul>{rows.map((e, i) => <li key={i} className={ended(e) ? 'is-past' : ''}><span>{e.from ? 'All day' : e.start < keyToDate(today).setHours(0, 0, 0, 0) ? 'Now' : time(e.start)}</span><span>{name(e)}</span></li>)}</ul> : <p className="soft">{list.length ? 'No more events today' : 'No events today'}</p>}
          {more ? <small>{more} more today</small> : !upcoming.length && next ? <small>Next: {keyToDate(next.day).toLocaleDateString('en-CA', { weekday: 'long' })}{next.from ? '' : ` ${time(next.start)}`}, {name(next)}</small> : null}</>}
      <Tasks tasks={tasks} todo={todo} hide={hide} /></div><AddTask onAdd={tasks.add} /></section>;
}

function Tasks({ tasks, todo, hide }) {
  if (!todo.length) return null; const name = (t) => (hide ? 'Task' : t.title);
  return <><h3>Tasks <small>{todo.filter((t) => t.done).length} of {todo.length} done</small></h3>
    <ul className="tasks">{todo.map((t, i) => <li key={t.id || `g${i}`} className={t.done ? 'is-done' : ''}>
      {t.google ? <><i className="tasks__g" aria-hidden="true" /><span>{name(t)}</span><small>Google</small></>
        : <><label><input type="checkbox" checked={t.done} onChange={() => tasks.tick(t)} /><span>{name(t)}</span></label>{t.daily ? <small>daily</small> : null}<button aria-label={`Remove ${name(t)}`} onClick={() => tasks.remove(t.id)}>×</button></>}</li>)}</ul></>;
}
function AddTask({ onAdd }) {
  const [text, setText] = useState(''); const [daily, setDaily] = useState(false);
  const add = (e) => { e.preventDefault(); if (!text.trim()) return; onAdd(text, daily); setText(''); setDaily(false); };
  return <form className="addtask" onSubmit={add}><input aria-label="Add a task" placeholder="Add a task" maxLength={140} value={text} onChange={(e) => setText(e.target.value)} />
    {text.trim() ? <><label><input type="checkbox" checked={daily} onChange={(e) => setDaily(e.target.checked)} />Every day</label><button>Add</button></> : null}</form>;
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
