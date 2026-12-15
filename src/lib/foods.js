// Finding foods: the bundled USDA list (works offline) and Open Food Facts (packaged foods).

let cache; let loading;
export async function loadFoods() {
  if (cache) return cache;
  loading ||= fetch(`${import.meta.env.BASE_URL}data/foods.json`).then((r) => { if (!r.ok) throw new Error('Food list unavailable'); return r.json(); })
    .then((d) => { cache = d.foods.map((f) => ({ raw: f, keys: d.keys, text: normal(f[1]) })); return cache; })
    .catch((e) => { loading = null; throw e; });
  return loading;
}

export const normal = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/yoghurt/g, 'yogurt').replace(/[^a-z0-9%]+/g, ' ').trim();
const stem = (w) => (w.length > 4 && w.endsWith('ies') ? `${w.slice(0, -3)}y` : w.length > 4 && /(sh|ch|x|o)es$/.test(w) ? w.slice(0, -2) : w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w);
const STOP = new Set(['a', 'an', 'the', 'of', 'with', 'and', 'in', 'my', 'some', 'cooked', 'large', 'medium', 'small', 'plain', 'fresh', 'piece']);
export const words = (q) => normal(q).split(' ').filter((w) => w && !STOP.has(w)).map(stem);

// Names people use that the USDA list words differently.
const ALIAS = { coffee: 'coffee brewed', tea: 'tea brewed', milk: 'milk fluid', 'milk 2%': 'milk reduced fat fluid 2%', '2% milk': 'milk reduced fat fluid 2%', 'skim milk': 'milk nonfat fluid', bacon: 'pork cured bacon', pizza: 'pizza cheese topping', hamburger: 'ground beef', oatmeal: 'oats', 'greek yogurt': 'yogurt greek', steak: 'beef sirloin steak', 'peanut butter': 'peanut butter smooth', coke: 'cola', chip: 'potato chips' };

