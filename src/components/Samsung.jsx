import { useEffect, useRef, useState } from 'react';
import { Busy, ConfirmButton, Icon, Notice, Sheet, errorText, useApp } from './ui.jsx';
import { mergeMessages, newKey, syncSettings } from '../lib/samsung.js';
import { download, friendly } from '../lib/media.js';

export const clock = (t) => new Date(t).toLocaleTimeString('en-CA', { hour: 'numeric', minute: '2-digit' });
export const describeMoves = (moves) => moves.map((x) => `${x.name.toLowerCase()} ${x.min} min`);
const when = (t) => new Date(t).toLocaleString('en-CA', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

/** Empties the drop box when the app opens or comes back to the front, then every minute while it's on screen. */
export function useSamsungSync({ ready, st, store }) {
  const [state, setState] = useState({ busy: false, error: '' }); const last = useRef(0); const running = useRef(null); const cur = useRef(st); cur.current = st; const on = !!st?.profile?.samsung?.on;
  async function check(force) {
    if (!force && (running.current || Date.now() - last.current < 50000)) return null; // just under a minute, so a timer that fires early isn't skipped
    if (running.current) await running.current.catch(() => {}); // one at a time
    const job = empty(force); running.current = job; try { return await job; } finally { if (running.current === job) running.current = null; }
  }
  async function empty(force) {
    if (!navigator.onLine) { if (force) throw friendly('You’re offline. Try again when you’re connected.'); return null; }
    last.current = Date.now(); setState({ busy: true, error: '' });
    try {
      const key = await store.getSecret('samsung'); if (!key) throw friendly('The link is missing. Disconnect, then connect again.');
      let test = false; let real = 0; const seen = Object.fromEntries(cur.current.phone.map((d) => [d.date, d]));
      const n = await store.readInbox(key, async (messages) => { const r = mergeMessages(Object.values(seen), messages); test ||= r.test; real += r.changed.length; r.changed.forEach((d) => { seen[d.date] = d; }); if (r.changed.length) store.putMany('phone', r.changed.map((d) => ({ ...d, id: d.date }))); });
      if (n) store.setProfile({ samsung: { on: true, at: Date.now(), ...(real ? { data: Date.now() } : {}) } });
      setState({ busy: false, error: '' }); return { n, test, real };
    } catch (e) { setState({ busy: false, error: errorText(e) }); throw e; }
  }
  useEffect(() => { if (!ready || !on) return undefined; const go = () => { if (document.visibilityState === 'visible') check().catch(() => {}); }; go(); const t = setInterval(go, 60000); document.addEventListener('visibilitychange', go); return () => { clearInterval(t); document.removeEventListener('visibilitychange', go); }; }, [ready, on]);
  return { ...state, check };
}

export default function Samsung({ onClose }) {
  const { st, store, samsung, toast } = useApp(); const p = st.profile.samsung || {}; const [key, setKey] = useState(''); const [busy, setBusy] = useState(''); const [err, setErr] = useState(''); const [note, setNote] = useState('');
  useEffect(() => { if (p.on) store.getSecret('samsung').then(setKey).catch(() => {}); }, [p.on]);
  async function run(label, f) { setErr(''); setNote(''); setBusy(label); try { await f(); } catch (e) { setErr(errorText(e)); } finally { setBusy(''); } }
  const start = () => run('Making your private link', async () => { const k = newKey(); await store.openInbox(k); store.setSecret('samsung', k); store.setProfile({ samsung: { on: true, at: null, data: null } }); setKey(k); });
  const look = () => run('Checking', async () => { const r = await samsung.check(true); setNote(!r?.n && Date.now() - (p.at || 0) < 5 * 60000 ? `You’re up to date. The last message came in ${when(p.at)}.` : !r?.n ? 'Nothing new has arrived yet. In HC Webhook, tap Sync Now, then check again.' : r.real ? `Got it. ${r.real} ${r.real === 1 ? 'day' : 'days'} updated.` : r.test ? 'The test message arrived, so the link works. Its made-up numbers were thrown away. Now tap Sync Now in HC Webhook.' : 'A message arrived, but it had no steps, sleep or workouts in it.'); });
  const url = key ? store.inboxUrl(key) : '';
  return <Sheet full title="Samsung Health" onClose={onClose}>
    {busy ? <Busy>{busy}</Busy> : null}{err || samsung.error ? <Notice tone="error">{err || samsung.error}</Notice> : null}{note ? <Notice>{note}</Notice> : null}
    {!p.on ? <><p>Brings in your steps, cardio and sleep about every 15 minutes. Lifting stays with Hevy, and anything Samsung Health recorded at the same time isn’t counted again.</p>
      <p className="muted">Web apps can’t read Samsung Health themselves, so a separate app on your phone, HC Webhook, reads it and sends it here. It’s made by an independent developer. Its code is public, and it’s listed at $14.99 once on the Play Store.</p>
      <p className="muted">What it sends waits in a locked box on a Google server in the US until you next open Health Coach. Then it moves in with the rest of your data in Montréal and the box is emptied.</p>
      <button className="btn btn--primary wide" disabled={!!busy} onClick={start}>Start setup</button></>
      : <>
        {p.data ? <Notice tone="good" icon="check">Connected. Last data {when(p.data)}.</Notice> : null}
        <button className={`btn wide ${p.data ? '' : 'btn--primary'}`} disabled={!!busy || samsung.busy} onClick={look}>Check for new data</button>
        <h3>{p.data ? 'Setup steps, if you need them again' : 'Set up your phone'}</h3>
        <ol className="steps">
          <li><b>Let Samsung Health share.</b> Open Samsung Health, then Settings, then Health Connect, and allow steps, sleep and exercise.</li>
          <li><b>Install HC Webhook</b> from the Play Store.<a className="btn wide" href="https://play.google.com/store/apps/details?id=com.hcwebhook.app" target="_blank" rel="noreferrer">Open in the Play Store</a></li>
          <li><b>Save this settings file</b>, then in HC Webhook open Settings, tap Settings backup, and import it. It holds your private link and the schedule: every 15 minutes.<button className="btn wide" disabled={!url} onClick={() => download('health-coach-sync.json', syncSettings(url), 'application/json')}><Icon name="file" size={20} /> Save the settings file</button></li>
          <li><b>Allow access</b> to steps, sleep and exercise when it asks, including in the background. Turn off battery limits for it if it offers.</li>
          <li><b>Tap Sync Now</b> in HC Webhook, come back here and check for new data.</li></ol>
        <button className="linkbtn" disabled={!url} onClick={async () => { try { await navigator.clipboard.writeText(url); toast('Link copied'); } catch { setErr('The phone blocked copying. Use the settings file instead.'); } }}>Copy the link instead, to add it by hand</button>
        <p className="muted small">Treat the link like a password. Someone who had it could send data in, but couldn’t read anything.</p>
        <ConfirmButton className="linkbtn danger" confirm="Tap again to disconnect" onConfirm={() => run('Disconnecting', async () => { const k = key || await store.getSecret('samsung'); if (k) await store.closeInbox(k); store.setSecret('samsung', ''); store.setProfile({ samsung: { on: false, at: null, data: null } }); setKey(''); toast('Samsung Health disconnected'); })}>Disconnect Samsung Health</ConfirmButton></>}</Sheet>;
}
