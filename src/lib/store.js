// Data layer. One signed-in owner; everything lives under users/{uid}.
//   users/{uid}                 { profile }
//   users/{uid}/days/{date}     { date, entries: {id: {food, qty, unit, meal, at}}, supps: {id: {...}}, activity, coach, closedAt }
//   users/{uid}/foods|meals|supps|assessments/{id}
//   users/{uid}/weights/{date}  { date, kg, at }
//   users/{uid}/workouts/{date-time}  from Hevy
//   users/{uid}/phone/{date}    steps, sleep and cardio from Samsung Health
//   users/{uid}/private/samsung { key }   the drop box name; messages wait in the Realtime Database until read here
//   users/{uid}/private/hevy    { key }   the owner's Hevy key; never exported or sent to the AI
//   users/{uid}/private/calendar { key }   the drop box name for the desktop dashboard's calendar
//   users/{uid}/private/wallpaper { key } the sign-in link for a wallpaper app
//   users/{uid}/private/agenda|records|tasks   calendar events, best lifts and the task list, for the desktop dashboard; never sent to the AI
//   app/owner                   { uid }   set once by the first sign-in; nobody else can get in after that
import { firebaseConfig, appCheckSiteKey } from '../config.js';
import { addDays, dayKey } from './calc.js';
import { keepListening } from './live.js';

const COLLECTIONS = ['foods', 'meals', 'supps', 'weights', 'assessments', 'workouts', 'phone'];
export const HISTORY_DAYS = 120;
export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const empty = () => ({ profile: {}, days: {}, foods: [], meals: [], supps: [], weights: [], assessments: [], workouts: [], phone: [] });

