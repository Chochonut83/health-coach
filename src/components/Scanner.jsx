import { useEffect, useRef, useState } from 'react';
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url';
import { Notice, Busy } from './ui.jsx';

let detector;
async function getDetector() {
  if (detector) return detector;
  const { BarcodeDetector, prepareZXingModule } = await import('barcode-detector/ponyfill');
  prepareZXingModule({ overrides: { locateFile: (p, pre) => (p.endsWith('.wasm') ? wasmUrl : pre + p) } });
  detector = new BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] });
  return detector;
}

export default function Scanner({ onCode }) {
  const video = useRef(null); const cb = useRef(onCode); cb.current = onCode;
  const [state, setState] = useState('starting'); const [typed, setTyped] = useState('');
  useEffect(() => {
    let stop = false; let stream; let timer;
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('none');
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
        if (stop) { stream.getTracks().forEach((t) => t.stop()); return; }
        const tr = stream.getVideoTracks()[0];
        tr.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
        const v = video.current; v.srcObject = stream; await v.play();
        const d = await getDetector(); setState('on');
        let prev = '';
        const loop = async () => {
          if (stop) return;
          try {
            const hit = (await d.detect(v))[0]?.rawValue;
            // Two matching reads in a row, so a blurry frame can't log the wrong product.
            if (hit && hit === prev) { stop = true; navigator.vibrate?.(60); cb.current(hit); return; }
            if (hit) prev = hit;
          } catch { /* frame not ready */ }
          timer = setTimeout(loop, 140);
        };
        loop();
      } catch (e) { if (!stop) setState(e.name === 'NotAllowedError' ? 'blocked' : 'none'); }
    })();
    return () => { stop = true; clearTimeout(timer); stream?.getTracks().forEach((t) => t.stop()); };
  }, []);
  return (
    <div className="scanner">
      {state === 'blocked' || state === 'none' ? <Notice tone="warn" icon="camera">{state === 'blocked' ? 'The camera is blocked. Allow it in your browser’s site settings, or type the number under the barcode.' : 'No camera was found. Type the number under the barcode.'}</Notice>
        : <div className="viewfinder"><video ref={video} playsInline muted /><span className="frame" />{state === 'starting' ? <Busy>Starting the camera</Busy> : <p>Hold the barcode inside the frame</p>}</div>}
      <form className="inline" onSubmit={(e) => { e.preventDefault(); if (typed.trim()) onCode(typed.trim()); }}>
        <input inputMode="numeric" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Or type the barcode number" aria-label="Barcode number" />
        <button className="btn" disabled={typed.replace(/\D/g, '').length < 8}>Look up</button>
      </form>
    </div>
  );
}
