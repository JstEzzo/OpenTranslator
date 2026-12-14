'use strict';
// Smoke test for RPG Maker MV/MZ: opens the game after a translation and
// visits every map, recording script errors (a translated plugin key, a lost
// prefix, a broken parameter), so these breaks are seen before the player
// meets them.
//
// The game folder is never written. A temporary folder gets a copy of
// index.html with the smoke script added and directory junctions to the
// game's own folders (js, data, img...). The game's executable (NW.js) runs
// that folder, so saves and NW.js settings land in the temporary folder, and
// the smoke script switches saving off as well. At the end the junctions are
// removed one by one (never followed) and then the temporary folder.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { resolveRoot } = require('./installCheats');

const SCRIPT = path.join(__dirname, '..', '..', '..', 'resources', 'templates', 'OpenTranslatorSmoke.js');
const OWN_FILES = new Set(['index.html', 'package.json', 'save']);

function findExecutable(gameDir, root) {
  for (const dir of [gameDir, path.dirname(root)]) {
    if (!fs.existsSync(path.join(dir, 'nw.dll'))) continue;
    const exe = fs.readdirSync(dir).find(name => /\.exe$/i.test(name) && !/^(?:notification_helper|nwjc|payload|chromedriver|unins\d*)\.exe$/i.test(name));
    if (exe) return path.join(dir, exe);
  }
  return null;
}

function parseMaps(value) {
  if (!value) return null;
  const ids = [];
  for (const part of String(value).split(',')) {
    const match = part.trim().match(/^(\d+)(?:-(\d+))?$/);
    if (!match) continue;
    const from = Number(match[1]), to = Number(match[2] || match[1]);
    for (let id = from; id <= to && ids.length < 5000; id++) ids.push(id);
  }
  return ids.length ? ids : null;
}

function plan(gameDir) {
  const root = resolveRoot(gameDir);
  if (!root || !fs.existsSync(path.join(root, 'index.html'))) return { ok: false, status: 'NOT_RPGMAKER_MV_MZ' };
  const exe = findExecutable(gameDir, root);
  if (!exe) return { ok: false, status: 'GAME_EXECUTABLE_NOT_FOUND' };
  return { ok: true, root, exe };
}

// NW.js opens the package.json next to its executable and ignores a folder
// given on the command line. So the runtime goes into the temporary folder
// too: its files as hard links (no copy; deleting a link leaves the original)
// and its folders as junctions. The game's own package.json is replaced there.
const SKIP_RUNTIME = new Set(['package.json', 'save', 'debug.log']);

// overlay: Map of path relative to the game folder (forward slashes) to a
// file used in its place (the original from the backup). A folder that holds
// an overlay file is rebuilt with links instead of being one junction.
function linkEntry(source, target, junctions, overlay, rel) {
  const own = overlay && overlay.get(rel);
  if (own) { fs.copyFileSync(own, target); return; }
  if (fs.statSync(source).isDirectory()) {
    const prefix = rel + '/';
    if (overlay && [...overlay.keys()].some(key => key.startsWith(prefix))) {
      fs.mkdirSync(target);
      for (const name of fs.readdirSync(source)) linkEntry(path.join(source, name), path.join(target, name), junctions, overlay, prefix + name);
      return;
    }
    fs.symlinkSync(source, target, 'junction'); junctions.push(target); return;
  }
  try { fs.linkSync(source, target); } catch { fs.copyFileSync(source, target); }
}

function relFrom(gameDir, file) { return path.relative(gameDir, file).split(path.sep).join('/'); }

// The originals of the last translation: .opent_backup/sessions/<id>/original,
// laid out like the game folder.
function originalOverlay(gameDir, sessionId) {
  const sessions = path.join(gameDir, '.opent_backup', 'sessions');
  if (!fs.existsSync(sessions)) return null;
  const ids = fs.readdirSync(sessions).filter(id => fs.existsSync(path.join(sessions, id, 'original')))
    .sort((a, b) => fs.statSync(path.join(sessions, a)).mtimeMs - fs.statSync(path.join(sessions, b)).mtimeMs);
  const id = sessionId || ids[ids.length - 1];
  if (!id || !ids.includes(id)) return null;
  const base = path.join(sessions, id, 'original');
  const overlay = new Map();
  const walk = dir => { for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    if (fs.statSync(full).isDirectory()) walk(full); else overlay.set(relFrom(base, full), full);
  } };
  walk(base);
  return { sessionId: id, overlay };
}

