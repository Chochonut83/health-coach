import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { computeTargets, dayTotals, nutrientSources, itemNutrients, weightTrend, weeklyChange, weighInDue, suggestAdjustment, overLimits, addDays, factor, describeAmount, defaultPortion, eachUnit, readCount, withUnits, unitOptions } from '../src/lib/calc.js';
import { eveningAdvice, dayFacts, proteinIdeas, medicineChecks, avoided, afternoonCheck, suppDue } from '../src/lib/coach.js';
import { scoreUsda, usdaToFood, normal, offToFood, searchMine, STARTER_FOODS, pieceFromServing } from '../src/lib/foods.js';
import { readHevyFile, parseTime, fromApi, training, activityFromWorkouts, liftProgress } from '../src/lib/hevy.js';
import { fromLines } from '../src/lib/assessment.js';
import { mergeMessages, phoneDay, activeDays, bodyFacts, hm, syncSettings, newKey } from '../src/lib/samsung.js';
import { compare, dayLog, findLinks, liftsToday, biggest } from '../src/lib/links.js';
import { addsFigures, place, sameCooking } from '../src/lib/ai.js';
import { hedge } from '../src/lib/hedge.js';
import { toUnit, microTargets } from '../src/lib/nutrients.js';

const yr = new Date().getFullYear();
const man = { sex: 'm', birthYear: yr - 40, heightCm: 180, activity: '1.55', goal: 'maintain' };
const diesel = STARTER_FOODS[0];
const E = (food, qty, meal = 'lunch', unit = 's') => ({ food, qty, unit, meal });
const day = (...es) => ({ entries: Object.fromEntries(es.map((e, i) => [`e${i}`, e])) });
const db = JSON.parse(fs.readFileSync('public/data/foods.json'));
const list = db.foods.map((f) => ({ raw: f, keys: db.keys, text: normal(f[1]) }));

describe('targets', () => {
  it('uses Mifflin-St Jeor without body fat', () => {
    const t = computeTargets(man, { weightKg: 85 });
    expect(t.meta.bmr).toBe(10 * 85 + 6.25 * 180 - 200 + 5);
    expect(t.kcal).toBe(Math.round((t.meta.bmr * 1.55) / 10) * 10);
  });
  it('uses lean mass when body fat is known', () => {
    expect(computeTargets(man, { weightKg: 85, bodyFat: 20 }).meta.bmr).toBe(Math.round(370 + 21.6 * 68));
  });
  it('macros add up to calories', () => {
    for (const goal of ['lose', 'gain', 'recomp', 'maintain']) for (const kg of [55, 85, 130]) {
      const t = computeTargets({ ...man, goal }, { weightKg: kg });
      expect(Math.abs(t.p * 4 + t.c * 4 + t.f * 9 - t.kcal)).toBeLessThan(10);
      expect(t.p).toBeGreaterThan(60); expect(t.c).toBeGreaterThanOrEqual(45);
    }
  });
  it('never goes under the calorie floor, custom or not', () => {
    const w = { sex: 'f', birthYear: yr - 60, heightCm: 152, activity: '1.2', goal: 'lose', rate: 1 };
    expect(computeTargets(w, { weightKg: 60 }).kcal).toBeGreaterThanOrEqual(1200);
    expect(computeTargets({ ...man, useCustom: true, custom: { kcal: 800 } }, { weightKg: 85 }).kcal).toBe(1500);
    expect(computeTargets({ ...man, goal: 'lose', adjust: -2000 }, { weightKg: 85 }).kcal).toBe(1500);
  });
  it('blocks a deficit when underweight or pregnant', () => {
    expect(computeTargets({ ...man, goal: 'lose' }, { weightKg: 55 }).meta.delta).toBeGreaterThanOrEqual(-5);
    expect(computeTargets({ ...man, sex: 'f', goal: 'lose', pregnant: true }, { weightKg: 85 }).meta.delta).toBeGreaterThanOrEqual(-5);
  });
  it('needs a complete profile', () => { expect(computeTargets({ sex: 'm' }, { weightKg: 80 })).toBeNull(); });
  it('iron differs by sex and age', () => { expect(microTargets('f', 30).fe).toBe(18); expect(microTargets('f', 55).fe).toBe(8); });
});

