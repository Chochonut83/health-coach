// Light rain or snow over the dashboard. One canvas on top of everything, so the blurred panels under it never have
// to be redrawn. It fades where a panel is, draws at most 30 times a second, and stops while the page is hidden.
import { useEffect, useRef } from 'react';

const rnd = (a, b) => a + Math.random() * (b - a);
/** amount: 1 light, 2 steady, 3 heavy. Even heavy stays gentle enough to read through. */
export default function Falling({ kind, amount }) {
  const ref = useRef(null);
  useEffect(() => {
    const c = ref.current; const g = c.getContext('2d'); const still = window.matchMedia('(prefers-reduced-motion: reduce)'); let W = 0; let H = 0; let u = 1; let cards = []; let bits = []; let drops = []; let raf = 0; let last = 0; let wait = 0;
    const n = (kind === 'snow' ? [0, 170, 260, 360] : [0, 70, 110, 160])[amount] || 110;
    const bit = (any) => { const z = Math.random(); const y = any ? rnd(-0.1, 1) * H : rnd(-0.12, -0.01) * H; return kind === 'snow' ? { x: rnd(-0.1, 1.1) * W, y, r: (0.9 + z * z * 3) * u, v: (24 + z * 46) * u, s: rnd(0, 6.3), w: rnd(0.4, 1.1), a: 0.35 + z * 0.5 } : { x: rnd(-0.05, 1.15) * W, y, l: (16 + z * 26) * u, v: (720 + z * 520) * u, a: 0.1 + z * 0.2 }; };
    const drop = (any) => ({ x: rnd(0, W), y: any ? rnd(0, H) : rnd(-0.02, 0.7) * H, r: rnd(1.6, 4.6) * u, v: 0, hold: rnd(2, 16), age: any ? 9 : 0, trail: 0 });
    const size = () => {
      const d = Math.min(window.devicePixelRatio || 1, 1.5); const b = c.getBoundingClientRect(); W = b.width; H = b.height; u = Math.max(0.6, H / 1080); c.width = Math.round(W * d); c.height = Math.round(H * d); g.setTransform(d, 0, 0, d, 0, 0);
      bits = Array.from({ length: n }, () => bit(true)); drops = kind === 'rain' ? Array.from({ length: 26 + amount * 12 }, () => drop(true)) : [];
    };
    const find = () => { const b = c.getBoundingClientRect(); cards = [...document.querySelectorAll('.card,.door,.glasscard')].map((e) => { const r = e.getBoundingClientRect(); return [r.left - b.left, r.top - b.top, r.right - b.left, r.bottom - b.top]; }); };
    const over = (x, y) => cards.some((r) => x > r[0] && x < r[2] && y > r[1] && y < r[3]);
    const paint = (dt) => {
      g.clearRect(0, 0, W, H);
      if (kind === 'snow') {
        g.fillStyle = '#fff';
        for (const p of bits) { p.s += dt * p.w; p.y += p.v * dt; p.x += (Math.sin(p.s) * 16 + 9) * u * dt; if (p.y > H + 8) Object.assign(p, bit(false)); g.globalAlpha = p.a * (over(p.x, p.y) ? 0.28 : 1); g.beginPath(); g.arc(p.x, p.y, p.r, 0, 6.3); g.fill(); }
      } else {
        g.strokeStyle = '#dbe8f5'; g.lineWidth = 1.1 * u; g.lineCap = 'round';
        for (const p of bits) { p.y += p.v * dt; p.x -= p.v * 0.1 * dt; if (p.y > H + 40) Object.assign(p, bit(false)); g.globalAlpha = p.a * (over(p.x, p.y) ? 0.25 : 1); g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x + p.l * 0.1, p.y - p.l); g.stroke(); }
        for (const p of drops) { // beads on the glass: they sit, then slide
          p.age += dt; p.hold -= dt; if (p.hold < 0) { p.v = Math.min(p.v + 60 * u * dt, 90 * u); p.y += p.v * dt; p.trail = Math.min(p.trail + p.v * dt, 46 * u); } if (p.y > H + 10) { Object.assign(p, drop(false)); continue; }
          const a = Math.min(1, p.age) * (over(p.x, p.y) ? 0.42 : 0.85);
          if (p.trail > 2) { const t = g.createLinearGradient(0, p.y - p.trail, 0, p.y); t.addColorStop(0, 'rgba(225,236,247,0)'); t.addColorStop(1, 'rgba(225,236,247,.22)'); g.globalAlpha = a; g.strokeStyle = t; g.lineWidth = p.r * 0.9; g.beginPath(); g.moveTo(p.x, p.y - p.trail); g.lineTo(p.x, p.y); g.stroke(); }
          g.globalAlpha = a; const s = g.createRadialGradient(p.x, p.y + p.r * 0.5, p.r * 0.1, p.x, p.y, p.r * 1.15); s.addColorStop(0, 'rgba(235,244,252,.55)'); s.addColorStop(0.7, 'rgba(160,184,208,.22)'); s.addColorStop(1, 'rgba(14,22,34,.38)'); g.fillStyle = s; g.beginPath(); g.ellipse(p.x, p.y, p.r * 0.92, p.r * 1.12, 0, 0, 6.3); g.fill();
          g.fillStyle = 'rgba(255,255,255,.85)'; g.beginPath(); g.arc(p.x - p.r * 0.3, p.y - p.r * 0.4, p.r * 0.2, 0, 6.3); g.fill();
        }
      }
      g.globalAlpha = 1;
    };
    const loop = (t) => { raf = requestAnimationFrame(loop); if (t - last < 32) return; const dt = Math.min(0.06, (t - last) / 1000); last = t; paint(dt); };
    const go = () => { cancelAnimationFrame(raf); if (document.visibilityState !== 'visible') return; find(); if (still.matches) { paint(0); return; } raf = requestAnimationFrame(loop); };
    const resize = () => { clearTimeout(wait); wait = setTimeout(() => { size(); go(); }, 120); };
    size(); go(); const t = setInterval(find, 4000); window.addEventListener('resize', resize); document.addEventListener('visibilitychange', go); still.addEventListener('change', go);
    return () => { cancelAnimationFrame(raf); clearInterval(t); clearTimeout(wait); window.removeEventListener('resize', resize); document.removeEventListener('visibilitychange', go); still.removeEventListener('change', go); };
  }, [kind, amount]);
  return <canvas ref={ref} className="falling" data-kind={kind} aria-hidden="true" />;
}
