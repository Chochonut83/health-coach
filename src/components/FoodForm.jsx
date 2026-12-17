import { useRef, useState } from 'react';
import { Busy, ConfirmButton, Field, Icon, Notice, Num, Sheet, Switch, errorText } from './ui.jsx';
import { NUTRIENTS, VISIBLE_KEYS } from '../lib/nutrients.js';
import { readLabel, readSupplement, aiAvailable } from '../lib/ai.js';
import { imagePart } from '../lib/media.js';
import { newId } from '../lib/store.js';

const CORE = ['kcal', 'p', 'c', 'f', 'fiber', 'sugar', 'satf', 'na'];

export function PhotoButton({ onFiles, children, multiple, accept = 'image/*', className = 'btn', capture }) {
  const ref = useRef(null);
  return <><button type="button" className={className} onClick={() => ref.current.click()}>{children}</button>
    <input ref={ref} type="file" hidden accept={accept} multiple={multiple} capture={capture} onChange={(e) => { const f = [...e.target.files]; e.target.value = ''; if (f.length) onFiles(f); }} /></>;
}
function NutrientInputs({ keys, n, set }) {
  return <div className="grid2">{keys.map((k) => <Field key={k} label={NUTRIENTS[k].label}><Num value={n[k] ?? null} suffix={NUTRIENTS[k].unit === 'kcal' ? 'cal' : NUTRIENTS[k].unit} onChange={(v) => set(k, v)} /></Field>)}</div>;
}
const clean = (n) => Object.fromEntries(Object.entries(n).filter(([, v]) => v != null && !Number.isNaN(v)));

export default function FoodForm({ start = {}, onClose, onSave, onDelete, intro }) {
  const [f, setF] = useState({ id: start.id, name: start.name || '', brand: start.brand || '', barcode: start.barcode || '', serving: { label: start.serving?.label || 'serving', g: start.serving?.g ?? null }, units: start.units || [], n: { ...start.n } });
  const [more, setMore] = useState(false); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const set = (k, v) => setF((x) => ({ ...x, n: { ...x.n, [k]: v } }));
  async function scan(files) {
    setErr(''); setBusy(true);
    try { const r = await readLabel(await Promise.all(files.map((x) => imagePart(x, 1600)))); setF((x) => ({ ...x, name: x.name || r.name, brand: x.brand || r.brand, serving: r.serving, n: { ...x.n, ...r.n } })); } catch (e) { setErr(errorText(e)); } finally { setBusy(false); }
  }
  const ok = f.name.trim() && f.n.kcal != null && f.n.kcal >= 0;
  const macroKcal = (f.n.p || 0) * 4 + (f.n.c || 0) * 4 + (f.n.f || 0) * 9;
  const odd = f.n.kcal > 20 && f.n.p != null && f.n.c != null && f.n.f != null && Math.abs(macroKcal - f.n.kcal) > Math.max(40, f.n.kcal * 0.35);
  return (
    <Sheet full title={start.id ? 'Edit food' : 'New food'} onClose={onClose} footer={<>
      {onDelete ? <ConfirmButton onConfirm={onDelete}>Delete</ConfirmButton> : null}
      <button className="btn btn--primary grow" disabled={!ok} onClick={() => onSave({ ...f, id: f.id || newId(), src: 'mine', name: f.name.trim(), brand: f.brand.trim(), serving: { label: f.serving.label.trim() || 'serving', g: f.serving.g || null }, n: clean(f.n) })}>Save food</button></>}>
      {intro ? <Notice>{intro}</Notice> : null}
      {aiAvailable ? <PhotoButton multiple onFiles={scan} className="btn wide"><Icon name="camera" size={20} /> Fill in from a label photo</PhotoButton> : null}
      {busy ? <Busy>Reading the label</Busy> : null}{err ? <Notice tone="error">{err}</Notice> : null}
      <Field label="Name"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
      <div className="grid2">
        <Field label="Brand (optional)"><input value={f.brand} onChange={(e) => setF({ ...f, brand: e.target.value })} /></Field>
        <Field label="Barcode (optional)"><input inputMode="numeric" value={f.barcode} onChange={(e) => setF({ ...f, barcode: e.target.value.replace(/\D/g, '') })} /></Field>
        <Field label="One serving is" hint="For example scoop, cup, bar"><input value={f.serving.label} onChange={(e) => setF({ ...f, serving: { ...f.serving, label: e.target.value } })} /></Field>
        <Field label="Serving weight" hint="Lets you log by weight"><Num suffix="g" value={f.serving.g} onChange={(g) => setF({ ...f, serving: { ...f.serving, g } })} /></Field>
      </div>
      <h3>Nutrition for one serving</h3>
      <NutrientInputs keys={CORE} n={f.n} set={set} />
      {odd ? <Notice tone="warn" icon="warn">The macros work out to about {Math.round(macroKcal)} calories. Check the numbers against the label.</Notice> : null}
      <button type="button" className="disclose" aria-expanded={more} onClick={() => setMore(!more)}>Vitamins and minerals <Icon name="down" size={18} /></button>
      {more ? <><p className="muted small">Leave anything blank that isn’t on the label.</p><NutrientInputs keys={VISIBLE_KEYS.filter((k) => !CORE.includes(k))} n={f.n} set={set} /></> : null}
    </Sheet>
  );
}

