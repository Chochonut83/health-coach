// Nutrient list, adult daily targets and upper limits.
// Targets: Dietary Reference Intakes (National Academies / Health Canada), adults 19+.
// `n` is always a plain object { kcal, p, ... }. A missing key means "unknown", never zero.

export const MACROS = ['p', 'c', 'f'];

export const NUTRIENTS = {
  kcal: { label: 'Calories', unit: 'kcal', dp: 0 },
  p: { label: 'Protein', unit: 'g', dp: 0 },
  c: { label: 'Carbs', unit: 'g', dp: 0 },
  f: { label: 'Fat', unit: 'g', dp: 0 },
  fiber: { label: 'Fibre', unit: 'g', dp: 0, group: 'other' },
  sugar: { label: 'Sugar', unit: 'g', dp: 0, group: 'other', info: true },
  satf: { label: 'Saturated fat', unit: 'g', dp: 1, group: 'other', limit: true },
  chol: { label: 'Cholesterol', unit: 'mg', dp: 0, group: 'other', info: true },
  na: { label: 'Sodium', unit: 'mg', dp: 0, group: 'other', limit: true },
  va: { label: 'Vitamin A', unit: 'mcg', dp: 0, group: 'vitamin' },
  vc: { label: 'Vitamin C', unit: 'mg', dp: 0, group: 'vitamin' },
  vd: { label: 'Vitamin D', unit: 'mcg', dp: 1, group: 'vitamin' },
  ve: { label: 'Vitamin E', unit: 'mg', dp: 1, group: 'vitamin' },
  vk: { label: 'Vitamin K', unit: 'mcg', dp: 0, group: 'vitamin' },
  b1: { label: 'B1 (thiamin)', unit: 'mg', dp: 2, group: 'vitamin' },
  b2: { label: 'B2 (riboflavin)', unit: 'mg', dp: 2, group: 'vitamin' },
  b3: { label: 'B3 (niacin)', unit: 'mg', dp: 1, group: 'vitamin' },
  b3n: { label: 'B3 (niacinamide)', unit: 'mg', dp: 0, group: 'vitamin', supp: true, info: true },
  b5: { label: 'B5 (pantothenic acid)', unit: 'mg', dp: 1, group: 'vitamin' },
  b6: { label: 'B6', unit: 'mg', dp: 2, group: 'vitamin' },
  b7: { label: 'B7 (biotin)', unit: 'mcg', dp: 0, group: 'vitamin', supp: true },
  b9: { label: 'Folate', unit: 'mcg', dp: 0, group: 'vitamin' },
  b12: { label: 'B12', unit: 'mcg', dp: 1, group: 'vitamin' },
  cho: { label: 'Choline', unit: 'mg', dp: 0, group: 'vitamin' },
  ca: { label: 'Calcium', unit: 'mg', dp: 0, group: 'mineral' },
  fe: { label: 'Iron', unit: 'mg', dp: 1, group: 'mineral' },
  mg: { label: 'Magnesium', unit: 'mg', dp: 0, group: 'mineral' },
  ph: { label: 'Phosphorus', unit: 'mg', dp: 0, group: 'mineral' },
  k: { label: 'Potassium', unit: 'mg', dp: 0, group: 'mineral' },
  zn: { label: 'Zinc', unit: 'mg', dp: 1, group: 'mineral' },
  cu: { label: 'Copper', unit: 'mg', dp: 2, group: 'mineral' },
  mn: { label: 'Manganese', unit: 'mg', dp: 1, group: 'mineral' },
  se: { label: 'Selenium', unit: 'mcg', dp: 0, group: 'mineral' },
  iod: { label: 'Iodine', unit: 'mcg', dp: 0, group: 'mineral', supp: true },
  o3: { label: 'Omega-3 (EPA + DHA)', unit: 'mg', dp: 0, group: 'extra', supp: true, info: true },
  crea: { label: 'Creatine', unit: 'g', dp: 1, group: 'extra', supp: true, info: true },
  caf: { label: 'Caffeine', unit: 'mg', dp: 0, group: 'extra', supp: true, limit: true },
  coq10: { label: 'CoQ10', unit: 'mg', dp: 0, group: 'extra', supp: true, info: true },
  pqq: { label: 'PQQ', unit: 'mg', dp: 0, group: 'extra', supp: true, info: true },
  ino: { label: 'Inositol', unit: 'mg', dp: 0, group: 'extra', supp: true, info: true },
  ret: { label: 'Retinol', unit: 'mcg', dp: 0, hidden: true },
};

