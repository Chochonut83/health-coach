import { useEffect, useRef, useState } from 'react';
import { Busy, Icon, Notice, Sheet, errorText, useApp } from './ui.jsx';
import { dateLabel } from './Today.jsx';
import { dayKey } from '../lib/calc.js';
import { NUTRIENTS } from '../lib/nutrients.js';
import { dayFacts, eveningAdvice, patterns } from '../lib/coach.js';
import { aiAvailable, askCoach, polishEvening } from '../lib/ai.js';

export function Advice({ a }) {
  return <div className={`advice advice--${a.mood}`}><h2>{a.headline}</h2>{a.tonight?.length ? <><h3>Tonight</h3><ul>{a.tonight.map((x) => <li key={x}>{x}</li>)}</ul></> : null}{a.tomorrow?.length ? <><h3>Tomorrow</h3><ul>{a.tomorrow.map((x) => <li key={x}>{x}</li>)}</ul></> : null}</div>;
}

export function Evening({ date, onClose }) {
  const { st, store, targets, open } = useApp(); const day = st.days[date]; const [advice, setAdvice] = useState(null); const [busy, setBusy] = useState(false); const ran = useRef(false);
  useEffect(() => {
    if (ran.current) return; ran.current = true;
    const sig = JSON.stringify([Object.entries(day?.entries || {}).map(([k, e]) => [k, e.qty, e.unit, e.meal]).sort(), Object.keys(day?.supps || {}).sort(), targets.kcal, targets.p]);
    if (day?.coach?.sig === sig) { setAdvice(day.coach); return; }
    const facts = dayFacts({ day, days: st.days, today: date, targets, profile: st.profile, foods: st.foods, supps: st.supps, weights: st.weights, workouts: st.workouts, phone: st.phone });
    const draft = eveningAdvice(facts); setAdvice(draft);
    const save = (a) => { if (facts.count) store.setDay(date, { coach: { ...a, sig }, closedAt: Date.now() }); };
    if (!aiAvailable || !facts.count || st.profile.aiCoach === false || !navigator.onLine) { save(draft); return; }
    setBusy(true);
    polishEvening(facts, draft).then((a) => { setAdvice(a); save(a); }).catch(() => save(draft)).finally(() => setBusy(false));
  }, []);
  return <Sheet title={date === dayKey() ? 'Your evening' : dateLabel(date)} onClose={onClose} footer={<><button className="btn" onClick={() => { onClose(); open('log', { meal: 'snack' }); }}>Add something</button><button className="btn btn--primary grow" onClick={onClose}>Done</button></>}>
    {advice ? <Advice a={advice} /> : null}{busy ? <Busy>Adding the personal touches</Busy> : null}</Sheet>;
}

export default function Coach() {
  const { st, targets, openCoach } = useApp(); const today = dayKey(); const [q, setQ] = useState(''); const [chat, setChat] = useState([]); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const day = st.days[today]; const past = Object.keys(st.days).filter((k) => k < today && st.days[k].coach).sort().reverse().slice(0, 14); const pat = patterns(st.days, today, targets); const [openDay, setOpenDay] = useState(null);
  async function ask(text) {
    setErr(''); setBusy(true); setQ('');
    try { const a = await askCoach(text, dayFacts({ day, days: st.days, today, targets, profile: st.profile, foods: st.foods, supps: st.supps, weights: st.weights, workouts: st.workouts, phone: st.phone }), chat.slice(-4)); setChat((c) => [...c, { q: text, a }]); } catch (e) { setErr(errorText(e)); setQ(text); } finally { setBusy(false); }
  }
  return <div className="page">
    <header className="pagehead"><h1>Coach</h1></header>
    {day?.coach ? <section className="block"><Advice a={day.coach} /><button className="linkbtn" onClick={() => openCoach(today)}>Update if you’ve eaten since</button></section>
      : <button className="finish" onClick={() => openCoach(today)}><Icon name="moon" size={24} /><span><b>That was my last meal</b><small>Get tonight’s advice and a plan for tomorrow</small></span></button>}
    {aiAvailable ? <section className="block"><h2>Ask a question</h2>
      {chat.map((c, i) => <div key={i} className="qa"><p className="qa__q">{c.q}</p><p className="qa__a">{c.a}</p></div>)}{busy ? <Busy>Thinking</Busy> : null}{err ? <Notice tone="error">{err}</Notice> : null}
      {!chat.length && !busy ? <div className="chips">{['What should I have for dinner?', 'Easy high-protein breakfasts', 'What am I low on this week?'].map((x) => <button key={x} className="chip" onClick={() => ask(x)}>{x}</button>)}</div> : null}
      <form className="inline" onSubmit={(e) => { e.preventDefault(); if (q.trim() && !busy) ask(q.trim()); }}><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ask about your food or targets" aria-label="Your question" maxLength={400} /><button className="btn btn--primary" disabled={!q.trim() || busy}>Ask</button></form>
      <p className="muted small">General guidance, not medical advice. AI can be wrong.</p></section> : null}
    <section className="block"><h2>This past week</h2>{pat.loggedDays >= 3 ? <ul className="plain">
      <li><b>{pat.avgKcal.toLocaleString('en-CA')}</b> calories a day on average, target {targets.kcal.toLocaleString('en-CA')}</li>
      <li><b>{pat.avgProtein} g</b> protein a day, under target on {pat.proteinShortDays} of {pat.loggedDays} days</li>
      {pat.lowProteinMeal ? <li>{pat.lowProteinMeal.meal[0].toUpperCase() + pat.lowProteinMeal.meal.slice(1)} is your lightest meal for protein, at <b>{pat.lowProteinMeal.avg} g</b></li> : null}
      {pat.sodiumHighDays ? <li>Sodium was over the limit on <b>{pat.sodiumHighDays}</b> {pat.sodiumHighDays === 1 ? 'day' : 'days'}</li> : null}
      {pat.lowMicros?.map((m) => <li key={m.key}>{NUTRIENTS[m.key].label} is averaging <b>{m.pct}%</b> of target</li>)}</ul> : <p className="muted">Log at least three days and patterns show up here, like which meal runs short on protein.</p>}</section>
    {past.length ? <section className="block"><h2>Earlier advice</h2>{past.map((k) => <button key={k} className="row" onClick={() => setOpenDay(k)}><span className="row__main"><b>{st.days[k].coach.headline}</b><small>{dateLabel(k)}</small></span><Icon name="right" size={18} /></button>)}</section> : null}
    {openDay ? <Sheet title={dateLabel(openDay)} onClose={() => setOpenDay(null)}><Advice a={st.days[openDay].coach} /></Sheet> : null}
  </div>;
}
