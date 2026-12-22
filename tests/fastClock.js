'use strict';
// Makes time run faster inside one test process: timers and Date.now() move
// together, so every pause, spacing and deadline keeps its length in the
// program's own clock and only the real waiting gets shorter. Load it before
// the modules under test. Only for suites that talk to a fake service: real
// processes and real servers do not follow this clock.
const SPEED = 20;
const RealDate = Date;
const realSetTimeout = global.setTimeout, realSetInterval = global.setInterval;
const start = RealDate.now(), origin = performance.now();
const now = () => Math.floor(start + (performance.now() - origin) * SPEED);

class FastDate extends RealDate {
  constructor(...args) { if (args.length) super(...args); else super(now()); }
  static now() { return now(); }
}
global.Date = FastDate;
global.setTimeout = (fn, ms, ...args) => realSetTimeout(fn, (ms || 0) / SPEED, ...args);
global.setInterval = (fn, ms, ...args) => realSetInterval(fn, (ms || 0) / SPEED, ...args);
module.exports = { SPEED };
