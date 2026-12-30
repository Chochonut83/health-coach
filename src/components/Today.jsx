import { useId, useState } from 'react';
import { Field, Icon, Notice, Num, Sheet, useApp } from './ui.jsx';
import Portion from './Portion.jsx';
import { addDays, dayKey, dayTotals, describeAmount, nutrientSources, itemNutrients, keyToDate, overLimits, sum, weighInDue, weeklyChange } from '../lib/calc.js';
import { GROUPS, NUTRIENTS, VISIBLE_KEYS, fmt } from '../lib/nutrients.js';
import { MEALS, afternoonCheck, factsFor, mealForHour, suppDue } from '../lib/coach.js';
import { newId } from '../lib/store.js';
import { hm, phoneDay } from '../lib/samsung.js';
import { describeMoves, clock } from './Samsung.jsx';

const R = 92; const C = 2 * Math.PI * R;
export function Dial({ eaten, target }) {
  const pct = target ? eaten / target : 0; const left = Math.round(target - eaten); const over = left < 0;
  return (
    <div className="dial" role="img" aria-label={over ? `${-left} calories over your target of ${target}` : `${left} calories left of ${target}`}>
      <svg viewBox="0 0 240 240">
        <defs><linearGradient id="g" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stopColor="#35b9d0" /><stop offset=".45" stopColor="#3ecf92" /><stop offset="1" stopColor="#ffb443" /></linearGradient></defs>
        <circle cx="120" cy="120" r={R} className="dial__track" />
        <circle cx="120" cy="120" r={R} className="dial__arc" stroke="url(#g)" strokeDasharray={`${Math.min(pct, 1) * C} ${C}`} style={{ opacity: pct > 0.004 ? 1 : 0 }} transform="rotate(-90 120 120)" />
        {over ? <circle cx="120" cy="120" r={R - 16} className="dial__over" strokeDasharray={`${Math.min(pct - 1, 1) * 2 * Math.PI * (R - 16)} 999`} transform="rotate(-90 120 120)" /> : null}
        <circle cx="120" cy="120" r="72" className="dial__inner" />
        {[0, 90, 180, 270].map((a) => <line key={a} x1="120" y1="13" x2="120" y2="43" className="dial__tick" transform={`rotate(${a} 120 120)`} />)}
      </svg>
      <div className="dial__text"><strong>{Math.abs(left).toLocaleString('en-CA')}</strong><span>{over ? 'calories over' : 'calories left'}</span></div>
    </div>
  );
}
function Macros({ total, targets }) {
  return <div className="macros">{['p', 'c', 'f'].map((k) => { const v = Math.round(total[k] || 0); return <div key={k}><div className="macros__l"><span>{NUTRIENTS[k].label}</span><b>{v}<small> / {targets[k]} g</small></b></div><div className="bar"><i className={k} style={{ width: `${Math.min(100, (v / targets[k]) * 100)}%` }} /></div></div>; })}</div>;
}
/** How many of the tracked vitamins and minerals have reached their daily target. */
export function microCount(total, targets) { const keys = VISIBLE_KEYS.filter((k) => ['vitamin', 'mineral'].includes(NUTRIENTS[k].group) && targets[k]); return { met: keys.filter((k) => (total[k] || 0) >= targets[k]).length, of: keys.length }; }
export function dateLabel(k) { const t = dayKey(); if (k === t) return 'Today'; if (k === addDays(t, -1)) return 'Yesterday'; return keyToDate(k).toLocaleDateString('en-CA', { weekday: 'short', month: 'short', day: 'numeric' }); }

