// Firestore ends a listener for good on its first error, such as a sign-in that just expired. This starts it again.
const WAITS = [3, 10, 30, 60, 120, 300];
/** `listen(next, error)` starts one listener and returns its stop function. `report` hears only the first error in a row. */
export function keepListening(listen, next, report = () => {}, later = setTimeout, cancel = clearTimeout) {
  let stop = () => {}; let timer; let bad = 0; let over = false;
  const start = () => {
    stop = listen((s) => { if (over) return; bad = 0; next(s); }, (e) => { if (over) return; if (!bad) report(e); timer = later(start, WAITS[Math.min(bad, WAITS.length - 1)] * 1000); bad += 1; });
  };
  start(); return () => { over = true; cancel(timer); stop(); };
}
