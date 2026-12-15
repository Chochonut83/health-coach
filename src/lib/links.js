// Connections between food, sleep, training, steps and weight. Everything here is counted, not guessed:
// a pattern is only mentioned with enough days on both sides and a gap bigger than normal day-to-day swings.
import { LB, addDays, dayTotals, daysBetween, keyToDate, suggestAdjustment, weightTrend } from './calc.js';
import { e1rm, liftProgress } from './hevy.js';
import { hm, phoneDay } from './samsung.js';

const avg = (v) => v.reduce((a, b) => a + b, 0) / v.length;
const n0 = (v) => Math.round(v).toLocaleString('en-CA');
const list = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);
export const SHORT_SLEEP = 390; // minutes: 6.5 hours
export const mass = (kg, units) => (units === 'kg' ? `${Number(kg.toFixed(1))} kg` : `${Number((kg / LB).toFixed(1))} lb`);

/** One row per day, newest last. `full` marks days with enough food logged to compare. */
export function dayLog({ days, workouts = [], phone = [], targets, today, back = 60 }) {
  const ph = new Map(phone.map((r) => [r.date, r])); const out = [];
  for (let i = back; i >= 0; i -= 1) {
    const date = addDays(today, -i); const d = days[date]; const t = d ? dayTotals(d) : null; const body = phoneDay(ph.get(date), workouts); const lifts = workouts.filter((w) => w.date === date); const kcal = t?.total.kcal || 0;
    out.push({ date, weekend: [0, 6].includes(keyToDate(date).getDay()), kcal: Math.round(kcal), p: Math.round(t?.total.p || 0), full: kcal >= 0.4 * targets.kcal, steps: body?.steps || d?.activity?.steps || null, sleep: body?.sleep?.min ?? null, cardio: (body?.cardio || 0) + (d?.activity?.minutes || 0), workout: lifts.map((w) => w.title).join(' and '), volume: lifts.reduce((a, w) => a + (w.volume || 0), 0) });
  }
  return out;
}

/** Average of two groups, or null unless both have 4+ days and the gap is clearly more than noise. */
export function compare(a, b, least) {
  if (a.length < 4 || b.length < 4) return null;
  const A = avg(a); const B = avg(b); const v = (x, m) => x.reduce((s, y) => s + (y - m) ** 2, 0) / (x.length - 1); const se = Math.sqrt(v(a, A) / a.length + v(b, B) / b.length);
  return Math.abs(A - B) >= least && Math.abs(A - B) >= 2 * se ? { a: A, b: B, diff: A - B } : null;
}

export function findLinks({ log, targets, workouts = [], assessments = [], profile = {}, today }) {
  const past = log.filter((d) => d.date < today); const food = past.filter((d) => d.full); const slept = past.filter((d) => d.sleep); const out = []; const u = profile.units || 'lb';
  const short = (d) => d.sleep < SHORT_SLEEP; const pick = (rows, test, key) => [rows.filter(test).map((d) => d[key]), rows.filter((d) => !test(d)).map((d) => d[key])];

  const eat = compare(...pick(food.filter((d) => d.sleep), short, 'kcal'), Math.max(150, targets.kcal * 0.07));
  if (eat) out.push({ id: 'sleep-food', text: eat.diff > 0 ? `After nights under 6.5 hours you’ve eaten about ${n0(eat.a)} calories, against ${n0(eat.b)} after longer nights. On a short night, plan your meals early in the day.` : `After nights under 6.5 hours you’ve eaten about ${n0(eat.a)} calories, against ${n0(eat.b)} after longer nights. Plan an easy meal for those days so you don’t fall short.` });
  const walk = compare(...pick(slept.filter((d) => d.steps), short, 'steps'), 1500);
  if (walk && walk.diff < 0) out.push({ id: 'sleep-steps', text: `After nights under 6.5 hours you’ve taken about ${n0(walk.a)} steps, against ${n0(walk.b)} after longer nights.` });
  // Each session against the usual volume for the same workout, so leg day isn't compared with arm day.
  const usual = {}; for (const w of workouts) if (w.volume > 0) (usual[w.title] ||= []).push(w.volume);
  const lifted = past.filter((d) => d.sleep && d.volume > 0 && usual[d.workout]?.length >= 3).map((d) => ({ ...d, rel: (100 * d.volume) / avg(usual[d.workout]) }));
  const lift = compare(...pick(lifted, short, 'rel'), 5);
  if (lift && lift.diff < 0) out.push({ id: 'sleep-lifts', text: `You’ve lifted about ${Math.round(-lift.diff)}% less total weight after nights under 6.5 hours than after longer ones.` });
  const gym = compare(...pick(food, (d) => !!d.workout, 'kcal'), 150);
  if (gym && gym.diff < 0 && gym.a < 0.95 * targets.kcal) out.push({ id: 'train-food', text: `You eat less on lifting days: about ${n0(gym.a)} calories, against ${n0(gym.b)} on other days. Put a meal with protein and carbs within a few hours of training.` });
  const wk = compare(...pick(food, (d) => d.weekend, 'kcal'), Math.max(200, targets.kcal * 0.08));
  if (wk && wk.diff > 0 && wk.a > 1.05 * targets.kcal) out.push({ id: 'weekend', text: `Weekends run higher: about ${n0(wk.a)} calories a day, against ${n0(wk.b)} on weekdays. Your target is ${n0(targets.kcal)}.` });

  const prog = liftProgress(workouts, today); const month = food.filter((d) => d.date >= addDays(today, -28)); const protein = month.length >= 10 ? Math.round(avg(month.map((d) => d.p))) : null; const nights = slept.filter((d) => d.date >= addDays(today, -28)); const rest = nights.length >= 7 ? avg(nights.map((d) => d.sleep)) : null;
  if (prog.length >= 2) {
    const ch = avg(prog.map((x) => x.pct)); const names = list(prog.slice(0, 2).map((x) => x.name)); const low = protein != null && protein < 0.9 * targets.p; const tired = rest != null && rest < SHORT_SLEEP;
    if (ch >= 2) out.push({ id: 'lifts', text: `Your strength is up about ${Math.round(ch)}% over the last 4 weeks on your main lifts${protein != null && !low ? `, with protein averaging ${protein} g a day` : ''}. Keep doing what you’re doing.` });
    else if (low || tired) out.push({ id: 'lifts', text: `${names} haven’t moved up in the last 4 weeks. ${[low && `Protein has averaged ${protein} g of your ${targets.p} g target`, tired && `${low ? 'sleep' : 'Sleep'} has averaged ${hm(Math.round(rest))}`].filter(Boolean).join(', and ')}. Fix that first before changing your program.` });
    else if (ch > -3 && ['lose', 'recomp'].includes(profile.goal) && protein != null) out.push({ id: 'lifts', text: 'You’re holding your strength on your main lifts while eating for fat loss. That’s what you want.' });
  }
  const scans = assessments.filter((x) => x.date && x.date <= today).sort((a, b) => (a.date < b.date ? -1 : 1)); const [s0, s1] = scans.slice(-2);
  if (s1 && daysBetween(s1.date, today) <= 45 && daysBetween(s0.date, s1.date) >= 14 && s0.bodyFat && s1.bodyFat && Math.abs(s1.bodyFat - s0.bodyFat) >= 0.5) {
    const lean = s0.leanKg && s1.leanKg ? s1.leanKg - s0.leanKg : null; const down = s1.bodyFat < s0.bodyFat;
    out.push({ id: 'scan', text: `Body fat went from ${s0.bodyFat}% to ${s1.bodyFat}% between your last two assessments${lean != null && Math.abs(lean) >= 0.5 ? `, and lean mass ${lean > 0 ? 'rose' : 'fell'} by ${mass(Math.abs(lean), u)}` : ''}.${lean != null && lean <= -0.9 ? ' Losing lean mass is a sign to protect protein and keep lifting.' : down ? ' That’s the right direction.' : ''}` });
  }
  return out;
}