describe('portions and totals', () => {
  it('two scoops of Diesel', () => { const n = itemNutrients(E(diesel, 2)); expect(n.kcal).toBe(240); expect(n.p).toBe(48); expect(n.vc).toBeUndefined(); });
  it('grams convert through the serving weight', () => { expect(factor({ food: diesel, qty: 70, unit: 'g' })).toBe(2); });
  it('reads naturally', () => { expect(describeAmount(E(diesel, 2))).toBe('2 scoops'); expect(describeAmount(E(diesel, 70, 'x', 'g'))).toBe('70 g'); });
  it('tracks unknown vitamins instead of calling them zero', () => {
    const t = dayTotals(day(E(diesel, 2), E({ name: 'Orange', serving: { label: 'orange', g: 130 }, n: { kcal: 60, vc: 70 } }, 1)));
    expect(t.total.vc).toBe(70); expect(t.unknown.vc).toBe(1); expect(t.coverage.vc).toBeCloseTo(0.2, 2);
  });
  it('adds supplements and flags upper limits on the right basis', () => {
    const d = { ...day(E({ name: 'Seeds', serving: { label: 's' }, n: { kcal: 300, mg: 500 } }, 1)), supps: { a: { n: { mg: 200, vd: 125 }, qty: 1 } } };
    const t = computeTargets(man, { weightKg: 85 });
    const o = overLimits(dayTotals(d), t.meta.limits).map((x) => x.key);
    expect(o).toContain('vd'); expect(o).not.toContain('mg');
  });
  it('counts ingredients without a daily target and never warns about them', () => {
    const t = dayTotals({ supps: { a: { n: { coq10: 100, pqq: 10, ino: 50 }, qty: 2 } } }); expect(t.total.coq10).toBe(200); expect(t.total.pqq).toBe(20); expect(t.total.ino).toBe(100);
    expect(overLimits(t, computeTargets(man, { weightKg: 85 }).meta.limits)).toEqual([]);
  });
  it('counts niacinamide toward B3 but holds it to its own limit', () => {
    const { limits } = computeTargets(man, { weightKg: 85 }).meta; const t = (n) => dayTotals({ ...day(E({ name: 'Tuna', serving: { label: 's' }, n: { kcal: 100, b3: 10 } }, 1)), supps: { a: { n, qty: 1 } } }); const over = (n) => overLimits(t(n), limits).map((x) => x.key);
    expect(t({ b3n: 100 }).total.b3).toBe(110); expect(t({ b3n: 100 }).total.b3n).toBe(100); expect(t({}).total.b3).toBe(10);
    expect(over({ b3n: 100 })).toEqual([]); expect(over({ b3n: 600 })).toEqual(['b3n']); expect(over({ b3: 100 })).toEqual(['b3']); expect(over({ b3: 20, b3n: 100 })).toEqual([]);
  });
  it('shows which foods and supplements a nutrient came from', () => {
    const orange = { name: 'Orange', serving: { label: 'orange', g: 130 }, n: { kcal: 60, vc: 70, b3: 0.4 } }; const kiwi = { name: 'Kiwi', serving: { label: 'kiwi', g: 70 }, n: { kcal: 40, vc: 60 } };
    const d = { ...day(E(diesel, 2, 'breakfast'), E(orange, 1, 'snack'), E(kiwi, 2, 'lunch'), E({ name: 'Rice', serving: { label: 's' }, n: { kcal: 200, vc: 0 } }, 1)), supps: { a: { name: 'Vitamin C', n: { vc: 250 }, qty: 1 }, b: { name: 'B100', n: { b3n: 100 }, qty: 1 } } };
    const s = nutrientSources(d, 'vc');
    expect(s.rows.map((r) => [r.name, r.value])).toEqual([['Vitamin C', 250], ['Kiwi', 120], ['Orange', 70]]);
    expect(s.total).toBe(dayTotals(d).total.vc); expect(s.rows[0].kind).toBe('supp'); expect(s.rows[1].meal).toBe('lunch'); expect(s.rows[1].amount).toBe('2 kiwis');
    expect(s.missing.map((m) => m.name)).toEqual([diesel.name]); expect(s.rows.reduce((a, r) => a + r.share, 0)).toBeCloseTo(1, 6);
    const b3 = nutrientSources(d, 'b3'); expect(b3.total).toBeCloseTo(dayTotals(d).total.b3, 6); expect(b3.rows[0].name).toBe('B100');
    expect(nutrientSources(undefined, 'vc')).toEqual({ rows: [], missing: [], total: 0 });
  });
  it('knows when an every-second-day supplement is due', () => {
    const s = { id: 's', daily: true, every: 2 }; const days = { '2026-01-10': { supps: { s: {} } } };
    expect(suppDue(s, days, '2026-01-11')).toBe(false); expect(suppDue(s, days, '2026-01-12')).toBe(true); expect(suppDue(s, days, '2026-01-13')).toBe(true); expect(suppDue(s, {}, '2026-01-11')).toBe(true);
    expect(suppDue({ id: 's', daily: true }, days, '2026-01-11')).toBe(true); expect(suppDue({ id: 's', daily: false }, days, '2026-01-12')).toBe(false);
  });
  it('keeps medicines out of everything the coach and AI see, but still checks them for conflicts', () => {
    const supps = [{ id: 'm', name: 'Testmed', daily: true, med: true, n: {} }, { id: 'v', name: 'Vitamin Z', daily: true, n: {} }]; const targets = computeTargets(man, { weightKg: 85 });
    const facts = (taken) => dayFacts({ day: { supps: taken }, days: {}, today: '2026-01-12', targets, profile: man, foods: [], supps, weights: [] });
    expect(JSON.stringify(facts({}))).not.toContain('Testmed'); expect(facts({}).missedSupps).toEqual(['Vitamin Z']);
    const f = facts({ m: { suppId: 'm', name: 'Testmed', n: {} }, v: { suppId: 'v', name: 'Vitamin Z', n: {} }, old: { suppId: 'old', name: 'Testmed', med: true, n: {} } });
    expect(JSON.stringify(f)).not.toContain('Testmed'); expect(f.suppsTaken).toEqual(['Vitamin Z']);
    expect(medicineChecks('', [{ name: 'Warfarin', med: true, n: {} }, { name: 'K2', n: { vk: 100 } }]).length).toBe(1);
  });
  it('converts supplement units', () => { expect(toUnit('vd', 1000, 'IU')).toBe(25); expect(toUnit('mg', 0.2, 'g')).toBeCloseTo(200); expect(toUnit('b12', 1, 'mg')).toBeCloseTo(1000); expect(toUnit('ca', 5, 'IU')).toBeNull(); });
});

