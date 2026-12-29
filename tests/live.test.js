import { describe, it, expect } from 'vitest';
import { keepListening } from '../src/lib/live.js';

describe('live updates', () => {
  const rig = () => { const r = { starts: 0, stops: 0, got: [], errs: [], waits: [], run: null }; r.off = keepListening((ok, bad) => { r.starts += 1; r.ok = ok; r.bad = bad; return () => { r.stops += 1; }; }, (x) => r.got.push(x), (e) => r.errs.push(e), (f, ms) => { r.run = f; r.waits.push(ms); return 1; }, () => { r.run = null; }); return r; };
  it('starts again after an error, waits longer each time, and reports once', () => {
    const r = rig(); r.ok(1); r.bad('denied'); r.run(); r.bad('denied'); r.run(); expect([r.starts, r.errs, r.waits]).toEqual([3, ['denied'], [3000, 10000]]);
    r.ok(2); expect(r.got).toEqual([1, 2]); r.bad('again'); expect([r.waits.at(-1), r.errs.length]).toEqual([3000, 2]);
  });
  it('stays stopped once it is turned off', () => { const r = rig(); r.bad('x'); r.off(); expect(r.run).toBe(null); r.ok(5); r.bad('y'); expect([r.got, r.errs, r.starts]).toEqual([[], ['x'], 1]); });
});