export default function Today() {
  const { st, store, date, setDate, targets, open, takeSupp, toast, openCoach } = useApp();
  const [edit, setEdit] = useState(null); const [menu, setMenu] = useState(null);
  const today = dayKey(); const isToday = date === today; const day = st.days[date]; const t = dayTotals(day); const hour = new Date().getHours();
  const byMeal = Object.fromEntries(MEALS.map(([m]) => [m, Object.entries(day?.entries || {}).filter(([, e]) => e.meal === m).sort((a, b) => a[1].at - b[1].at)]));
  const due = isToday && weighInDue(st.weights, today, st.profile.weighDays);
  const facts = () => factsFor(st, date, targets);
  const over = overLimits(t, targets.meta.limits);
  const lifts = st.workouts.filter((w) => w.date === date);
  const ph = phoneDay(st.phone.find((r) => r.date === date), st.workouts); const steps = ph?.steps ?? day?.activity?.steps;
  const moved = [steps && `${steps.toLocaleString('en-CA')} steps`, ...(ph ? describeMoves(ph.moves) : []), day?.activity?.minutes && `${day.activity.minutes} min cardio`, ph?.sleep && `${hm(ph.sleep.min)} sleep`].filter(Boolean);
  const daily = st.supps.filter((s) => suppDue(s, st.days, date) || day?.supps?.[s.id]); const resting = st.supps.filter((s) => s.daily && !daily.includes(s));
  const copyFrom = (m) => { const y = Object.values(st.days[addDays(date, -1)]?.entries || {}).filter((e) => e.meal === m); return y.length ? y : null; };
  const micro = VISIBLE_KEYS.filter((k) => ['vitamin', 'mineral'].includes(NUTRIENTS[k].group) && targets[k]);
  const met = micro.filter((k) => (t.total[k] || 0) >= targets[k]).length;

  return (
    <>
      <header className="hero">
        <div className="hero__bar">
          <div className="datenav"><button className="iconbtn" aria-label="Previous day" onClick={() => setDate(addDays(date, -1))}><Icon name="left" /></button><h1>{dateLabel(date)}</h1><button className="iconbtn" aria-label="Next day" disabled={isToday} onClick={() => setDate(addDays(date, 1))}><Icon name="right" /></button></div>
          <button className="iconbtn" aria-label="Profile and settings" onClick={() => open('profile')}><Icon name="user" /></button>
        </div>
        <Dial eaten={t.total.kcal || 0} target={targets.kcal} />
        <p className="hero__sub">{Math.round(t.total.kcal || 0).toLocaleString('en-CA')} eaten of {targets.kcal.toLocaleString('en-CA')}</p>
        <Macros total={t.total} targets={targets} />
      </header>
      <div className="page page--lift">
        {due ? <button className="prompt" onClick={() => open('weigh')}><Icon name="scale" size={26} /><span><b>Time to weigh in</b><small>Two or three times a week keeps your targets accurate.</small></span><Icon name="right" size={20} /></button> : null}
        {isToday && hour >= 14 && hour < 18 && !day?.closedAt ? <Notice icon="coach"><b>Afternoon check-in.</b> {afternoonCheck(facts())}</Notice> : null}
        {over.map((o) => <Notice key={o.key} tone="warn" icon="warn"><b>{NUTRIENTS[o.key].label} is over the safe daily limit:</b> {fmt(o.key, o.value)}, limit {fmt(o.key, o.max)}. {o.key === 'caf' ? 'Skip caffeine for the rest of today.' : 'Hold off on any more supplements with it today, and ask a pharmacist if this happens often.'}</Notice>)}

        {MEALS.map(([m, label]) => { const list = byMeal[m]; const n = sum(list.map(([, e]) => itemNutrients(e))); const y = !list.length && copyFrom(m); return (
          <section className="meal" key={m}>
            <div className="meal__head"><h2>{label}</h2>{list.length ? <button className="meal__sum" onClick={() => setMenu({ m, label, list })} aria-label={`${label} options`}><b>{fmt('kcal', n.kcal ?? 0, false)}</b> cal, {fmt('p', n.p ?? 0)} protein <Icon name="more" size={18} /></button> : null}<button className="addbtn" aria-label={`Add to ${label.toLowerCase()}`} onClick={() => open('log', { meal: m })}><Icon name="plus" size={20} /></button></div>
            {list.map(([id, e]) => <button key={id} className="row" onClick={() => setEdit({ id, e })}><span className="row__main"><b>{e.food.name}</b><small>{describeAmount(e)}{e.food.src === 'ai' ? ', estimate' : ''}</small></span><span className="row__end">{fmt('kcal', itemNutrients(e).kcal ?? 0, false)}<small> cal</small></span></button>)}
            {y ? <button className="linkbtn" onClick={() => { store.setDay(date, { entries: Object.fromEntries(y.map((e) => [newId(), { ...e, at: Date.now() }])) }); toast(`${label} copied`); }}>Same as the day before ({y.map((e) => e.food.name.split(',')[0]).slice(0, 2).join(', ')}{y.length > 2 ? ' and more' : ''})</button> : null}
          </section>); })}

        <section className="meal">
          <div className="meal__head"><h2>Supplements</h2><button className="addbtn" aria-label="Add a supplement" onClick={() => open('supp')}><Icon name="plus" size={20} /></button></div>
          {daily.length ? <div className="ticks">{daily.map((s) => { const on = !!day?.supps?.[s.id]; return <button key={s.id} role="checkbox" aria-checked={on} className={on ? 'tick on' : 'tick'} onClick={() => (on ? store.removeFromDay(date, 'supps', s.id) : takeSupp(s))}><i><Icon name="check" size={16} /></i><span><b>{s.name}</b><small>{[s.dose, s.when].filter(Boolean).join(', ')}</small></span></button>; })}</div> : resting.length ? null : <p className="muted small">Add what you take and tick it off each day. It counts toward your vitamins.</p>}
          {resting.length ? <p className="muted small">Day off, taken the day before: {resting.map((s) => s.name).join(', ')}</p> : null}
        </section>

        <button className="linkrow" onClick={() => open('nutrients')}><span><b>Vitamins and minerals</b><small>{t.count || t.suppCount ? `${met} of ${micro.length} targets reached so far` : 'See where today’s food gets you'}</small></span><Icon name="right" size={20} /></button>
        <button className="linkrow" onClick={() => open('hevy')}><span><b>Workouts</b><small>{lifts.length ? lifts.map((w) => `${w.title}${w.minutes ? `, ${w.minutes} min` : ''}, ${w.sets} ${w.sets === 1 ? 'set' : 'sets'}`).join('. ') : st.profile.hevy?.on ? 'Nothing from Hevy for this day' : 'Connect Hevy or upload a workout'}</small></span><Icon name="right" size={20} /></button>
        <button className="linkrow" onClick={() => open('activity')}><span><b>Steps, cardio and sleep</b><small>{moved.length ? moved.join(', ') : st.profile.samsung?.on ? 'Nothing from your phone for this day yet' : 'Connect Samsung Health, or add them yourself'}</small></span><Icon name="right" size={20} /></button>

        <button className="finish" onClick={() => openCoach(date)}><Icon name="moon" size={24} /><span><b>{day?.coach ? 'See your evening advice' : 'That was my last meal'}</b><small>{day?.coach ? 'Update it if you ate something since' : 'Get tonight’s advice and a plan for tomorrow'}</small></span></button>
      </div>
      {edit ? <Portion start={edit.e} meal={edit.e.meal} saveLabel="Save" onClose={() => setEdit(null)} onSave={(x) => { store.setDay(date, { entries: { [edit.id]: { qty: x.qty, unit: x.unit, meal: x.meal } } }); setEdit(null); }} onDelete={() => { store.removeFromDay(date, 'entries', edit.id); setEdit(null); toast('Removed'); }} /> : null}
      {menu ? <SaveMeal {...menu} onClose={() => setMenu(null)} /> : null}
    </>
  );
}
function SaveMeal({ label, list, onClose }) {
  const { store, toast } = useApp(); const [name, setName] = useState('');
  return <Sheet title={`Save this ${label === 'Snacks' ? 'snack' : label.toLowerCase()} as a meal`} onClose={onClose} footer={<button className="btn btn--primary grow" disabled={!name.trim()} onClick={() => { store.put('meals', newId(), { name: name.trim(), items: list.map(([, { food, qty, unit }]) => ({ food, qty, unit: unit || 's' })) }); toast('Meal saved'); onClose(); }}>Save meal</button>}>
    <p className="muted">{list.map(([, e]) => e.food.name.split(',')[0]).join(', ')}. Next time, add it all with one tap.</p>
    <Field label="Meal name"><input value={name} onChange={(e) => setName(e.target.value)} placeholder="Workday breakfast" /></Field></Sheet>;
}