describe('weight', () => {
  const today = '2026-12-15';
  const series = Array.from({ length: 12 }, (_, i) => ({ date: addDays(today, -27 + i * 2), kg: 90 - i * 0.02 }));
  it('finds the weekly change', () => { expect(weeklyChange(series, today).perWeek).toBeCloseTo(-0.07, 2); expect(weeklyChange(series.slice(0, 3), today)).toBeNull(); });
  it('smooths', () => { const t = weightTrend([{ date: '2026-12-01', kg: 90 }, { date: '2026-12-02', kg: 92 }]); expect(t[1].trend).toBeLessThan(90.5); });
  it('prompts about three times a week', () => {
    let w = []; let n = 0;
    for (let i = 0; i < 28; i += 1) { const d = addDays('2026-11-02', i); if (weighInDue(w, d)) { n += 1; w = [...w, { date: d, kg: 90 }]; } }
    expect(n).toBe(12);
    expect(weighInDue([{ date: today, kg: 1 }], today)).toBe(false);
  });
  it('suggests a small calorie step only when intake matched the target', () => {
    const profile = { ...man, goal: 'lose', rate: 0.5 };
    const targets = computeTargets(profile, { weightKg: 90 });
    const mk = (k) => Object.fromEntries(Array.from({ length: 14 }, (_, i) => [addDays(today, -1 - i), day(E({ name: 'x', serving: {}, n: { kcal: k } }, 1))]));
    const a = suggestAdjustment({ profile, targets, weights: series, days: mk(targets.kcal), today });
    expect(a.status).toBe('change'); expect(a.step).toBeLessThan(0); expect(a.step).toBeGreaterThanOrEqual(-150);
    expect(suggestAdjustment({ profile, targets, weights: series, days: mk(targets.kcal + 700), today }).status).toBe('intake');
    expect(suggestAdjustment({ profile, targets, weights: series, days: {}, today })).toBeNull();
  });
});

describe('coach', () => {
  const targets = computeTargets(man, { weightKg: 85 });
  const f = (es, extra = {}) => dayFacts({ day: day(...es), days: {}, today: '2026-12-15', targets, profile: man, foods: [diesel], supps: [], weights: [{ date: '2026-12-15', kg: 85 }], ...extra });
  const meal = (k, p) => E({ name: 'm', serving: {}, n: { kcal: k, p, c: 10, f: 10 } }, 1);
  it('protein gap with room: suggests your own food first', () => {
    const a = eveningAdvice(f([meal(targets.kcal - 320, targets.p - 35)]));
    expect(a.headline).toMatch(/35 g short on protein with 320/); expect(a.tonight[0]).toMatch(/Diesel/);
  });
  it('over target: never tells you to compensate', () => {
    const a = eveningAdvice(f([meal(targets.kcal + 600, targets.p)]));
    expect(a.headline).toMatch(/600 calories over/); expect(a.tomorrow.join(' ')).toMatch(/Don’t skip meals/);
  });
  it('far under: encourages eating, not praise', () => { const a = eveningAdvice(f([meal(900, 60)])); expect(a.mood).toBe('care'); });
  it('on target', () => { expect(eveningAdvice(f([meal(targets.kcal - 50, targets.p)])).mood).toBe('good'); });
  it('respects foods you avoid', () => {
    expect(proteinIdeas({ foods: [{ ...diesel, name: 'Whey vanilla' }], gap: 30, room: 400, avoid: 'dairy, fish' }).every((x) => !/whey|yogurt|cottage|tuna/i.test(x.name))).toBe(true);
    expect(avoided('almond butter', 'nuts')).toBe(true); expect(avoided('rice', '')).toBe(false);
  });
  it('suggestions fit in the calories left', () => { expect(proteinIdeas({ foods: [diesel], gap: 60, room: 150 }).reduce((a, x) => a + x.kcal, 0)).toBeLessThanOrEqual(180); });
  it('spots the weak meal', () => {
    const days = Object.fromEntries([1, 2, 3, 4].map((i) => [addDays('2026-12-15', -i), day({ ...meal(400, 8), meal: 'breakfast' }, { ...meal(1000, 45), meal: 'lunch' }, { ...meal(1000, 45), meal: 'dinner' })]));
    expect(eveningAdvice(f([meal(targets.kcal, targets.p)], { days })).tomorrow.join(' ')).toMatch(/protein at breakfast/);
  });
  it('flags medicine combinations', () => { expect(medicineChecks('Synthroid 50', [{ name: 'Iron', n: { fe: 20 } }])).toHaveLength(1); expect(medicineChecks('', [{ name: 'Iron', n: { fe: 20 } }])).toHaveLength(0); });
  it('afternoon', () => { expect(afternoonCheck(f([meal(1200, 60)]))).toMatch(/calories left/); });
});

