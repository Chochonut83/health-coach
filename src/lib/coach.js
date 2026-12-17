// The coach's reasoning. Everything here is plain arithmetic on logged numbers;
// the AI only rewrites the result in a friendlier way and can never change the figures.
import { NUTRIENTS, fmt } from './nutrients.js';
import { addDays, dayTotals, describeAmount, itemNutrients, overLimits, round, weeklyChange, weighInDue } from './calc.js';
import { liftProgress, training } from './hevy.js';
import { activeDays, bodyFacts, hm } from './samsung.js';
import { biggest, dayLog, findLinks, foodsToday, liftsToday, weightFacts } from './links.js';

export const MEALS = [['breakfast', 'Breakfast'], ['lunch', 'Lunch'], ['dinner', 'Dinner'], ['snack', 'Snacks']];
export const mealLabel = (m) => MEALS.find(([k]) => k === m)?.[1] || m;

export function mealForHour(h) { return h < 11 ? 'breakfast' : h < 15 ? 'lunch' : h < 17 ? 'snack' : h < 21 ? 'dinner' : 'snack'; }

const STAPLES = [
  { name: 'plain Greek yogurt (¾ cup)', kcal: 110, p: 17, tags: ['milk'] },
  { name: 'cottage cheese (½ cup)', kcal: 100, p: 13, tags: ['milk'] },
  { name: 'a can of tuna in water', kcal: 120, p: 26, tags: ['fish', 'meat'] },
  { name: 'chicken breast (100 g cooked)', kcal: 165, p: 31, tags: ['meat'] },
  { name: 'two boiled eggs', kcal: 155, p: 13, tags: ['egg'] },
  { name: 'firm tofu (150 g)', kcal: 215, p: 24, tags: ['soy'] },
  { name: 'edamame (1 cup)', kcal: 190, p: 18, tags: ['soy'] },
];

const SOURCES = {
  fiber: 'beans, berries, oats or vegetables', va: 'carrots, sweet potato or spinach', vc: 'bell pepper, oranges or broccoli',
  vd: 'salmon, eggs or fortified milk', ve: 'almonds, sunflower seeds or avocado', vk: 'leafy greens or broccoli',
  b1: 'pork, beans or whole grains', b2: 'milk, eggs or almonds', b3: 'chicken, tuna or peanuts', b5: 'mushrooms, chicken or avocado',
  b6: 'chickpeas, salmon or potatoes', b9: 'lentils, spinach or asparagus', b12: 'fish, beef, eggs or milk', cho: 'eggs, beef or soybeans',
  ca: 'milk, yogurt or fortified plant milk', fe: 'lean red meat, lentils or spinach', mg: 'pumpkin seeds, almonds or black beans',
  ph: 'dairy, fish or beans', k: 'potatoes, beans, bananas or yogurt', zn: 'beef, pumpkin seeds or chickpeas',
  cu: 'cashews, mushrooms or dark chocolate', mn: 'oats, brown rice or nuts', se: 'Brazil nuts, tuna or eggs',
};

/** True when the food clashes with what the person avoids (free text such as "dairy, peanuts"). */
export function avoided(name, avoid, tags = []) {
  const a = String(avoid || '').toLowerCase();
  if (!a.trim()) return false;
  const text = `${name} ${tags.join(' ')}`.toLowerCase();
  const syn = [[/dairy|milk|lactose/, /milk|yogurt|cheese|whey|casein|cream/], [/vegan/, /milk|yogurt|cheese|whey|casein|chicken|beef|pork|tuna|fish|egg|meat/],
    [/vegetarian/, /chicken|beef|pork|tuna|fish|meat|turkey/], [/fish|seafood/, /fish|tuna|salmon/], [/egg/, /egg/], [/soy/, /soy|tofu|edamame/], [/nut/, /nut|almond|cashew/]];
  if (syn.some(([x, y]) => x.test(a) && y.test(text))) return true;
  return a.split(/[,;\n]+/).map((s) => s.trim()).filter((s) => s.length > 2).some((s) => text.includes(s.replace(/s$/, '')));
}

