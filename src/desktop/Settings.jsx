import { useEffect, useRef, useState } from 'react';
import { calendarScript, placeUrl, readPlaces, wallpaperCode } from '../lib/desk.js';
import { dayKey } from '../lib/calc.js';
import { newKey } from '../lib/samsung.js';
import { readSize, saveMotion, saveSize } from './fit.js';

const when = (t) => new Date(t).toLocaleString('en-CA', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export default function Settings({ live, signOut, store, st, calendar, hevy, samsung, records, motion, setMotion, onPreview, onClose }) {
  const box = useRef(null); const last = Math.max(0, ...Object.values(st.days[dayKey()]?.entries || {}).map((e) => e.at || 0)); const desk = st.profile.desk || {};
  useEffect(() => { const d = box.current; d.showModal(); return () => d.close(); }, []);
  const link = (on, at, err, off) => (err ? err : on ? `Connected${at ? `, last checked ${when(at)}` : ''}` : off);
  return <dialog ref={box} className="settings" aria-labelledby="h-set" onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === box.current) onClose(); }}><div className="settings__in">
    <div className="settings__top"><h2 id="h-set">Settings</h2><button onClick={onClose}>Close</button></div>
    <Place desk={desk} store={store} />
    <Look motion={motion} setMotion={setMotion} onPreview={onPreview} />
    <Calendar calendar={calendar} />
    <Wallpaper store={store} />
    <Size />
    <section><h3>Privacy</h3><label className="check"><input type="checkbox" checked={!!desk.hideNames} onChange={(e) => store.setProfile({ desk: { hideNames: e.target.checked } })} />Hide event and task names, for when others can see your screen</label></section>
    <section><h3>Your data</h3><p>Phone app: {live ? 'live' : 'not live right now, reconnecting'}{last ? `. Last food logged today at ${new Date(last).toLocaleTimeString('en-CA', { hour: 'numeric', minute: '2-digit' })}` : '. No food logged today has arrived'}</p><p className="soft">If food you added is missing here, open Health Coach on your phone and check that you’re signed in.</p><p>Hevy: {link(st.profile.hevy?.on, st.profile.hevy?.at, hevy.error, 'not connected')}</p><p>Samsung Health: {link(st.profile.samsung?.on, st.profile.samsung?.at, samsung.error, 'not connected')}</p>
      <p className="soft">{records.full ? 'PRs are checked against your whole Hevy history.' : 'PRs are checked against the last 4 months until your full Hevy history has been read.'}</p>
      <p className="soft">Food, Hevy and Samsung Health are set up in the main app. Changes to these settings show on all your PCs.</p>
      <div className="line"><a className="btn" href={import.meta.env.BASE_URL} target="_blank" rel="noreferrer">Open Health Coach</a><button className="btn" onClick={signOut}>Sign out on this PC</button></div></section>
    <p className="credits">Weather by <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a>. Shoe adapted from a 3D model by Shopify, <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>.</p>
  </div></dialog>;
}

const LOOKS = [['Sunny', { scene: 'sunny' }], ['Cloudy', { scene: 'cloudy' }], ['Rain', { scene: 'rain', fall: 'rain', amount: 2 }], ['Snow', { scene: 'snow', fall: 'snow', amount: 2 }], ['Clear night', { scene: 'night', night: true }], ['Snowy night', { scene: 'snow', fall: 'snow', amount: 2, night: true }]];
function Look({ motion, setMotion, onPreview }) {
  return <section><h3>Mountain weather</h3><p className="soft">The mountain follows the weather in your city. Try each look for 20 seconds:</p><div className="line">{LOOKS.map(([n, x]) => <button key={n} className="btn" onClick={() => onPreview(x)}>{n}</button>)}</div>
    <label className="check"><input type="checkbox" checked={motion} onChange={(e) => { setMotion(e.target.checked); saveMotion(e.target.checked); }} />Falling rain and snow on this PC</label></section>;
}