describe('food lookup', () => {
  const top = (q) => usdaToFood(scoreUsda(list, q)[0]);
  it.each([['banana', /^Bananas, raw/], ['chicken breast roasted', /breast/i], ['white rice cooked', /^Rice, white.*cooked/], ['large egg', /^Egg/], ['broccoli', /^Broccoli/], ['cheddar cheese', /^Cheese, cheddar/], ['almonds', /^Nuts, almonds/], ['olive oil', /^Oil, olive/], ['salmon', /salmon/i], ['oatmeal', /oat/i], ['sweet potato', /^Sweet potato/], ['apple', /^Apples, raw/], ['greek yogurt', /^Yogurt, Greek/], ['ground beef', /^Beef, ground/], ['peanut butter', /^Peanut butter, smooth style, with salt/], ['skim milk', /nonfat/]])('%s', (q, re) => { expect(top(q).name).toMatch(re); });
  it('reads Open Food Facts', () => {
    const f = offToFood({ code: '1', product_name: 'Bar', brands: 'X,Y', serving_size: '1 bar (60 g)', serving_quantity: 60, nutriments: { 'energy-kcal_100g': 400, proteins_100g: 33.3, sodium_100g: 0.5, 'vitamin-d_100g': 0.00001 } });
    expect(f.n.kcal).toBe(240); expect(f.n.p).toBeCloseTo(20, 1); expect(f.n.na).toBe(300); expect(f.n.vd).toBeCloseTo(6); expect(f.n.vc).toBeUndefined(); expect(f.brand).toBe('X');
    expect(offToFood({ product_name: 'No data', nutriments: {} })).toBeNull();
  });
  it('finds your own food from speech', () => { expect(searchMine(STARTER_FOODS, 'diesel vanilla ice cream protein powder')[0]?.id).toBe('diesel-vanilla'); });
});

describe('hevy', () => {
  const H = 'title,start_time,end_time,description,exercise_title,superset_id,exercise_notes,set_index,set_type,weight_lbs,reps,distance_miles,duration_seconds,rpe\n';
  const csv = `${H}"Push Day","14 Dec 2026, 17:05","14 Dec 2026, 17:57","good, ""strong""\nsecond line","Bench Press (Barbell)",,"",0,"warmup",95,10,,,\n"Push Day","14 Dec 2026, 17:05","14 Dec 2026, 17:57","","Bench Press (Barbell)",,"",1,"normal",185,8,,,8\n"Push Day","14 Dec 2026, 17:05","14 Dec 2026, 17:57","","Bench Press (Barbell)",,"",2,"normal",185,7,,,9\n"Push Day","14 Dec 2026, 17:05","14 Dec 2026, 17:57","","Plank",,"",0,"normal",,,,60,\n"Pull Day","12 Dec 2026, 09:00","12 Dec 2026, 09:45","","Pull Up",,"",0,"normal",,8,,,\n`;
  it('reads an export', () => {
    const [a, b] = readHevyFile(csv); expect(a).toMatchObject({ title: 'Push Day', date: '2026-12-14', minutes: 52, sets: 3, id: '2026-12-14-1705' });
    expect(a.exercises[0].sets).toBe(2); expect(a.exercises[0].kg).toBeCloseTo(83.9, 1); expect(a.exercises[0].reps).toBe(8); expect(b.title).toBe('Pull Day');
  });
  it('reads every date style Hevy has used', () => {
    for (const [s, h] of [['18 Nov 2026, 18:22', 18], ['Nov 18, 2026, 6:22 PM', 18], ['2026-11-18 18:22:00', 18], ['Nov 18, 2026, 12:22 AM', 0], ['Nov 18, 2026, 12:22 PM', 12]]) { const d = parseTime(s); expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()]).toEqual([2026, 10, 18, h, 22]); }
  });
  it('rejects the wrong file kindly', () => { expect(() => readHevyFile('date,weight_kg,fat_percent\n1,2,3')).toThrow(/measurements/); expect(() => readHevyFile('a,b\n1,2')).toThrow(/Export Workouts/); });
  it('file and API give the same workout id', () => {
    const t = new Date(2026, 11, 14, 17, 5); const w = fromApi({ title: 'Push Day', start_time: t.toISOString(), end_time: new Date(t.getTime() + 52 * 60000).toISOString(), exercises: [{ title: 'Bench Press (Barbell)', sets: [{ type: 'normal', weight_kg: 84, reps: 8 }] }] });
    expect(w.id).toBe(readHevyFile(csv)[0].id); expect(w.volume).toBe(672);
  });
  it('drives training insight', () => {
    const today = '2026-12-15'; const ws = Array.from({ length: 16 }, (_, i) => ({ id: `${i}`, date: addDays(today, -i * 3), at: 0, sets: 10, minutes: 50, title: 'Lift', exercises: [{ name: 'Squat', sets: 3, kg: 100 - i, reps: 5 }] }));
    const t = training(ws, today); expect(t.today.title).toBe('Lift'); expect(t.week).toBe(3); expect(t.perWeek).toBeGreaterThan(2); expect(activityFromWorkouts(4, '1.375')).toBe('1.55'); expect(activityFromWorkouts(4, '1.55')).toBeNull(); expect(activityFromWorkouts(null, '1.2')).toBeNull();
    expect(liftProgress(ws, today)[0].pct).toBeGreaterThan(0);
    const targets = computeTargets(man, { weightKg: 85 }); const f = dayFacts({ day: day(E({ name: 'm', serving: {}, n: { kcal: targets.kcal - 300, p: targets.p - 40 } }, 1)), days: {}, today, targets, profile: man, foods: [diesel], supps: [], weights: [], workouts: ws });
    expect(eveningAdvice(f).tonight.join(' ')).toMatch(/trained today \(Lift, 50 minutes\)/);
  });
});

