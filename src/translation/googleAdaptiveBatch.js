"use strict";
// Request size for Google GTX that adapts to plain HTTP 429 answers.
//
// A plain 429 (no CAPTCHA page) means "too much at once": the next requests
// are made smaller and the job continues. After a run of successful requests
// the size grows back, but never past just below the size that was refused,
// so the job settles on a size Google accepts and keeps a steady flow instead
// of hitting the same 429 again and again. After a long run of successes it
// tries a slightly bigger size, since Google's limit is not fixed. A CAPTCHA /
// "unusual traffic" page is a block of the connection, not a size problem,
// and is handled elsewhere (the job pauses).
// Audit 2026-12-10: 32 texts per request held Google at ~6 texts/s with the
// request spacing fixed by the gateway; more text per request is the only speed
// left. A 429 still shrinks the size (see below).
const CEILING = Object.freeze({ maxCharacters: 4500, maxBytes: 18000, maxItems: 100 });
const FLOOR = Object.freeze({ maxCharacters: 250, maxBytes: 1000, maxItems: 2 });
const GROW_AFTER = 4;      // successful requests in a row before growing
const GROW_FACTOR = 1.5;
const BELOW_REFUSED = 0.9; // learned limit: 90% of the request that got 429
const PROBE_AFTER = 20;    // successes at the learned limit before trying bigger
const PROBE_FACTOR = 1.1;

class GoogleAdaptiveBatch {
  constructor({ ceiling = CEILING, floor = FLOOR } = {}) {
    this.ceiling = { ...ceiling };
    this.floor = { ...floor };
    this.reset();
  }
  reset() {
    this.limits = { ...this.ceiling };
    this.learned = { ...this.ceiling };
    this.successStreak = 0;
    this.streakAtLearned = 0;
  }
  current() { return { ...this.limits }; }
  learnedLimit() { return { ...this.learned }; }
  atFloor() {
    return this.limits.maxCharacters <= this.floor.maxCharacters && this.limits.maxItems <= this.floor.maxItems;
  }
  // Halves the request size and remembers the refused size.
  // `refused` is the request that got the 429: {maxCharacters, maxBytes, maxItems}.
  // Returns false when it is already the smallest.
  shrink(refused) {
    this.successStreak = 0;
    this.streakAtLearned = 0;
    for (const key of Object.keys(this.learned)) {
      const size = refused && Number.isFinite(refused[key]) ? refused[key] : this.limits[key];
      this.learned[key] = Math.max(this.floor[key], Math.min(this.learned[key], Math.floor(size * BELOW_REFUSED)));
    }
    if (this.atFloor()) return false;
    for (const key of Object.keys(this.limits)) {
      this.limits[key] = Math.max(this.floor[key], Math.min(this.learned[key], Math.floor(this.limits[key] / 2)));
    }
    return true;
  }
  // Counts a successful request; grows the size after a run of them, up to
  // the learned limit. Returns true when the size changed.
  success() {
    this.successStreak++;
    const atLearned = Object.keys(this.limits).every(key => this.limits[key] >= this.learned[key]);
    if (atLearned && Object.keys(this.learned).some(key => this.learned[key] < this.ceiling[key])) {
      if (++this.streakAtLearned >= PROBE_AFTER) {
        this.streakAtLearned = 0;
        for (const key of Object.keys(this.learned)) {
          this.learned[key] = Math.min(this.ceiling[key], Math.ceil(this.learned[key] * PROBE_FACTOR));
        }
      }
    }
    if (this.successStreak < GROW_AFTER) return false;
    this.successStreak = 0;
    let grew = false;
    for (const key of Object.keys(this.limits)) {
      const next = Math.min(this.learned[key], Math.ceil(this.limits[key] * GROW_FACTOR));
      if (next > this.limits[key]) { this.limits[key] = next; grew = true; }
    }
    return grew;
  }
}

// One shared instance per process, so the next job starts from what was learned.
const shared = new GoogleAdaptiveBatch();
module.exports = { GoogleAdaptiveBatch, shared, CEILING, FLOOR, GROW_AFTER, PROBE_AFTER };
