import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Busy, Field, Icon, Notice, Segmented, Sheet, errorText, useApp } from './ui.jsx';
import Portion, { Amount, MacroLine, SOURCE } from './Portion.jsx';
import FoodForm, { PhotoButton } from './FoodForm.jsx';
import { defaultPortion, describeAmount, itemNutrients, readCount, sum, withUnits } from '../lib/calc.js';
import { fmt } from '../lib/nutrients.js';
import { MEALS, mealLabel } from '../lib/coach.js';
import { NOT_FOUND, findByBarcode, searchMine, searchOff, searchUsda } from '../lib/foods.js';
import { aiAvailable, readFood } from '../lib/ai.js';
import { imagePart, startRecording } from '../lib/media.js';
import { newId } from '../lib/store.js';

const Scanner = lazy(() => import('./Scanner.jsx'));

export function FoodRow({ food, sub, right, onClick }) {
  return <button type="button" className="row" onClick={onClick}><span className="row__main"><b>{food.name}</b><small>{sub ?? [food.brand, food.serving?.label].filter(Boolean).join(', ')}</small></span><span className="row__end">{right ?? <>{fmt('kcal', food.n.kcal, false)}<small> cal</small></>}</span></button>;
}

/** Search across your foods, the USDA list and packaged foods. */
export function FoodSearch({ onPick, meals, onMeal, recent = [], autoFocus, onSentence }) {
  const { st } = useApp();
  const [q, setQ] = useState(''); const [usda, setUsda] = useState([]); const [off, setOff] = useState(null); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  useEffect(() => {
    setOff(null); setErr(''); if (q.trim().length < 2) { setUsda([]); return undefined; }
    let live = true; const t = setTimeout(() => searchUsda(q, 15).then((r) => live && setUsda(r)).catch(() => live && setErr('The food list didn’t load. Check your connection.')), 180);
    return () => { live = false; clearTimeout(t); };
  }, [q]);
  const typed = q.trim(); const mine = typed ? searchMine(st.foods, typed).slice(0, 8) : [];
  const mealHits = (meals || []).filter((m) => !typed || m.name.toLowerCase().includes(typed.toLowerCase()));
  async function online() { setBusy(true); setErr(''); try { setOff(await searchOff(typed)); } catch { setErr('Packaged food search isn’t answering. Try again, or scan the barcode.'); } finally { setBusy(false); } }
  const sentence = onSentence && typed.split(/\s+/).length >= 3;
  return (
    <div className="search">
      <div className="searchbox"><Icon name="search" size={20} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={onSentence ? 'Search, or type “2 eggs and toast”' : 'Search foods'} aria-label="Search foods" enterKeyHint="search" autoFocus={autoFocus} />{q ? <button type="button" className="iconbtn" aria-label="Clear" onClick={() => setQ('')}><Icon name="x" size={18} /></button> : null}</div>
      {sentence && aiAvailable ? <button type="button" className="btn wide" onClick={() => onSentence(typed)}>Work out “{typed.length > 34 ? `${typed.slice(0, 32)}…` : typed}”</button> : null}
      {err ? <Notice tone="error">{err}</Notice> : null}
      {mealHits.length ? <><h3>Your meals</h3>{mealHits.slice(0, typed ? 5 : 20).map((m) => { const n = sum(m.items.map(itemNutrients)); return <FoodRow key={m.id} food={{ name: m.name, n }} sub={`${m.items.length} ${m.items.length === 1 ? 'item' : 'items'}, ${fmt('p', n.p ?? 0)} protein`} onClick={() => onMeal(m)} />; })}</> : null}
      {!typed && recent.length ? <><h3>Recent</h3>{recent.map((e, i) => <FoodRow key={i} food={e.food} sub={describeAmount(e)} right={<>{fmt('kcal', itemNutrients(e).kcal, false)}<small> cal</small></>} onClick={() => onPick({ food: e.food, qty: e.qty, unit: e.unit })} />)}</> : null}
      {typed ? <>
        {mine.length ? <><h3>Your foods</h3>{mine.map((f) => <FoodRow key={f.id} food={f} onClick={() => onPick({ food: f, qty: 1, unit: 's' })} />)}</> : null}
        {off ? <><h3>Packaged foods</h3>{off.length ? off.map((f, i) => <FoodRow key={i} food={f} onClick={() => onPick({ food: f, qty: 1, unit: 's' })} />) : <p className="muted small">No packaged foods match. Try the barcode, or create the food.</p>}</>
          : typed.length > 2 ? <button type="button" className="btn wide" disabled={busy} onClick={online}>{busy ? 'Searching' : 'Search packaged foods'}</button> : null}
        {usda.length ? <><h3>Common foods</h3>{usda.map((f) => { const p = defaultPortion(withUnits(f, st.profile.each?.[f.id] || []), readCount(typed)); return <FoodRow key={f.id} food={f} sub={describeAmount(p)} right={<>{fmt('kcal', itemNutrients(p).kcal, false)}<small> cal</small></>} onClick={() => onPick(p)} />; })}</> : null}
      </> : null}
      {!typed && !recent.length && !mealHits.length ? <p className="muted">Foods you log show up here, so the next time is one tap.</p> : null}
    </div>
  );
}

