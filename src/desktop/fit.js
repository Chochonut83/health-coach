// Wallpaper apps can give a page more room than the screen shows when Windows display scaling is on.
// This shrinks the picture to what's really visible. Settings has a slider for anything it can't detect.
import { useEffect } from 'react';

const KEY = 'hc-desk-size';
export const readSize = () => { try { const n = Number(localStorage.getItem(KEY)); return n >= 50 && n <= 110 ? n : 100; } catch { return 100; } };
export function applyFit() {
  const room = Math.min(1, window.screen.width / window.innerWidth, window.screen.height / window.innerHeight); const auto = room > 0 && room < 0.97 ? room : 1;
  document.documentElement.style.setProperty('--fit', String((auto * readSize()) / 100));
}
export function saveSize(n) { try { localStorage.setItem(KEY, String(n)); } catch { /* private mode */ } applyFit(); }
export function useFit() { useEffect(() => { applyFit(); window.addEventListener('resize', applyFit); return () => window.removeEventListener('resize', applyFit); }, []); }

/** Falling rain and snow, on or off for this PC. */
const STILL = 'hc-desk-still';
export const readMotion = () => { try { return localStorage.getItem(STILL) !== '1'; } catch { return true; } };
export function saveMotion(on) { try { if (on) localStorage.removeItem(STILL); else localStorage.setItem(STILL, '1'); } catch { /* private mode */ } }
