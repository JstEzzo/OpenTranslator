'use strict';
// Audit 2026-12-21: nothing told the user about a new version. This asks the
// project's public GitHub releases (at most once a day; nothing about the user
// or the games is sent) and only reports: it downloads and installs nothing.
const fs = require('fs');
const path = require('path');

const REPOSITORY = 'JstEzzo/OpenTranslator';
const API = `https://api.github.com/repos/${REPOSITORY}/releases?per_page=20`;
const PAGE = `https://github.com/${REPOSITORY}/releases/`;
const DAY_MS = 24 * 60 * 60 * 1000;

const currentVersion = () => JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../package.json'), 'utf8')).version;
const cacheFile = () => path.join(global.DATA_DIR || path.resolve(__dirname, '../../data'), 'update-check.json');

function parse(version) {
  const match = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+.*)?$/.exec(String(version || '').trim());
  return match ? { numbers: match.slice(1, 4).map(Number), pre: match[4] ? match[4].split('.') : null } : null;
}
// Semantic version order; a version that cannot be read is never newer.
function compare(a, b) {
  const x = parse(a), y = parse(b);
  if (!x || !y) return 0;
  for (let i = 0; i < 3; i++) if (x.numbers[i] !== y.numbers[i]) return x.numbers[i] - y.numbers[i];
  if (!x.pre || !y.pre) return x.pre ? -1 : y.pre ? 1 : 0;
  for (let i = 0; i < Math.max(x.pre.length, y.pre.length); i++) {
    if (x.pre[i] === undefined) return -1;
    if (y.pre[i] === undefined) return 1;
    if (x.pre[i] === y.pre[i]) continue;
    const p = /^\d+$/.test(x.pre[i]), q = /^\d+$/.test(y.pre[i]);
    if (p && q) return Number(x.pre[i]) - Number(y.pre[i]);
    if (p !== q) return p ? -1 : 1;
    return x.pre[i] < y.pre[i] ? -1 : 1;
  }
  return 0;
}

// Previews are offered only to someone who runs a preview.
function newest(releases, current) {
  const previews = Boolean(parse(current)?.pre);
  let best = null;
  for (const release of Array.isArray(releases) ? releases : []) {
    if (!release || release.draft || !parse(release.tag_name)) continue;
    if ((release.prerelease || parse(release.tag_name).pre) && !previews) continue;
    if (typeof release.html_url !== 'string' || !release.html_url.startsWith(PAGE)) continue;
    if (!best || compare(release.tag_name, best.tag_name) > 0) best = release;
  }
  return best;
}

async function check({ force = false, fetchImpl = globalThis.fetch, now = Date.now(), current = currentVersion() } = {}) {
  const result = latest => {
    const available = Boolean(latest) && compare(latest.version, current) > 0;
    return { ok: true, current, available, latest: available ? latest : null };
  };
  if (!force) {
    try {
      const saved = JSON.parse(fs.readFileSync(cacheFile(), 'utf8'));
      if (saved.current === current && now - saved.checkedAt >= 0 && now - saved.checkedAt < DAY_MS) return result(saved.latest);
    } catch (_) { /* never checked, or unreadable: ask again */ }
  }
  let releases;
  try {
    const response = await fetchImpl(API, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'OpenTranslator' }, signal: AbortSignal.timeout(8000) });
    if (!response.ok) return { ok: false, current, error: 'GitHub answered HTTP ' + response.status + '.' };
    releases = await response.json();
  } catch (error) {
    return { ok: false, current, error: 'Could not reach GitHub: ' + error.message };
  }
  const release = newest(releases, current);
  const latest = release ? { version: release.tag_name.replace(/^v/, ''), url: release.html_url } : null;
  try {
    fs.mkdirSync(path.dirname(cacheFile()), { recursive: true });
    fs.writeFileSync(cacheFile(), JSON.stringify({ checkedAt: now, current, latest }));
  } catch (_) { /* asked again next time */ }
  return result(latest);
}

module.exports = { check, compare, newest };
