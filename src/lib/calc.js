// All the arithmetic: portions, daily totals, targets, weight trend.
import { KEYS, microTargets, upperLimits, SODIUM_LIMIT } from './nutrients.js';

export const LB = 0.45359237;
export const KCAL_PER_KG = 7700;

// ---------------------------------------------------------------- dates
export function dayKey(d = new Date()) {
  const p = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
export const keyToDate = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d, 12); };
export function addDays(k, n) { const d = keyToDate(k); d.setDate(d.getDate() + n); return dayKey(d); }
export const daysBetween = (a, b) => Math.round((keyToDate(b) - keyToDate(a)) / 86400000);

// ---------------------------------------------------------------- portions
// food: { name, brand, serving: { label, g|null }, units: [{ label, g }], n: {per 1 serving} }
// item: { food, qty, unit }   unit = 's' (serving) | 'g' | 'u0', 'u1'...
// A unit's `k` says what it is: 2 = a size of one whole item, 1 = one piece, 0 or missing = a measure.
const PIECE = /^(each|\d* ?(slice|piece|egg|bar|cookie|cracker|bagel|muffin|roll|bun|wrap|tortilla|patty|fillet|link|sausage|wing|breast|thigh|drumstick|scoop|capsule|packet|stick|waffle|pancake|apple|banana|orange|potato|tomato)s?)\b/i;
export function unitOptions(food) {
  const out = [{ id: 's', label: food.serving?.label || 'serving', g: food.serving?.g ?? null, k: PIECE.test(food.serving?.label || '') ? 1 : 0 }];
  if (food.serving?.g) {
    (food.units || []).forEach((u, i) => out.push({ id: `u${i}`, label: u.label, g: u.g, k: u.k || 0, est: u.est }));
    out.push({ id: 'g', label: food.liquid ? 'ml' : 'g', g: 1, k: -1 });
  }
  return out;
}

/** Add units a food doesn't have yet. Always at the end, so portions already saved keep pointing at the right one. */
export function withUnits(food, extra = []) {
  const have = new Set((food.units || []).map((u) => u.label)); const add = extra.filter((u) => u.g > 0 && !have.has(u.label));
  return add.length ? { ...food, units: [...(food.units || []), ...add] } : food;
}

/** The unit people mean by "one": a medium apple, a large egg, a slice of bread. */
export function eachUnit(food, size) {
  const list = unitOptions(food).filter((u) => u.k > 0 && u.g); const by = (f) => list.find(f);
  if (size) { const hit = by((u) => u.label === size) || by((u) => u.label.startsWith(`${size} `) && !/slice|strip|wedge|leaf|ring/.test(u.label)); if (hit) return hit; }
  if (/^egg\b/i.test(food.usda || food.name)) { const l = by((u) => u.label === 'large'); if (l) return l; }
  return by((u) => u.label === 'medium') || by((u) => u.label === 'each') || by((u) => u.k === 2) || by((u) => /^medium (?!slice|strip|wedge|leaf|ring)/.test(u.label)) || by((u) => !/slice|strip|wedge|leaf|ring|tip|ball|half/.test(u.label)) || by((u) => u.label === 'slice') || list[0] || null;
}

/** How a food opens when picked: one of it if it comes in pieces worth counting, otherwise a cup or 100 g. */
export function defaultPortion(food, { qty, size } = {}) {
  const opts = unitOptions(food); const each = eachUnit(food, size); const explicit = size || qty;
  // Nobody eats one blueberry or a whole watermelon: open those on a slice or a cup unless a count was typed.
  if (each && (explicit || (each.g >= 15 && each.g <= 300 && !/strip|stick|chip/.test(each.label)) || /^(clove|slice)/.test(each.label))) return { food, qty: qty || 1, unit: each.id };
  const m = (each?.g > 300 && opts.find((u) => u.k > 0 && /^(slice|medium wedge|wedge)/.test(u.label))) || opts.find((u) => u.k === 0 && u.id !== 's');
  const oz = opts.find((u) => u.label === 'oz'); const title = food.usda || food.name;
  if (oz && !explicit && /^(nuts|fish|beef|pork|chicken|turkey|lamb|veal|crustaceans)\b/i.test(title)) return { food, qty: /^nuts/i.test(title) ? 1 : 3, unit: oz.id };
  return m ? { food, qty: qty || 1, unit: m.id } : { food, qty: food.src === 'usda' ? 100 : qty || 1, unit: food.src === 'usda' ? 'g' : 's' };
}