// ---------------------------------------------------------------- Firebase
async function firebaseStore() {
  const [{ initializeApp }, A, F] = await Promise.all([import('firebase/app'), import('firebase/auth'), import('firebase/firestore')]);
  const app = initializeApp(firebaseConfig);
  if (appCheckSiteKey) {
    const C = await import('firebase/app-check');
    try { C.initializeAppCheck(app, { provider: new C.ReCaptchaEnterpriseProvider(appCheckSiteKey), isTokenAutoRefreshEnabled: true }); } catch (e) { console.warn('App Check', e); }
  }
  const auth = A.getAuth(app);
  const db = F.initializeFirestore(app, {
    // The phone app works offline, so it keeps a copy on the device. The dashboard only has to be live: with a shared copy,
    // one page does the listening for all of them, and if a wallpaper app pauses that page the rest go stale.
    localCache: globalThis.location?.pathname.includes('/desktop/') ? F.memoryLocalCache() : F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }),
    ignoreUndefinedProperties: true,
  });
  const sub = (uid, c, id) => (id ? F.doc(db, 'users', uid, c, id) : F.collection(db, 'users', uid, c));
  let uid = null; let onError = () => {};
  // Writes land in the offline cache at once and sync later, so screens never wait for the network.
  const go = (p) => { p.catch((e) => onError(e)); };
  const live = (q, next, opts = {}) => keepListening((ok, bad) => F.onSnapshot(q, opts, ok, bad), next, (e) => onError(e));

  return {
    mode: 'firebase', app,
    onError: (f) => { onError = f; },
    onAuth: (cb) => A.onAuthStateChanged(auth, (u) => { uid = u?.uid ?? null; cb(u); }),
    async signInGoogle() {
      const p = new A.GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' });
      await A.signInWithPopup(auth, p);
    },
    /**
     * Gives the owner's account a password as a second way in, for places Google's own sign-in refuses to run.
     * Signing in with it straight away proves that it works. Returns the account's email.
     */
    async setPassword(pw) {
      const me = auth.currentUser; const set = () => A.updatePassword(me, pw);
      try { await set(); } catch (e) { if (e.code !== 'auth/requires-recent-login') throw e; const p = new A.GoogleAuthProvider(); p.setCustomParameters({ login_hint: me.email }); await A.reauthenticateWithPopup(me, p); await set(); }
      await A.signInWithEmailAndPassword(auth, me.email, pw); return me.email;
    },
    signInPassword: async (email, pw) => { await A.signInWithEmailAndPassword(auth, email, pw); },
    signOut: async () => { await A.signOut(auth); },
    /** First account in becomes the owner. Returns false for anyone else. */
    async checkOwner(user) {
      const ref = F.doc(db, 'app', 'owner');
      const known = `hc-owner-${user.uid}`;
      try {
        const s = await F.getDoc(ref);
        if (!s.exists()) await F.setDoc(ref, { uid: user.uid });
        else if (s.data().uid !== user.uid) return false;
        try { localStorage.setItem(known, '1'); } catch { /* private mode */ }
        return true;
      } catch (e) {
        if (e.code === 'permission-denied') return false;
        let ok = false; try { ok = localStorage.getItem(known) === '1'; } catch { /* private mode */ }
        if (ok) return true; // offline, but this phone already proved ownership
        throw e;
      }
    },
    subscribe(id, cb) {
      uid = id; const st = empty(); const seen = new Set();
      const push = (k) => { seen.add(k); if (seen.size >= COLLECTIONS.length + 2) cb({ ...st }); };
      const un = [
        live(F.doc(db, 'users', uid), (s) => { st.profile = s.data()?.profile || {}; push('profile'); }),
        live(F.query(sub(uid, 'days'), F.where('date', '>=', addDays(dayKey(), -HISTORY_DAYS))), (s) => { st.days = Object.fromEntries(s.docs.map((d) => [d.id, d.data()])); push('days'); }),
        ...COLLECTIONS.map((c) => live(['workouts', 'phone'].includes(c) ? F.query(sub(uid, c), F.where('date', '>=', addDays(dayKey(), -HISTORY_DAYS))) : sub(uid, c), (s) => { st[c] = s.docs.map((d) => ({ ...d.data(), id: d.id })); push(c); })),
      ];
      return () => un.forEach((u) => u());
    },
    setProfile: (patch) => go(F.setDoc(F.doc(db, 'users', uid), { profile: patch }, { merge: true })),
    setDay: (date, patch) => go(F.setDoc(sub(uid, 'days', date), { ...patch, date }, { merge: true })),
    removeFromDay: (date, kind, id) => go(F.updateDoc(sub(uid, 'days', date), { [`${kind}.${id}`]: F.deleteField() })),
    put: (c, id, data) => go(F.setDoc(sub(uid, c, id), strip(data))),
    putMany(c, list) { for (let i = 0; i < list.length; i += 400) { const b = F.writeBatch(db); list.slice(i, i + 400).forEach((x) => b.set(sub(uid, c, x.id), strip(x))); go(b.commit()); } },
    remove: (c, id) => go(F.deleteDoc(sub(uid, c, id))),
    inboxUrl: (key) => `${firebaseConfig.databaseURL}/inbox/${key}.json`,
    async openInbox(key) { const D = await import('firebase/database'); await D.set(D.ref(D.getDatabase(app), `pairs/${key}`), uid); },
    async closeInbox(key) {
      const D = await import('firebase/database'); const d = D.getDatabase(app); const s = await D.get(D.ref(d, `inbox/${key}`));
      if (s.exists()) await D.update(D.ref(d), Object.fromEntries(Object.keys(s.val()).map((k) => [`inbox/${key}/${k}`, null]))); await D.remove(D.ref(d, `pairs/${key}`));
    },
    /** Hands over waiting messages, and empties the box only after they've been saved. */
    async readInbox(key, use) {
      const D = await import('firebase/database'); const d = D.getDatabase(app); let total = 0;
      for (let i = 0; i < 10; i += 1) {
        const s = await D.get(D.query(D.ref(d, `inbox/${key}`), D.orderByKey(), D.limitToFirst(50))); if (!s.exists()) break;
        const v = s.val(); const ids = Object.keys(v).sort(); await use(ids.map((k) => v[k])); total += ids.length;
        await D.update(D.ref(d), Object.fromEntries(ids.map((k) => [`inbox/${key}/${k}`, null]))); if (ids.length < 50) break;
      }
      return total;
    },
    getSecret: async (n) => (await F.getDoc(sub(uid, 'private', n))).data()?.key || '',
    setSecret: (n, key) => go(key ? F.setDoc(sub(uid, 'private', n), { key }) : F.deleteDoc(sub(uid, 'private', n))),
    // Small private notes, kept apart from what the coach reads.
    getNote: async (n) => (await F.getDoc(sub(uid, 'private', n))).data() || null,
    putNote: (n, data) => go(data ? F.setDoc(sub(uid, 'private', n), data) : F.deleteDoc(sub(uid, 'private', n))),
    /** One entry of a note's list, so two PCs can change different ones at the same time. Null removes it. */
    patchNote: (n, id, v) => go(F.setDoc(sub(uid, 'private', n), { list: { [id]: v || F.deleteField() } }, { merge: true })),
    watchNote: (n, cb) => live(sub(uid, 'private', n), (s) => cb(s.data() || null)),
    /** True while the connection to the saved data is really open, false when what's shown may be old. */
    watchLive: (id, cb) => live(F.doc(db, 'users', id), (s) => cb(!s.metadata.fromCache), { includeMetadataChanges: true }),
    /** Drops the connection and opens a new one, for after a PC sleeps or a wallpaper app pauses the page. */
    reconnect: async () => { try { await F.disableNetwork(db); } finally { await F.enableNetwork(db); } },
    async exportAll() {
      const out = { exportedAt: new Date().toISOString(), profile: (await F.getDoc(F.doc(db, 'users', uid))).data()?.profile || {} };
      for (const c of ['days', ...COLLECTIONS]) out[c] = (await F.getDocs(sub(uid, c))).docs.map((d) => ({ id: d.id, ...d.data() }));
      out.tasks = Object.values((await F.getDoc(sub(uid, 'private', 'tasks'))).data()?.list || {});
      return out;
    },
    async wipe() {
      const k = await this.getSecret('calendar'); if (k) await this.closeInbox(k); // or the calendar script would keep sending
      for (const c of ['days', 'private', ...COLLECTIONS]) {
        const docs = (await F.getDocs(sub(uid, c))).docs;
        for (let i = 0; i < docs.length; i += 400) { const b = F.writeBatch(db); docs.slice(i, i + 400).forEach((d) => b.delete(d.ref)); await b.commit(); }
      }
      await F.deleteDoc(F.doc(db, 'users', uid));
    },
  };
}
const strip = ({ id, ...rest }) => rest;