function Place({ desk, store }) {
  const [q, setQ] = useState(''); const [list, setList] = useState(null); const [msg, setMsg] = useState('');
  async function find(e) {
    e.preventDefault(); if (!q.trim()) { setMsg('Type a city first.'); return; } setMsg('Looking'); setList(null);
    try { const r = await fetch(placeUrl(q.trim())); if (!r.ok) throw new Error(); const p = readPlaces(await r.json()); setList(p); setMsg(p.length ? '' : 'No city by that name. Try just the city, without the province.'); } catch { setMsg('Couldn’t search. Check your connection and try again.'); }
  }
  const pick = (p) => { store.setProfile({ desk: { place: p } }); setList(null); setQ(''); setMsg(''); };
  return <section><h3>Weather</h3>{desk.place ? <p>{desk.place.name}</p> : <p className="soft">Pick a city to show its weather. Only the city is sent to the weather service.</p>}
    <form className="line" onSubmit={find}><input aria-label="City" placeholder={desk.place ? 'Change city' : 'City'} value={q} onChange={(e) => setQ(e.target.value)} /><button className="btn">Search</button></form>
    <p className="msg" role="status">{msg}</p>{list?.length ? <ul className="picks">{list.map((p) => <li key={p.name + p.lat}><button onClick={() => pick(p)}>{p.name}</button></li>)}</ul> : null}</section>;
}

function Size() {
  const [n, setN] = useState(readSize); const set = (v) => { setN(v); saveSize(v); };
  return <section><h3>Size on this screen</h3><p className="soft">If the edges are cut off, make it smaller.</p><div className="line size"><input type="range" aria-label="Size" min="50" max="110" step="1" value={n} onChange={(e) => set(Number(e.target.value))} /><span>{n}%</span>{n !== 100 ? <button className="btn" onClick={() => set(100)}>Reset</button> : null}</div></section>;
}

const PROBLEM = { 'auth/operation-not-allowed': 'Email/Password sign-in is still off in Firebase. Turn it on (step 1), then try again.', 'auth/popup-blocked': 'Your browser blocked the Google window. Allow pop-ups for this page, then try again.', 'auth/popup-closed-by-user': 'The Google window was closed. Try again.' };
/** Google won't sign in inside a wallpaper app, so the owner makes a private link here and pastes it there. */
function Wallpaper({ store }) {
  const [code, setCode] = useState(''); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState(''); const [sure, setSure] = useState(false);
  useEffect(() => { store.getSecret('wallpaper').then(setCode).catch(() => {}); }, [store]);
  const url = `${window.location.origin}${window.location.pathname}#w=${code}`;
  const run = async (f) => { setBusy(true); setMsg(''); try { await f(); } catch (e) { setMsg(PROBLEM[e.code] || 'That didn’t work. Check your connection and try again.'); } finally { setBusy(false); } };
  const make = () => run(async () => { const pw = newKey(); const c = wallpaperCode(await store.setPassword(pw), pw); store.setSecret('wallpaper', c); setCode(c); setMsg('Your link is ready.'); });
  const copy = async () => { try { await navigator.clipboard.writeText(url); setMsg('Copied. Paste it into Lively as the web address.'); } catch { setMsg('Your browser blocked copying. Press Copy again, or open this page in Chrome.'); } };
  return <section><h3>Wallpaper</h3>
    {code ? <><p>One link works on all your PCs. In Lively Wallpaper, add it as a web address.</p><p className="soft">Treat it like a password: anyone who has it can open your Health Coach. It’s safe on your own PCs. Don’t send it to anyone.</p><div className="line"><button className="btn btn--main" onClick={copy}>Copy the link</button>
      <button className="btn btn--plain" disabled={busy} onBlur={() => setSure(false)} onClick={() => { if (!sure) { setSure(true); return; } setSure(false); run(async () => { await store.setPassword(newKey()); store.setSecret('wallpaper', ''); setCode(''); setMsg('The old link no longer works.'); }); }}>{sure ? 'Tap again to turn it off' : 'Turn off this link'}</button></div></>
      : <><p>Shows this behind your desktop icons with Lively Wallpaper. Google won’t sign in there, so you make a private link instead.</p>
        <ol className="steps"><li>Once only: in <a href="https://console.firebase.google.com/project/health-coach-ccae5/authentication/providers" target="_blank" rel="noreferrer">Firebase sign-in methods</a>, choose Add new provider, Email/Password, switch on the first option and save.</li><li><button className="btn btn--main" disabled={busy} onClick={make}>Make the link</button></li></ol><p className="soft">You may have to sign in again on your phone and other PCs afterwards.</p></>}
    <p className="msg" role="status">{msg}</p></section>;
}

