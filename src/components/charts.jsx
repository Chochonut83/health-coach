import { useRef, useState } from 'react';
import { keyToDate } from '../lib/calc.js';

const W = 340; const H = 170; const L = 36; const Rr = 10; const T = 14; const B = 22;
const short = (k) => keyToDate(k).toLocaleDateString('en-CA', { month: 'short', day: 'numeric' });
function ticks(lo, hi, n = 4) { const raw = (hi - lo) / n || 1; const p = 10 ** Math.floor(Math.log10(raw)); const s = [1, 2, 2.5, 5, 10].map((m) => m * p).find((x) => x >= raw); const out = []; for (let v = Math.ceil(lo / s) * s; v <= hi + 1e-9; v += s) out.push(Number(v.toFixed(4))); return out; }

/** Pointer handling shared by both charts: drag a finger across to read values. */
function useScrub(count, xAt) {
  const ref = useRef(null); const [i, setI] = useState(null);
  const move = (e) => { const r = ref.current.getBoundingClientRect(); const x = ((e.clientX - r.left) / r.width) * W; let best = 0; for (let j = 1; j < count; j += 1) if (Math.abs(xAt(j) - x) < Math.abs(xAt(best) - x)) best = j; setI(best); };
  const key = (e) => { if (e.key === 'ArrowRight') setI((v) => Math.min(count - 1, (v ?? -1) + 1)); if (e.key === 'ArrowLeft') setI((v) => Math.max(0, (v ?? count) - 1)); };
  return [i, { ref, onPointerDown: move, onPointerMove: move, onPointerLeave: () => setI(null), onKeyDown: key, onBlur: () => setI(null), tabIndex: 0 }];
}
function Tip({ x, children }) { return <div className="tip" style={{ left: `${Math.min(80, Math.max(20, (x / W) * 100))}%` }}>{children}</div>; }

export function WeightChart({ points, unit, label }) {
  const first = keyToDate(points[0].date).getTime(); const span = Math.max(1, keyToDate(points[points.length - 1].date).getTime() - first);
  const vals = points.flatMap((p) => [p.v, p.t]); let lo = Math.min(...vals); let hi = Math.max(...vals); const pad = Math.max(1, (hi - lo) * 0.15); lo -= pad; hi += pad;
  const x = (j) => L + 6 + ((keyToDate(points[j].date).getTime() - first) / span) * (W - L - Rr - 12); const y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const [i, on] = useScrub(points.length, x); const end = points.length - 1;
  return <div className="chart"><svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} {...on}>
    {ticks(lo, hi, 3).map((v) => <g key={v}><line x1={L} x2={W - Rr} y1={y(v)} y2={y(v)} className="grid" /><text x={L - 6} y={y(v) + 4} textAnchor="end">{v}</text></g>)}
    <text x={x(0)} y={H - 5}>{short(points[0].date)}</text>{end ? <text x={W - Rr} y={H - 5} textAnchor="end">{short(points[end].date)}</text> : null}
    {i != null ? <line x1={x(i)} x2={x(i)} y1={T} y2={H - B} className="cross" /> : null}
    {points.map((p, j) => <circle key={p.date} cx={x(j)} cy={y(p.v)} r="3" className="raw" />)}
    <path d={points.map((p, j) => `${j ? 'L' : 'M'}${x(j).toFixed(1)} ${y(p.t).toFixed(1)}`).join('')} className="line" />
    <circle cx={x(i ?? end)} cy={y(points[i ?? end].t)} r="5" className="enddot" /></svg>
    {i != null ? <Tip x={x(i)}><b>{points[i].v.toFixed(1)} {unit}</b><span>Trend {points[i].t.toFixed(1)}</span><span>{short(points[i].date)}</span></Tip> : null}
    <div className="legend"><span><i className="k-line" />Trend</span><span><i className="k-dot" />Weigh-ins</span></div></div>;
}

export function DayBars({ days, target, unit, cls, label, targetLabel, dp = 0 }) {
  const max = Math.max(target * 1.15, ...days.map((d) => d.v || 0)); const bw = (W - L - Rr) / days.length; const x = (j) => L + bw * (j + 0.5); const y = (v) => T + (1 - v / max) * (H - T - B); const w = Math.min(24, bw - 3);
  const [i, on] = useScrub(days.length, x);
  return <div className="chart"><svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} {...on}>
    {ticks(0, max, 3).map((v) => <g key={v}><line x1={L} x2={W - Rr} y1={y(v)} y2={y(v)} className="grid" /><text x={L - 6} y={y(v) + 4} textAnchor="end">{v.toLocaleString('en-CA')}</text></g>)}
    {days.map((d, j) => { const h = H - B - y(d.v || 0); if (h < 0.5) return null; const r = Math.min(4, h, w / 2); const x0 = x(j) - w / 2; return <path key={d.date} className={`barm ${cls} ${i != null && i !== j ? 'dim' : ''}`} d={`M${x0} ${H - B}V${y(d.v) + r}q0 ${-r} ${r} ${-r}h${w - 2 * r}q${r} 0 ${r} ${r}V${H - B}z`} />; })}
    <line x1={L} x2={W - Rr} y1={y(target)} y2={y(target)} className="ref" /><text x={W - Rr} y={y(target) - 5} textAnchor="end" className="reflabel">{targetLabel}</text>
    <text x={L} y={H - 5}>{short(days[0].date)}</text><text x={W - Rr} y={H - 5} textAnchor="end">{short(days[days.length - 1].date)}</text></svg>
    {i != null ? <Tip x={x(i)}><b>{days[i].v ? `${Number(days[i].v.toFixed(dp)).toLocaleString('en-CA')} ${unit}` : 'Not logged'}</b><span>{short(days[i].date)}</span></Tip> : null}</div>;
}
