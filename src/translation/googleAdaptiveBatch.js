"use strict";
// Request size for Google GTX that adapts to plain HTTP 429 answers.
//
// A plain 429 (no CAPTCHA page) means "too much at once": the next requests
// are made smaller and the job continues. After a run of successful requests
// the size grows back to the normal limit, so a single 429 does not slow the
// rest of the job down. A CAPTCHA / "unusual traffic" page is a block of the
// connection, not a size problem, and is handled elsewhere (the job pauses).
const CEILING = Object.freeze({ maxCharacters: 3000, maxBytes: 12000, maxItems: 32 });
const FLOOR = Object.freeze({ maxCharacters: 250, maxBytes: 1000, maxItems: 2 });
const GROW_AFTER = 4;      // successful requests in a row before growing
const GROW_FACTOR = 1.5;

class GoogleAdaptiveBatch {
  constructor({ ceiling = CEILING, floor = FLOOR } = {}) {
    this.ceiling = { ...ceiling };
    this.floor = { ...floor };
    this.reset();
  }
  reset() {
    this.limits = { ...this.ceiling };
    this.successStreak = 0;
  }
  current() { return { ...this.limits }; }
  atFloor() {
    return this.limits.maxCharacters <= this.floor.maxCharacters && this.limits.maxItems <= this.floor.maxItems;
  }
  // Halves the request size. Returns false when it is already the smallest.
  shrink() {
    this.successStreak = 0;
    if (this.atFloor()) return false;
    for (const key of Object.keys(this.limits)) {
      this.limits[key] = Math.max(this.floor[key], Math.floor(this.limits[key] / 2));
    }
    return true;
  }
  // Counts a successful request; grows the size after a run of them.
  success() {
    this.successStreak++;
    if (this.successStreak < GROW_AFTER) return false;
    this.successStreak = 0;
    let grew = false;
    for (const key of Object.keys(this.limits)) {
      const next = Math.min(this.ceiling[key], Math.ceil(this.limits[key] * GROW_FACTOR));
      if (next !== this.limits[key]) { this.limits[key] = next; grew = true; }
    }
    return grew;
  }
}

// One shared instance per process, so the next job starts from what was learned.
const shared = new GoogleAdaptiveBatch();
module.exports = { GoogleAdaptiveBatch, shared, CEILING, FLOOR, GROW_AFTER };
