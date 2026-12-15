// Turns the lines copied from a body scan into numbers. The AI only transcribes; units are converted here.
import { LB } from './calc.js';

const FIELDS = { weight: 'weightKg', body_fat_percent: 'bodyFat', lean_mass: 'leanKg', skeletal_muscle: 'muscleKg', visceral_fat_level: 'visceral', bmr: 'bmr', height: 'heightCm', waist: 'waistCm', resting_heart_rate: 'restingHr' };
export const FIELD_NAMES = [...Object.keys(FIELDS), 'other'];
const OK = { weightKg: [30, 320], bodyFat: [3, 65], leanKg: [20, 200], muscleKg: [8, 130], visceral: [0, 60], bmr: [600, 5000], heightCm: [120, 230], waistCm: [40, 220], restingHr: [30, 150] };

export function fromLines(lines = []) {
  const out = {}; const other = [];
  for (const { field, label, value, unit } of lines) {
    const u = String(unit || '').toLowerCase().trim(); const key = FIELDS[field]; let v = Number(value);
    if (!Number.isFinite(v)) continue;
    if (!key) { if (label && other.length < 5) other.push(`${label} ${value}${u && u !== '%' ? ' ' : ''}${unit || ''}`.trim()); continue; }
    if (key in out) continue; // the first reading on the page is the current one
    if (/Kg$/.test(key)) { if (/^lb|pound/.test(u)) v *= LB; else if (u && !/^kg|kilo/.test(u)) continue; }
    if (/Cm$/.test(key)) { if (/^in|"/.test(u)) v *= 2.54; else if (/^m$|^met/.test(u)) v *= 100; else if (/^f/.test(u)) v *= 30.48; else if (u && !/^c/.test(u)) continue; }
    const [lo, hi] = OK[key]; if (v < lo || v > hi) continue; // a misread is better left blank than saved
    out[key] = Number(v.toFixed(2));
  }
  // Lean mass can't be more than body weight.
  if (out.weightKg && out.leanKg > out.weightKg) delete out.leanKg;
  if (other.length) out.highlights = other;
  return out;
}