/** "2 large bananas" -> { qty: 2, size: 'large' } */
export function readCount(text) {
  const t = ` ${String(text).toLowerCase()} `; const WORDS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, half: 0.5 };
  const n = t.match(/^ (\d+(?:\.\d+)?|½|a|an|one|two|three|four|five|six|half)(?: an?)? (?!%|g |ml |oz |cups? |tbsp |tsp )/); const size = / (cherry|grape) tomato/.test(t) ? 'cherry' : t.match(/ (extra large|extra small|small|medium|large|jumbo) /)?.[1];
  return { qty: n ? (n[1] === '½' ? 0.5 : WORDS[n[1]] ?? Number(n[1])) : undefined, size };
}

const plural = (w) => (/(s|x|ch|sh)$/.test(w) ? `${w}es` : /[^aeiou]y$/.test(w) ? `${w.slice(0, -1)}ies` : /leaf$|loaf$|half$/.test(w) ? `${w.slice(0, -1)}ves` : /(potato|tomato)$/.test(w) ? `${w}es` : `${w}s`);

export function factor(item) {
  const { food, qty, unit } = item;
  const q = Number(qty) || 0;
  if (!unit || unit === 's') return q;
  const sg = food.serving?.g;
  if (!sg) return q;
  const g = unitOptions(food).find((u) => u.id === unit)?.g;
  return g ? (q * g) / sg : q;
}

export function itemNutrients(item) {
  const k = factor(item);
  const out = {};
  for (const key of KEYS) if (item.food.n?.[key] != null) out[key] = item.food.n[key] * k;
  return out;
}

export function itemGrams(item) {
  return item.food.serving?.g ? factor(item) * item.food.serving.g : null;
}

export function describeAmount(item) {
  const u = unitOptions(item.food).find((x) => x.id === (item.unit || 's'));
  const q = Number(item.qty) || 0;
  const label = u?.label || 'serving';
  if (u?.id === 'g') return `${round(q, 0)} ${label}`;
  // Older entries saved labels such as "1 cup, sliced": "2 × 1 cup, sliced" reads better than "2 1 cup, sliceds".
  if (/^\d/.test(label)) return q === 1 ? label : `${round(q, 2)} × ${label}`;
  if (q === 1 || u?.k === 2 || /^each$|\b(ml|g|oz|lb|tsp|tbsp)\b/.test(label)) return `${round(q, 2)} ${label}`;
  if (q < 1) return `${round(q, 2)} ${label}`;
  const [head, ...rest] = label.split(',');
  return `${round(q, 2)} ${/s$/.test(head) ? head : plural(head)}${rest.length ? `,${rest.join(',')}` : ''}`;
}

export const round = (v, dp = 0) => Number((v ?? 0).toFixed(dp));

export function sum(list) {
  const out = {};
  for (const n of list) for (const k of KEYS) if (n?.[k] != null) out[k] = (out[k] || 0) + n[k];
  return out;
}