/** Foods that would close a protein gap within the calories left. The person's own foods come first. */
export function proteinIdeas({ foods = [], gap, room, avoid }) {
  const mine = foods.filter((f) => (f.n?.p || 0) >= 10 && f.n.kcal > 0 && (f.n.p * 4) / f.n.kcal >= 0.35)
    .map((f) => ({ name: `${f.name} (1 ${f.serving?.label || 'serving'})`, kcal: f.n.kcal, p: f.n.p, mine: true, raw: `${f.name} ${f.brand || ''}` }));
  const ok = [...mine, ...STAPLES].filter((x) => x.kcal <= room + 30 && !avoided(x.raw || x.name, avoid, x.tags));
  ok.sort((a, b) => (b.mine ? 1 : 0) - (a.mine ? 1 : 0) || Math.abs(gap - a.p) - Math.abs(gap - b.p));
  const out = []; let left = gap; let r = room;
  for (const x of ok) { if (out.length >= 2 || left <= 5) break; if (x.kcal <= r + 30) { out.push(x); left -= x.p; r -= x.kcal; } }
  return out;
}

/** What has been happening over the last week, ignoring days with almost nothing logged. */
export function patterns(days, today, targets) {
  const list = [];
  for (let i = 1; i <= 7; i += 1) { const k = addDays(today, -i); if (days[k]) list.push([k, dayTotals(days[k])]); }
  const full = list.filter(([, t]) => (t.total.kcal || 0) >= 0.4 * targets.kcal);
  const out = { loggedDays: full.length };
  if (full.length < 3) return out;
  out.avgKcal = Math.round(full.reduce((a, [, t]) => a + t.total.kcal, 0) / full.length);
  out.avgProtein = Math.round(full.reduce((a, [, t]) => a + (t.total.p || 0), 0) / full.length);
  out.proteinShortDays = full.filter(([, t]) => (t.total.p || 0) < 0.85 * targets.p).length;
  const share = {};
  for (const m of ['breakfast', 'lunch', 'dinner']) {
    const have = full.filter(([, t]) => t.byMeal[m]);
    if (have.length >= 3) share[m] = have.reduce((a, [, t]) => a + (t.byMeal[m].p || 0), 0) / have.length;
  }
  const low = Object.entries(share).sort((a, b) => a[1] - b[1])[0];
  if (low && out.proteinShortDays >= 2 && low[1] < targets.p * 0.2) out.lowProteinMeal = { meal: low[0], avg: Math.round(low[1]) };
  out.sodiumHighDays = full.filter(([, t]) => t.coverage.na > 0.6 && t.total.na > targets.na).length;
  out.fiberLowDays = full.filter(([, t]) => t.coverage.fiber > 0.6 && (t.total.fiber || 0) < 0.6 * targets.fiber).length;
  // Vitamins and minerals repeatedly low, only where most of the food has data.
  const keys = Object.keys(NUTRIENTS).filter((k) => ['vitamin', 'mineral'].includes(NUTRIENTS[k].group) && targets[k] && !NUTRIENTS[k].supp);
  out.lowMicros = keys.map((k) => {
    const ds = full.filter(([, t]) => t.coverage[k] >= 0.7);
    if (ds.length < 3) return null;
    const pct = ds.reduce((a, [, t]) => a + (t.total[k] || 0), 0) / ds.length / targets[k];
    return pct < 0.6 ? { key: k, pct: Math.round(pct * 100) } : null;
  }).filter(Boolean).sort((a, b) => a.pct - b.pct).slice(0, 3);
  return out;
}

/** Is this one due on the date? `every: 2` means every second day, counted from the last day it was ticked. */
export const suppDue = (s, days, date) => !!s.daily && !(s.every === 2 && days?.[addDays(date, -1)]?.supps?.[s.id]);

/** dayFacts for a date, straight from the app's data. */
export const factsFor = (st, date, targets) => dayFacts({ day: st.days[date], days: st.days, today: date, targets, profile: st.profile, foods: st.foods, supps: st.supps, weights: st.weights, workouts: st.workouts, phone: st.phone, assessments: st.assessments });

