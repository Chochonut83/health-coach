import { useEffect, useRef, useState } from 'react';
import { calendarScript, placeUrl, readPlaces } from '../lib/desk.js';

const when = (t) => new Date(t).toLocaleString('en-CA', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export default function Settings({ store, st, calendar, hevy, samsung, records, onClose }) {
  const box = useRef(null); const desk = st.profile.desk || {};
  useEffect(() => { const d = box.current; d.showModal(); return () => d.close(); }, []);
  const link = (on, at, err, off) => (err ? err : on ? `Connected${at ? `, last checked ${when(at)}` : ''}` : off);
  return <dialog ref={box} className="settings" aria-labelledby="h-set" onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === box.current) onClose(); }}><div className="settings__in">
    <div className="settings__top"><h2 id="h-set">Settings</h2><button onClick={onClose}>Close</button></div>
    <Place desk={desk} store={store} />
    <Calendar calendar={calendar} />
    <section><h3>Privacy</h3><label className="check"><input type="checkbox" checked={!!desk.hideNames} onChange={(e) => store.setProfile({ desk: { hideNames: e.target.checked } })} />Hide event and task names, for when others can see your screen</label></section>
    <section><h3>Your data</h3><p>Hevy: {link(st.profile.hevy?.on, st.profile.hevy?.at, hevy.error, 'not connected')}</p><p>Samsung Health: {link(st.profile.samsung?.on, st.profile.samsung?.at, samsung.error, 'not connected')}</p>
      <p className="soft">{records.full ? 'PRs are checked against your whole Hevy history.' : 'PRs are checked against the last 4 months until your full Hevy history has been read.'}</p>
      <p className="soft">Food, Hevy and Samsung Health are set up in the main app. Changes to these settings show on all your PCs.</p>
      <div className="line"><a className="btn" href={import.meta.env.BASE_URL} target="_blank" rel="noreferrer">Open Health Coach</a><button className="btn" onClick={() => store.signOut()}>Sign out on this PC</button></div></section>
    <p className="credits">Weather by <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a>. Shoe adapted from a 3D model by Shopify, <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>.</p>
  </div></dialog>;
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

function Calendar({ calendar }) {
  const [busy, setBusy] = useState(false); const [url, setUrl] = useState(''); const [msg, setMsg] = useState(''); const [steps, setSteps] = useState(false); const [sure, setSure] = useState(false);
  useEffect(() => { if (calendar.on) calendar.link().then(setUrl).catch(() => {}); else setUrl(''); }, [calendar.on]);
  const run = async (f) => { setBusy(true); setMsg(''); try { await f(); } catch { setMsg('That didn’t work. Check your connection and try again.'); } finally { setBusy(false); } };
  const copy = async () => { try { await navigator.clipboard.writeText(calendarScript(url)); setMsg('Copied.'); } catch { setMsg('Your browser blocked copying. Select the text below and copy it.'); setSteps('text'); } };
  const linked = !!calendar.note;
  return <section><h3>Google Calendar</h3>
    {!calendar.on ? <><p>Your events and Google Tasks for today become your task list. A small script in your own Google account sends the next two weeks here every 15 minutes, so you never have to sign in again.</p>
      <p className="soft">It only reads. Each update waits on a Google server in the US until a PC picks it up, then sits with your other data in Montréal. The AI coach never sees it.</p><button className="btn btn--main" disabled={busy} onClick={() => run(async () => { setUrl(await calendar.connect()); setSteps(true); })}>Set up calendar</button></>
      : <>{linked ? <><p>Connected. Last change {when(calendar.note.at)}.</p><p className="soft">Ticking something off here doesn’t change it in Google. A Google task comes back the next day until you complete it there too.</p></> : null}{calendar.error ? <p className="bad">{calendar.error}</p> : null}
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
