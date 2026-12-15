import { useState } from 'react';
import { Icon, Num, Segmented, Sheet, ConfirmButton } from './ui.jsx';
import { itemNutrients, unitOptions, itemGrams, round } from '../lib/calc.js';
import { MEALS } from '../lib/coach.js';
import { NUTRIENTS, VISIBLE_KEYS, fmt } from '../lib/nutrients.js';

export const SOURCE = { mine: 'Your food', usda: 'USDA', off: 'Packaged food', ai: 'AI estimate', manual: 'Entered by you' };

export function MacroLine({ n }) {
  return <span className="macroline"><b>{fmt('kcal', n.kcal ?? 0, false)}</b> cal <i className="dot p" />{fmt('p', n.p)} protein <i className="dot c" />{fmt('c', n.c)} carbs <i className="dot f" />{fmt('f', n.f)} fat</span>;
}
export function Amount({ item, onChange }) {
  const opts = unitOptions(item.food); const step = item.unit === 'g' ? 10 : 0.5;
  const set = (q) => onChange({ ...item, qty: Math.max(0, round(q, 2)) });
  const swap = (unit) => {
    // Keep the same portion when switching units.
    const g = itemGrams(item); const to = opts.find((o) => o.id === unit);
    onChange({ ...item, unit, qty: g && to?.g ? round(g / to.g, unit === 'g' ? 0 : 2) : item.qty });
  };
  return (
    <div className="amount">
      <div className="stepper">
        <button type="button" onClick={() => set((item.qty || 0) - step)} aria-label="Less">−</button>
        <Num value={item.qty} onChange={(v) => onChange({ ...item, qty: v })} aria-label="Amount" />
        <button type="button" onClick={() => set((item.qty || 0) + step)} aria-label="More">+</button>
      </div>
      {opts.length > 1 ? <select value={item.unit || 's'} onChange={(e) => swap(e.target.value)} aria-label="Unit">{opts.map((o) => <option key={o.id} value={o.id}>{o.label}{o.g && o.id !== 'g' && !/\d\s?(g|ml)\b/.test(o.label) ? ` (${round(o.g)} g)` : ''}</option>)}</select> : <span className="amount__unit">{opts[0].label}</span>}
    </div>
  );
}

export default function Portion({ start, meal: m0, onClose, onSave, onDelete, onEditFood, saveLabel = 'Add', pickMeal = true, back }) {
  const [item, setItem] = useState(start); const [meal, setMeal] = useState(m0); const [more, setMore] = useState(false);
  const n = itemNutrients(item); const ok = item.qty > 0;
  return (
    <Sheet title={item.food.name} onClose={onClose} back={back} footer={<>
      {onDelete ? <ConfirmButton onConfirm={onDelete} confirm="Tap again to remove">Remove</ConfirmButton> : null}
      <button className="btn btn--primary grow" disabled={!ok} onClick={() => onSave({ ...item, meal })}>{saveLabel}</button></>}>
      <p className="muted small">{[item.food.brand, SOURCE[item.food.src]].filter(Boolean).join(', ')}{item.food.usda ? `: ${item.food.usda}` : ''}</p>
      <Amount item={item} onChange={setItem} />
      <div className="portion__n">
        <div className="portion__kcal"><strong>{fmt('kcal', n.kcal ?? 0, false)}</strong> calories</div>
        <dl>{['p', 'c', 'f'].map((k) => <div key={k}><dt><i className={`dot ${k}`} />{NUTRIENTS[k].label}</dt><dd>{fmt(k, n[k])}</dd></div>)}</dl>
      </div>
      {pickMeal ? <Segmented label="Meal" options={MEALS} value={meal} onChange={setMeal} /> : null}
      <button type="button" className="disclose" aria-expanded={more} onClick={() => setMore(!more)}>All nutrients <Icon name="down" size={18} /></button>
      {more ? <dl className="facts">{VISIBLE_KEYS.filter((k) => !['kcal', 'p', 'c', 'f'].includes(k) && n[k] != null).map((k) => <div key={k}><dt>{NUTRIENTS[k].label}</dt><dd>{fmt(k, n[k])}</dd></div>)}
        <p className="muted small">Anything not listed here isn’t on this food’s record, so the app counts it as unknown.</p></dl> : null}
      {onEditFood ? <button type="button" className="linkbtn" onClick={() => onEditFood(item.food)}>Edit this food</button> : null}
    </Sheet>
  );
}