/** Totals for a day, with how much of the day's food has data for each nutrient. */
export function dayTotals(day) {
  const entries = Object.values(day?.entries || {});
  const supps = Object.values(day?.supps || {});
  const foodN = entries.map(itemNutrients);
  const food = sum(foodN);
  const supp = sum(supps.map((s) => {
    const o = {}; for (const k of KEYS) if (s.n?.[k] != null) o[k] = s.n[k] * (s.qty ?? 1); return o;
  }));
  const total = sum([food, supp]);
  if (total.b3n != null) total.b3 = (total.b3 || 0) + total.b3n; // niacinamide is B3 too; only its upper limit differs
  // Coverage: the share of foods (weighted by calories, min weight 20) that list this nutrient.
  const coverage = {}; const unknown = {};
  const w = foodN.map((n) => Math.max(n.kcal || 0, 20));
  const all = w.reduce((a, b) => a + b, 0);
  for (const k of KEYS) {
    let known = 0; unknown[k] = 0;
    foodN.forEach((n, i) => { if (n[k] != null) known += w[i]; else unknown[k] += 1; });
    coverage[k] = all ? known / all : (supp[k] != null ? 1 : 0);
  }
  const byMeal = {};
  entries.forEach((e, i) => { byMeal[e.meal] = sum([byMeal[e.meal] || {}, foodN[i]]); });
  return { food, supp, total, coverage, unknown, byMeal, count: entries.length, suppCount: supps.length };
}

/**
 * Where one nutrient came from on a day: each food and supplement that gave some, largest first,
 * and the foods that don't list it. B3 includes niacinamide, as in the day's total.
 */
export function nutrientSources(day, key) {
  const keys = key === 'b3' ? ['b3', 'b3n'] : [key];
  const pick = (n, k = 1) => keys.reduce((a, x) => (n?.[x] != null ? (a ?? 0) + n[x] * k : a), null);
  const rows = []; const missing = [];
  for (const [id, e] of Object.entries(day?.entries || {})) {
    const v = pick(itemNutrients(e));
    if (v == null) missing.push({ id, name: e.food.name, meal: e.meal });
    else if (v > 0) rows.push({ id, kind: 'food', name: e.food.name, meal: e.meal, amount: describeAmount(e), at: e.at || 0, value: v });
  }
  for (const [id, s] of Object.entries(day?.supps || {})) {
    const v = pick(s.n, s.qty ?? 1);
    if (v > 0) rows.push({ id, kind: 'supp', name: s.name || 'Supplement', amount: (s.qty ?? 1) === 1 ? '' : `× ${s.qty}`, at: s.at || 0, value: v });
  }
  rows.sort((a, b) => b.value - a.value || a.at - b.at);
  const total = rows.reduce((a, r) => a + r.value, 0);
  return { rows: rows.map((r) => ({ ...r, share: total ? r.value / total : 0 })), missing, total };
}

// ---------------------------------------------------------------- targets
export const ACTIVITY = [
  ['1.2', 'Mostly sitting', 'Desk job, little exercise'],
  ['1.375', 'Lightly active', 'Exercise 1 to 3 days a week'],
  ['1.55', 'Moderately active', 'Exercise 3 to 5 days a week'],
  ['1.725', 'Very active', 'Hard exercise 6 to 7 days a week'],
  ['1.9', 'Extremely active', 'Physical job plus training'],
];

export const GOALS = {
  lose: { label: 'Lose fat', rates: [0.25, 0.5, 0.75, 1], def: 0.5, protein: 1.8, sign: -1 },
  recomp: { label: 'Lose fat and build muscle', rates: [0, 0.25], def: 0.25, protein: 2.0, sign: -1 },
  maintain: { label: 'Maintain weight', rates: [0], def: 0, protein: 1.6, sign: 0 },
  gain: { label: 'Build muscle', rates: [0.1, 0.25, 0.5], def: 0.25, protein: 1.8, sign: 1 },
};

export function ageFrom(birthYear, now = new Date()) { return birthYear ? now.getFullYear() - birthYear : null; }
export const bmi = (kg, cm) => kg / (cm / 100) ** 2;
export const calorieFloor = (sex) => (sex === 'f' ? 1200 : 1500);

/**
 * Daily targets from the profile and latest measurements.
 * Returns null until the profile has enough to work with.
 */