export const KEYS = Object.keys(NUTRIENTS);
export const VISIBLE_KEYS = KEYS.filter((k) => !NUTRIENTS[k].hidden);

export const GROUPS = [
  ['vitamin', 'Vitamins'],
  ['mineral', 'Minerals'],
  ['other', 'Fibre, salt and fats'],
  ['extra', 'Other supplements'],
];

/** Daily targets for vitamins, minerals and fibre. `sex` is 'm' or 'f'. */
export function microTargets(sex, age) {
  const m = sex !== 'f';
  const o50 = age > 50;
  const o70 = age > 70;
  return {
    fiber: m ? (o50 ? 30 : 38) : (o50 ? 21 : 25),
    va: m ? 900 : 700,
    vc: m ? 90 : 75,
    vd: o70 ? 20 : 15,
    ve: 15,
    vk: m ? 120 : 90,
    b1: m ? 1.2 : 1.1,
    b2: m ? 1.3 : 1.1,
    b3: m ? 16 : 14,
    b5: 5,
    b6: o50 ? (m ? 1.7 : 1.5) : 1.3,
    b7: 30,
    b9: 400,
    b12: 2.4,
    cho: m ? 550 : 425,
    ca: (m ? o70 : o50) ? 1200 : 1000,
    fe: m || o50 ? 8 : 18,
    mg: m ? (age > 30 ? 420 : 400) : (age > 30 ? 320 : 310),
    ph: 700,
    k: m ? 3400 : 2600,
    zn: m ? 11 : 8,
    cu: 0.9,
    mn: m ? 2.3 : 1.8,
    se: 55,
    iod: 150,
  };
}

/**
 * Tolerable upper intake levels for adults.
 * basis 'total'  = food + supplements
 * basis 'supp'   = supplements only (the limit does not apply to amounts naturally in food)
 * basis 'retinol'= food retinol + supplement vitamin A (beta-carotene from food does not count)
 */
export function upperLimits(age) {
  const o50 = age > 50;
  return {
    va: { max: 3000, basis: 'retinol' },
    vc: { max: 2000, basis: 'total' },
    vd: { max: 100, basis: 'total' },
    ve: { max: 1000, basis: 'supp' },
    // 35 mg is set by flushing, which niacinamide doesn't cause. Niacinamide gets its own line: side effects are
    // reported from 500 mg (NIH), which is stricter than Europe's 900 mg limit.
    b3: { max: 35, basis: 'supp' },
    b3n: { max: 500, basis: 'supp' },
    b6: { max: 100, basis: 'total' },
    b9: { max: 1000, basis: 'supp' },
    cho: { max: 3500, basis: 'total' },
    ca: { max: o50 ? 2000 : 2500, basis: 'total' },
    fe: { max: 45, basis: 'total' },
    mg: { max: 350, basis: 'supp' },
    ph: { max: age > 70 ? 3000 : 4000, basis: 'total' },
    zn: { max: 40, basis: 'total' },
    cu: { max: 10, basis: 'total' },
    mn: { max: 11, basis: 'total' },
    se: { max: 400, basis: 'total' },
    iod: { max: 1100, basis: 'total' },
    caf: { max: 400, basis: 'total' },
  };
}

export const SODIUM_LIMIT = 2300;

export function fmt(key, v, withUnit = true) {
  const d = NUTRIENTS[key];
  if (v == null || Number.isNaN(v)) return '–';
  const dp = Math.abs(v) >= 100 ? 0 : d.dp;
  const s = Number(v.toFixed(dp)).toLocaleString('en-CA');
  return withUnit ? `${s} ${d.unit}` : s;
}

/** Convert common supplement label units into the units used here. */
export function toUnit(key, amount, unit) {
  const target = NUTRIENTS[key]?.unit;
  const u = String(unit || '').toLowerCase().replace('µg', 'mcg').replace('μg', 'mcg').replace('ug', 'mcg').trim();
  if (!target || amount == null) return null;
  if (u === 'iu') {
    if (key === 'vd') return amount / 40;
    if (key === 'va') return amount * 0.3;
    if (key === 've') return amount * 0.67;
    return null;
  }
  const g = { g: 1, mg: 1e-3, mcg: 1e-6 };
  if (!(u in g) || !(target in g)) return u === target ? amount : null;
  return amount * g[u] / g[target];
}
