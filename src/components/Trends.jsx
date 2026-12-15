import { useState } from 'react';
import { ConfirmButton, Icon, Notice, Segmented, Sheet, useApp } from './ui.jsx';
import { DayBars, WeightChart } from './charts.jsx';
import { activityFromWorkouts, liftProgress, training } from '../lib/hevy.js';
import { ACTIVITY, addDays, dayKey, dayTotals, keyToDate, suggestAdjustment, weeklyChange, weightTrend } from '../lib/calc.js';

const full = (k) => keyToDate(k).toLocaleDateString('en-CA', { month: 'short', day: 'numeric', year: 'numeric' });

export default function Trends() {
  const { st, store, targets, unit, fromKg, open, toast } = useApp(); const today = dayKey(); const [range, setRange] = useState('30'); const [table, setTable] = useState(false);
  const w = weightTrend(st.weights); const from = addDays(today, -Number(range)); const pts = w.filter((x) => x.date >= from).map((x) => ({ date: x.date, v: fromKg(x.kg), t: fromKg(x.trend) }));
  const ch = weeklyChange(st.weights, today); const adj = suggestAdjustment({ profile: st.profile, targets, weights: st.weights, days: st.days, today });
  const days = Array.from({ length: 14 }, (_, i) => { const date = addDays(today, i - 13); const t = dayTotals(st.days[date]); return { date, kcal: t.total.kcal || 0, p: t.total.p || 0 }; });
  const logged = days.filter((d) => d.kcal > 0); const avg = (k) => (logged.length ? Math.round(logged.reduce((a, d) => a + d[k], 0) / logged.length) : 0);
  const wk = (kg) => `${kg > 0.005 ? '+' : kg < -0.005 ? '−' : ''}${Math.abs(fromKg(kg)).toFixed(1)} ${unit} a week`;
  const as = [...st.assessments].sort((a, b) => (a.date < b.date ? 1 : -1));
  const tr = training(st.workouts, today); const fit = activityFromWorkouts(tr.perWeek, st.profile.activity); const lifts = liftProgress(st.workouts, today); const recent = [...st.workouts].sort((a, b) => b.at - a.at); const [wo, setWo] = useState(null); const actLabel = (v) => ACTIVITY.find(([k]) => k === v)?.[1].toLowerCase();
  const ROWS = [['weightKg', 'Weight', true], ['bodyFat', 'Body fat', '%'], ['leanKg', 'Lean mass', true], ['muscleKg', 'Muscle', true], ['visceral', 'Visceral fat level', ''], ['waistCm', 'Waist', 'cm'], ['restingHr', 'Resting heart rate', 'bpm']];
  const show = (a, k, u) => (a?.[k] == null ? '–' : u === true ? `${fromKg(a[k]).toFixed(1)} ${unit}` : `${a[k]}${u === '%' ? '%' : u ? ` ${u}` : ''}`);
  return <div className="page">
    <header className="pagehead"><h1>Trends</h1><button className="btn btn--small" onClick={() => open('weigh')}><Icon name="scale" size={18} /> Weigh in</button></header>

    {adj?.status === 'change' ? <div className="suggest"><h2>Adjust your calories?</h2><p>You’ve averaged {wk(adj.perWeek)} and the plan is {wk(adj.goal)}, while eating close to target. Moving to <b>{adj.next.toLocaleString('en-CA')} calories</b> ({adj.step > 0 ? '+' : '−'}{Math.abs(adj.step)}) should bring it back in line.</p><button className="btn btn--primary" onClick={() => { store.setProfile({ adjust: (st.profile.adjust || 0) + adj.step, adjustedOn: today }); toast('Target updated'); }}>Use {adj.next.toLocaleString('en-CA')} calories</button></div> : null}
    {adj?.status === 'intake' ? <Notice>Your weight is moving {wk(adj.perWeek)} against a plan of {wk(adj.goal)}. You’re averaging {Math.round(adj.avg).toLocaleString('en-CA')} calories against a target of {targets.kcal.toLocaleString('en-CA')}, so getting closer to the target comes before changing it.</Notice> : null}
    {adj?.status === 'ontrack' ? <Notice tone="good" icon="check">Your weight is moving the way you planned. No change needed.</Notice> : null}
    {adj?.status === 'floor' ? <Notice tone="warn">Your calories are already at the lowest safe level for this app. If progress has stalled, a dietitian can help more than a lower number.</Notice> : null}

    <section className="block"><div className="block__head"><h2>Weight</h2><Segmented label="Range" options={[['30', '30 days'], ['90', '90 days']]} value={range} onChange={setRange} /></div>
      {pts.length ? <><p className="stat"><strong>{pts[pts.length - 1].t.toFixed(1)}</strong> {unit} trend{ch ? `, ${wk(ch.perWeek)}` : ''}</p>{pts.length > 1 ? <WeightChart points={pts} unit={unit} label={`Weight trend, now ${pts[pts.length - 1].t.toFixed(1)} ${unit}`} /> : <p className="muted small">One more weigh-in and the chart starts.</p>}<button className="linkbtn" onClick={() => setTable(true)}>See and edit weigh-ins</button></> : <p className="muted">Weigh in two or three times a week and your trend shows up here.</p>}</section>

    <section className="block"><h2>Calories, last 14 days</h2>{logged.length ? <><p className="stat"><strong>{avg('kcal').toLocaleString('en-CA')}</strong> average on {logged.length} logged {logged.length === 1 ? 'day' : 'days'}</p><DayBars days={days.map((d) => ({ date: d.date, v: d.kcal }))} target={targets.kcal} unit="calories" cls="k" targetLabel={`Target ${targets.kcal.toLocaleString('en-CA')}`} label={`Calories per day, average ${avg('kcal')}`} /></> : <p className="muted">Log a day of meals to see this fill in.</p>}</section>
    {logged.length ? <section className="block"><h2>Protein, last 14 days</h2><p className="stat"><strong>{avg('p')} g</strong> average</p><DayBars days={days.map((d) => ({ date: d.date, v: d.p }))} target={targets.p} unit="g" cls="p" targetLabel={`Target ${targets.p} g`} label={`Protein per day, average ${avg('p')} grams`} /></section> : null}

    <section className="block"><div className="block__head"><h2>Workouts</h2><button className="addbtn" aria-label="Hevy and workouts" onClick={() => open('hevy')}><Icon name="plus" size={20} /></button></div>
      {recent.length ? <><p className="stat"><strong>{tr.week}</strong> training {tr.week === 1 ? 'day' : 'days'} this week{tr.perWeek != null ? `, ${tr.perWeek.toFixed(1)} a week this month` : ''}</p>
        {fit ? <Notice>{`You’ve trained about ${tr.perWeek.toFixed(1)} days a week this month, but your calorie target assumes “${actLabel(st.profile.activity)}”. If that’s your new normal, update it.`} <button className="linkbtn" onClick={() => { store.setProfile({ activity: fit, adjust: 0 }); toast('Activity updated'); }}>Change to {actLabel(fit)}</button></Notice> : null}
        {lifts.length ? <table className="tbl"><thead><tr><th>Estimated best single</th><th>Now</th><th>Change</th></tr></thead><tbody>{lifts.map((l) => <tr key={l.name}><th scope="row">{l.name}</th><td>{Math.round(fromKg(l.now))} {unit}</td><td>{l.pct > 0 ? '+' : l.pct < 0 ? '−' : ''}{Math.abs(l.pct).toFixed(0)}%</td></tr>)}</tbody></table> : null}
        {recent.slice(0, 5).map((w) => <button key={w.id} className="row" onClick={() => setWo(w)}><span className="row__main"><b>{w.title}</b><small>{full(w.date)}{w.minutes ? `, ${w.minutes} min` : ''}</small></span><span className="row__end">{w.sets}<small> {w.sets === 1 ? 'set' : 'sets'}</small></span></button>)}</> : <p className="muted">Connect Hevy and your training shows up here. The coach uses it too.</p>}</section>

    <section className="block"><div className="block__head"><h2>Fitness assessments</h2><button className="addbtn" aria-label="Add an assessment" onClick={() => open('assess')}><Icon name="plus" size={20} /></button></div>
      {as.length ? <><table className="tbl"><thead><tr><th />{as[1] ? <th>{full(as[1].date)}</th> : null}<th>{full(as[0].date)}</th></tr></thead><tbody>{ROWS.filter(([k]) => as.slice(0, 2).some((a) => a[k] != null)).map(([k, l, u]) => <tr key={k}><th scope="row">{l}</th>{as[1] ? <td>{show(as[1], k, u)}</td> : null}<td>{show(as[0], k, u)}</td></tr>)}</tbody></table>{as[0].highlights?.length ? <p className="muted small">{as[0].highlights.join('. ')}.</p> : null}<ConfirmButton className="linkbtn" confirm="Tap again to delete the newest one" onConfirm={() => { store.remove('assessments', as[0].id); toast('Assessment deleted'); }}>Delete the newest assessment</ConfirmButton></> : <p className="muted">Upload a body scan or gym assessment, or type the numbers in. Body fat makes your calorie target more accurate.</p>}</section>

    {wo ? <Sheet title={wo.title} onClose={() => setWo(null)} footer={<ConfirmButton onConfirm={() => { store.remove('workouts', wo.id); setWo(null); toast('Workout removed'); }}>Remove</ConfirmButton>}><p className="muted">{full(wo.date)}{wo.minutes ? `, ${wo.minutes} minutes` : ''}{wo.volume ? `, ${Math.round(fromKg(wo.volume)).toLocaleString('en-CA')} ${unit} lifted` : ''}</p><table className="tbl"><thead><tr><th>Exercise</th><th>Sets</th><th>Best set</th></tr></thead><tbody>{wo.exercises.map((e, i) => <tr key={i}><th scope="row">{e.name}</th><td>{e.sets}</td><td>{e.kg ? `${Math.round(fromKg(e.kg) * 10) / 10} ${unit} × ${e.reps ?? '–'}` : e.reps ? `${e.reps} reps` : e.sec ? `${Math.round(e.sec / 60)} min` : '–'}</td></tr>)}</tbody></table></Sheet> : null}
    {table ? <Sheet title="Weigh-ins" onClose={() => setTable(false)}>{[...w].reverse().slice(0, 60).map((x) => <div className="wrow" key={x.date}><span>{full(x.date)}</span><b>{fromKg(x.kg).toFixed(1)} {unit}</b><ConfirmButton className="linkbtn" confirm="Sure?" onConfirm={() => store.remove('weights', x.date)}>Delete</ConfirmButton></div>)}</Sheet> : null}
  </div>;
}