// ---------------------------------------------------------------- On this device only (before Firebase is connected, and for tests)
function merge(a, b) {
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) out[k] = v && typeof v === 'object' && !Array.isArray(v) && a?.[k] && typeof a[k] === 'object' && !Array.isArray(a[k]) ? merge(a[k], v) : v;
  return out;
}
function localStore() {
  const KEY = 'health-coach-demo';
  let st = empty(); let cb = () => {}; let user = null; let authCb = () => {}; const notes = {};
  try { const r = JSON.parse(localStorage.getItem(KEY)); if (r) { st = { ...st, ...r.st }; user = r.user; } } catch { /* start fresh */ }
  const save = () => { st = { ...st }; try { localStorage.setItem(KEY, JSON.stringify({ st, user })); } catch { /* storage full or blocked */ } cb(st); };
  return {
    mode: 'local', onError() {},
    onAuth(f) { authCb = f; setTimeout(() => f(user), 0); return () => {}; },
    async signInGoogle() { user = { uid: 'local', displayName: 'You' }; save(); authCb(user); },
    async setPassword(pw) { localStorage.setItem(`${KEY}-pw`, pw); return 'owner@example.com'; },
    async signInPassword(_, pw) { if (localStorage.getItem(`${KEY}-pw`) !== pw) throw Object.assign(new Error(), { code: 'auth/invalid-credential' }); user = { uid: 'local' }; save(); authCb(user); },
    async signOut() { user = null; save(); authCb(null); },
    async checkOwner() { return true; },
    subscribe(_, f) { cb = f; window.__listening = (window.__listening || 0) + 1; window.__eat = (kcal) => { st.days = structuredClone(st.days); Object.values(Object.values(st.days)[0].entries)[0].food.n.kcal += kcal; save(); }; setTimeout(() => f(st), 0); return () => { window.__listening -= 1; cb = () => {}; }; }, // the two window entries are for tests of the demo build
    setProfile(p) { st.profile = merge(st.profile, p); save(); },
    setDay(d, p) { st.days = { ...st.days, [d]: { ...merge(st.days[d] || {}, p), date: d } }; save(); },
    removeFromDay(d, kind, id) { const day = { ...st.days[d], [kind]: { ...st.days[d]?.[kind] } }; delete day[kind][id]; st.days = { ...st.days, [d]: day }; save(); },
    put(c, id, data) { st[c] = [...st[c].filter((x) => x.id !== id), { ...data, id }]; save(); },
    putMany(c, list) { const ids = new Set(list.map((x) => x.id)); st[c] = [...st[c].filter((x) => !ids.has(x.id)), ...list]; save(); },
    inboxUrl: (key) => `https://example.invalid/inbox/${key}.json`, async openInbox() {}, async closeInbox() {},
    async readInbox(key, use) { const m = window.__inbox || []; window.__inbox = []; if (m.length) await use(m); return m.length; },
    async getSecret(n) { return localStorage.getItem(`${KEY}-${n}`) || ''; },
    setSecret(n, k) { if (k) localStorage.setItem(`${KEY}-${n}`, k); else localStorage.removeItem(`${KEY}-${n}`); },
    async getNote(n) { try { return JSON.parse(localStorage.getItem(`${KEY}-note-${n}`)); } catch { return null; } },
    putNote(n, data) { if (data) localStorage.setItem(`${KEY}-note-${n}`, JSON.stringify(data)); else localStorage.removeItem(`${KEY}-note-${n}`); notes[n]?.(data || null); },
    async patchNote(n, id, v) { const list = { ...(await this.getNote(n))?.list }; if (v) list[id] = { ...list[id], ...v }; else delete list[id]; this.putNote(n, { list }); },
    watchLive(_, f) { window.__live = f; f(true); return () => {}; }, async reconnect() { window.__reconnects = (window.__reconnects || 0) + 1; },
    watchNote(n, f) { notes[n] = f; this.getNote(n).then(f); return () => { delete notes[n]; }; },
    remove(c, id) { st[c] = st[c].filter((x) => x.id !== id); save(); },
    async exportAll() { return { exportedAt: new Date().toISOString(), ...st }; },
    async wipe() { st = empty(); save(); },
  };
}

export const isConfigured = !!firebaseConfig && import.meta.env.MODE !== 'demo';
export const storeReady = isConfigured ? firebaseStore() : Promise.resolve(localStore());
