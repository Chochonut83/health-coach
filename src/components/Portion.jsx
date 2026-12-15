import { useEffect, useState } from 'react';
import { Busy, Icon, Notice, Num, Segmented, Sheet, ConfirmButton, errorText, useApp } from './ui.jsx';
import { itemNutrients, unitOptions, itemGrams, round, withUnits } from '../lib/calc.js';
import { refreshUnits } from '../lib/foods.js';
import { aiAvailable, estimateSizes } from '../lib/ai.js';
import { MEALS } from '../lib/coach.js';
import { NUTRIENTS, VISIBLE_KEYS, fmt } from '../lib/nutrients.js';

export const SOURCE = { mine: 'Your food', usda: 'USDA', off: 'Packaged food', ai: 'AI estimate', manual: 'Entered by you' };

export function MacroLine({ n }) {
  return <span className="macroline"><b>{fmt('kcal', n.kcal ?? 0, false)}</b> cal <i className="dot p" />{fmt('p', n.p)} protein <i className="dot c" />{fmt('c', n.c)} carbs <i className="dot f" />{fmt('f', n.f)} fat</span>;
}
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const GROUPS = [[1, 'Each'], [0, 'Measures'], [-1, 'Weight']];
export function Amount({ item, onChange }) {
  const { st, store } = useApp(); const [own, setOwn] = useState(false); const [g, setG] = useState(null); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const saved = item.food.id ? st.profile.each?.[item.food.id] : null;
  useEffect(() => { // older portions get the sizes too, plus any this person has set
    let live = true; refreshUnits(item.food).catch(() => item.food).then((f) => { const next = withUnits(f, saved || []); if (live && next !== item.food) onChange({ ...item, food: next }); }); return () => { live = false; };
  }, [item.food.id]);
  const opts = unitOptions(item.food); const step = item.unit === 'g' ? 10 : opts.find((o) => o.id === item.unit)?.k > 0 ? 1 : 0.5; const pieces = opts.some((o) => o.k > 0 && o.id !== 's'); const canAdd = !!item.food.serving?.g;
  const set = (q) => onChange({ ...item, qty: Math.max(0, round(q, 2)) });
  const less = () => { const q = item.qty || 0; set(q <= step && step === 1 ? q / 2 : q - step); };
  const more = () => { const q = item.qty || 0; set(step === 1 && q < 1 ? 1 : q + step); };
  const swap = (unit) => {
    if (unit === 'own') { setOwn(true); setErr(''); return; }
    setOwn(false); const from = opts.find((o) => o.id === (item.unit || 's')); const to = opts.find((o) => o.id === unit);
    if (to?.k > 0) { onChange({ ...item, unit, qty: from?.k > 0 ? item.qty || 1 : 1 }); return; } // "each" starts at one; size to size keeps the count
    const w = itemGrams(item); onChange({ ...item, unit, qty: w && to?.g ? round(w / to.g, unit === 'g' ? 0 : 2) : item.qty });
  };
  function use(units, pick) {
    const food = withUnits({ ...item.food, units: (item.food.units || []).map((u) => { const n = units.find((x) => x.label === u.label); return n ? { ...u, ...n } : u; }) }, units); const i = food.units.findIndex((u) => u.label === pick);
    if (food.id) { if (st.foods.some((f) => f.id === food.id)) store.put('foods', food.id, food); else store.setProfile({ each: { [food.id]: [...(saved || []).filter((u) => !units.some((x) => x.label === u.label)), ...units] } }); }
    onChange({ ...item, food, unit: `u${i}`, qty: 1 }); setOwn(false); setG(null);
  }
  async function estimate() { setErr(''); setBusy(true); try { use(await estimateSizes(item.food.usda || item.food.name), 'medium'); } catch (e) { setErr(errorText(e)); } finally { setBusy(false); } }
  const name = (o) => `${cap(o.label)}${o.g && o.id !== 'g' && !/\d\s?(g|ml)\b/.test(o.label) ? ` (${o.est ? 'about ' : ''}${round(o.g, o.g < 10 ? 1 : 0)} g)` : ''}`;
  return (
    <>
      <div className="amount">
        <div className="stepper">
          <button type="button" onClick={less} aria-label="Less">−</button>
          <Num value={item.qty} onChange={(v) => onChange({ ...item, qty: v })} aria-label="Amount" />
          <button type="button" onClick={more} aria-label="More">+</button>
        </div>
        {opts.length > 1 ? <select value={own ? 'own' : item.unit || 's'} onChange={(e) => swap(e.target.value)} aria-label="Unit">
          {GROUPS.map(([k, label]) => { const list = opts.filter((o) => (k === 1 ? o.k > 0 : o.k === k)); return list.length || (k === 1 && canAdd) ? <optgroup key={k} label={label}>{list.map((o) => <option key={o.id} value={o.id}>{o.id === 'g' ? (item.food.liquid ? 'Millilitres' : 'Grams') : name(o)}</option>)}{k === 1 && canAdd ? <option value="own">{pieces ? 'Set my own weight for one…' : 'Each…'}</option> : null}</optgroup> : null; })}
        </select> : <span className="amount__unit">{opts[0].label}</span>}
      </div>
      {own ? <div className="own">
        <b>How much does one weigh?</b>
        {busy ? <Busy>Working out typical sizes</Busy> : <>
          {aiAvailable ? <button type="button" className="btn wide" onClick={estimate}>Use typical small, medium and large</button> : null}
          <div className="inline"><Num suffix="g" value={g} onChange={setG} placeholder="Or type the weight" aria-label="Weight of one" /><button type="button" className="btn btn--primary" disabled={!(g > 0 && g < 10000)} onClick={() => use([{ label: 'each', g, k: 1 }], 'each')}>Use</button></div></>}
        {err ? <Notice tone="error">{err}</Notice> : null}<small className="muted">Remembered for this food next time.</small></div> : null}
    </>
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
