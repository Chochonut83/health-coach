import { createContext, useContext, useEffect, useId, useRef, useState } from 'react';

export const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);

const P = {
  home: 'M4 11.500 12 4l8 7.500M6.500 9.500V20h11V9.500',
  today: 'M12 3v3M12 18v3M3 12h3M18 12h3M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10Z', foods: 'M12 8c-2-2-7-1.5-7 4 0 4.5 3 8 5 8 .8 0 1.2-.5 2-.5s1.2.5 2 .5c2 0 5-3.5 5-8 0-5.5-5-6-7-4ZM12 8c0-2 1-4 3-5',
  plus: 'M12 5v14M5 12h14', trends: 'M4 19V5M4 19h16M7 14l4-4 3 3 6-6', coach: 'M4 5h16v11h-8l-5 4v-4H4zM8.5 10.500h7',
  mic: 'M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3ZM6 11a6 6 0 0 0 12 0M12 17v4', camera: 'M4 8h3l2-3h6l2 3h3v11H4zM12 10a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Z',
  barcode: 'M4 6v12M7 6v12M10 6v9M13 6v12M16 6v9M20 6v12', x: 'M6 6l12 12M18 6L6 18', left: 'M15 5l-7 7 7 7', right: 'M9 5l7 7-7 7', down: 'M5 9l7 7 7-7', check: 'M5 12.500l4.5 4.500L19 7.5',
  user: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM5 20c.5-4 3.5-6 7-6s6.5 2 7 6', search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14ZM16 16l4.5 4.5', more: 'M5 12h.01M12 12h.01M19 12h.01',
  scale: 'M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1ZM8 10a5 5 0 0 1 8 0l-2.5 2h-3z', file: 'M6 3h8l4 4v14H6zM14 3v4h4M9 13h6M9 17h6', warn: 'M12 4 2.5 20h19zM12 10v4M12 17h.01',
  steps: 'M8 4c2 0 3 2 3 5s-1 4-2.5 4S6 12 6 9s0-5 2-5ZM7 15.500h3.500c0 2-.5 3.5-1.8 3.500S7 17.5 7 15.500ZM16 7c-2 0-3 2-3 5', moon: 'M19 14.500A8 8 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.500Z', trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13', pill: 'M8.5 20a4.5 4.5 0 0 1-3.2-7.700l7-7a4.5 4.5 0 0 1 6.4 6.400l-7 7A4.5 4.5 0 0 1 8.5 20ZM9 8.800l6.2 6.2',
};
export function Icon({ name, size = 22, ...r }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={name === 'more' ? 3 : 1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...r}><path d={P[name]} /></svg>;
}

// Phone back button closes the top sheet instead of leaving the app.
const stack = []; let guarded = false;
if (typeof window !== 'undefined') window.addEventListener('popstate', () => {
  guarded = false; const top = stack[stack.length - 1];
  if (top) { top.current(); setTimeout(() => { if (stack.length && !guarded) { window.history.pushState({ hc: 1 }, ''); guarded = true; } }, 60); }
});

export function Sheet({ title, onClose, children, footer, full, back }) {
  const id = useId(); const ref = useRef(null); const close = useRef(onClose); close.current = onClose;
  useEffect(() => {
    const prev = document.activeElement; stack.push(close);
    if (!guarded) { window.history.pushState({ hc: 1 }, ''); guarded = true; }
    ref.current?.focus({ preventScroll: true });
    const key = (e) => { if (e.key === 'Escape' && stack[stack.length - 1] === close) close.current(); };
    window.addEventListener('keydown', key); document.documentElement.classList.add('locked');
    return () => { stack.splice(stack.indexOf(close), 1); window.removeEventListener('keydown', key); if (!stack.length) document.documentElement.classList.remove('locked'); prev?.focus?.({ preventScroll: true }); };
  }, []);
  return (
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <section className={`sheet ${full ? 'sheet--full' : ''}`} role="dialog" aria-modal="true" aria-labelledby={id} tabIndex={-1} ref={ref}>
        <header className="sheet__head">
          {back ? <button className="iconbtn" onClick={back} aria-label="Back"><Icon name="left" /></button> : null}
          <h2 id={id}>{title}</h2>
          <button className="iconbtn" onClick={onClose} aria-label="Close"><Icon name="x" /></button>
        </header>
        <div className="sheet__body">{children}</div>
        {footer ? <footer className="sheet__foot">{footer}</footer> : null}
      </section>
    </div>
  );
}

export function Segmented({ options, value, onChange, label }) {
  return <div className="seg" role="radiogroup" aria-label={label}>{options.map(([v, l]) => <button key={v} type="button" role="radio" aria-checked={value === v} className={value === v ? 'on' : ''} onClick={() => onChange(v)}>{l}</button>)}</div>;
}
export function Field({ label, hint, children }) { return <label className="field"><span>{label}</span>{children}{hint ? <small>{hint}</small> : null}</label>; }

/** Number box that keeps what's typed ("1." or "") and reports a number or null. */
export function Num({ value, onChange, suffix, ...r }) {
  const [t, setT] = useState(value == null ? '' : String(value)); const last = useRef(value);
  useEffect(() => { if (value !== last.current) { last.current = value; setT(value == null ? '' : String(Number(Number(value).toFixed(2)))); } }, [value]);
  const set = (s) => { const c = s.replace(',', '.'); if (!/^\d*\.?\d*$/.test(c)) return; setT(c); const v = c === '' || c === '.' ? null : Number(c); last.current = v; onChange(v); };
  const input = <input inputMode="decimal" autoComplete="off" value={t} onChange={(e) => set(e.target.value)} onFocus={(e) => e.target.select()} {...r} />;
  return suffix ? <span className="suffix">{input}<i>{suffix}</i></span> : input;
}
export function Notice({ tone = 'info', icon, children }) { return <div className={`notice notice--${tone}`} role={tone === 'error' ? 'alert' : undefined}>{icon ? <Icon name={icon} size={20} /> : null}<div>{children}</div></div>; }
export function Busy({ children }) { return <div className="busy" role="status"><span className="spin" />{children}</div>; }
export function Switch({ checked, onChange, children }) { return <label className="switch"><span>{children}</span><input type="checkbox" role="switch" checked={!!checked} onChange={(e) => onChange(e.target.checked)} /></label>; }
export const errorText = (e) => (e?.friendly ? e.message : 'That didn’t work. Check your connection and try again.');

/** Two-tap delete, so nothing is lost to a stray touch and no browser pop-ups are needed. */
export function ConfirmButton({ children, confirm = 'Tap again to delete', onConfirm, className = 'btn btn--danger' }) {
  const [on, setOn] = useState(false);
  useEffect(() => { if (!on) return undefined; const t = setTimeout(() => setOn(false), 4000); return () => clearTimeout(t); }, [on]);
  return <button type="button" className={className} onClick={() => (on ? onConfirm() : setOn(true))}>{on ? confirm : children}</button>;
}