const MEAL_LABEL = Object.fromEntries(MEALS);
const pctText = (x) => (x >= 0.995 ? 'all' : x < 0.01 ? 'under 1%' : `${Math.round(x * 100)}%`);
/** The list under a nutrient once it's tapped: what gave it, largest first, and what doesn't list it. */
function Sources({ day, k, id }) {
  const s = nutrientSources(day, k); const d = NUTRIENTS[k]; const none = !s.rows.length;
  return <div className="src" id={id}>
    {none ? <p className="muted small">{s.missing.length ? `None of today’s foods list ${d.label.toLowerCase()}.` : `Nothing logged has any ${d.label.toLowerCase()}.`}</p>
      : <ul>{s.rows.map((r) => <li key={`${r.kind}${r.id}`}><span className="src__main"><b>{r.name}</b><small>{[r.kind === 'supp' ? 'Supplement' : MEAL_LABEL[r.meal], r.amount].filter(Boolean).join(', ')}</small></span><span className="src__end">{fmt(k, r.value)}<small>{pctText(r.share)}</small></span></li>)}</ul>}
    {s.missing.length && !d.supp ? <p className="muted small">No figure on the label for: {s.missing.map((m) => m.name.split(',')[0]).join(', ')}</p> : null}
  </div>;
}

export function NutrientsSheet({ onClose }) {
  const { st, date, targets } = useApp(); const day = st.days[date]; const t = dayTotals(day); const overKeys = new Set(overLimits(t, targets.meta.limits).map((o) => o.key));
  const [shown, setShown] = useState(null); const uid = useId();
  const sections = [['macro', 'Calories and macros', ['kcal', 'p', 'c', 'f']], ...GROUPS.map(([g, title]) => [g, title, VISIBLE_KEYS.filter((k) => NUTRIENTS[k].group === g && (targets[k] || t.total[k] != null))])];
  return (
    <Sheet full title={`Nutrients, ${dateLabel(date).toLowerCase()}`} onClose={onClose}>
      <p className="muted small">Tap any nutrient to see which foods and supplements it came from. Labels leave out most vitamins, so a low bar may mean missing data and not a shortfall.</p>
      {sections.map(([g, title, keys]) => { if (!keys.length) return null; return <section key={g} className="nut"><h3>{title}</h3>{keys.map((k) => {
        const v = t.total[k]; const tg = targets[k]; const d = NUTRIENTS[k]; const miss = t.unknown[k]; const pct = tg ? Math.min(100, ((v || 0) / tg) * 100) : 0; const high = overKeys.has(k) || (d.limit && tg && v > tg); const on = shown === k; const sid = `${uid}${k}`;
        return <div className={on ? 'nut__row on' : 'nut__row'} key={k}><button className="nut__tap" aria-expanded={on} aria-controls={on ? sid : undefined} onClick={() => setShown(on ? null : k)}><span className="nut__l"><span>{d.label}<Icon name="down" size={16} className="nut__chev" /></span><b>{v == null ? 'Unknown' : fmt(k, v)}{tg ? <small> {d.limit ? 'limit' : 'of'} {fmt(k, tg)}</small> : null}</b></span>
          {tg ? <span className="bar"><i className={high ? 'hi' : d.limit ? 'lim' : 'ok'} style={{ width: `${pct}%` }} /></span> : null}
          {high || (miss && !d.supp && g !== 'macro') ? <small className="muted">{[high && 'Over the limit', miss && !d.supp && g !== 'macro' && `Not listed on ${miss} of ${t.count} foods`].filter(Boolean).join('. ')}</small> : null}</button>
          {on ? <Sources day={day} k={k} id={sid} /> : null}</div>; })}</section>; })}
      <p className="muted small">Targets are the Dietary Reference Intakes used by Health Canada for your age and sex.</p>
    </Sheet>
  );
}

