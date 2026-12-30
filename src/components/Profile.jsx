import { useState } from 'react';
import { Busy, ConfirmButton, Field, Icon, Notice, Num, Segmented, Sheet, Switch, errorText, useApp } from './ui.jsx';
import { PhotoButton } from './FoodForm.jsx';
import { ACTIVITY, DEFAULT_WEIGH_DAYS, GOALS, computeTargets, dayKey } from '../lib/calc.js';
import { aiAvailable, readAssessment } from '../lib/ai.js';
import { download, filePart, weighInCalendar } from '../lib/media.js';
import { newId } from '../lib/store.js';

function Height({ cm, onChange, metric }) {
  const tot = cm ? Math.round(cm / 2.54) : null; const ft = tot != null ? Math.floor(tot / 12) : null; const inch = tot != null ? tot % 12 : null;
  if (metric) return <Field label="Height"><Num suffix="cm" value={cm ? Math.round(cm) : null} onChange={onChange} /></Field>;
  return <div className="field"><span>Height</span><div className="inline"><Num suffix="ft" aria-label="Feet" value={ft} onChange={(v) => onChange(v == null ? null : (v * 12 + (inch || 0)) * 2.54)} /><Num suffix="in" aria-label="Inches" value={inch} onChange={(v) => onChange(((ft || 0) * 12 + (v || 0)) * 2.54)} /></div></div>;
}
function About({ p, set }) {
  return <>
    <div className="field"><span>Sex used for nutrition formulas</span><Segmented label="Sex" options={[['m', 'Male'], ['f', 'Female']]} value={p.sex} onChange={(sex) => set({ sex })} /></div>
    <div className="field"><span>Units</span><Segmented label="Units" options={[['lb', 'Pounds, feet'], ['kg', 'Kilograms, cm']]} value={p.units || 'lb'} onChange={(units) => set({ units })} /></div>
    <div className="grid2"><Field label="Birth year"><input inputMode="numeric" maxLength={4} value={p.birthYear || ''} onChange={(e) => set({ birthYear: Number(e.target.value.replace(/\D/g, '')) || null })} placeholder="1983" /></Field><Height cm={p.heightCm} metric={p.units === 'kg'} onChange={(heightCm) => set({ heightCm })} /></div>
    {p.sex === 'f' ? <Switch checked={p.pregnant} onChange={(pregnant) => set({ pregnant })}>Pregnant or breastfeeding</Switch> : null}
    {p.pregnant ? <Notice tone="warn">These targets are for adults who aren’t pregnant or breastfeeding. Use your care provider’s numbers.</Notice> : null}</>;
}
function ActivityPick({ p, set }) { return <div className="choices" role="radiogroup" aria-label="Activity">{ACTIVITY.map(([v, l, d]) => <button type="button" key={v} role="radio" aria-checked={p.activity === v} className={p.activity === v ? 'on' : ''} onClick={() => set({ activity: v })}><b>{l}</b><small>{d}</small></button>)}</div>; }
function GoalPick({ p, set }) {
  const g = GOALS[p.goal]; const unit = p.units || 'lb'; const lab = (r) => (r === 0 ? 'Steady' : `${r}%`);
  return <><div className="choices" role="radiogroup" aria-label="Goal">{Object.entries(GOALS).map(([k, v]) => <button type="button" key={k} role="radio" aria-checked={p.goal === k} className={p.goal === k ? 'on' : ''} onClick={() => set({ goal: k, rate: v.def })}><b>{v.label}</b></button>)}</div>
    {g && g.rates.length > 1 ? <div className="field"><span>Pace, as body weight per week</span><Segmented label="Pace" options={g.rates.map((r) => [r, lab(r)])} value={p.rate ?? g.def} onChange={(rate) => set({ rate })} /><small>{p.goal === 'lose' ? `Slower is easier to keep up and protects muscle. For a 200 lb person, 0.5% is 1 lb a week${unit === 'kg' ? ' (0.45 kg)' : ''}.` : 'Slower gains mean less fat along with the muscle.'}</small></div> : null}</>;
}
export function validProfile(p) { const y = new Date().getFullYear(); return p.sex && p.birthYear > y - 105 && p.birthYear <= y - 18 && p.heightCm > 120 && p.heightCm < 230; }