/** Everything the coach knows about the day, as plain facts. Medicines are never included. */
export function dayFacts({ day, days, today, targets, profile, foods, supps, weights, workouts = [], phone = [], assessments = [] }) {
  const log = dayLog({ days, workouts, phone, targets, today }); const scan = assessments.filter((x) => x.date && x.date <= today).sort((a, b) => (a.date < b.date ? 1 : -1))[0];
  const t = dayTotals(day);
  const left = { kcal: Math.round(targets.kcal - (t.total.kcal || 0)) };
  for (const k of ['p', 'c', 'f']) left[k] = Math.round(targets[k] - (t.total[k] || 0));
  const pat = patterns(days, today, targets);
  const taken = new Set(Object.values(day?.supps || {}).map((s) => s.suppId));
  const meds = new Set((supps || []).filter((s) => s.med).map((s) => s.id));
  return {
    today, goal: profile.goal || 'maintain',
    eaten: { kcal: Math.round(t.total.kcal || 0), p: Math.round(t.total.p || 0), c: Math.round(t.total.c || 0), f: Math.round(t.total.f || 0), fiber: t.total.fiber == null ? null : Math.round(t.total.fiber), na: t.total.na == null ? null : Math.round(t.total.na) },
    target: { kcal: targets.kcal, p: targets.p, c: targets.c, f: targets.f, fiber: targets.fiber, na: targets.na },
    left, floor: targets.meta.floor, count: t.count,
    fiberKnown: t.coverage.fiber > 0.6, sodiumKnown: t.coverage.na > 0.6,
    over: overLimits(t, targets.meta.limits).map((o) => ({ ...o, label: NUTRIENTS[o.key].label, text: `${fmt(o.key, o.value)} (limit ${fmt(o.key, o.max)})` })),
    missedSupps: (supps || []).filter((s) => !s.med && suppDue(s, days, today) && !taken.has(s.id)).map((s) => s.name),
    ideas: left.p >= 10 ? proteinIdeas({ foods, gap: left.p, room: Math.max(left.kcal, 0), avoid: profile.avoid }) : [],
    pattern: pat,
    weightPerWeekKg: weeklyChange(weights || [], today)?.perWeek ?? null,
    weighTomorrow: weighInDue(weights || [], addDays(today, 1), profile.weighDays),
    avoid: profile.avoid || '',
    body: bodyFacts(phone, workouts, today, days),
    foods: foodsToday(day, itemNutrients, describeAmount),
    suppsTaken: Object.entries(day?.supps || {}).filter(([id, s]) => !s.med && !meds.has(id)).map(([, s]) => s.name),
    weight: weightFacts({ profile, targets, weights: weights || [], days, today }),
    assessment: scan ? { date: scan.date, bodyFat: scan.bodyFat ?? null, visceralFatLevel: scan.visceral ?? null, restingHeartRate: scan.restingHr ?? null } : null,
    lifts: liftsToday(workouts, today, profile.units),
    strength: liftProgress(workouts, today).map((x) => `${x.name} ${x.pct >= 0 ? 'up' : 'down'} ${Math.abs(Math.round(x.pct))}% over 4 weeks`),
    links: findLinks({ log, targets, workouts, assessments, profile, today }),
    lastTwoWeeks: log.slice(-14).filter((d) => d.kcal || d.steps || d.sleep || d.workout || d.cardio).map((d) => ({ date: d.date, ...(d.kcal ? { kcal: d.kcal, protein: d.p } : {}), ...(d.steps ? { steps: d.steps } : {}), ...(d.sleep ? { sleep: hm(d.sleep) } : {}), ...(d.cardio ? { cardioMin: d.cardio } : {}), ...(d.workout ? { workout: d.workout } : {}) })),
    training: { ...training(workouts, today, activeDays(phone, workouts, days)), ...trainingProtein(workouts, days, today, targets) },
  };
}

/** Protein on recent training days, when most of the food was logged. */
export function trainingProtein(workouts, days, today, targets) {
  const list = [...new Set(workouts.map((w) => w.date))].filter((d) => d < today && d >= addDays(today, -14)).map((d) => dayTotals(days[d])).filter((t) => (t.total.kcal || 0) >= 0.4 * targets.kcal);
  return { loggedTrainingDays: list.length, shortTrainingDays: list.filter((t) => (t.total.p || 0) < 0.85 * targets.p).length };
}

const n0 = (v) => Math.abs(Math.round(v)).toLocaleString('en-CA');
const join = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);

/** Different patterns on different evenings when there are more than fit. */
const rotate = (a, date) => { if (a.length < 3) return a; const i = (Math.floor(Date.parse(date) / 86400000) * 2) % a.length; return [...a.slice(i), ...a.slice(0, i)]; };

