// Several copies of the dashboard can be open in one browser: a wallpaper app shows one on each monitor. Each would keep
// its own connections to Firestore open, and a browser allows six to a server when the network speaks HTTP/1.1, as many
// office networks do. The rest then wait for ever. So one page, the lead, does all the listening, syncing and saving,
// and passes everything to the others. If the lead closes, or is paused, another page takes over.
const NAME = 'hc-desk'; const BEAT = 4000; const SILENT = 18000; const ANSWER = 12000;
const CALLS = ['setProfile', 'putNote', 'patchNote', 'getNote', 'getSecret', 'setSecret'];

export function shareStore(real) {
  if (typeof BroadcastChannel === 'undefined' || !navigator.locks) return Object.assign(Object.create(real), { isLead: () => true, onLead: (f) => { f(true); return () => {}; } });
  const me = Math.random().toString(36).slice(2); const line = new BroadcastChannel(NAME); const topics = new Map(); const asked = new Map(); const listeners = new Set();
  let lead = false; let user = null; let heard = Date.now(); let letGo = null; let wanted = false; let n = 0;
  const say = (m) => line.postMessage({ from: me, ...m });
  // A topic is one live thing: everything saved, one private note, or whether the connection is up.
  const start = (key) => { const [kind, arg] = key.split(/:(.*)/); const next = (v) => { const t = topics.get(key); if (!t) return; t.last = { v }; t.subs.forEach((f) => f(v)); say({ topic: key, v }); }; return kind === 'all' ? real.subscribe(arg, next) : kind === 'live' ? real.watchLive(arg, next) : real.watchNote(arg, next); };
  const topic = (key) => { if (!topics.has(key)) topics.set(key, { subs: new Set(), last: null, stop: null, far: false }); return topics.get(key); };
  const run = (key) => { const t = topic(key); if (lead && user && !t.stop) { t.stop = () => {}; const stop = start(key); t.stop = stop || (() => {}); } };
  const setLead = (on) => {
    if (on === lead) return; lead = on; heard = Date.now();
    if (on) { say({ beat: true, fresh: true }); [...topics.keys()].forEach(run); } else { topics.forEach((t) => { t.stop?.(); t.stop = null; t.far = false; }); topics.forEach((t, key) => { if (t.subs.size) say({ want: key }); }); }
    listeners.forEach((f) => f(on));
  };
  const stand = (steal) => { // hold the lock for as long as this page leads
    if (wanted && !steal) return; wanted = true;
    navigator.locks.request(NAME, steal ? { steal: true } : {}, () => { if (!user) return undefined; setLead(true); return new Promise((done) => { letGo = done; }); }).catch(() => {}).finally(() => { if (steal || lead) setLead(false); letGo = null; wanted = false; if (user) setTimeout(() => stand(false), 500); });
  };
  const call = (name, args) => new Promise((ok, no) => { n += 1; const id = `${me}${n}`; const t = setTimeout(() => { asked.delete(id); no(new Error('no answer')); }, ANSWER); asked.set(id, (m) => { clearTimeout(t); asked.delete(id); if (m.bad) no(Object.assign(new Error(m.bad), { code: m.code })); else ok(m.v); }); say({ call: name, args, id }); });
  line.onmessage = async ({ data: m }) => {
    if (m.beat) { heard = Date.now(); if (m.fresh && !lead) topics.forEach((t, key) => { if (t.subs.size) say({ want: key }); }); return; }
    if (m.topic) { if (lead) return; heard = Date.now(); const t = topics.get(m.topic); if (t) { t.last = { v: m.v }; t.subs.forEach((f) => f(m.v)); } return; }
    if (m.want) { if (!lead) return; const t = topic(m.want); t.far = true; if (t.last && t.stop) say({ topic: m.want, v: t.last.v }); else run(m.want); return; }
    if (m.call) { if (!lead || !user) return; try { const v = m.call === 'checkOwner' ? await real.checkOwner(user) : await real[m.call](...m.args); say({ reply: m.id, v }); } catch (e) { say({ reply: m.id, bad: e.message || 'error', code: e.code }); } return; }
    if (m.reply) asked.get(m.reply)?.(m);
  };
  const seen = () => document.visibilityState === 'visible';
  setInterval(() => { if (lead) say({ beat: true }); else if (user && seen() && Date.now() - heard > SILENT + parseInt(me.slice(0, 2), 36) * 4) { heard = Date.now(); stand(true); } }, BEAT);
  const listen = (key, f) => { const t = topic(key); t.subs.add(f); if (lead) { if (t.stop && t.last) { const { v } = t.last; queueMicrotask(() => t.subs.has(f) && f(v)); } else run(key); } else { if (t.last) { const { v } = t.last; queueMicrotask(() => t.subs.has(f) && f(v)); } say({ want: key }); } return () => { t.subs.delete(f); if (!t.subs.size && !t.far) { t.stop?.(); topics.delete(key); } }; };
  const shared = Object.create(real);
  Object.assign(shared, {
    isLead: () => lead, onLead: (f) => { listeners.add(f); f(lead); return () => listeners.delete(f); },
    onAuth: (f) => real.onAuth((u) => { const was = user?.uid; user = u; if (!u || (was && was !== u.uid)) { topics.forEach((t) => { t.stop?.(); t.stop = null; t.last = null; }); if (!u) letGo?.(); } if (u) { heard = Date.now(); stand(false); if (lead) [...topics.keys()].forEach(run); } f(u); }),
    subscribe: (uid, f) => listen(`all:${uid}`, f), watchNote: (k, f) => listen(`note:${k}`, f), watchLive: (uid, f) => listen(`live:${uid}`, f),
    checkOwner: async (u) => { // the first moments, before anyone leads, count as waiting
      for (let i = 0; i < 100 && !lead; i += 1) { if (i > 4) { try { return await Promise.race([call('checkOwner', []), new Promise((_, no) => { setTimeout(() => no(new Error('lead changed')), 3000); })]); } catch { /* ask again */ } } await new Promise((r) => { setTimeout(r, 100); }); }
      return real.checkOwner(u);
    },
    reconnect: async () => (lead ? real.reconnect() : undefined),
  });
  for (const name of CALLS) shared[name] = (...args) => { if (lead) return real[name](...args); const p = call(name, args).catch((e) => { if (e.message !== 'no answer') throw e; return real[name](...args); }); p.catch(() => {}); return p; };
  return shared;
}
