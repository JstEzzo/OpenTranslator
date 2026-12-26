'use strict';
/**
 * The visual check of a translated game. It opens nothing: it reads what is on
 * disk and what the plugin in the game measured on the screens the player saw.
 * Until 2026-12-26 it answered PASS without looking at anything. What was not
 * looked at is NOT_CHECKED now, and then the whole is never PASS.
 */
const EXAMPLES = 20;
const CJK = /^(ja|zh|ko)\b/i;
const verdict = count => (count ? 'ATTENTION' : 'PASS');

async function check(gameDir, { changed = [], translated = false, review = null, leftovers = null, screen = null } = {}) {
  const checks = {};
  checks.files = translated ? { status: verdict(changed.length), count: changed.length } : { status: 'NOT_CHECKED', reason: 'NOT_TRANSLATED' };
  checks.pending = review?.available ? { status: verdict(review.pending), count: review.pending } : { status: 'NOT_CHECKED', reason: 'NO_LINE_LIST' };
  // The search for leftovers looks for Asian letters: no use when they are the target.
  if (!review?.available || !leftovers) checks.leftovers = { status: 'NOT_CHECKED', reason: 'NOT_TRANSLATED' };
  else if (CJK.test(review.tl || '')) checks.leftovers = { status: 'NOT_CHECKED', reason: 'SAME_LETTERS' };
  else {
    const found = await leftovers(gameDir);
    // Most engines are searched for Asian letters only: finding none says
    // nothing about a game written in English, or in a language not known.
    const blind = found?.check === 'extracted' && !found.total && !CJK.test(review.sl || '');
    checks.leftovers = blind ? { status: 'NOT_CHECKED', reason: 'ONLY_ASIAN_LETTERS' } : found?.ok ? { status: verdict(found.total), count: found.total } : { status: 'NOT_CHECKED', reason: 'NOT_READ' };
  }
  if (screen === null) checks.fit = { status: 'NOT_CHECKED', reason: 'ENGINE_NOT_MEASURED' };
  else if (!screen) checks.fit = { status: 'NOT_CHECKED', reason: 'OPEN_THE_GAME' };
  else {
    const cut = screen.issues.filter(issue => issue.kind === 'cut').length;
    checks.fit = { status: verdict(screen.issues.length), count: screen.issues.length, cut, squeezed: screen.issues.length - cut, measured: screen.checked,
      examples: screen.issues.slice(0, EXAMPLES).map(({ kind, text, percent }) => ({ kind, text: String(text), percent: Number(percent) || 0 })) };
  }
  const all = Object.values(checks).map(item => item.status);
  return { status: all.includes('ATTENTION') ? 'ATTENTION' : all.includes('NOT_CHECKED') ? 'NOT_CHECKED' : 'PASS', checks };
}

module.exports = { check };