export function Onboarding() {
  const { st, store, toKg } = useApp(); const [p, setP] = useState({ units: 'lb', ...st.profile }); const [step, setStep] = useState(0); const [w, setW] = useState(null); const [bf, setBf] = useState(null); const [assess, setAssess] = useState(false); const [scanned, setScanned] = useState(null);
  const set = (x) => setP((o) => ({ ...o, ...x })); const unit = p.units || 'lb'; const kg = w ? (unit === 'kg' ? w : w * 0.45359237) : null;
  const t = computeTargets(p, { weightKg: kg, bodyFat: bf }); const ok = [validProfile(p), kg > 30 && kg < 320 && p.activity, !!p.goal][step]; const y = new Date().getFullYear();
  function finish() {
    const d = dayKey(); store.put('weights', d, { date: d, kg: Number(kg.toFixed(2)), at: Date.now() });
    if (bf && bf !== scanned) store.put('assessments', newId(), { date: d, weightKg: kg, bodyFat: bf });
    store.setProfile({ ...p, weighDays: DEFAULT_WEIGH_DAYS, setupAt: Date.now() });
  }
  return <div className="onboard"><div className="onboard__top"><img src={`${import.meta.env.BASE_URL}icons/icon-192.png`} alt="" /><div><h1>{['About you', 'Where you are now', 'Where you’re going'][step]}</h1><p>Step {step + 1} of 3</p></div></div>
    <div className="onboard__body">
      {step === 0 ? <><p className="muted">Used only to work out your targets.</p><About p={p} set={set} />{p.birthYear > y - 18 ? <Notice tone="warn">The targets in this app are for adults 18 and over.</Notice> : null}</> : null}
      {step === 1 ? <><button type="button" className="btn wide" onClick={() => setAssess(true)}><Icon name="file" size={20} /> Upload a fitness assessment</button>
        <div className="grid2"><Field label="Weight"><Num value={w} onChange={setW} suffix={unit} /></Field><Field label="Body fat (optional)"><Num value={bf} onChange={setBf} suffix="%" /></Field></div><h3>A normal week</h3><ActivityPick p={p} set={set} /></> : null}
      {step === 2 ? <><GoalPick p={p} set={set} />{t ? <div className="targets"><p><strong>{t.kcal.toLocaleString('en-CA')}</strong> calories a day</p><p>{t.p} g protein, {t.c} g carbs, {t.f} g fat</p></div> : null}{t?.meta.notes.map((n) => <Notice key={n}>{n}</Notice>)}<p className="muted small">A starting point from standard formulas. The app refines it from your weigh-ins. Check with your doctor first if you have a medical condition.</p></> : null}
    </div>
    <div className="onboard__foot">{step ? <button className="btn" onClick={() => setStep(step - 1)}>Back</button> : null}<button className="btn btn--primary grow" disabled={!ok} onClick={() => (step < 2 ? setStep(step + 1) : finish())}>{step < 2 ? 'Next' : 'Start'}</button></div>
    {assess ? <Assessment onClose={() => setAssess(false)} onSaved={(a) => { if (a.weightKg) setW(Number((unit === 'kg' ? a.weightKg : a.weightKg / 0.45359237).toFixed(1))); if (a.bodyFat) { setBf(a.bodyFat); setScanned(a.bodyFat); } if (a.heightCm && !p.heightCm) set({ heightCm: a.heightCm }); }} /> : null}</div>;
}