describe('asking several AI models', () => {
  const wait = (ms, v, bad) => () => new Promise((ok, no) => { setTimeout(() => (bad ? no(new Error(v)) : ok(v)), ms); });
  it('does not wait for a stuck model', async () => { const t = Date.now(); expect(await hedge([wait(3000, 'slow'), wait(10, 'fast')], { stagger: 40 })).toBe('fast'); expect(Date.now() - t).toBeLessThan(500); });
  it('uses the first model alone when it is quick', async () => { let n = 0; await hedge([wait(5, 'a'), () => { n += 1; }], { stagger: 50 }); await wait(80)(); expect(n).toBe(0); });
  it('moves on straight away after a failure', async () => { const t = Date.now(); expect(await hedge([wait(5, 'x', true), wait(5, 'b')], { stagger: 5000 })).toBe('b'); expect(Date.now() - t).toBeLessThan(300); });
  it('fails only when everything has failed, and stops on a fatal error', async () => {
    await expect(hedge([wait(5, 'x', true), wait(5, 'y', true)], { stagger: 1 })).rejects.toThrow(); let n = 0;
    await expect(hedge([wait(5, 'denied', true), () => { n += 1; }], { stagger: 1000, isFatal: (e) => e.message === 'denied' })).rejects.toThrow('denied'); expect(n).toBe(0);
  });
});

describe('counting by the piece', () => {
  const get = (q) => usdaToFood(scoreUsda(list, q)[0]); const grams = (p) => factor(p) * p.food.serving.g;
  const one = (q) => defaultPortion(get(q), readCount(q));
  it('1 large banana', () => { const p = one('1 large banana'); expect(p.food.name).toMatch(/^Bananas, raw/); expect(describeAmount(p)).toBe('1 large'); expect(grams(p)).toBeCloseTo(136); expect(itemNutrients(p).kcal).toBeCloseTo(121, 0); });
  it.each([['banana', 118], ['apple', 182], ['2 small apples', 298], ['large egg', 50], ['3 eggs', 150], ['avocado', 136], ['orange', 131], ['large baked potato', 299], ['medium tomato', 123], ['carrot', 61], ['onion', 110], ['peach', 150], ['mango', 275], ['large cucumber', 301], ['pear', 178], ['zucchini', 196], ['kiwi', 69], ['large strawberries', 18], ['2 slices whole wheat bread', 64], ['red pepper', 119], ['half avocado', 68], ['clove garlic', 3], ['6 cherry tomatoes', 102], ['3 strips bacon', 35]])('%s', (q, g) => { expect(Math.round(grams(one(q)))).toBe(g); });
  it('photos keep the portion that was seen', () => { const b = get('banana'); const c = get('chicken breast'); const P = (f, grams) => place(f, { unit: 'piece', size: 'medium', grams, photo: true }, 1); expect(describeAmount(P(b, 140))).toBe('1 large'); expect(describeAmount(P(c, 80))).toBe('80 g'); expect(describeAmount(place(b, { unit: 'banana', size: 'large', grams: 120 }, 1))).toBe('1 large'); expect(describeAmount(place(b, { unit: 'g', size: 'none', grams: 50 }, 50))).toBe('50 g'); });
  it('does not mix up cooking methods', () => { expect(sameCooking('Hard boiled egg', 'scrambled eggs')).toBe(false); expect(sameCooking('Hard boiled egg', 'egg')).toBe(true); expect(sameCooking('Grilled chicken', 'grilled chicken breast')).toBe(true); });
  it('meat and fish open cooked', () => { for (const q of ['steak', 'salmon', 'chicken breast', 'scrambled eggs']) expect(get(q).name).toMatch(/cooked/); });
  it('every common fruit and vegetable can be counted', () => { for (const q of ['apple', 'banana', 'orange', 'pear', 'peach', 'plum', 'nectarine', 'mango', 'kiwi', 'grapefruit', 'lemon', 'lime', 'strawberries', 'grapes', 'blueberries', 'raspberries', 'cherries', 'pineapple', 'watermelon', 'cantaloupe', 'avocado', 'tomato', 'potato', 'sweet potato', 'carrot', 'onion', 'cucumber', 'zucchini', 'red pepper', 'corn', 'broccoli', 'cauliflower', 'celery', 'mushroom', 'asparagus', 'eggplant', 'beets', 'radishes', 'cabbage', 'lettuce', 'brussels sprouts', 'green beans', 'garlic', 'parsnips', 'tangerine', 'apricot', 'fig', 'papaya']) expect(unitOptions(get(q)).some((u) => u.k > 0), `${q} -> ${get(q).name}`).toBe(true); });
  it('size order always makes sense', () => { for (const f of list) { const s = f.raw[3].filter((u) => u[2] === 2).map((u) => u[1]); expect(s, f.raw[1]).toEqual([...s].sort((a, b) => a - b)); } });
  it('adding sizes never changes a saved portion', () => { const old = { name: 'Banana', serving: { g: 100 }, units: [{ label: '1 cup, mashed', g: 225 }], n: { kcal: 89 } }; const e = { food: withUnits(old, get('banana').units), qty: 1, unit: 'u0' }; expect(itemNutrients(e).kcal).toBeCloseTo(200, 0); expect(describeAmount(e)).toBe('1 cup, mashed'); expect(eachUnit(e.food, 'large').g).toBe(136); });
  it('reads counts', () => { expect(readCount('2 large bananas')).toEqual({ qty: 2, size: 'large' }); expect(readCount('2% milk').qty).toBeUndefined(); expect(readCount('half an avocado').qty).toBe(0.5); expect(readCount('100 g rice').qty).toBeUndefined(); });
  it('works out one piece from a package serving', () => { expect(pieceFromServing('2 slices (75 g)', 75)).toEqual([{ label: 'slice', g: 37.5, k: 1 }]); expect(pieceFromServing('10 crackers (30 g)', 30)[0].g).toBe(3); expect(pieceFromServing('3/4 cup (175 g)', 175)).toEqual([]); });
  it('plurals', () => { const f = (label, qty, k = 1) => describeAmount({ food: { serving: { g: 100 }, units: [{ label, g: 10, k }] }, qty, unit: 'u0' }); expect([f('berry', 3), f('leaf', 2), f('large', 2, 2), f('cup, sliced', 2, 0), f('slice', 1), f('each', 4)]).toEqual(['3 berries', '2 leaves', '2 large', '2 cups, sliced', '1 slice', '4 each']); });
});