/** Where weight is now and whether it's following the plan, already in the person's units. */
export function weightFacts({ profile, targets, weights, days, today }) {
  const past = weights.filter((w) => w.date <= today); const now = weightTrend(past).pop(); if (!now) return null; const s = suggestAdjustment({ profile, targets, weights: past, days, today }); const u = profile.units || 'lb'; const signed = (kg) => `${kg < 0 ? 'down' : 'up'} ${mass(Math.abs(kg), u)} a week`;
  return { trend: mass(now.trend, u), ...(s?.perWeek != null ? { change: signed(s.perWeek), plan: Math.abs(s.goal) < 0.05 ? 'hold steady' : signed(s.goal), status: { ontrack: 'on plan', intake: 'off plan, and intake is away from the target' }[s.status] || 'off plan' } : {}) };
}

/** Today's lifts next to the last time and the best of the loaded history (about 4 months). */
export function liftsToday(workouts, today, units = 'lb') {
  const before = workouts.filter((w) => w.date < today).sort((a, b) => b.at - a.at);
  return workouts.filter((w) => w.date === today).flatMap((w) => w.exercises || []).map((e) => {
    const old = before.flatMap((w) => (w.exercises || []).filter((x) => x.name === e.name)); const v = e1rm(e.kg, e.reps); const top = (x) => (x.kg && x.reps ? `${mass(x.kg, units)} for ${x.reps}` : x.reps ? `${x.reps} reps` : undefined); const seen = old.map((x) => e1rm(x.kg, x.reps)).filter(Boolean);
    return { name: e.name, sets: e.sets, top: top(e), last: old[0] ? top(old[0]) : undefined, best: !!(v && seen.length >= 2 && v > 1.005 * Math.max(...seen)) };
  });
}

/** What was eaten today, as the coach sees it. */
export function foodsToday(day, itemNutrients, describeAmount) {
  return Object.values(day?.entries || {}).sort((a, b) => (a.at || 0) - (b.at || 0)).slice(0, 40).map((e) => { const n = itemNutrients(e); const r = (k) => (n[k] == null ? undefined : Math.round(n[k])); return { meal: e.meal, food: String(e.food.name).slice(0, 60), amount: describeAmount(e), kcal: r('kcal'), p: r('p'), c: r('c'), f: r('f'), fiber: r('fiber'), na: r('na') }; });
}
/** The one food that made up a big share of something today, if there is one. */
export function biggest(foods, key, total, share) {
  const by = {}; for (const x of foods) by[x.food] = (by[x.food] || 0) + (x[key] || 0); const top = Object.entries(by).sort((a, b) => b[1] - a[1])[0];
  return top && foods.length > 1 && total > 0 && top[1] >= share * total ? { name: top[0], v: Math.round(top[1]) } : null;
}