export function computeTargets(profile, { weightKg, bodyFat } = {}) {
  const { sex, heightCm, activity, goal = 'maintain', adjust = 0, pregnant } = profile || {};
  const age = ageFrom(profile?.birthYear);
  if (!sex || !heightCm || !activity || !weightKg || !age) return null;
  const notes = [];
  const g = GOALS[goal] || GOALS.maintain;
  const useLean = bodyFat != null && bodyFat > 3 && bodyFat < 65;
  const lean = useLean ? weightKg * (1 - bodyFat / 100) : null;
  const bmr = useLean
    ? 370 + 21.6 * lean // Katch-McArdle
    : 10 * weightKg + 6.25 * heightCm - 5 * age + (sex === 'f' ? -161 : 5); // Mifflin-St Jeor
  const tdee = bmr * Number(activity);
  const b = bmi(weightKg, heightCm);
  let rate = profile.rate ?? g.def;
  if (!g.rates.includes(rate)) rate = g.def;
  let delta = g.sign * ((rate / 100) * weightKg * KCAL_PER_KG) / 7;
  if (delta < 0 && pregnant) { delta = 0; notes.push('Weight-loss targets are switched off while pregnant or breastfeeding. Ask your care provider what is right for you.'); }
  if (delta < 0 && b < 18.5) { delta = 0; notes.push('Your weight is already low for your height, so this is set to maintain instead of lose.'); }
  if (delta < -0.25 * tdee) { delta = -0.25 * tdee; notes.push('The deficit is capped at 25% below maintenance.'); }
  let kcal = tdee + delta + (pregnant ? Math.max(0, adjust) : adjust);
  const floor = calorieFloor(sex);
  if (kcal < floor) { kcal = floor; notes.push(`Calories stop at ${floor.toLocaleString('en-CA')} a day. Going lower should only be done with medical supervision.`); }
  kcal = Math.round(kcal / 10) * 10;

  // Protein and fat scale with a reference weight so they stay sensible at higher body weights.
  const w25 = 25 * (heightCm / 100) ** 2;
  const ref = weightKg > w25 * 1.1 ? w25 + 0.4 * (weightKg - w25) : weightKg;
  let p = Math.round((g.protein * ref) / 5) * 5;
  let f = Math.round(Math.max(0.7 * ref, (kcal * 0.28) / 9) / 5) * 5;
  p = Math.min(p, Math.round((kcal * 0.4) / 4));
  let c = Math.round((kcal - p * 4 - f * 9) / 4);
  if (c < 50) { f = Math.max(Math.round(0.5 * ref), Math.round((kcal - p * 4 - 200) / 9)); c = Math.max(0, Math.round((kcal - p * 4 - f * 9) / 4)); }

  const custom = profile.custom || {};
  const out = { kcal, p, c, f, ...microTargets(sex, age), na: SODIUM_LIMIT, satf: Math.round((kcal * 0.1) / 9), caf: 400 };
  if (profile.useCustom) {
    for (const k of ['kcal', 'p', 'c', 'f']) if (Number(custom[k]) > 0) out[k] = Number(custom[k]);
    if (out.kcal < floor) { out.kcal = floor; notes.push(`Calories stop at ${floor.toLocaleString('en-CA')} a day.`); }
  }
  return {
    ...out, meta: {
      bmr: Math.round(bmr), tdee: Math.round(tdee), delta: Math.round(out.kcal - tdee), floor, notes, age, lean,
      method: useLean ? 'lean' : 'standard', limits: upperLimits(age),
      weeklyKg: profile.useCustom ? (out.kcal - tdee) * 7 / KCAL_PER_KG : delta * 7 / KCAL_PER_KG,
    },
  };
}

/** Nutrients that are over a safe upper limit today. */
export function overLimits(totals, limits) {
  const out = [];
  for (const [k, { max, basis }] of Object.entries(limits || {})) {
    const s = totals.supp[k] || 0;
    const v = basis === 'supp' ? s : basis === 'retinol' ? s + (totals.food.ret || 0) : totals.total[k] || 0;
    if (v > max) out.push({ key: k, value: v, max, basis, fromSupps: s > 0 });
  }
  return out;
}