describe('assessment lines', () => {
  const L = (field, value, unit = '', label = field) => ({ field, value, unit, label });
  it('converts units itself', () => { const a = fromLines([L('weight', 180, 'lb'), L('body_fat_percent', 20, '%'), L('lean_mass', 144, 'lbs'), L('height', 71, 'in'), L('waist', 0.9, 'm')]); expect(a).toMatchObject({ weightKg: 81.65, bodyFat: 20, leanKg: 65.32, heightCm: 180.34, waistCm: 90 }); });
  it('leaves impossible readings blank and keeps the first of duplicates', () => { const a = fromLines([L('body_fat_percent', 200, '%'), L('weight', 82, 'kg'), L('weight', 90, 'kg'), L('lean_mass', 95, 'kg'), L('resting_heart_rate', 61, 'bpm')]); expect(a).toEqual({ weightKg: 82, restingHr: 61 }); });
  it('keeps other results as notes', () => { expect(fromLines([L('other', 48, 'kg', 'Grip strength')]).highlights).toEqual(['Grip strength 48 kg']); });
});

describe('samsung health', () => {
  const T = (d, h, m = 0) => new Date(2026, 11, d, h, m).getTime(); const iso = (d, h, m) => new Date(T(d, h, m)).toISOString(); const S = (id) => ({ id, data_origin: 'com.sec.android.app.shealth' });
  const ex = (id, type, d, h, m, mins, o) => ({ type: String(type), start_time: iso(d, h, m), end_time: new Date(T(d, h, m) + mins * 60000).toISOString(), duration_seconds: mins * 60, metadata: { id, data_origin: o || 'com.sec.android.app.shealth' } });
  const env = { timestamp: iso(15, 12), app_version: '1.9.39' }; const merge = (...m) => mergeMessages([], m.map((x) => ({ ...env, ...x }))).changed; const of = (days, d) => days.find((x) => x.date === d);
  const hevy = [{ date: '2026-12-15', at: T(15, 17, 5), minutes: 52, title: 'Push Day', sets: 8, exercises: [] }];
  it('daily step totals replace each other, never add up', () => { const d = merge({ steps: [{ count: 4000, start_time: iso(15, 0), end_time: iso(15, 12) }] }, { steps: [{ count: 9120, start_time: iso(15, 0), end_time: iso(15, 21) }] }); expect(phoneDay(of(d, '2026-12-15')).steps).toBe(9120); });
  it('raw steps from two apps are not added together', () => { const d = merge({ steps: [{ count: 3000, start_time: iso(15, 9), end_time: iso(15, 10), metadata: S('a') }, { count: 2900, start_time: iso(15, 9), end_time: iso(15, 10), metadata: { id: 'b', data_origin: 'com.google.android.apps.fitness' } }] }); expect(phoneDay(of(d, '2026-12-15')).steps).toBe(3000); });
  it('never doubles a lifting session', () => {
    const d = of(merge({ exercise: [ex('lift', 70, 15, 17, 3, 55), ex('copy', 70, 15, 17, 5, 52, 'com.hevy'), ex('odd', 0, 15, 17, 10, 40), ex('run', 56, 15, 7, 0, 30), ex('walk', 79, 15, 12, 30, 25)] }), '2026-12-15');
    const v = phoneDay(d, hevy); expect(v.moves.map((x) => x.name)).toEqual(['Run', 'Walk']); expect(v.skipped).toHaveLength(1); expect(v.cardio).toBe(55); expect(Object.keys(d.moves)).not.toContain('copy');
    const before = phoneDay(d, []); expect(before.moves.map((x) => x.name)).toEqual(['Run', 'Walk', 'Weight training']); // shown until Hevy arrives, then gone
  });
  it('drops lifting on a Hevy day even when the clock times disagree', () => { const d = of(merge({ exercise: [ex('x', 81, 15, 9, 0, 45)] }), '2026-12-15'); expect(phoneDay(d, hevy).moves).toHaveLength(0); });
  it('keeps real cardio done after lifting', () => { const d = of(merge({ exercise: [ex('t', 57, 15, 18, 0, 20)] }), '2026-12-15'); expect(phoneDay(d, hevy).moves.map((x) => x.name)).toEqual(['Treadmill run']); });
  it('the same walk from two apps counts once', () => { const d = of(merge({ exercise: [ex('a', 79, 15, 12, 0, 30), ex('b', 79, 15, 12, 1, 29, 'com.google.android.apps.fitness')] }), '2026-12-15'); expect(phoneDay(d).moves).toHaveLength(1); });
  it('sleep belongs to the morning you wake up, without time awake', () => {
    const st = (stage, min) => ({ stage: String(stage), duration_seconds: min * 60 }); const d = merge({ sleep: [{ session_end_time: iso(15, 6, 30), duration_seconds: 7.5 * 3600, stages: [st(1, 30), st(5, 80), st(6, 95), st(4, 245)], metadata: S('n') }] });
    const v = phoneDay(of(d, '2026-12-15')).sleep; expect(v).toMatchObject({ min: 420, deep: 80, rem: 95, naps: 0 }); expect(hm(v.min)).toBe('7 h');
  });
  it('resends, edits, deletions, tests and junk are safe', () => {
    const a = ex('r', 56, 15, 7, 0, 30); const d1 = merge({ exercise: [a] }, { exercise: [a] }, { exercise: [ex('r', 56, 15, 7, 0, 35)] }); expect(Object.values(of(d1, '2026-12-15').moves)).toHaveLength(1); expect(phoneDay(of(d1, '2026-12-15')).moves[0].min).toBe(35);
    const d2 = mergeMessages(d1, [{ ...env, deleted: [{ type: 'exercise', id: 'r' }] }]).changed; expect(phoneDay(d2[0]).moves).toHaveLength(0);
    const t = mergeMessages([], [{ ...env, test: true, steps: [{ count: 99999, start_time: iso(15, 0), end_time: iso(15, 1) }] }]); expect(t).toEqual({ changed: [], test: true });
    expect(mergeMessages([], [null, 'x', { steps: 'no' }, { ...env, steps: [{ count: -5, start_time: 'bad' }], sleep: [{}], exercise: { 0: ex('o', 8, 15, 8, 0, 40) } }]).changed[0].moves.o.min).toBe(40);
  });
  it('feeds the coach without adding calories', () => {
    const recs = merge(...Array.from({ length: 6 }, (_, i) => ({ steps: [{ count: 9000, start_time: iso(14 - i, 0), end_time: iso(14 - i, 23) }] })), { steps: [{ count: 2000, start_time: iso(15, 0), end_time: iso(15, 21) }], sleep: [{ session_end_time: iso(15, 6), duration_seconds: 5.5 * 3600, metadata: S('n') }], exercise: [ex('run', 56, 15, 7, 0, 30)] });
    expect(bodyFacts(recs, [], '2026-12-15')).toMatchObject({ steps: 2000, avgSteps: 9000, sleepMin: 330, cardio: ['Run, 30 min'] }); expect(activeDays(recs, [])).toHaveLength(1);
    const targets = computeTargets(man, { weightKg: 85 }); const f = dayFacts({ day: day(E({ name: 'm', serving: {}, n: { kcal: targets.kcal, p: targets.p } }, 1)), days: {}, today: '2026-12-15', targets, profile: man, foods: [], supps: [], weights: [], phone: recs }); const a = eveningAdvice(f);
    expect(a.tonight.join(' ')).toMatch(/slept 5 h 30 min/); expect(a.tomorrow.join(' ')).toMatch(/2,000 steps today, against your usual 9,000/); expect(f.target.kcal).toBe(targets.kcal);
  });
  it('settings file matches what the sync app imports', () => { const k = newKey(); expect(k).toMatch(/^[0-9a-f]{48}$/); const s = JSON.parse(syncSettings(`https://x/inbox/${k}.json`)); expect(s.webhookConfigs[0].url).toContain(k); expect(s.enabledDataTypes).toEqual(['STEPS', 'SLEEP', 'EXERCISE']); expect(s.syncIntervalMinutes).toBe(180); });
});

