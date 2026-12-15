import { useState } from 'react';
import { ConfirmButton, Field, Icon, Segmented, Sheet, Notice, useApp } from './ui.jsx';
import FoodForm, { SuppForm } from './FoodForm.jsx';
import { FoodRow, FoodSearch } from './Log.jsx';
import { Amount, MacroLine } from './Portion.jsx';
import { itemNutrients, sum } from '../lib/calc.js';
import { NUTRIENTS, fmt } from '../lib/nutrients.js';
import { medicineChecks } from '../lib/coach.js';
import { searchMine } from '../lib/foods.js';
import { newId } from '../lib/store.js';

export function MealForm({ start = {}, onClose, onSave, onDelete }) {
  const [name, setName] = useState(start.name || ''); const [items, setItems] = useState((start.items || []).map((x) => ({ ...x, key: newId() }))); const [pick, setPick] = useState(false);
  const total = sum(items.map(itemNutrients));
  if (pick) return <Sheet full title="Add to this meal" onClose={() => setPick(false)} back={() => setPick(false)}><FoodSearch autoFocus onPick={(p) => { setItems([...items, { ...p, key: newId() }]); setPick(false); }} /></Sheet>;
  return <Sheet full title={start.id ? 'Edit meal' : 'New meal'} onClose={onClose} footer={<>{onDelete ? <ConfirmButton onConfirm={onDelete}>Delete</ConfirmButton> : null}<button className="btn btn--primary grow" disabled={!name.trim() || !items.length} onClick={() => onSave({ id: start.id || newId(), name: name.trim(), items: items.map(({ food, qty, unit }) => ({ food, qty, unit: unit || 's' })) })}>Save meal</button></>}>
    <Field label="Meal name"><input value={name} onChange={(e) => setName(e.target.value)} placeholder="Post-workout shake" /></Field>
    {items.map((x) => <div className="review" key={x.key}><div className="review__top"><b>{x.food.name}</b><button className="iconbtn" aria-label={`Remove ${x.food.name}`} onClick={() => setItems(items.filter((y) => y !== x))}><Icon name="x" size={18} /></button></div><Amount item={x} onChange={(v) => setItems(items.map((y) => (y.key === x.key ? { ...y, ...v } : y)))} /><MacroLine n={itemNutrients(x)} /></div>)}
    <button type="button" className="btn wide" onClick={() => setPick(true)}><Icon name="plus" size={20} /> Add a food</button>
    {items.length ? <p className="totalline">Whole meal: <MacroLine n={total} /></p> : <p className="muted">Build it once, then add the whole thing with one tap.</p>}</Sheet>;
}

export default function Foods() {
  const { st, store, toast } = useApp(); const [tab, setTab] = useState('foods'); const [form, setForm] = useState(null); const [q, setQ] = useState('');
  const foods = (q ? searchMine(st.foods, q) : [...st.foods].sort((a, b) => a.name.localeCompare(b.name)));
  const save = (c, label) => (x) => { store.put(c, x.id, x); toast(`${label} saved`); setForm(null); };
  const del = (c, id) => () => { store.remove(c, id); toast('Deleted'); setForm(null); };
  const checks = medicineChecks(st.profile.meds, st.supps);
  return <div className="page">
    <header className="pagehead"><h1>Foods</h1><button className="btn btn--small" onClick={() => setForm({ kind: tab, x: {} })}><Icon name="plus" size={18} /> New {tab === 'foods' ? 'food' : tab === 'meals' ? 'meal' : 'supplement'}</button></header>
    <Segmented label="Show" options={[['foods', 'Foods'], ['meals', 'Meals'], ['supps', 'Supplements']]} value={tab} onChange={setTab} />
    {tab === 'foods' ? <>{st.foods.length > 8 ? <div className="searchbox"><Icon name="search" size={20} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search your foods" aria-label="Search your foods" /></div> : null}
      {foods.map((f) => <FoodRow key={f.id} food={f} onClick={() => setForm({ kind: 'foods', x: f })} />)}{!foods.length ? <p className="muted">{q ? 'Nothing matches that.' : 'Foods you create, scan or remember are kept here.'}</p> : null}</> : null}
    {tab === 'meals' ? <>{st.meals.map((m) => { const n = sum(m.items.map(itemNutrients)); return <FoodRow key={m.id} food={{ name: m.name, n }} sub={m.items.map((i) => i.food.name.split(',')[0]).join(', ')} onClick={() => setForm({ kind: 'meals', x: m })} />; })}{!st.meals.length ? <p className="muted">Build meals you eat often. You can also save one from the Today screen: tap a meal’s calorie total.</p> : null}</> : null}
    {tab === 'supps' ? <>{checks.map((c) => <Notice key={c} tone="warn" icon="warn">{c}</Notice>)}
      {st.supps.map((s) => <FoodRow key={s.id} food={{ name: s.name, n: {} }} sub={[s.dose, s.daily ? 'every day' : 'when needed'].filter(Boolean).join(', ')} right={<small>{Object.keys(s.n || {}).slice(0, 2).map((k) => `${NUTRIENTS[k].label.split(' ')[0]} ${fmt(k, s.n[k])}`).join(', ')}</small>} onClick={() => setForm({ kind: 'supps', x: s })} />)}
      {!st.supps.length ? <p className="muted">Add your vitamins and supplements, from the label photo or by hand.</p> : null}
      <p className="muted small">If you take prescription medicine, show this list to your pharmacist before adding anything new.</p></> : null}
    {form?.kind === 'foods' ? <FoodForm start={form.x} onClose={() => setForm(null)} onSave={save('foods', 'Food')} onDelete={form.x.id ? del('foods', form.x.id) : null} /> : null}
    {form?.kind === 'meals' ? <MealForm start={form.x} onClose={() => setForm(null)} onSave={save('meals', 'Meal')} onDelete={form.x.id ? del('meals', form.x.id) : null} /> : null}
    {form?.kind === 'supps' ? <SuppForm start={form.x} onClose={() => setForm(null)} onSave={save('supps', 'Supplement')} onDelete={form.x.id ? del('supps', form.x.id) : null} /> : null}
  </div>;
}