// ---------------------------------------------------------------- weight
/** weights: [{ date, kg }] any order. Adds a smoothed `trend` to each. */
export function weightTrend(weights) {
  const w = [...weights].filter((x) => x.kg > 0).sort((a, b) => (a.date < b.date ? -1 : 1));
  let t = null; let prev = null;
  return w.map((x) => {
    if (t == null) t = x.kg;
    else { const gap = Math.max(1, daysBetween(prev, x.date)); t += (1 - 0.88 ** gap) * (x.kg - t); }
    prev = x.date;
    return { ...x, trend: t };
  });
}

/** Least-squares slope in kg per week over the last `days` days. */
export function weeklyChange(weights, today, days = 28) {
  const from = addDays(today, -days);
  const w = weights.filter((x) => x.date >= from && x.date <= today && x.kg > 0).sort((a, b) => (a.date < b.date ? -1 : 1));
  if (w.length < 4) return null;
  const span = daysBetween(w[0].date, w[w.length - 1].date);
  if (span < 13) return null;
  const xs = w.map((x) => daysBetween(w[0].date, x.date)); const ys = w.map((x) => x.kg);
  const mx = xs.reduce((a, b) => a + b) / xs.length; const my = ys.reduce((a, b) => a + b) / ys.length;
  const num = xs.reduce((a, x, i) => a + (x - mx) * (ys[i] - my), 0); const den = xs.reduce((a, x) => a + (x - mx) ** 2, 0);
  return { perWeek: (num / den) * 7, span, count: w.length };
}

export const DEFAULT_WEIGH_DAYS = [1, 3, 5]; // Mon, Wed, Fri

/** Should the app ask for a weigh-in now? */
export function weighInDue(weights, today, weighDays = DEFAULT_WEIGH_DAYS) {
  const dates = weights.map((w) => w.date).sort();
  if (dates.includes(today)) return false;
  const last = dates.filter((d) => d < today).pop();
  if (!last) return true;
  return weighDays.includes(keyToDate(today).getDay()) || daysBetween(last, today) >= 4;
}

/**
 * Suggest a calorie change from what the scale is actually doing.
 * Needs 2+ weeks of weigh-ins and at least 10 logged days. Steps are small (max 150 kcal).
 */
export function suggestAdjustment({ profile, targets, weights, days, today }) {
  if (!targets || profile.useCustom) return null;
  const ch = weeklyChange(weights, today);
  if (!ch) return null;
  if (profile.adjustedOn && daysBetween(profile.adjustedOn, today) < 14) return null;
  const logged = Object.entries(days).filter(([d, v]) => d >= addDays(today, -28) && d < today && (dayTotals(v).total.kcal || 0) >= 0.5 * targets.meta.bmr);
  if (logged.length < 10) return null;
  const avg = logged.reduce((a, [, v]) => a + dayTotals(v).total.kcal, 0) / logged.length;
  const goal = targets.meta.weeklyKg;
  const diff = ch.perWeek - goal; // kg/week, positive = heavier than planned
  if (Math.abs(diff) < 0.12) return { status: 'ontrack', perWeek: ch.perWeek, goal, avg };
  // If intake is well off target, the target isn't the problem.
  if (Math.abs(avg - targets.kcal) > 0.12 * targets.kcal) return { status: 'intake', perWeek: ch.perWeek, goal, avg };
  const raw = -(diff * KCAL_PER_KG) / 7;
  let step = Math.round(Math.max(-150, Math.min(150, raw)) / 10) * 10;
  const next = Math.max(targets.meta.floor, targets.kcal + step);
  step = next - targets.kcal;
  if (Math.abs(step) < 40) return { status: step === 0 && raw < 0 ? 'floor' : 'ontrack', perWeek: ch.perWeek, goal, avg };
  return { status: 'change', step, next, perWeek: ch.perWeek, goal, avg };
}
