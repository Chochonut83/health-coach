// The first screen: the whole day in one view, over the same mountain as the desktop dashboard. It only shows things.
// Each panel opens the part of the app where that number comes from.
import '@fontsource-variable/sofia-sans-extra-condensed';
import './home.css';
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon, Sheet, useApp } from './ui.jsx';
import { Sky } from './Sky.jsx';
import { microCount } from './Today.jsx';
import Falling from '../desktop/Falling.jsx';
import { readMotion } from '../desktop/fit.js';
import { useCalendar, useNow, useRecords, useTasks, useWeather } from '../desktop/sync.js';
import { dayKey, dayTotals, keyToDate } from '../lib/calc.js';
import { suppDue } from '../lib/coach.js';
import { dayItems, deskDay, weightText, nextEvent, plainEvents, short, taskList, trainingDay } from '../lib/desk.js';
import { hm } from '../lib/samsung.js';

const pic = (f) => `${import.meta.env.BASE_URL}home/${f}`;
const time = (t) => new Date(t).toLocaleTimeString('en-CA', { hour: 'numeric', minute: '2-digit', hour12: true }).replace(/\./g, '');
const n0 = (n) => n.toLocaleString('en-CA');
/** The colour of the top of each picture, for the strip behind the phone's own clock. */
const TOPS = { sunny: '#466ca4', cloudy: '#576981', rain: '#526270', snow: '#717e8b', night: '#131d36' };

export default function Home({ go }) {
  const { st, store, targets, open, unit } = useApp(); const now = useNow(); const today = dayKey(now); const desk = st.profile.desk || {};
  const sky = useWeather(desk.place); const calendar = useCalendar({ ready: true, st, store }); const tasks = useTasks({ store, note: calendar.note, today }); const records = useRecords({ ready: true, st, store }); const [plan, setPlan] = useState(false);
  const d = useMemo(() => deskDay({ st, today, targets }), [st, today, targets]); const lift = useMemo(() => trainingDay(st.workouts, today, unit, records.best), [st.workouts, today, unit, records.best]);
  const day = st.days[today]; const daily = st.supps.filter((s) => suppDue(s, st.days, today) || day?.supps?.[s.id]); const taken = daily.filter((s) => day?.supps?.[s.id]).length; const micro = microCount(dayTotals(day).total, targets);
  const weight = st.weights.reduce((a, w) => (!a || w.date > a.date ? w : a), null); const over = d.food.left < 0; const prs = lift?.isToday ? lift.rows.filter((r) => r.pr) : [];
  const list = taskList(tasks.list); const left = list.filter((t) => !t.done); const items = dayItems(calendar.note, today); const coming = items.filter((e) => !e.end || e.end > now.getTime()); const later = coming.length ? null : nextEvent(plainEvents(calendar.note), today);
  const name = (e) => (e.from || e.due ? e.title : `${time(e.start)} ${e.title}`); const ago = lift ? Math.round((keyToDate(today) - keyToDate(lift.date)) / 86400000) : 0;
  const planned = calendar.on || list.length > 0;
  return <div className="home">
    <Scene now={now} sky={sky} />{sky?.fall && readMotion() ? <Falling kind={sky.fall} amount={sky.amount} /> : null}
    <header className="home__top"><h1>{now.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}</h1>
      {sky ? <p className="home__sky" aria-label={`${sky.temp}, ${sky.text}`}><Sky name={sky.icon} />{sky.temp}</p> : null}<button className="iconbtn" aria-label="Profile and settings" onClick={() => open('profile')}><Icon name="user" /></button></header>
    <div className="home__cards">
      <button className="glasscard hfood" onClick={() => go('today')} aria-label={`Food. ${n0(Math.abs(d.food.left))} calories ${over ? 'over' : 'left'}. Open today’s log`}>
        <div className="hfood__top"><img src={pic('bowl.webp')} alt="" /><p><strong>{n0(Math.abs(d.food.left))}</strong><span>{over ? 'calories over' : 'calories left'}</span><small>{n0(d.food.eaten)} of {n0(d.food.target)} eaten</small></p></div>
        <div className="hfood__m">{d.food.macros.map((m) => <div key={m.k}><span>{m.name}</span><b>{m.value}<small> / {m.target} g</small></b><i className="hbar"><i className={m.k} style={{ width: `${Math.min(100, (m.value / Math.max(1, m.target)) * 100)}%` }} /></i></div>)}</div></button>
      <button className="glasscard hhalf" onClick={() => go('trends')}><img className={d.sleep ? '' : 'is-dim'} src={pic('moon.webp')} alt="" /><p><span>Sleep</span>{d.sleep ? <><strong>{hm(d.sleep.min)}</strong><small>{d.sleep.stages ? <><em>Deep {short(d.sleep.stages[0][1])}</em> <em>REM {short(d.sleep.stages[1][1])}</em></> : `${time(d.sleep.start)} to ${time(d.sleep.end)}`}</small></> : <small>Nothing yet today</small>}</p></button>
      <button className="glasscard hhalf" onClick={() => go('trends')}><img src={pic('shoe.webp')} alt="" /><p><span>Steps</span>{d.steps.today != null ? <strong>{n0(d.steps.today)}</strong> : null}<small>{d.steps.average ? `${n0(d.steps.average)} average` : d.steps.today != null ? 'today' : 'Nothing yet today'}</small></p></button>
      <button className="glasscard hlift" onClick={() => go('trends')}><p><span>{lift?.isToday ? 'Workout done' : 'No workout yet today'}{lift?.isToday ? <Icon name="check" size={17} /> : null}</span>
        {lift ? <><strong>{lift.title}{lift.isToday ? null : <em> {ago === 1 ? 'yesterday' : `${ago} days ago`}</em>}</strong><small>{[lift.minutes && `${lift.minutes} min`, `${lift.sets} ${lift.sets === 1 ? 'set' : 'sets'}`, lift.volume].filter(Boolean).join(', ')}</small></> : <small>{st.profile.hevy?.on ? 'Your next Hevy workout shows here' : 'Connect Hevy in your profile'}</small>}
        {prs.length ? <small className="gold">{prs.length === 1 ? 'PR' : `${prs.length} PRs`}: {prs.map((r) => `${r.name.replace(/ \(.*\)$/, '')} ${r.best}`).join(', ')}</small> : null}</p><img src={pic('barbell.webp')} alt="" /></button>
      <div className="glasscard hrow"><button onClick={() => open('weigh')}><b>{weight ? weightText(weight.kg, unit) : 'Add'}</b><span>Weight</span></button><button onClick={() => go('today')}><b>{daily.length ? `${taken} of ${daily.length}` : 'None'}</b><span>Supplements</span></button><button onClick={() => open('nutrients')}><b>{micro.met} of {micro.of}</b><span>Vitamins met</span></button></div>
      {planned ? <button className="glasscard hplan" onClick={() => setPlan(true)}><p><span>Today</span><b>{coming.length ? name(coming[0]) : later ? `Next, ${keyToDate(later.day).toLocaleDateString('en-US', { weekday: 'short' })}: ${later.title}` : 'No more events'}</b>{coming.length > 1 ? <small>and {coming.length - 1} more</small> : null}</p>
        <p><span>Tasks</span><b>{left.length ? left[0].title : list.length ? 'All done' : 'Nothing on your list'}</b>{left.length > 1 ? <small>and {left.length - 1} more</small> : null}</p></button> : null}
    </div>
    {plan ? createPortal(<Plan onClose={() => setPlan(false)} items={items} on={calendar.on} tasks={tasks} list={list} />, document.body) : null}
  </div>;
}