/** The last dozen different foods logged, newest first. */
function useRecent() {
  const { st } = useApp();
  return useMemo(() => {
    const seen = new Set(); const out = [];
    for (const d of Object.keys(st.days).sort().reverse()) for (const e of Object.values(st.days[d].entries || {}).sort((a, b) => (b.at || 0) - (a.at || 0))) { const k = `${e.food.name}|${e.food.brand}`; if (!seen.has(k)) { seen.add(k); out.push(e); } if (out.length >= 12) return out; }
    if (!out.length) st.foods.slice(0, 5).forEach((f) => out.push({ food: f, qty: 1, unit: 's' }));
    return out;
  }, [st.days, st.foods]);
}

/** Choose one food by search, barcode or by hand. Gives back { food, qty, unit, fresh }; fresh ones aren't in the person's foods yet. */
export function FoodPicker({ title, start = 'search', known = [], onPick, onClose, children }) {
  const { st, store } = useApp(); const recent = useRecent(); const [view, setView] = useState(start); const [draft, setDraft] = useState(null); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const search = () => { setErr(''); setDraft(null); setView('search'); };
  async function code(c) {
    setView('search'); setErr(''); setBusy(true);
    try { const r = await findByBarcode(c, [...st.foods, ...known]); if (r.food) onPick({ food: r.food, qty: 1, unit: 's', fresh: !!r.fresh || known.includes(r.food) }); else { setDraft(r.draft); setView('form'); } } catch (e) { setErr(errorText(e)); } finally { setBusy(false); }
  }
  if (view === 'form') return <FoodForm start={draft || {}} intro={draft?.barcode ? NOT_FOUND : null} onClose={search} onSave={(f) => { store.put('foods', f.id, f); onPick({ food: f, qty: 1, unit: 's', fresh: false }); }} />;
  return <Sheet full title={view === 'scan' ? 'Scan a barcode' : title} onClose={onClose} back={view === 'scan' ? search : onClose}>
    {view === 'scan' ? <Suspense fallback={<Busy>Getting the scanner ready</Busy>}><Scanner onCode={code} /></Suspense> : <>
      <button type="button" className="btn wide" disabled={busy} onClick={() => { setErr(''); setView('scan'); }}><Icon name="barcode" size={20} /> Scan a barcode</button>
      {busy ? <Busy>Looking up that barcode</Busy> : null}{err ? <Notice tone="error">{err}</Notice> : null}{children}
      <FoodSearch autoFocus={start === 'search' && !children} recent={children ? [] : recent} onPick={(p) => onPick({ ...p, fresh: p.food.src === 'off' })} />
      <button type="button" className="linkbtn" onClick={() => { setDraft(null); setView('form'); }}>Create a food by hand</button></>}</Sheet>;
}