/** Evening message: what to do tonight, what to change tomorrow. */
export function eveningAdvice(f) {
  const tonight = []; const tomorrow = []; let headline; let mood = 'good';
  const pShort = f.left.p > 0.12 * f.target.p;
  const ideaText = f.ideas.map((x) => x.name);
  const ideaP = round(f.ideas.reduce((a, x) => a + x.p, 0)); const ideaK = round(f.ideas.reduce((a, x) => a + x.kcal, 0));

  if (!f.count) {
    return { headline: 'Nothing is logged today', mood: 'note', noticed: [], tonight: ['Add what you remember, even roughly. A partial log still helps tomorrow’s advice.'], tomorrow: ['Log each meal as you eat it. Speaking it takes a few seconds.'], why: '' };
  }
  if (f.left.kcal > 0.3 * f.target.kcal || f.eaten.kcal < 0.8 * f.floor) {
    mood = 'care';
    headline = `You still have ${n0(f.left.kcal)} calories to eat`;
    tonight.push('That is a big gap to finish the day on. If something is missing from the log, add it. ' + (f.left.kcal > 500 ? 'If not, have a proper meal: a protein, a starch and some vegetables.' : 'If not, have a good snack.'));
    if (ideaText.length && pShort) tonight.push(`For the protein, try ${join(ideaText)}. That adds about ${ideaP} g protein for ${n0(ideaK)} calories.`);
  } else if (f.left.kcal < -0.1 * f.target.kcal) {
    mood = 'note';
    headline = `You went ${n0(f.left.kcal)} calories over today`;
    const big = biggest(f.foods, 'kcal', f.eaten.kcal, 0.3);
    tonight.push(`You’re done eating for today. One day like this barely moves your weekly average.${big ? ` The biggest single item was ${big.name}, at ${n0(big.v)} calories.` : ''}`);
    tomorrow.push('Go straight back to your normal target. Don’t skip meals to make up for it.');
  } else if (pShort && f.left.kcal >= 80 && ideaText.length) {
    mood = 'note';
    headline = `You’re ${n0(f.left.p)} g short on protein with ${n0(f.left.kcal)} calories left`;
    tonight.push(`Have ${join(ideaText)}. That adds about ${ideaP} g protein for ${n0(ideaK)} calories.`);
  } else if (pShort) {
    mood = 'note';
    headline = `Calories are on target, protein is ${n0(f.left.p)} g short`;
    tonight.push('You’re done for today. There isn’t room to add protein without going over.');
    tomorrow.push(`Start with a higher-protein meal. Aim for about ${Math.round(f.target.p / 4)} g at each meal and the rest as a snack.`);
  } else {
    headline = 'You hit your targets today';
    tonight.push('You’re done. Nothing else needed tonight.');
  }

  const tr = f.training;
  if (tr?.today) {
    const what = `${tr.today.title}${tr.today.minutes ? `, ${tr.today.minutes} minutes` : ''}`;
    const best = (f.lifts || []).filter((x) => x.best).map((x) => x.name);
    if (best.length) tonight.push(`Best set in about 4 months on ${join(best.slice(0, 2))}. Nice work.`);
    tonight.push(pShort ? `You trained today (${what}), so closing the protein gap matters more than usual.` : `You trained today (${what}) and got the protein to recover from it.`);
  }
  const b = f.body || {};
  if (!tr?.today && b.cardio?.length) tonight.push(`You got cardio in today (${b.cardio[0]}). Your calorie target already allows for it, so there’s no need to eat more or less.`);
  if (b.sleepMin && b.sleepMin < 390) tonight.push(`You slept ${hm(b.sleepMin)} last night. Short sleep makes many people hungrier the next day, so aim to be in bed earlier tonight.`);
  if (f.missedSupps.length) tonight.push(`Not ticked off yet: ${join(f.missedSupps)}. Check the label for timing, and don’t double up tomorrow if you miss it.`);
  for (const o of f.over) tomorrow.push(`${o.label} went over the safe daily limit: ${o.text}. Check your supplement doses, and ask a pharmacist if this is regular.`);

  const pt = f.pattern; const salty = biggest(f.foods, 'na', f.eaten.na, 0.3);
  if (b.steps != null && b.avgSteps && b.steps < 0.6 * b.avgSteps) tomorrow.push(`You took ${n0(b.steps)} steps today, against your usual ${n0(b.avgSteps)}. A 20 minute walk after a meal is an easy way back.`);
  if (b.avgSleepMin && b.avgSleepMin < 390 && !(b.sleepMin < 390)) tomorrow.push(`You’ve averaged ${hm(b.avgSleepMin)} of sleep this week. Most adults need at least 7 hours.`);
  if (tr?.loggedTrainingDays >= 3 && tr.shortTrainingDays >= tr.loggedTrainingDays / 2) tomorrow.push(`Protein was short on ${tr.shortTrainingDays} of your last ${tr.loggedTrainingDays} training days. Plan a high-protein meal or shake after your next workout.`);
  if (pt.lowProteinMeal) tomorrow.push(`Add protein at ${pt.lowProteinMeal.meal}. It has averaged only ${pt.lowProteinMeal.avg} g, and you were short on ${pt.proteinShortDays} of your last ${pt.loggedDays} logged days.`);
  if (f.fiberKnown && f.eaten.fiber != null && f.eaten.fiber < 0.6 * f.target.fiber) tomorrow.push(`Fibre was ${f.eaten.fiber} g of ${f.target.fiber} g. Add ${SOURCES.fiber}.`);
  if (f.sodiumKnown && f.eaten.na > f.target.na) tomorrow.push(`Sodium was ${n0(f.eaten.na)} mg, above the ${n0(f.target.na)} mg limit. ${salty ? `${salty.name} gave you ${n0(salty.v)} mg of it.` : 'Packaged and restaurant foods are usually why.'}`);
  if (pt.lowMicros?.length) { const m = pt.lowMicros[0]; tomorrow.push(`${NUTRIENTS[m.key].label} has averaged ${m.pct}% of your target this week. Try ${SOURCES[m.key] || 'a wider mix of foods'}.`); }
  if (f.weighTomorrow) tomorrow.push('Weigh in when you get up, before eating or drinking.');
  if (!tomorrow.length) tomorrow.push('Repeat what worked today. Saving one of today’s meals makes it a single tap next time.');

  return { headline, mood, tonight: tonight.slice(0, 5), tomorrow: tomorrow.slice(0, 4), noticed: rotate(f.links || [], f.today).slice(0, 2).map((x) => x.text), why: '' };
}