/** The clock stands behind the peak, as on the desktop. A new sky loads before it replaces the old one. */
function Scene({ now, sky }) {
  const want = sky?.scene || 'cloudy'; const [name, setName] = useState(want); const dark = !!sky?.night && name !== 'night'; const t = now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(/\s?[AP]M/, '');
  useEffect(() => { if (want === name) return undefined; let live = true; const load = (f) => new Promise((ok, no) => { const i = new Image(); i.onload = ok; i.onerror = no; i.src = pic(f); }); Promise.all([load(`${want}.jpg`), load(`${want}-peak.webp`)]).then(() => live && setName(want)).catch(() => {}); return () => { live = false; }; }, [want, name]);
  useEffect(() => { const m = document.querySelector('meta[name=theme-color]'); const was = m?.content; m?.setAttribute('content', dark ? '#262f3b' : TOPS[name]); return () => m?.setAttribute('content', was); }, [name, dark]);
  return <div className={`home__scene ${dark ? 'is-dark' : ''}`} data-scene={name}><img src={pic(`${name}.jpg`)} alt="" /><time className={t.length > 4 ? 'is-long' : ''} dateTime={now.toISOString()} aria-label={time(now)}>{t}</time><img src={pic(`${name}-peak.webp`)} alt="" /></div>;
}

/** Today's calendar, and the same task list as on the desktop. */
function Plan({ onClose, items, on, tasks, list }) {
  const [text, setText] = useState(''); const add = (e) => { e.preventDefault(); if (!text.trim()) return; tasks.add(text); setText(''); };
  return <Sheet title="Today’s plan" onClose={onClose}>
    {on ? <><h3>Calendar</h3>{items.length ? items.map((e, i) => <div className="row" key={i}><span className="plan__t">{e.due ? 'Task' : e.from ? 'All day' : time(e.start)}</span><span className="row__main"><b>{e.title}</b></span></div>) : <p className="muted">Nothing in your calendar today.</p>}</> : null}
    <h3>Tasks</h3><form className="inline" onSubmit={add}><input aria-label="New task" placeholder="Add a task" maxLength={140} value={text} onChange={(e) => setText(e.target.value)} /><button className="btn">Add</button></form>
    {list.length ? <div className="ticks">{list.map((t) => <div key={t.id} className="plan__task"><button role="checkbox" aria-checked={t.done} className={t.done ? 'tick on' : 'tick'} onClick={() => tasks.tick(t)}><i><Icon name="check" size={16} /></i><span><b>{t.title}</b></span></button>{t.done ? <button className="iconbtn" aria-label={`Delete ${t.title}`} onClick={() => tasks.remove(t.id)}><Icon name="trash" /></button> : null}</div>)}</div> : <p className="muted">Nothing on your list.</p>}
  </Sheet>;
}