const EXTRA = [
  ['1 tsp oil', { name: 'Cooking oil', serving: { label: 'tsp', g: 4.5 }, n: { kcal: 40, p: 0, c: 0, f: 4.5, satf: 0.5, na: 0 } }],
  ['1 tbsp butter', { name: 'Butter', serving: { label: 'tbsp', g: 14 }, n: { kcal: 102, p: 0.1, c: 0, f: 11.5, satf: 7.3, na: 91 } }],
  ['1 tbsp dressing', { name: 'Creamy dressing', serving: { label: 'tbsp', g: 15 }, n: { kcal: 65, p: 0.2, c: 1, f: 6.7, satf: 1, na: 135 } }],
  ['1 tbsp sauce', { name: 'Sweet sauce', serving: { label: 'tbsp', g: 17 }, n: { kcal: 29, p: 0.1, c: 7, f: 0.1, satf: 0, na: 175 } }],
];

function Review({ result, meal: m0, onClose, onDone, back }) {
  const { st, store, date, toast, takeSupp } = useApp();
  const [items, setItems] = useState(() => result.items.map((x) => ({ ...x, key: newId(), keep: x.food?.src === 'off' }))); const [meal, setMeal] = useState(m0); const [edit, setEdit] = useState(null); const [pick, setPick] = useState(null);
  const foods = items.filter((x) => x.kind === 'food'); const total = sum(foods.map(itemNutrients));
  const upd = (key, p) => setItems((l) => l.map((x) => (x.key === key ? { ...x, ...p } : x)));
  function add() {
    const entries = {};
    for (const x of foods) {
      let { food } = x;
      if (x.keep) { food = { ...food, id: newId(), src: 'mine' }; store.put('foods', food.id, food); }
      entries[newId()] = { food, qty: x.qty, unit: x.unit, meal, at: Date.now() };
    }
    if (foods.length) store.setDay(date, { entries });
    items.filter((x) => x.kind === 'supplement' && x.suppId).forEach((x) => { const s = st.supps.find((y) => y.id === x.suppId); if (s) takeSupp(s, x.qty); });
    toast(`Added to ${mealLabel(meal).toLowerCase()}`); onDone();
  }
  if (edit) return <FoodForm start={edit.food} onClose={() => setEdit(null)} onSave={(f) => { store.put('foods', f.id, f); upd(edit.key, { food: f, qty: edit.qty, unit: 's', keep: false }); setEdit(null); }} />;
  if (pick) return <FoodPicker title="Choose the right food" onClose={() => setPick(null)} onPick={({ fresh, ...p }) => { upd(pick.key, { ...p, keep: fresh, question: '' }); setPick(null); }}>
    {pick.alts?.length > 1 ? <><h3>Closest matches</h3>{pick.alts.map((a, i) => <FoodRow key={i} food={{ ...a.food, n: itemNutrients(a) }} sub={`${SOURCE[a.food.src]}${a.food.brand ? `, ${a.food.brand}` : ''}, ${describeAmount(a)}`} onClick={() => { upd(pick.key, { ...a, keep: a.food.src === 'off', question: '' }); setPick(null); }} />)}</> : null}</FoodPicker>;
  return (
    <Sheet full title="Check and add" onClose={onClose} back={back} footer={<button className="btn btn--primary grow" disabled={!foods.length && !items.some((x) => x.suppId)} onClick={add}>Add {fmt('kcal', total.kcal ?? 0, false)} calories</button>}>
      {result.heard ? <p className="heard">{result.from === 'photo' ? result.heard : `“${result.heard}”`}</p> : null}
      {result.from === 'photo' ? <Notice>Photo portions are estimates and usually run low on big plates. Fix the amounts that look off, starting with the highest-calorie item.</Notice> : null}
      {!items.length ? <Notice tone="warn">No food was found in that. Go back and try again, or search instead.</Notice> : null}
      {items.map((x) => (x.kind === 'supplement' ? <div className="review" key={x.key}><div className="review__top"><b>{x.name}</b><button className="iconbtn" aria-label={`Remove ${x.name}`} onClick={() => setItems(items.filter((y) => y.key !== x.key))}><Icon name="x" size={18} /></button></div><p className="muted small">{x.suppId ? 'Will be ticked off in your supplements.' : 'This isn’t in your supplements yet. Add it under Foods, then Supplements.'}</p></div>
        : <div className="review" key={x.key}>
          <div className="review__top"><button type="button" className="review__name" onClick={() => setPick(x)}><b>{x.food.name}</b><small className={x.food.src === 'ai' ? 'est' : ''}>{SOURCE[x.food.src]}{x.food.brand ? `, ${x.food.brand}` : ''}. Change</small></button><button className="iconbtn" aria-label={`Remove ${x.food.name}`} onClick={() => setItems(items.filter((y) => y.key !== x.key))}><Icon name="x" size={18} /></button></div>
          {x.question ? <button type="button" className="question" onClick={() => setPick(x)}>{x.question}</button> : null}
          <Amount item={x} onChange={(v) => upd(x.key, v)} /><MacroLine n={itemNutrients(x)} />
          {['off', 'ai'].includes(x.food.src) ? <label className="checkline"><input type="checkbox" checked={!!x.keep} onChange={(e) => upd(x.key, { keep: e.target.checked })} />Remember this food</label> : null}
          {x.food.src === 'ai' ? <button type="button" className="linkbtn" onClick={() => setEdit(x)}>Enter exact numbers</button> : null}
        </div>))}
      {foods.length && (result.from === 'photo' || result.hidden?.length) ? <><h3>Anything cooked in or poured on?</h3><div className="chips">{EXTRA.map(([l, f]) => <button type="button" key={l} className="chip" onClick={() => setItems([...items, { kind: 'food', key: newId(), food: { ...f, src: 'manual', units: [] }, qty: 1, unit: 's' }])}>+ {l}</button>)}</div></> : null}
      <h3>Add to</h3><Segmented label="Meal" options={MEALS} value={meal} onChange={setMeal} />
    </Sheet>
  );
}