export function Assessment({ onClose, onSaved }) {
  const { store, unit, toKg, fromKg, toast } = useApp(); const [a, setA] = useState({ date: dayKey() }); const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [read, setRead] = useState(false); const set = (x) => setA((o) => ({ ...o, ...x }));
  async function upload([f]) { setErr(''); setBusy(true); try { const r = await readAssessment(await filePart(f)); setA({ ...r, date: /^\d{4}-\d\d-\d\d$/.test(r.date || '') && r.date <= dayKey() ? r.date : dayKey() }); setRead(true); } catch (e) { setErr(errorText(e)); } finally { setBusy(false); } }
  const W = (k, l) => <Field label={l}><Num suffix={unit} value={a[k] != null ? Number(fromKg(a[k]).toFixed(1)) : null} onChange={(v) => set({ [k]: v == null ? null : toKg(v) })} /></Field>;
  const N = (k, l, s) => <Field label={l}><Num suffix={s} value={a[k] ?? null} onChange={(v) => set({ [k]: v })} /></Field>;
  const ok = ['weightKg', 'bodyFat', 'leanKg', 'muscleKg', 'waistCm', 'visceral', 'restingHr'].some((k) => a[k] > 0); const bad = a.bodyFat != null && (a.bodyFat < 3 || a.bodyFat > 65);
  function save() {
    const x = { ...a }; if (!x.bodyFat && x.leanKg && x.weightKg) x.bodyFat = Number((100 * (1 - x.leanKg / x.weightKg)).toFixed(1));
    store.put('assessments', newId(), x); if (x.weightKg > 30) store.put('weights', x.date, { date: x.date, kg: Number(x.weightKg.toFixed(2)), at: Date.now() }); toast('Assessment saved'); onSaved?.(x); onClose();
  }
  return <Sheet full title="Fitness assessment" onClose={onClose} footer={<button className="btn btn--primary grow" disabled={!ok || bad} onClick={save}>Save assessment</button>}>
    {aiAvailable ? <><PhotoButton accept="image/*,application/pdf" className="btn wide" onFiles={upload}><Icon name="file" size={20} /> Upload a PDF or photo</PhotoButton><p className="muted small">Google’s Gemini AI reads the file and only the numbers are saved. Cover your name if you’d rather not send it, or type the numbers below.</p></> : null}
    {busy ? <Busy>Reading your results</Busy> : null}{err ? <Notice tone="error">{err}</Notice> : null}{read ? <Notice tone="good" icon="check">Check these against your report before saving.</Notice> : null}
    <Field label="Date"><input type="date" value={a.date} max={dayKey()} onChange={(e) => e.target.value && set({ date: e.target.value })} /></Field>
    <div className="grid2">{W('weightKg', 'Weight')}{N('bodyFat', 'Body fat', '%')}{W('leanKg', 'Lean mass')}{W('muscleKg', 'Muscle mass')}{N('visceral', 'Visceral fat level')}{N('waistCm', 'Waist', 'cm')}{N('restingHr', 'Resting heart rate', 'bpm')}</div>
    {bad ? <Notice tone="warn">Body fat should be between 3% and 65%.</Notice> : null}{a.highlights?.length ? <p className="muted small">Also found: {a.highlights.join('. ')}.</p> : null}</Sheet>;
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export default function Profile({ onClose }) {
  const { st, store, targets, latest, user, toast, open } = useApp(); const p = st.profile; const set = (x) => store.setProfile(x); const [view, setView] = useState(''); const [local, setLocal] = useState({ avoid: p.avoid || '', meds: p.meds || '' }); const [busy, setBusy] = useState(false);
  const wd = p.weighDays || DEFAULT_WEIGH_DAYS; const preview = computeTargets(p, latest) || targets; const m = preview.meta;
  if (view === 'about') return <About2 onBack={() => setView('')} onClose={onClose} />;
  return <Sheet full title="Profile" onClose={onClose}>
    <div className="targets"><p><strong>{targets.kcal.toLocaleString('en-CA')}</strong> calories a day</p><p>{targets.p} g protein, {targets.c} g carbs, {targets.f} g fat</p><small>You burn about {m.tdee.toLocaleString('en-CA')} a day ({m.method === 'lean' ? 'from your lean mass' : 'from height, weight and age'}).{p.adjust ? ` Adjusted by ${p.adjust > 0 ? '+' : '−'}${Math.abs(p.adjust)} from your weigh-ins.` : ''}</small></div>
    {m.notes.map((n) => <Notice key={n}>{n}</Notice>)}
    <h3>Goal</h3><GoalPick p={p} set={(x) => set({ ...x, adjust: 0 })} />
    <Switch checked={p.useCustom} onChange={(useCustom) => set({ useCustom, custom: { kcal: targets.kcal, p: targets.p, c: targets.c, f: targets.f, ...p.custom } })}>Set my own targets</Switch>
    {p.useCustom ? <div className="grid2">{[['kcal', 'Calories', 'cal'], ['p', 'Protein', 'g'], ['c', 'Carbs', 'g'], ['f', 'Fat', 'g']].map(([k, l, s]) => <Field key={k} label={l}><Num suffix={s} value={p.custom?.[k] ?? null} onChange={(v) => v && set({ custom: { [k]: v } })} /></Field>)}</div> : null}
    <h3>Activity</h3><ActivityPick p={p} set={(x) => set({ ...x, adjust: 0 })} />
    <button className="linkrow" onClick={() => setView('about')}><span><b>Height, age and units</b><small>{p.sex === 'f' ? 'Female' : 'Male'}, born {p.birthYear}</small></span><Icon name="right" size={20} /></button>

    <h3>Weigh-in days</h3><div className="dayspick">{DAYS.map((d, i) => <button key={d} aria-pressed={wd.includes(i)} className={wd.includes(i) ? 'on' : ''} onClick={() => { const n = wd.includes(i) ? wd.filter((x) => x !== i) : [...wd, i].sort(); if (n.length) set({ weighDays: n }); }}>{d}</button>)}</div>
    <p className="muted small">The app asks when you open it on these days. Add it to your phone’s calendar to be reminded when the app is closed.</p>
    <button className="btn wide" onClick={() => download('weigh-in-reminder.ics', weighInCalendar(wd, '07:30', window.location.href.split('#')[0]), 'text/calendar')}>Add reminders to my calendar</button>

    <h3>Connections</h3><button className="linkrow" onClick={() => open('hevy')}><span><b>{p.hevy?.on ? 'Connected to Hevy' : 'Connect Hevy'}</b><small>{p.hevy?.on ? 'Workouts come in when you open the app' : 'Bring in workouts automatically or from a file'}</small></span><Icon name="right" size={20} /></button>

    <button className="linkrow" onClick={() => open('samsung')}><span><b>{p.samsung?.on ? 'Connected to Samsung Health' : 'Connect Samsung Health'}</b><small>{p.samsung?.on ? 'Steps, cardio and sleep, every few hours' : 'Bring in steps, cardio and sleep'}</small></span><Icon name="right" size={20} /></button>

    <h3>For better advice</h3>
    <Field label="Foods you avoid" hint="Allergies, dislikes, or vegetarian"><input value={local.avoid} onChange={(e) => setLocal({ ...local, avoid: e.target.value })} onBlur={() => set({ avoid: local.avoid.trim() })} placeholder="Shellfish, dairy" /></Field>
    <Field label="Medicines you take (optional)" hint="Checked on this phone against a short list of common supplement conflicts. Never sent to the AI. Not a full check."><input value={local.meds} onChange={(e) => setLocal({ ...local, meds: e.target.value })} onBlur={() => set({ meds: local.meds.trim() })} /></Field>
    <Switch checked={p.aiCoach !== false} onChange={(aiCoach) => set({ aiCoach })}>Let AI word my evening advice</Switch>

    <h3>Your data</h3><p className="muted small">{store.mode === 'firebase' ? `Signed in as ${user?.email || 'you'}. Your log is stored in your own Firebase project and only your account can open it.` : 'Saved on this device only until Firebase is connected.'} Anything you speak, photograph, type as a sentence or ask the coach goes to Google’s Gemini AI, with the names of your saved foods and supplements so it can match them.</p><p className="muted small">To word your advice and answer questions, it also gets your goal and targets, the foods and supplements you logged, foods you avoid, your weight trend, latest assessment, workouts and lifts, steps, cardio and sleep. Your name, email, medicines list and Hevy key are never sent. On the free plan Google may use what it gets to improve its products, so leave out anything sensitive. Turning off the switch above keeps all of this out of your evening advice.</p>
    <button className="btn wide" disabled={busy} onClick={async () => { setBusy(true); try { download(`health-coach-${dayKey()}.json`, JSON.stringify(await store.exportAll(), null, 1), 'application/json'); } catch { toast('Export needs a connection'); } finally { setBusy(false); } }}>Download a copy of everything</button>
    <button className="btn wide" onClick={() => store.signOut()}>Sign out</button>
    <ConfirmButton className="linkbtn danger" confirm="This can’t be undone. Tap again to erase" onConfirm={async () => { setBusy(true); try { await store.wipe(); onClose(); } catch { toast('Erasing needs a connection'); } finally { setBusy(false); } }}>Erase all my data</ConfirmButton>
    <p className="muted small credit">Food data: USDA Standard Reference, and Open Food Facts (openfoodfacts.org) under the Open Database Licence. Weather: Open-Meteo. Home screen shoe adapted from a 3D model by Shopify, CC BY 4.0.</p></Sheet>;
}
function About2({ onBack, onClose }) {
  const { st, store } = useApp(); const [p, setP] = useState(st.profile);
  return <Sheet full title="Height, age and units" back={onBack} onClose={onClose} footer={<button className="btn btn--primary grow" disabled={!validProfile(p)} onClick={() => { store.setProfile({ sex: p.sex, birthYear: p.birthYear, heightCm: p.heightCm, units: p.units || 'lb', pregnant: p.sex === 'f' && !!p.pregnant }); onBack(); }}>Save</button>}><About p={p} set={(x) => setP({ ...p, ...x })} /></Sheet>;
}