export function WeighIn({ onClose }) {
  const { st, store, unit, toKg, fromKg, toast } = useApp(); const today = dayKey();
  const last = [...st.weights].sort((a, b) => (a.date < b.date ? 1 : -1))[0]; const [v, setV] = useState(null); const [d, setD] = useState(today);
  const kg = v ? toKg(v) : null; const bad = kg && (kg < 30 || kg > 320); const jump = kg && last && Math.abs(kg - last.kg) > 4 && !bad; const ch = weeklyChange(st.weights, today);
  return <Sheet title="Weigh in" onClose={onClose} footer={<><button className="btn" onClick={onClose}>Later</button><button className="btn btn--primary grow" disabled={!kg || bad} onClick={() => { store.put('weights', d, { date: d, kg: Number(kg.toFixed(2)), at: Date.now() }); toast('Weight saved'); onClose(); }}>Save weight</button></>}>
    <div className="bignum"><Num value={v} onChange={setV} placeholder={last ? fromKg(last.kg).toFixed(1) : '0'} aria-label={`Weight in ${unit}`} /><span>{unit}</span></div>
    {bad ? <Notice tone="warn">That doesn’t look right. Check the number and the unit.</Notice> : null}
    {jump ? <Notice tone="warn">That’s a change of {Math.abs(fromKg(kg) - fromKg(last.kg)).toFixed(1)} {unit} since {dateLabel(last.date).toLowerCase()}. Save it if it’s right.</Notice> : null}
    <p className="muted">{last ? `Last time: ${fromKg(last.kg).toFixed(1)} ${unit}, ${dateLabel(last.date).toLowerCase()}.` : 'Your first weigh-in sets your targets.'}{ch ? ` You’re averaging ${ch.perWeek > 0 ? '+' : '−'}${Math.abs(fromKg(ch.perWeek)).toFixed(1)} ${unit} a week.` : ''} Mornings before food or drink give the steadiest numbers.</p>
    <Field label="Date"><input type="date" value={d} max={today} onChange={(e) => e.target.value && setD(e.target.value)} /></Field></Sheet>;
}