function Calendar({ calendar }) {
  const [busy, setBusy] = useState(false); const [url, setUrl] = useState(''); const [msg, setMsg] = useState(''); const [steps, setSteps] = useState(false); const [sure, setSure] = useState(false);
  useEffect(() => { if (calendar.on) calendar.link().then(setUrl).catch(() => {}); else setUrl(''); }, [calendar.on]);
  const run = async (f) => { setBusy(true); setMsg(''); try { await f(); } catch { setMsg('That didn’t work. Check your connection and try again.'); } finally { setBusy(false); } };
  const copy = async () => { try { await navigator.clipboard.writeText(calendarScript(url)); setMsg('Copied.'); } catch { setMsg('Your browser blocked copying. Select the text below and copy it.'); setSteps('text'); } };
  const linked = !!calendar.note; const old = linked && !calendar.note.from;
  return <section><h3>Google Calendar</h3>
    {!calendar.on ? <><p>Shows your events and Google Tasks for any day you click. An entry titled “Task: something” goes to your Tasks panel instead, which is how Claude adds tasks for you. A small script in your own Google account checks every 15 minutes and sends last month, this month and the next two, so you never have to sign in again.</p>
      <p className="soft">It only reads. Each update waits on a Google server in the US until a PC picks it up, then sits with your other data in Montréal. The AI coach never sees it.</p><button className="btn btn--main" disabled={busy} onClick={() => run(async () => { setUrl(await calendar.connect()); setSteps(true); })}>Set up calendar</button></>
      : <>{linked ? <p>Connected. Last change {when(calendar.note.at)}.</p> : null}{calendar.error ? <p className="bad">{calendar.error}</p> : null}
        {old && !steps ? <p><b>Your script is an older one that sends only two weeks.</b> To click any day, open it at <a href="https://script.google.com/home" target="_blank" rel="noreferrer">script.google.com</a>, replace all of it with a new copy, save, and run <b>start</b> again. <button className="btn" disabled={!url} onClick={copy}>Copy the new script</button></p> : null}
        {steps || !linked ? <ol className="steps">
          <li><button className="btn btn--main" disabled={!url} onClick={copy}>Copy the script</button></li>
          <li>Open <a href="https://script.google.com/home/projects/create" target="_blank" rel="noreferrer">a new Google script</a>, signed in to the account that has your calendar.</li>
          <li>Delete what’s there, paste, and press Ctrl+S to save.</li>
          <li>Press + beside <b>Services</b> on the left, choose <b>Google Tasks API</b>, then <b>Add</b>. Without this, only events come through, not the tasks you make in Google Calendar.</li>
          <li>Check that the box beside Debug says <b>start</b>, then press <b>Run</b>.</li>
          <li>Google asks for permission. Because you made this script yourself, it warns that it isn’t verified: choose Advanced, then Go to your project. The wording covers editing too, but this script never changes anything.</li>
          <li><button className="btn" disabled={busy} onClick={() => run(async () => { setMsg((await calendar.check()) ? 'Got it. Your calendar is here.' : 'Nothing has arrived yet. Run the script, then check again.'); })}>Check now</button></li></ol>
          : <button className="btn" onClick={() => setSteps(true)}>Show the setup steps</button>}
        {steps === 'text' ? <textarea readOnly aria-label="Calendar script" value={calendarScript(url)} onFocus={(e) => e.target.select()} /> : null}
        <button className="btn btn--plain" disabled={busy} onBlur={() => setSure(false)} onClick={() => { if (!sure) { setSure(true); return; } setSure(false); setSteps(false); run(calendar.disconnect); }}>{sure ? 'Tap again to disconnect' : 'Disconnect calendar'}</button></>}
    <p className="msg" role="status">{msg}</p></section>;
}