describe('linking food, sleep, training and weight', () => {
  const today = '2026-12-15'; const targets = computeTargets({ ...man, goal: 'lose' }, { weightKg: 85 }); const back = (n) => addDays(today, -n);
  const eat = (kcal, p = 150, extra = {}) => ({ entries: { a: { food: { name: 'Plate', serving: { label: 'plate' }, n: { kcal, p, c: 100, f: 50 } }, qty: 1, unit: 's', meal: 'lunch', at: 1 } }, ...extra });
  const night = (date, min, steps) => ({ date, steps: steps ?? null, raw: {}, moves: {}, sleep: { x: { start: 0, end: min * 60000, min, deep: 60, rem: 80, src: 's' } } }); const wob = (i) => ((i * 37) % 90) - 45;
  const run = (o) => findLinks({ log: dayLog({ days: {}, workouts: [], phone: [], targets, today, ...o }), targets, workouts: o.workouts || [], assessments: o.assessments || [], profile: { goal: 'lose', ...o.profile }, today });
  const wk = (n, kg, vol = 5000, title = 'Push') => ({ id: `w${n}`, date: back(n), at: Date.parse(back(n)), title, minutes: 50, sets: 6, volume: vol, exercises: [{ name: 'Bench Press', sets: 3, kg, reps: 8 }, { name: 'Row', sets: 3, kg, reps: 8 }] });
  it('finds eating more after short nights, and stays quiet when it is just noise', () => {
    const days = {}; const phone = []; const flat = {}; for (let i = 1; i <= 20; i += 1) { const short = i % 3 === 0; days[back(i)] = eat((short ? 2650 : 2200) + wob(i)); flat[back(i)] = eat(2300 + wob(i) * 6); phone.push(night(back(i), short ? 330 : 450)); }
    const l = run({ days, phone }); expect(l.map((x) => x.id)).toContain('sleep-food'); expect(l.find((x) => x.id === 'sleep-food').text).toMatch(/about 2,6\d\d calories, against 2,2\d\d/);
    expect(run({ days: flat, phone }).map((x) => x.id)).not.toContain('sleep-food'); expect(run({ days: Object.fromEntries(Object.entries(days).slice(0, 8)), phone }).map((x) => x.id)).not.toContain('sleep-food');
  });
  it('ignores today, which isn’t finished', () => { const days = {}; for (let i = 0; i <= 12; i += 1) days[back(i)] = eat(2200 + wob(i)); days[today] = eat(9000); expect(run({ days }).length).toBe(0); });
  it('compare needs four days on each side and a real gap', () => { expect(compare([1, 2, 3], [9, 9, 9, 9], 1)).toBeNull(); expect(compare([10, 11, 10, 11], [20, 21, 20, 21], 5).diff).toBe(-10); expect(compare([0, 100, 0, 100], [20, 120, 20, 120], 5)).toBeNull(); });
  it('stalled lifts point at low protein; rising lifts are praised', () => {
    const days = {}; for (let i = 1; i <= 25; i += 1) days[back(i)] = eat(2200 + wob(i), 100); const flat = [60, 50, 40, 20, 10, 3].map((n) => wk(n, 80)); const t = run({ days, workouts: flat }).find((x) => x.id === 'lifts').text; expect(t).toMatch(/Bench Press and Row haven’t moved up.*Protein has averaged 100 g/);
    const up = [60, 50, 40, 20, 10, 3].map((n) => wk(n, n > 28 ? 80 : 86)); expect(run({ days: {}, workouts: up }).find((x) => x.id === 'lifts').text).toMatch(/strength is up about 7%/);
  });
  it('compares today’s lifts with last time and spots a best', () => { const l = liftsToday([wk(20, 80), wk(8, 82), wk(0, 90)], today, 'lb'); expect(l[0]).toMatchObject({ name: 'Bench Press', top: '198.4 lb for 8', last: '180.8 lb for 8', best: true }); expect(liftsToday([wk(8, 82), wk(0, 90)], today)[0].best).toBe(false); });
  it('reads a change between assessments', () => { const t = run({ assessments: [{ date: '2026-10-20', bodyFat: 24.1, leanKg: 70 }, { date: '2026-12-01', bodyFat: 22.5, leanKg: 69 }] }).find((x) => x.id === 'scan').text; expect(t).toMatch(/24.1% to 22.5%/); expect(t).toMatch(/fell by 2.2 lb.*protect protein/); });
  it('the coach sees typed-in activity, foods, lifts and weight, but never medicines', () => {
    const days = { [today]: eat(targets.kcal, targets.p, { activity: { steps: 7000, minutes: 35, note: 'Bike' } }) }; const f = dayFacts({ day: days[today], days, today, targets, profile: { ...man, goal: 'lose', meds: 'warfarin' }, foods: [], supps: [], weights: [{ date: back(1), kg: 85 }], workouts: [wk(1, 80)], phone: [], assessments: [{ date: '2026-12-01', bodyFat: 22 }] });
    expect(f.body).toMatchObject({ steps: 7000, cardio: ['Bike, 35 min'] }); expect(f.foods[0]).toMatchObject({ food: 'Plate', meal: 'lunch' }); expect(f.weight.trend).toBe('187.4 lb'); expect(f.assessment.bodyFat).toBe(22); expect(f.training.week).toBe(2); expect(f.lastTwoWeeks.pop()).toMatchObject({ steps: 7000, cardioMin: 35 });
    expect(JSON.stringify(f)).not.toMatch(/warfarin/i); expect(eveningAdvice(f).tonight.join(' ')).toMatch(/cardio in today \(Bike, 35 min\)/); expect(f.target.kcal).toBe(targets.kcal);
  });
  it('names the food behind a high number', () => { const x = [{ food: 'Soup', na: 1800 }, { food: 'Bread', na: 300 }]; expect(biggest(x, 'na', 2100, 0.3)).toEqual({ name: 'Soup', v: 1800 }); expect(biggest(x, 'na', 9000, 0.3)).toBeNull(); });
  it('throws out AI rewrites with figures the app didn’t give', () => { const g = [{ kcal: 1200, steps: 8021 }, '2,000 calories']; expect(addsFigures({ a: 'You have 2,000 calories and 8,021 steps' }, g)).toBe(false); expect(addsFigures({ a: 'Add 20 g protein' }, g)).toBe(true); expect(addsFigures({ a: 'Walk for 15 minutes' }, g)).toBe(false); });
});