function Voice({ onResult, onError }) {
  const [phase, setPhase] = useState('starting'); const [level, setLevel] = useState(0); const rec = useRef(null); const done = useRef(false);
  async function finish() { if (done.current || !rec.current) return; done.current = true; setPhase('thinking'); try { await onResult(await rec.current.stop()); } catch (e) { onError(e); } }
  useEffect(() => {
    let dead = false; let t;
    startRecording((l) => setLevel(l)).then((r) => { if (dead) { r.cancel(); return; } rec.current = r; setPhase('on'); t = setTimeout(finish, 45000); }).catch((e) => !dead && onError(e));
    return () => { dead = true; clearTimeout(t); if (!done.current) rec.current?.cancel(); };
  }, []);
  return <div className="voice">{phase === 'thinking' ? <Busy>Working out what you had</Busy> : <>
    <button type="button" className="voice__btn" style={{ '--lvl': level }} onClick={finish} disabled={phase !== 'on'} aria-label="Stop and add"><Icon name={phase === 'on' ? 'check' : 'mic'} size={44} /></button>
    <p className="voice__title">{phase === 'on' ? 'Listening. Tap when you’re done.' : 'Starting the microphone'}</p>
    <p className="muted">Say the food and how much, like “two scoops of Diesel vanilla ice cream protein powder and a banana”.</p></>}</div>;
}

