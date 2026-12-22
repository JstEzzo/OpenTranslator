'use strict';
// Holding Ctrl makes the player walk faster in Unity Mono games; Ctrl and
// + / - change how much (see resources/unity/OpenTranslatorSpeed.cs).
// Only the player's movement call in Assembly-CSharp.dll changes. The file as
// it was is kept beside it, so removing it brings the same bytes back,
// translation included.
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const NAME = 'OpenTranslatorSpeed';
const DEFAULT = 2, MIN = 1, MAX = 4;
const CONTROLS = 'Segure Ctrl para andar mais rápido; Ctrl e + ou Ctrl e - mudam a velocidade.';
const sha = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

// Assembly-CSharp.dll of a Mono game; null for IL2CPP or anything else.
function assemblyOf(game) {
  try {
    if (fs.existsSync(path.join(game, 'GameAssembly.dll'))) return null;
    for (const entry of fs.readdirSync(game)) {
      if (!/_data$/i.test(entry)) continue;
      const file = path.join(game, entry, 'Managed', 'Assembly-CSharp.dll');
      if (fs.existsSync(file)) return file;
    }
  } catch { /* not readable: not a Unity game for us */ }
  return null;
}

function filesOf(assembly) {
  const at = name => path.join(path.dirname(assembly), NAME + name);
  return { assembly, helper: at('.dll'), state: at('.json'), original: at('.original'), settings: at('.txt') };
}
// The assembly itself says whether it is in use: undoing a translation brings
// back a file without it.
const inUse = assembly => fs.readFileSync(assembly).includes(Buffer.from(NAME));
const readState = files => { try { return JSON.parse(fs.readFileSync(files.state, 'utf8')); } catch { return null; } };

function readSpeed(files) {
  try { const value = Number(fs.readFileSync(files.settings, 'utf8')); return value >= MIN && value <= MAX ? value : DEFAULT; }
  catch { return DEFAULT; }
}

function checkSpeed(speed) {
  if (speed === undefined) return undefined;
  const value = Number(String(speed).replace(',', '.'));
  if (!(value >= MIN && value <= MAX)) throw new Error(`--speed must be between ${MIN} and ${MAX}.`);
  return value;
}

function patch(assembly, outputDir) {
  const args = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'speed_patch.ps1'), '-AssemblyPath', assembly];
  if (outputDir) args.push('-OutputDir', outputDir);
  return JSON.parse(execFileSync('powershell.exe', args, { encoding: 'utf8', windowsHide: true, timeout: 120000, maxBuffer: 1 << 24 }));
}

function status(game) {
  const assembly = assemblyOf(game);
  if (!assembly) return { installed: false };
  const files = filesOf(assembly), installed = inUse(assembly) && fs.existsSync(files.helper);
  return { installed, ...(installed ? { speed: readSpeed(files), sites: readState(files)?.sites, controls: CONTROLS } : {}) };
}

function replaceFile(source, target) {
  const temporary = `${target}.${process.pid}.tmp`;
  try { fs.copyFileSync(source, temporary); fs.renameSync(temporary, target); }
  finally { fs.rmSync(temporary, { force: true }); }
}

function clean(files) {
  for (const file of [files.helper, files.state, files.original, files.settings]) fs.rmSync(file, { force: true });
}

function install(game, { speed } = {}) {
  const wanted = checkSpeed(speed), assembly = assemblyOf(game);
  if (!assembly) return { installed: false, error: 'Only Unity games with Assembly-CSharp.dll (Mono) are supported.' };
  const files = filesOf(assembly);
  if (!inUse(assembly)) {
    const work = fs.mkdtempSync(path.join(os.tmpdir(), 'ot-speed-'));
    try {
      const before = sha(assembly), made = patch(assembly, work);
      if (!made.ok) return { installed: false, reason: made.status, candidates: made.candidates,
        error: made.status === 'NO_PLAYER_MOVEMENT' ? 'The code that moves the player was not found in this game.' : made.error || made.status };
      const patched = path.join(work, path.basename(assembly));
      if (sha(assembly) !== before) return { installed: false, error: 'The game changed during the installation.' };
      // The game's own file is the last to change.
      replaceFile(assembly, files.original);
      replaceFile(path.join(work, NAME + '.dll'), files.helper);
      fs.writeFileSync(files.state, JSON.stringify({ before, after: sha(patched), sites: made.sites }, null, 2));
      try { replaceFile(patched, assembly); } catch (error) { clean(files); throw error; }
    } finally { fs.rmSync(work, { recursive: true, force: true }); }
  }
  if (wanted !== undefined || !fs.existsSync(files.settings)) fs.writeFileSync(files.settings, String(wanted ?? DEFAULT));
  return { ...status(game) };
}

function uninstall(game) {
  const assembly = assemblyOf(game);
  if (!assembly) return { removed: false };
  const files = filesOf(assembly);
  if (!inUse(assembly)) { clean(files); return { removed: false }; }
  const state = readState(files);
  if (!state || sha(assembly) !== state.after || !fs.existsSync(files.original) || sha(files.original) !== state.before) {
    return { removed: false, error: 'Assembly-CSharp.dll changed after the speed was installed; it was left as it is.' };
  }
  replaceFile(files.original, assembly);
  clean(files);
  return { removed: true };
}

// After a translation is undone: nothing of ours stays if the game's file no longer uses it.
function afterRestore(game) {
  const assembly = assemblyOf(game);
  if (assembly && !inUse(assembly)) clean(filesOf(assembly));
}

// True when `file` differs from `recorded` (sha256) only by this speed change.
function explains(file, recorded) {
  if (path.basename(file).toLowerCase() !== 'assembly-csharp.dll') return false;
  const state = readState(filesOf(file));
  return Boolean(state && state.before === recorded && sha(file) === state.after);
}

module.exports = { NAME, assemblyOf, status, install, uninstall, afterRestore, explains, patch };