function prepare(gameDir, options = {}) {
  const planned = plan(gameDir);
  if (!planned.ok) return planned;
  const temp = fs.mkdtempSync(path.join(options.tempDir || os.tmpdir(), 'ot-smoke-'));
  const junctions = [];
  const exeDir = path.dirname(planned.exe);
  const rootIsExeDir = path.resolve(planned.root) === path.resolve(exeDir);
  const appDir = rootIsExeDir ? temp : path.join(temp, 'ot-app');
  try {
    for (const name of fs.readdirSync(exeDir)) {
      const lower = name.toLowerCase();
      if (SKIP_RUNTIME.has(lower) || (rootIsExeDir && OWN_FILES.has(lower))) continue;
      linkEntry(path.join(exeDir, name), path.join(temp, name), junctions, options.overlay, relFrom(gameDir, path.join(exeDir, name)));
    }
    if (!rootIsExeDir) {
      fs.mkdirSync(appDir);
      for (const name of fs.readdirSync(planned.root)) {
        if (OWN_FILES.has(name.toLowerCase())) continue;
        linkEntry(path.join(planned.root, name), path.join(appDir, name), junctions, options.overlay, relFrom(gameDir, path.join(planned.root, name)));
      }
    }
    const reportFile = path.join(temp, 'ot-smoke-report.json');
    const settings = { secondsPerMap: options.secondsPerMap || 2, maps: options.maps || null, reportFile,
      totalTimeoutMs: options.totalTimeoutMs };
    fs.copyFileSync(SCRIPT, path.join(appDir, 'ot-smoke.js'));
    const indexFile = (options.overlay && options.overlay.get(relFrom(gameDir, path.join(planned.root, 'index.html'))))
      || path.join(planned.root, 'index.html');
    let html = fs.readFileSync(indexFile, 'utf8');
    const tag = `<script>window.OT_SMOKE=${JSON.stringify(settings)};</script><script src="ot-smoke.js"></script>`;
    html = /<\/body>/i.test(html) ? html.replace(/<\/body>/i, tag + '</body>') : html + tag;
    fs.writeFileSync(path.join(appDir, 'index.html'), html);
    let manifest = {};
    for (const file of [path.join(exeDir, 'package.json'), path.join(planned.root, 'package.json')]) {
      try { manifest = JSON.parse(fs.readFileSync(file, 'utf8')); break; } catch { /* next */ }
    }
    manifest.name = 'opentranslator-smoke';
    manifest.main = rootIsExeDir ? 'index.html' : 'ot-app/index.html';
    manifest.window = Object.assign({}, manifest.window, { show_in_taskbar: false });
    if (manifest.window.icon && !rootIsExeDir) manifest.window.icon = null;
    manifest['chromium-args'] = [manifest['chromium-args'] || '', '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'].join(' ').trim();
    fs.writeFileSync(path.join(temp, 'package.json'), JSON.stringify(manifest));
    return { ...planned, ok: true, temp, junctions, reportFile, exe: path.join(temp, path.basename(planned.exe)) };
  } catch (error) {
    cleanup({ temp, junctions });
    throw error;
  }
}

function cleanup(prepared) {
  if (!prepared || !prepared.temp) return { removed: false };
  for (const link of prepared.junctions || []) {
    try {
      if (fs.lstatSync(link).isSymbolicLink()) fs.unlinkSync(link);
    } catch { try { fs.rmdirSync(link); } catch { /* checked below */ } }
  }
  // Never delete through a link: stop if one is still there.
  const left = [];
  const walk = dir => {
    for (const name of fs.readdirSync(dir)) {
      const full = path.join(dir, name);
      let stat; try { stat = fs.lstatSync(full); } catch { continue; }
      if (stat.isSymbolicLink()) left.push(full); else if (stat.isDirectory()) walk(full);
    }
  };
  walk(prepared.temp);
  if (left.length) return { removed: false, left };
  try { fs.rmSync(prepared.temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 }); }
  catch (error) { return { removed: false, error: error.code || error.message }; }
  return { removed: true };
}

// Stops the process this run started and everything it started (NW.js keeps
// renderer and crash-handler processes alive after the main one is killed).
function stopTree(child) {
  if (!child || !child.pid) return;
  if (process.platform === 'win32') {
    try { require('child_process').spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }); } catch { /* gone */ }
  } else {
    try { child.kill(); } catch { /* gone */ }
  }
}

function summarize(report, timedOut) {
  if (!report) return { ok: false, status: timedOut ? 'SMOKE_TIMEOUT' : 'SMOKE_NO_REPORT', maps: 0, errors: [] };
  const maps = report.maps || [];
  const errors = report.errors || [];
  return {
    ok: errors.length === 0 && report.finished && !report.note,
    status: errors.length ? 'SMOKE_ERRORS' : report.note ? 'SMOKE_INCOMPLETE' : 'SMOKE_PASSED',
    engine: report.engine,
    mapsVisited: maps.length,
    mapsTotal: report.mapCount || maps.length,
    mapsNotLoaded: maps.filter(map => !map.loaded).map(map => map.id),
    mapsWithErrors: maps.filter(map => map.errors > 0).map(map => map.id),
    errors,
    note: report.note || null,
    seconds: report.ended && report.started ? Math.round((report.ended - report.started) / 1000) : null,
  };
}