const SUPP_KEYS = VISIBLE_KEYS.filter((k) => !['kcal', 'p', 'c', 'f', 'fiber', 'sugar', 'satf', 'chol', 'na'].includes(k));
export function SuppForm({ start = {}, onClose, onSave, onDelete }) {
  const [s, setS] = useState({ id: start.id, name: start.name || '', dose: start.dose || '', daily: start.daily ?? true, every: start.every || 1, med: !!start.med, when: start.when || '', n: { ...start.n } });
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [adding, setAdding] = useState('');
  const shown = SUPP_KEYS.filter((k) => k in s.n);
  async function scan(files) {
    setErr(''); setBusy(true);
    try { const r = await readSupplement(await Promise.all(files.map((x) => imagePart(x, 1600)))); setS((x) => ({ ...x, name: x.name || r.name, dose: r.dose, n: { ...x.n, ...r.n } })); } catch (e) { setErr(errorText(e)); } finally { setBusy(false); }
  }
  return (
    <Sheet full title={start.id ? 'Edit supplement' : 'New supplement'} onClose={onClose} footer={<>
      {onDelete ? <ConfirmButton onConfirm={onDelete}>Delete</ConfirmButton> : null}
      <button className="btn btn--primary grow" disabled={!s.name.trim()} onClick={() => onSave({ ...s, id: s.id || newId(), name: s.name.trim(), n: clean(s.n) })}>Save supplement</button></>}>
      {aiAvailable && !s.med ? <PhotoButton multiple onFiles={scan} className="btn wide"><Icon name="camera" size={20} /> Fill in from a label photo</PhotoButton> : null}
      {busy ? <Busy>Reading the label</Busy> : null}{err ? <Notice tone="error">{err}</Notice> : null}
      <Field label="Name"><input value={s.name} onChange={(e) => setS({ ...s, name: e.target.value })} placeholder="Vitamin D3" /></Field>
      <div className="grid2">
        <Field label="Dose"><input value={s.dose} onChange={(e) => setS({ ...s, dose: e.target.value })} placeholder="1 capsule" /></Field>
        <Field label="When (optional)"><input value={s.when} onChange={(e) => setS({ ...s, when: e.target.value })} placeholder="With breakfast" /></Field>
      </div>
      <Field label="How often"><select value={!s.daily ? 'need' : s.every === 2 ? 'second' : 'day'} onChange={(e) => setS({ ...s, daily: e.target.value !== 'need', every: e.target.value === 'second' ? 2 : 1 })}>
        <option value="day">Every day</option><option value="second">Every second day</option><option value="need">When needed</option></select></Field>
      <Switch checked={s.med} onChange={(med) => setS({ ...s, med })}>This is a medicine</Switch>
      {s.med ? <p className="muted small">You can tick it off like the rest. Its name and dose are never sent to the AI, so the coach won’t mention it.</p> : null}
      <h3>What’s in one dose</h3>
      {shown.length ? <NutrientInputs keys={shown} n={s.n} set={(k, v) => setS((x) => ({ ...x, n: { ...x.n, [k]: v } }))} /> : <p className="muted small">Add what the label lists, so it counts toward your day.</p>}
      <Field label="Add a nutrient" hint="Vitamin D: 1,000 IU is 25 mcg. Vitamin A (retinol): 1,000 IU is 300 mcg."><select value={adding} onChange={(e) => { const k = e.target.value; setAdding(''); if (k) setS((x) => ({ ...x, n: { ...x.n, [k]: null } })); }}>
        <option value="">Choose one</option>{SUPP_KEYS.filter((k) => !(k in s.n)).map((k) => <option key={k} value={k}>{NUTRIENTS[k].label} ({NUTRIENTS[k].unit})</option>)}</select></Field>
    </Sheet>
  );
}