/** Reads text copied from a phone shortcut, e.g. "steps 8123, weight 186.4 lb, workout 45". */
export function parseHealth(text) {
  const get = (re) => { const m = String(text).replace(/(\d),(?=\d{3})/g, '$1').match(re); return m ? Number(m[1]) : null; };
  const w = String(text).match(/weight\D{0,12}([\d.]+)\s*(kg|lbs?|pounds?)?/i);
  return { steps: get(/steps\D{0,12}([\d.]+)/i), minutes: get(/(?:workout|exercise|minutes)\D{0,12}([\d.]+)/i), weight: w ? Number(w[1]) : null, weightUnit: w?.[2] ? (/kg/i.test(w[2]) ? 'kg' : 'lb') : null };
}
export function Activity({ onClose }) {
  const { st, store, date, toast, unit, open } = useApp(); const a = st.days[date]?.activity || {}; const on = !!st.profile.samsung?.on; const ph = phoneDay(st.phone.find((r) => r.date === date), st.workouts); const [steps, setSteps] = useState(a.steps ?? null); const [minutes, setMin] = useState(a.minutes ?? null); const [note, setNote] = useState(a.note || ''); const [w, setW] = useState(null); const [msg, setMsg] = useState('');
  async function paste() {
    try { const r = parseHealth(await navigator.clipboard.readText()); if (r.steps == null && r.minutes == null && r.weight == null) { setMsg('Nothing readable was copied. It should look like: steps 8123, weight 186.4 lb, workout 45'); return; }
      if (r.steps != null) setSteps(Math.round(r.steps)); if (r.minutes != null) setMin(Math.round(r.minutes)); if (r.weight) setW({ v: r.weight, u: r.weightUnit || unit }); setMsg('Filled in. Check it, then save.'); } catch { setMsg('The phone blocked pasting. Type the numbers instead.'); }
  }
  return <Sheet title={`Steps, cardio and sleep, ${dateLabel(date).toLowerCase()}`} onClose={onClose} footer={<button className="btn btn--primary grow" onClick={() => { store.setDay(date, { activity: { steps: steps || 0, minutes: minutes || 0, note } }); if (w) { const kg = w.u === 'kg' ? w.v : w.v * 0.45359237; if (kg > 30 && kg < 320) store.put('weights', date, { date, kg: Number(kg.toFixed(2)), at: Date.now() }); } toast('Activity saved'); onClose(); }}>Save activity</button>}>
    {ph ? <div className="phone">{ph.steps != null ? <p><b>{ph.steps.toLocaleString('en-CA')}</b> steps</p> : null}{ph.moves.map((x) => <p key={x.start}><b>{x.name}</b>, {x.min} min{x.m ? `, ${(x.m / 1000).toFixed(1)} km` : ''} <small>at {clock(x.start)}</small></p>)}{ph.sleep ? <p><b>{hm(ph.sleep.min)}</b> sleep <small>{clock(ph.sleep.start)} to {clock(ph.sleep.end)}{ph.sleep.deep ? `, ${hm(ph.sleep.deep)} deep` : ''}{ph.sleep.rem ? `, ${hm(ph.sleep.rem)} REM` : ''}</small></p> : null}{ph.skipped.length ? <small>Not counted, because Hevy already has it: {ph.skipped.map((x) => `${x.name.toLowerCase()} at ${clock(x.start)}`).join(', ')}</small> : null}</div> : null}
    <button className="btn wide" onClick={() => open('samsung')}>{on ? 'Samsung Health connection' : 'Connect Samsung Health'}</button>
    {on ? <h3>Add something Samsung Health missed</h3> : <button className="btn wide" onClick={paste}>Paste from my phone’s health app</button>}{msg ? <p className="small" role="status">{msg}</p> : null}
    <div className="grid2">{on && ph?.steps != null ? null : <Field label="Steps"><Num value={steps} onChange={setSteps} /></Field>}<Field label="Cardio"><Num value={minutes} onChange={setMin} suffix="min" /></Field></div>
    {w ? <Notice>Weight {w.v} {w.u} will be saved too. <button className="linkbtn" onClick={() => setW(null)}>Leave it out</button></Notice> : null}
    <Field label="What did you do? (optional)"><input value={note} onChange={(e) => setNote(e.target.value)} placeholder="30 minute walk" /></Field>
    <p className="muted small">Your calorie target already includes your usual activity, so activity here doesn’t add extra calories.</p></Sheet>;
}
export { mealForHour };