// The first line of an error, without the temporary folder, so the same error
// in both runs compares equal.
function errorKey(error) {
  return String(error.message || '').split('\n').slice(0, 2).join(' ')
    .replace(/chrome-extension:\/\/[a-z]+\/(?:ot-app\/)?/g, '').replace(/:\d+:\d+/g, '');
}

// Runs the translated game, then the same game with the originals from the
// last backup, and keeps only what the translation added.
async function compare(gameDir, options = {}) {
  const original = originalOverlay(gameDir, options.sessionId);
  const onProgress = options.onProgress || (() => {});
  onProgress({ event: 'run', which: 'traduzido' });
  const translated = await runOnce(gameDir, options);
  if (!original) return { ...translated, compared: false, note: translated.note || 'sem backup do original para comparar' };
  onProgress({ event: 'run', which: 'original', session: original.sessionId });
  const base = await runOnce(gameDir, { ...options, overlay: original.overlay });
  const known = new Set((base.errors || []).map(errorKey));
  const newErrors = (translated.errors || []).filter(error => !known.has(errorKey(error)));
  const baseNotLoaded = new Set(base.mapsNotLoaded || []);
  const newNotLoaded = (translated.mapsNotLoaded || []).filter(id => !baseNotLoaded.has(id));
  const complete = !!translated.mapsVisited && translated.mapsVisited >= (translated.mapsTotal || 0) && !translated.note;
  return {
    ok: newErrors.length === 0 && newNotLoaded.length === 0 && complete,
    status: newErrors.length || newNotLoaded.length ? 'SMOKE_NEW_ERRORS' : complete ? 'SMOKE_PASSED' : 'SMOKE_INCOMPLETE',
    note: translated.note || null,
    compared: true,
    originalSession: original.sessionId,
    engine: translated.engine,
    mapsVisited: translated.mapsVisited,
    mapsTotal: translated.mapsTotal,
    newErrors,
    newMapsNotLoaded: newNotLoaded,
    errorsAlsoInOriginal: (translated.errors || []).length - newErrors.length,
    translated: { status: translated.status, errors: (translated.errors || []).length, seconds: translated.seconds },
    original: { status: base.status, errors: (base.errors || []).length, seconds: base.seconds },
  };
}

async function run(gameDir, options = {}) {
  return options.compareOriginal === false ? runOnce(gameDir, options) : compare(gameDir, options);
}

function countMaps(gameDir) {
  const root = resolveRoot(gameDir);
  try { return JSON.parse(fs.readFileSync(path.join(root, 'data', 'MapInfos.json'), 'utf8')).filter(Boolean).length; }
  catch { return 300; }
}

// Time for the whole run: the in-game script stops a little before the runner.
function timeLimitMs(gameDir, options) {
  if (options.totalTimeoutMs) return options.totalTimeoutMs;
  const maps = options.maps ? options.maps.length : countMaps(gameDir);
  return Math.max(120000, (maps * ((options.secondsPerMap || 2) + 4) + 90) * 1000);
}

async function runOnce(gameDir, options = {}) {
  const limit = timeLimitMs(gameDir, options);
  options = { ...options, totalTimeoutMs: limit - 15000 };
  const prepared = prepare(gameDir, options);
  if (!prepared.ok) return prepared;
  const onProgress = options.onProgress || (() => {});
  const limitMs = limit;
  const launch = options.spawnGame || ((exe, dir) => spawn(exe, [dir], { cwd: dir, stdio: 'ignore', windowsHide: true }));
  let child = null, timedOut = false;
  try {
    child = launch(prepared.exe, prepared.temp);
    onProgress({ event: 'started', pid: child && child.pid });
    const started = Date.now();
    await new Promise(resolve => {
      const timer = setInterval(() => {
        if (fs.existsSync(prepared.reportFile)) { clearInterval(timer); resolve(); return; }
        if (Date.now() - started > limitMs) { timedOut = true; clearInterval(timer); resolve(); return; }
        onProgress({ event: 'waiting', seconds: Math.round((Date.now() - started) / 1000) });
      }, 1000);
      if (child && child.once) child.once('exit', () => setTimeout(() => { clearInterval(timer); resolve(); }, 1500));
    });
    let report = null;
    try { report = JSON.parse(fs.readFileSync(prepared.reportFile, 'utf8')); } catch { /* none */ }
    return { ...summarize(report, timedOut), executable: path.basename(prepared.exe) };
  } finally {
    // Only the processes this run started are stopped.
    if (options.stopGame) options.stopGame(child); else stopTree(child);
    await new Promise(resolve => setTimeout(resolve, options.cleanupDelayMs ?? 1500));
    const cleaned = cleanup(prepared);
    if (!cleaned.removed) onProgress({ event: 'cleanup_left', folder: prepared.temp, left: cleaned.left });
  }
}

module.exports = { plan, prepare, cleanup, summarize, run, runOnce, compare, errorKey, originalOverlay, parseMaps, findExecutable };