/** Short mid-afternoon note while there is still time to adjust. */
export function afternoonCheck(f) {
  if (!f.count) return 'Nothing is logged yet. Add breakfast and lunch to get a plan for dinner.';
  if (f.left.kcal <= 0) return `You’ve reached today’s calories. If you’re hungry later, go for lean protein and vegetables.`;
  const per = f.left.p > 0 ? ` with about ${n0(f.left.p)} g protein` : '';
  const tip = f.left.p > 45 && f.ideas.length ? ` ${f.ideas[0].name[0].toUpperCase()}${f.ideas[0].name.slice(1)} this afternoon would take the pressure off dinner.` : '';
  return `You have ${n0(f.left.kcal)} calories left for the rest of the day${per}.${tip}`;
}

// Well-established supplement and medicine combinations worth a pharmacist's check.
const CHECKS = [
  [/warfarin|coumadin/i, ['vk', 've', 'o3'], 'Warfarin can be affected by'],
  [/levothyrox|synthroid|eltroxin|thyroid/i, ['ca', 'fe', 'mg'], 'Thyroid medicine can be blocked by'],
  [/cipro|levoflox|tetracycline|doxycycline|minocycline/i, ['ca', 'fe', 'mg', 'zn'], 'Some antibiotics can be blocked by'],
  [/ramipril|lisinopril|perindopril|enalapril|candesartan|losartan|telmisartan|valsartan|irbesartan|spironolactone/i, ['k'], 'Some blood pressure medicines raise potassium, so check'],
  [/alendron|risedron|fosamax|actonel/i, ['ca', 'fe', 'mg'], 'Bone-density medicine can be blocked by'],
];
export function medicineChecks(typed, supps) {
  const meds = [typed, ...supps.filter((s) => s.med).map((s) => s.name)].filter(Boolean).join(', ');
  if (!meds) return [];
  const out = [];
  for (const [re, keys, lead] of CHECKS) {
    if (!re.test(meds)) continue;
    const hit = supps.filter((s) => keys.some((k) => s.n?.[k] > 0)).map((s) => s.name);
    if (hit.length) out.push(`${lead} ${join(hit)}. Ask your pharmacist about timing and dose.`);
  }
  return out;
}

export { itemNutrients };
