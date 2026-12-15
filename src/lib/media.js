// Getting pictures, documents and speech into a form the AI can read. Nothing here is stored.
export async function imagePart(file, max = 1280) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(friendly('That picture can’t be opened. Try a JPG or PNG.')); i.src = url; });
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return { inlineData: { mimeType: 'image/jpeg', data: c.toDataURL('image/jpeg', 0.85).split(',')[1] } };
  } finally { URL.revokeObjectURL(url); }
}
export async function filePart(file) {
  if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
    if (file.size > 12e6) throw friendly('That PDF is over 12 MB. Try a photo of the results page instead.');
    return { inlineData: { mimeType: 'application/pdf', data: await base64(file) } };
  }
  return imagePart(file, 2000);
}
const base64 = (blob) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = () => no(r.error); r.readAsDataURL(blob); });
export const friendly = (m) => Object.assign(new Error(m), { friendly: true });

/** Records until stop() is called (or 45 s), then returns 16 kHz mono WAV, which every model accepts. */
export async function startRecording(onLevel) {
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw friendly('This browser can’t record. Type what you had instead.');
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); } catch (e) {
    throw friendly(e.name === 'NotAllowedError' ? 'The microphone is blocked. Allow it in your browser’s site settings, or type what you had.' : 'No microphone was found. Type what you had instead.');
  }
  const chunks = []; const rec = new MediaRecorder(stream);
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const Ctx = window.AudioContext || window.webkitAudioContext; const ctx = new Ctx();
  const an = ctx.createAnalyser(); an.fftSize = 512; ctx.createMediaStreamSource(stream).connect(an);
  const buf = new Uint8Array(an.fftSize);
  const tick = setInterval(() => { an.getByteTimeDomainData(buf); let m = 0; for (const v of buf) m = Math.max(m, Math.abs(v - 128)); onLevel?.(Math.min(1, m / 60)); }, 80);
  const done = new Promise((ok) => { rec.onstop = ok; });
  rec.start();
  const end = () => { clearInterval(tick); stream.getTracks().forEach((t) => t.stop()); };
  return {
    async stop() {
      if (rec.state !== 'inactive') rec.stop();
      await done; end();
      const raw = await new Blob(chunks, { type: rec.mimeType }).arrayBuffer();
      const audio = await ctx.decodeAudioData(raw); ctx.close();
      if (audio.duration < 0.5) throw friendly('That was too short to hear. Hold on a moment longer, then stop.');
      const off = new OfflineAudioContext(1, Math.ceil(audio.duration * 16000), 16000);
      const s = off.createBufferSource(); s.buffer = audio; s.connect(off.destination); s.start();
      return { inlineData: { mimeType: 'audio/wav', data: await base64(wav((await off.startRendering()).getChannelData(0), 16000)) } };
    },
    cancel() { if (rec.state !== 'inactive') rec.stop(); end(); ctx.close(); },
  };
}
function wav(f, rate) {
  const v = new DataView(new ArrayBuffer(44 + f.length * 2)); const str = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF'); v.setUint32(4, 36 + f.length * 2, true); str(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, f.length * 2, true);
  for (let i = 0; i < f.length; i += 1) { const x = Math.max(-1, Math.min(1, f[i])); v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true); }
  return new Blob([v], { type: 'audio/wav' });
}

export function download(name, text, type) {
  const a = document.createElement('a'); const u = URL.createObjectURL(new Blob([text], { type })); a.href = u; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 5000);
}

const CODES = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
/** Repeating calendar reminder, so the weigh-in nudge arrives even when the app is closed. */
export function weighInCalendar(days, time = '07:30', url = '') {
  const [h, m] = time.split(':').map(Number); const d = new Date(); d.setHours(h, m, 0, 0);
  while (!days.includes(d.getDay()) || d < new Date()) d.setDate(d.getDate() + 1);
  const p = (x) => String(x).padStart(2, '0'); const loc = (x) => `${x.getFullYear()}${p(x.getMonth() + 1)}${p(x.getDate())}T${p(x.getHours())}${p(x.getMinutes())}00`;
  const e = new Date(d.getTime() + 5 * 60000);
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Health Coach//EN', 'BEGIN:VEVENT', `UID:weigh-in-${d.getTime()}@health-coach`, `DTSTAMP:${new Date().toISOString().replace(/[-:]|\.\d{3}/g, '')}`,
    `DTSTART:${loc(d)}`, `DTEND:${loc(e)}`, `RRULE:FREQ=WEEKLY;BYDAY=${[...days].sort().map((x) => CODES[x]).join(',')}`, 'SUMMARY:Weigh in (Health Coach)', url && `DESCRIPTION:${url}`, url && `URL:${url}`,
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Weigh in', 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].filter(Boolean).join('\r\n');
}