export function usdaToFood(hit) {
  const [id, name, vals, units] = hit.raw;
  const per = {}; hit.keys.forEach((k, i) => { if (vals[i] != null) per[k] = vals[i]; });
  return { id: `usda-${id}`, src: 'usda', name: tidy(name), brand: '', serving: { label: '100 g', g: 100 }, units: units.map(([label, g]) => ({ label, g })), n: per };
}
function tidy(n) {
  const s = n.replace(/\s*\(Includes foods for USDA's Food Distribution Program\)/i, '').replace(/, includes USDA commodity.*$/i, '');
  return s.length > 90 ? `${s.slice(0, 88)}…` : s;
}

export function scoreUsda(list, query, limit = 20) {
  let ws = words(query); if (!ws.length) return [];
  for (const [k, v] of Object.entries(ALIAS)) if (normal(query) === k) ws = words(v);
  const wantCooked = /cooked|baked|roasted|boiled|grilled/.test(normal(query));
  const out = [];
  for (const f of list) {
    const toks = f.toks || (f.toks = f.text.split(' ').map(stem));
    let s = 0; let hit = 0;
    for (const w of ws) {
      const i = toks.indexOf(w);
      if (i >= 0) { hit += 1; s += 10 + (i === 0 ? 8 : i === 1 ? 4 : 0); } else if (w.length > 2 && toks.some((t) => t.startsWith(w))) { hit += 1; s += 5; }
    }
    if (hit < Math.ceil(ws.length * 0.75)) continue;
    s -= toks.length * 0.45;
    if (hit === ws.length) s += 12;
    if (wantCooked) s += /\b(cooked|baked|roasted|boiled|grilled|broiled)\b/.test(f.text) ? 6 : /\braw\b|uncooked|dry\b/.test(f.text) ? -6 : 0;
    else if (/\braw\b/.test(f.text)) s += 1.2;
    if (/reduced fat|low fat|lowfat|fat free|nonfat|\blight\b|reduced sodium|low sodium|without salt|unsalted|sugar free|low sugar/.test(f.text) && !/fat|light|lite|salt|sodium|sugar|skim/.test(query.toLowerCase())) s -= 5;
    if (/canned|\bcan\b/.test(f.text) && !/can/.test(query)) s -= 4;
    if (/^(oil|flour|beverages|candies|syrups|gravy|soup|snacks|cereals|salad dressing)\b/.test(f.text) && !ws.some((w) => f.text.startsWith(w))) s -= 7;
    if (/babyfood|infant|imitation|dehydrated|evaporated|meatless|substitute|anhydrous|unprepared|powder|freeze dried|industrial|separable fat/.test(f.text) && !/powder|dehydrated/.test(query)) s -= 8;
    if (/fast food|restaurant|[A-Z]{4,}/.test(f.raw[1])) s -= 3; // brand names are in capitals
    out.push([s, f]);
  }
  return out.sort((a, b) => b[0] - a[0]).slice(0, limit).map(([, f]) => f);
}

export async function searchUsda(query, limit) { return scoreUsda(await loadFoods(), query, limit).map(usdaToFood); }

/** Best USDA match, accepted only when its calories roughly agree with what the food should have. */
export async function bestUsda(query, expectKcal100, tolerance = 0.25) {
  const hits = scoreUsda(await loadFoods(), query, 12);
  if (!expectKcal100) return hits[0] ? usdaToFood(hits[0]) : null;
  const ok = hits.find((h) => Math.abs(h.raw[2][0] - expectKcal100) <= Math.max(15, tolerance * expectKcal100));
  return ok ? usdaToFood(ok) : null;
}

// ---------------------------------------------------------------- Open Food Facts
const OFF_FIELDS = 'code,product_name,product_name_en,generic_name,brands,quantity,serving_size,serving_quantity,serving_quantity_unit,nutrition_data_per,nutriments,countries_tags,image_front_small_url';
// Their values are in grams; convert to the units used here.
const OFF_MAP = {
  p: ['proteins', 1], c: ['carbohydrates', 1], f: ['fat', 1], fiber: ['fiber', 1], sugar: ['sugars', 1], satf: ['saturated-fat', 1],
  na: ['sodium', 1e3], chol: ['cholesterol', 1e3], ca: ['calcium', 1e3], fe: ['iron', 1e3], k: ['potassium', 1e3], mg: ['magnesium', 1e3], zn: ['zinc', 1e3], ph: ['phosphorus', 1e3],
  va: ['vitamin-a', 1e6], vc: ['vitamin-c', 1e3], vd: ['vitamin-d', 1e6], ve: ['vitamin-e', 1e3], vk: ['vitamin-k', 1e6],
  b1: ['vitamin-b1', 1e3], b2: ['vitamin-b2', 1e3], b3: ['vitamin-pp', 1e3], b5: ['pantothenic-acid', 1e3], b6: ['vitamin-b6', 1e3], b7: ['biotin', 1e6], b9: ['vitamin-b9', 1e6], b12: ['vitamin-b12', 1e6],
  cu: ['copper', 1e3], mn: ['manganese', 1e3], se: ['selenium', 1e6], iod: ['iodine', 1e6], caf: ['caffeine', 1e3],
};

export function offToFood(p) {
  if (!p) return null;
  const nu = p.nutriments || {};
  const name = (p.product_name_en || p.product_name || p.generic_name || '').trim();
  const num = (v) => (v === '' || v == null || Number.isNaN(Number(v)) ? null : Number(v));
  const kcal100 = num(nu['energy-kcal_100g']) ?? (num(nu.energy_100g) != null ? num(nu.energy_100g) / 4.184 : null);
  const kcalS = num(nu['energy-kcal_serving']) ?? (num(nu.energy_serving) != null ? num(nu.energy_serving) / 4.184 : null);
  const sq = num(p.serving_quantity);
  const liquid = /ml|l$/i.test(p.serving_quantity_unit || '') || (/\d\s*(ml|l)\b/i.test(p.quantity || '') && !/\d\s*g\b/i.test(p.quantity || ''));
  if (kcal100 == null && kcalS == null) return null;
  const n = {}; let serving;
  if (kcal100 != null) {
    const g = sq > 0 ? sq : 100; const k = g / 100;
    n.kcal = kcal100 * k;
    for (const [key, [off, mul]] of Object.entries(OFF_MAP)) { const v = num(nu[`${off}_100g`]); if (v != null) n[key] = v * mul * k; }
    serving = { label: sq > 0 ? cleanServing(p.serving_size, sq, liquid) : `100 ${liquid ? 'ml' : 'g'}`, g };
  } else {
    n.kcal = kcalS;
    for (const [key, [off, mul]] of Object.entries(OFF_MAP)) { const v = num(nu[`${off}_serving`]); if (v != null) n[key] = v * mul; }
    serving = { label: cleanServing(p.serving_size, sq, liquid), g: sq > 0 ? sq : null };
  }
  return { src: 'off', name: name || 'Unnamed product', brand: String(Array.isArray(p.brands) ? p.brands[0] || '' : (p.brands || '').split(',')[0]).replace(/^[a-z]{2}:/, '').trim(), barcode: p.code || '', liquid, serving, units: [], n };
}
function cleanServing(s, g, liquid) {
  const t = String(s || '').trim();
  return t && t.length < 34 ? t : g ? `${g} ${liquid ? 'ml' : 'g'}` : 'serving';
}

export async function lookupBarcode(code) {
  const digits = String(code).replace(/\D/g, '');
  if (digits.length < 8) throw Object.assign(new Error('That isn’t a full barcode number.'), { friendly: true });
  const r = await fetch(`https://world.openfoodfacts.org/api/v2/product/${digits}.json?fields=${OFF_FIELDS}&app_name=HealthCoachPersonal`);
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`Open Food Facts ${r.status}`);
  const d = await r.json();
  if (d.status === 0 || !d.product) return null;
  return { ...d.product, food: offToFood({ ...d.product, code: digits }) };
}

export async function searchOff(query, limit = 12) {
  const q = words(query).join(' ') ? normal(query) : '';
  if (q.length < 3) return [];
  const r = await fetch(`https://search.openfoodfacts.org/search?q=${encodeURIComponent(q)}&page_size=${limit * 2}&langs=en&fields=${OFF_FIELDS}`);
  if (!r.ok) throw new Error(`Open Food Facts search ${r.status}`);
  const d = await r.json();
  const ws = words(query);
  return (d.hits || d.products || []).map((h) => [h, offToFood(h)]).filter(([, f]) => f && f.name !== 'Unnamed product')
    .map(([h, f]) => {
      const t = words(`${f.name} ${f.brand}`); const hit = ws.filter((w) => t.some((x) => x.startsWith(w))).length / ws.length;
      return [hit + ((h.countries_tags || []).includes('en:canada') ? 0.15 : 0), f];
    })
    .filter(([s]) => s >= 0.5).sort((a, b) => b[0] - a[0]).slice(0, limit).map(([, f]) => f);
}

/** The person's own foods, best match first. */
export function searchMine(foods, query) {
  const ws = words(query); if (!ws.length) return foods;
  return foods.map((f) => { const t = words(`${f.name} ${f.brand || ''}`); return [ws.filter((w) => t.some((x) => x.startsWith(w))).length / ws.length, f]; })
    .filter(([s]) => s >= 0.6).sort((a, b) => b[0] - a[0]).map(([, f]) => f);
}

// One starter food so the voice example works on day one. Figures from published listings; check against the tub.
export const STARTER_FOODS = [{
  id: 'diesel-vanilla', src: 'mine', name: 'Diesel Vanilla Ice Cream protein', brand: 'Perfect Sports', serving: { label: 'scoop', g: 35 }, units: [],
  n: { kcal: 120, p: 24, c: 4, f: 1, satf: 1, sugar: 1.5, fiber: 0, chol: 72, na: 32, ca: 70, fe: 0.3, k: 154 },
}];
