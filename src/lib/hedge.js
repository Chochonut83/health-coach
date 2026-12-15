// Ask several models without waiting for a stuck one: start the first, add the next after `stagger` ms
// (or at once if one fails), and take the first good answer.
export function hedge(jobs, { stagger = 5000, isFatal = () => false } = {}) {
  return new Promise((resolve, reject) => {
    let next = 0; let running = 0; let done = false; let timer; let last;
    const finish = (f, v) => { if (done) return; done = true; clearTimeout(timer); f(v); };
    const launch = () => {
      clearTimeout(timer); if (done || next >= jobs.length) return;
      const job = jobs[next]; next += 1; running += 1;
      if (next < jobs.length) timer = setTimeout(launch, stagger);
      Promise.resolve().then(job).then((v) => finish(resolve, v), (e) => {
        running -= 1; last = e;
        if (isFatal(e)) finish(reject, e); else if (next < jobs.length) launch(); else if (!running) finish(reject, last);
      });
    };
    launch();
  });
}