export default function Log({ start = {}, onClose }) {
  const { st, store, date, toast } = useApp();
  const [meal, setMeal] = useState(start.meal); const [view, setView] = useState(start.view || 'home'); const [item, setItem] = useState(null); const [result, setResult] = useState(null); const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(''); const [err, setErr] = useState(''); const [photos, setPhotos] = useState([]); const [note, setNote] = useState('');
  const recent = useRecent();
  const home = () => { setView('home'); setErr(''); setItem(null); };
  async function run(input, label) { setErr(''); setBusy(label); try { setResult(await readFood(input, { foods: st.foods, supps: st.supps })); setView('review'); } catch (e) { setErr(errorText(e)); setView((v) => (v === 'voice' ? 'home' : v)); } finally { setBusy(''); } }
  function save(x, text) { store.setDay(date, { entries: { [newId()]: { food: x.food, qty: x.qty, unit: x.unit, meal: x.meal || meal, at: Date.now() } } }); toast(text || `Added to ${mealLabel(x.meal || meal).toLowerCase()}`); onClose(); }
  function addMeal(m) { store.setDay(date, { entries: Object.fromEntries(m.items.map((i) => [newId(), { food: i.food, qty: i.qty, unit: i.unit, meal, at: Date.now() }])) }); toast(`${m.name} added to ${mealLabel(meal).toLowerCase()}`); onClose(); }
  async function code(c) {
    setView('home'); setBusy('Looking up that barcode'); setErr('');
    try { const r = await findByBarcode(c, st.foods); if (r.food) { setItem({ food: r.food, qty: 1, unit: 's', fresh: r.fresh }); setView('portion'); } else { setDraft(r.draft); setView('form'); } } catch (e) { setErr(errorText(e)); } finally { setBusy(''); }
  }
  if (view === 'portion' && item) return <Portion start={item} meal={meal} onClose={onClose} back={home} onSave={(x) => { let { food } = x; if (item.fresh) { food = { ...food, id: newId(), src: 'mine' }; store.put('foods', food.id, food); } save({ ...x, food }); }} />;
  if (view === 'form') return <FoodForm start={draft || {}} intro={draft?.barcode ? NOT_FOUND : null} onClose={home} onSave={(f) => { store.put('foods', f.id, f); setItem({ food: f, qty: 1, unit: 's' }); setView('portion'); }} />;
  if (view === 'review' && result) return <Review result={result} meal={meal} onClose={onClose} back={home} onDone={onClose} />;
  return (
    <Sheet full title={view === 'voice' ? 'Say what you had' : view === 'scan' ? 'Scan a barcode' : view === 'photo' ? 'Photo of your meal' : 'Add food'} onClose={onClose} back={view === 'home' ? null : home}>
      {view === 'voice' ? <Voice onResult={(audio) => run({ audio }, '')} onError={(e) => { setErr(errorText(e)); setView('home'); }} />
        : view === 'scan' ? <Suspense fallback={<Busy>Getting the scanner ready</Busy>}><Scanner onCode={code} /></Suspense>
          : view === 'photo' ? <>
            <div className="photos">{photos.map((p, i) => <figure key={i}><img src={p.url} alt={`Meal photo ${i + 1}`} /><button className="iconbtn" aria-label="Remove photo" onClick={() => setPhotos(photos.filter((x) => x !== p))}><Icon name="x" size={18} /></button></figure>)}</div>
            <PhotoButton multiple className="btn wide" onFiles={(f) => setPhotos([...photos, ...f.map((file) => ({ file, url: URL.createObjectURL(file) }))].slice(0, 3))}><Icon name="camera" size={20} /> {photos.length ? 'Add another angle' : 'Take or choose a photo'}</PhotoButton>
            <Field label="Anything the photo doesn’t show? (optional)"><input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Cooked in butter, about 6 oz of chicken" /></Field>
            {err ? <Notice tone="error">{err}</Notice> : null}
            {busy ? <Busy>{busy}</Busy> : <button className="btn btn--primary wide" disabled={!photos.length} onClick={async () => { setBusy('Looking at your meal'); try { await run({ images: await Promise.all(photos.map((p) => imagePart(p.file))), note }, 'Looking at your meal'); } catch (e) { setErr(errorText(e)); setBusy(''); } }}>Estimate this meal</button>}
            <p className="muted small">Put a fork or your hand in the shot for scale. A second photo from the side helps with deep plates.</p></>
            : <>
              <Segmented label="Meal" options={MEALS} value={meal} onChange={setMeal} />
              <div className="methods">
                <button type="button" onClick={() => { setErr(''); setView('voice'); }} disabled={!aiAvailable}><Icon name="mic" size={26} />Speak</button>
                <button type="button" onClick={() => { setErr(''); setView('photo'); }} disabled={!aiAvailable}><Icon name="camera" size={26} />Photo</button>
                <button type="button" onClick={() => { setErr(''); setView('scan'); }}><Icon name="barcode" size={26} />Barcode</button>
              </div>
              {busy ? <Busy>{busy}</Busy> : null}{err ? <Notice tone="error">{err}</Notice> : null}
              <FoodSearch meals={st.meals} onMeal={addMeal} recent={recent} onPick={(p) => { setItem({ ...p, fresh: p.food.src === 'off' }); setView('portion'); }} onSentence={(text) => run({ text }, 'Working that out')} />
              <button type="button" className="linkbtn" onClick={() => { setDraft(null); setView('form'); }}>Create a food by hand</button></>}
    </Sheet>
  );
}
