'use strict';
// Smoke test for RPG Maker MV/MZ (audit 2026-12-14). A translation that broke
// a plugin (Chronus black screen, SelfVariable EventId(0)) was only seen by the
// player. `smoke` opens the game from a temporary folder, visits every map and
// keeps only the errors the translation added.
//
// Synthetic game folders only. The game is "run" by a fake launcher that reads
// the temporary folder and writes the report the in-game script would write;
// the in-game script itself runs in a vm with a fake MV core.
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), vm = require('vm');
const { EventEmitter } = require('events');
const Smoke = require('../../../src/engines/rpgmaker/smokeTest');

let pass = 0, fail = 0;
async function check(name, fn) { try { await fn(); pass++; console.log('  ok   ' + name); } catch (e) { fail++; console.log('  FAIL ' + name + '\n       ' + e.message); } }

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ot-smoke-test-'));
function makeGame(name, { www = true, translatedFlag = 'broken' } = {}) {
  const game = path.join(temp, name);
  const root = www ? path.join(game, 'www') : game;
  fs.mkdirSync(path.join(root, 'js', 'plugins'), { recursive: true });
  fs.mkdirSync(path.join(root, 'data'), { recursive: true });
  fs.mkdirSync(path.join(root, 'save'), { recursive: true });
  fs.writeFileSync(path.join(root, 'save', 'file1.rpgsave'), 'SAVE');
  fs.writeFileSync(path.join(root, 'js', 'plugins.js'), 'var $plugins = [];');
  fs.writeFileSync(path.join(root, 'index.html'), '<html><body><script src="js/main.js"></script></body></html>');
  fs.writeFileSync(path.join(root, 'data', 'flag.json'), JSON.stringify(translatedFlag));
  fs.writeFileSync(path.join(root, 'data', 'Map001.json'), '{}');
  fs.writeFileSync(path.join(game, 'Game.exe'), 'EXE');
  fs.writeFileSync(path.join(game, 'nw.dll'), 'DLL');
  fs.mkdirSync(path.join(game, 'locales'));
  fs.writeFileSync(path.join(game, 'package.json'), JSON.stringify({ name: '', main: www ? 'www/index.html' : 'index.html' }));
  // The backup of the last translation holds the original flag.
  const original = path.join(game, '.opent_backup', 'sessions', 'job_1', 'original', ...(www ? ['www'] : []), 'data');
  fs.mkdirSync(original, { recursive: true });
  fs.writeFileSync(path.join(original, 'flag.json'), JSON.stringify('ok'));
  return { game, root };
}
function snapshot(dir) {
  const out = {};
  const walk = (d, rel) => { for (const name of fs.readdirSync(d)) {
    const full = path.join(d, name), r = rel + '/' + name;
    if (fs.statSync(full).isDirectory()) walk(full, r); else out[r] = fs.readFileSync(full, 'utf8');
  } };
  walk(dir, '');
  return out;
}
// Reads the app folder the game would load and writes the report: an error
// when the data still carries the "broken" translation.
function fakeLauncher(seen) {
  return (exe, dir) => {
    const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
    const appDir = path.dirname(path.join(dir, pkg.main));
    const html = fs.readFileSync(path.join(appDir, 'index.html'), 'utf8');
    const settings = JSON.parse(html.match(/window\.OT_SMOKE=(\{.*?\});<\/script>/)[1]);
    const flag = JSON.parse(fs.readFileSync(path.join(appDir, 'data', 'flag.json'), 'utf8'));
    seen.push({ expected: settings.expected, exe, main: pkg.main, flag, smokeScript: fs.existsSync(path.join(appDir, 'ot-smoke.js')) });
    const errors = [{ mapId: 0, where: 'window', message: 'GameBug is not defined\n    at chrome-extension://abc/ot-app/js/plugins/Old.js:3:1', count: 1 }];
    if (flag === 'broken') errors.push({ mapId: 2, where: 'scene', message: 'EventId(0) is invalid.', count: 1 });
    fs.writeFileSync(settings.reportFile, JSON.stringify({ finished: true, engine: 'MV', started: 1, ended: 5001, mapCount: 2,
      maps: [{ id: 1, loaded: true, errors: 0 }, { id: 2, loaded: true, errors: flag === 'broken' ? 1 : 0 }], errors }));
    const child = new EventEmitter(); child.pid = null; child.exitCode = 0;
    return child;
  };
}

(async () => {
  await check('MV: runs from a temporary folder and leaves the game folder untouched', async () => {
    const { game } = makeGame('mv');
    const before = snapshot(game);
    const seen = [];
    const result = await Smoke.run(game, { tempDir: temp, spawnGame: fakeLauncher(seen), stopGame: () => {}, cleanupDelayMs: 0, compareOriginal: false });
    assert.strictEqual(seen.length, 1);
    assert.ok(!seen[0].exe.startsWith(game), 'the executable runs from the temporary folder');
    assert.strictEqual(seen[0].main, 'ot-app/index.html');
    assert.ok(seen[0].smokeScript);
    assert.strictEqual(result.status, 'SMOKE_ERRORS');
    assert.deepStrictEqual(snapshot(game), before);
    assert.deepStrictEqual(fs.readdirSync(temp).filter(n => n.startsWith('ot-smoke-') && !n.startsWith('ot-smoke-test')), []);
  });

  await check('with the original from the backup, only the error the translation added is reported', async () => {
    const { game } = makeGame('mv-compare');
    const before = snapshot(game);
    const seen = [];
    const result = await Smoke.run(game, { tempDir: temp, spawnGame: fakeLauncher(seen), stopGame: () => {}, cleanupDelayMs: 0 });
    assert.deepStrictEqual(seen.map(s => s.flag), ['broken', 'ok']);
    assert.strictEqual(result.status, 'SMOKE_NEW_ERRORS');
    assert.deepStrictEqual(result.newErrors.map(e => e.message), ['EventId(0) is invalid.']);
    assert.strictEqual(result.errorsAlsoInOriginal, 1);
    assert.deepStrictEqual(snapshot(game), before);
  });

  await check('the original knows which errors to look for', async () => {
    const { game } = makeGame('mv-expected');
    const seen = [];
    await Smoke.run(game, { tempDir: temp, spawnGame: fakeLauncher(seen), stopGame: () => {}, cleanupDelayMs: 0 });
    assert.strictEqual(seen[0].expected, undefined);
    assert.strictEqual(seen[1].expected.length, 2);
  });

  await check('a translated game without any error does not open the original', async () => {
    const { game } = makeGame('mv-clean', { translatedFlag: 'ok' });
    const seen = [], launch = fakeLauncher(seen);
    const clean = (exe, dir) => {
      const child = launch(exe, dir), file = path.join(dir, 'ot-smoke-report.json');
      fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), errors: [] }));
      return child;
    };
    const result = await Smoke.run(game, { tempDir: temp, spawnGame: clean, stopGame: () => {}, cleanupDelayMs: 0 });
    assert.strictEqual(seen.length, 1);
    assert.deepStrictEqual([result.ok, result.status, result.compared], [true, 'SMOKE_PASSED', false]);
  });

  await check('MZ layout (game files next to the executable) works the same', async () => {
    const { game } = makeGame('mz', { www: false });
    const seen = [];
    const result = await Smoke.run(game, { tempDir: temp, spawnGame: fakeLauncher(seen), stopGame: () => {}, cleanupDelayMs: 0 });
    assert.deepStrictEqual(seen.map(s => s.main), ['index.html', 'index.html']);
    assert.strictEqual(result.status, 'SMOKE_NEW_ERRORS');
  });

  await check('a game without js/plugins.js, loaded by its own script, is tested too', () => {
    const { game, root } = makeGame('own-loader');
    fs.rmSync(path.join(root, 'js', 'plugins.js'));
    assert.strictEqual(Smoke.plan(game).status, 'NOT_RPGMAKER_MV_MZ');
    fs.writeFileSync(path.join(root, 'js', 'rpg_core.js'), '');
    assert.strictEqual(Smoke.plan(game).ok, true);
  });

  await check('each run has its own NW.js profile, inside its temporary folder', () => {
    // A profile shared by all games was refused by a game with an older NW.js.
    const { game } = makeGame('profile'), runs = [Smoke.prepare(game), Smoke.prepare(game)];
    const profiles = runs.map(run => Smoke.launchArgs(run.temp).find(arg => arg.startsWith('--user-data-dir=')).slice(16));
    profiles.forEach((profile, i) => assert(profile.startsWith(runs[i].temp + path.sep), profile));
    assert.notStrictEqual(profiles[0], profiles[1]);
    for (const run of runs) assert.strictEqual(Smoke.cleanup(run).removed, true);
  });

  await check('the same error in both runs compares equal whatever the temporary folder', () => {
    const a = Smoke.errorKey({ message: 'X is not defined\n    at chrome-extension://aaa/ot-app/js/plugins/P.js:3:9' });
    const b = Smoke.errorKey({ message: 'X is not defined\n    at chrome-extension://bbb/js/plugins/P.js:3:9' });
    assert.strictEqual(a, b);
  });

  await check('the original keeps the map order and stops once the same errors appeared', () => {
    const source = fs.readFileSync(path.join(__dirname, '../../../resources/templates/OpenTranslatorSmoke.js'), 'utf8');
    const play = (expected, thrown) => {
      let now = 0, written = null, mapId = 9; const timers = [], visited = [];
      function Scene_Map() {} function Scene_Title() {}
      const box = { Date: { now: () => now }, setInterval: fn => { timers.push(fn); }, setTimeout: () => 0, addEventListener: () => {},
        require: () => ({ writeFileSync: (file, text) => { written = JSON.parse(text); } }), nw: { App: { quit: () => {} } },
        Scene_Map, Scene_Title, Utils: { RPGMAKER_NAME: 'MV' }, DataManager: { setupNewGame: () => {} },
        $dataMapInfos: [null, { id: 1 }, { id: 2 }, { id: 3 }], $dataSystem: {},
        $gameMap: { mapId: () => mapId, _interpreter: { clear() {} } },
        $gamePlayer: { reserveTransfer: id => { mapId = id; visited.push(id); if (id === 2) box.SceneManager.catchException(thrown); }, isTransferring: () => false },
        OT_SMOKE: { secondsPerMap: 1, reportFile: 'r', expected } };
      box.SceneManager = { _scene: new Scene_Title(), goto: () => { box.SceneManager._scene = new Scene_Map(); } };
      box.window = box; vm.createContext(box); vm.runInContext(source, box);
      for (let i = 0; i < 60 && !written; i++) { for (const fn of timers) fn(); now += 1000; }
      return { visited, written };
    };
    const error = 'X is null\n    at chrome-extension://abc/ot-app/js/a.js:3:1';
    const same = play([Smoke.errorKey({ message: error })], error.replace('abc/ot-app/', 'zzz/').replace(':3:1', ':8:2'));
    assert.deepStrictEqual(same.visited, [1, 2]);
    assert.strictEqual(same.written.note, null);
    assert.deepStrictEqual(play(['Other error'], error).visited, [1, 2, 3], 'an error not seen yet: every map is visited');
  });

  await check('an event that keeps sending the player back does not hold the test on its map', () => {
    const source = fs.readFileSync(path.join(__dirname, '../../../resources/templates/OpenTranslatorSmoke.js'), 'utf8');
    let now = 0, written = null, mapId = 9, pending = 0; const timers = [];
    function Scene_Map() {} function Scene_Title() {}
    function Game_Player() {}
    Game_Player.prototype = { reserveTransfer(id) { pending = id; }, isTransferring: () => pending > 0 };
    const box = { Date: { now: () => now }, setInterval: fn => { timers.push(fn); }, setTimeout: () => 0, addEventListener: () => {},
      require: () => ({ writeFileSync: (file, text) => { written = JSON.parse(text); } }), nw: { App: { quit: () => {} } },
      Scene_Map, Scene_Title, Game_Player, Utils: { RPGMAKER_NAME: 'MZ' }, DataManager: { setupNewGame: () => {} },
      $dataMapInfos: [null, { id: 1 }, { id: 2 }, { id: 3 }], $dataSystem: {}, $gamePlayer: new Game_Player(),
      $gameMap: { mapId: () => mapId, _interpreter: { clear() {} }, isEventRunning: () => mapId === 1 },
      OT_SMOKE: { secondsPerMap: 1, reportFile: 'r' } };
    box.SceneManager = { _scene: new Scene_Title(), goto: () => { box.SceneManager._scene = new Scene_Map(); } };
    box.window = box; vm.createContext(box); vm.runInContext(source, box);
    for (let i = 0; i < 400 && !written; i++) {
      for (const fn of timers) fn();
      if (mapId === 1) box.$gamePlayer.reserveTransfer(1); // the map's own event
      if (pending) { mapId = pending; pending = 0; }
      now += 500;
    }
    assert.deepStrictEqual(written.maps.map(map => map.loaded), [true, true, true]);
    assert.deepStrictEqual(written.errors, []);
  });

  await check('the in-game script visits every map, keeps going after an error and turns saving off', async () => {
    const source = fs.readFileSync(path.join(__dirname, '../../../resources/templates/OpenTranslatorSmoke.js'), 'utf8');
    let now = 0, written = null, quit = false, saved = 0;
    const timers = [];
    function Scene_Map() {} function Scene_Title() {} function Scene_Boot() {}
    const sandbox = {
      Date: { now: () => now },
      setInterval: fn => { timers.push(fn); return 1; }, setTimeout: () => 2,
      require: () => ({ writeFileSync: (file, text) => { written = JSON.parse(text); } }),
      nw: { App: { quit: () => { quit = true; } } },
      Scene_Map, Scene_Title, Scene_Boot,
      Utils: { RPGMAKER_NAME: 'MV' },
      DataManager: { setupNewGame: () => {}, saveGame: () => { saved++; return true; } },
      ConfigManager: { save: () => { saved++; } },
      StorageManager: { saveToLocalFile: () => { saved++; } },
      $dataMapInfos: [null, { id: 1 }, null, { id: 3 }], $dataSystem: {},
    };
    sandbox.window = sandbox; sandbox.addEventListener = () => {};
    sandbox.window.OT_SMOKE = { secondsPerMap: 1, reportFile: 'report.json' };
    let mapId = 0, busy = false;
    const nameBox = { tagName: 'INPUT', type: 'text', value: '', shown: false, keys: [], get offsetParent() { return this.shown ? {} : null; },
      dispatchEvent(event) { if (event.key) this.keys.push(event.key); } };
    sandbox.document = { querySelectorAll: () => [nameBox] };
    sandbox.Event = function (type) { this.type = type; };
    sandbox.KeyboardEvent = function (type, init) { Object.assign(this, init, { type }); };
    sandbox.Input = { _currentState: {} };
    sandbox.$gameMap = { isEventRunning: () => busy, mapId: () => mapId, _interpreter: { clear() {} } };
    sandbox.$gamePlayer = { reserveTransfer: id => { mapId = id; }, isTransferring: () => false };
    sandbox.SceneManager = { _scene: new Scene_Title(), goto: () => { sandbox.SceneManager._scene = new Scene_Map(); }, catchException: () => { throw new Error('stopped'); } };
    vm.createContext(sandbox);
    vm.runInContext(source, sandbox);
    const step = () => { for (const fn of timers) fn(); };
    step(); // start: the game's own first map, with its opening
    sandbox.SceneManager._scene = new Scene_Map();
    busy = true; mapId = 9; // an opening that waits for OK
    now += 10000; step();
    assert.strictEqual(sandbox.Input._currentState.ok, true, 'OK is pressed');
    step();
    assert.strictEqual(sandbox.Input._currentState.ok, false, 'and released');
    assert.strictEqual(mapId, 9, 'no map is visited during the opening');
    nameBox.shown = true; for (let i = 0; i < 5; i++) step();
    assert.deepStrictEqual([nameBox.value, nameBox.keys[0]], ['Teste', 'Enter'], 'the plugin name box is answered');
    nameBox.shown = false; busy = false;
    step(); now += 3000; step(); // quiet for 3 s: map 1 reserved
    assert.strictEqual(sandbox.DataManager.saveGame(), true);
    sandbox.ConfigManager.save(); sandbox.StorageManager.saveToLocalFile();
    assert.strictEqual(saved, 0, 'saving is off');
    step(); // map 1 loaded
    sandbox.SceneManager.catchException(new Error('EventId(0) is invalid.')); // an error does not stop the test
    now += 1500; step(); // map 3 reserved
    step(); now += 1500; step(); // map 3 done -> finish
    assert.ok(quit, 'the window closes at the end');
    assert.deepStrictEqual([written.opening.ended, written.opening.mapId], [true, 9]);
    assert.deepStrictEqual(written.maps.map(m => [m.id, m.loaded, m.errors]), [[1, true, 1], [3, true, 0]]);
    assert.deepStrictEqual(written.errors.map(e => [e.mapId, e.message.split('\n')[0]]), [[1, 'EventId(0) is invalid.']]);
  });

  await check('a run cut short by the time limit is incomplete, not passed', async () => {
    const { game } = makeGame('mv-short', { translatedFlag: 'ok' });
    const launcher = (exe, dir) => {
      const settings = JSON.parse(fs.readFileSync(path.join(dir, 'ot-app', 'index.html'), 'utf8').match(/window\.OT_SMOKE=(\{.*?\});<\/script>/)[1]);
      assert.ok(settings.totalTimeoutMs > 60000, 'the in-game limit follows the number of maps');
      fs.writeFileSync(settings.reportFile, JSON.stringify({ finished: true, note: 'tempo total esgotado', engine: 'MV', mapCount: 2,
        maps: [{ id: 1, loaded: true, errors: 0 }], errors: [] }));
      const child = new EventEmitter(); child.pid = null; return child;
    };
    const result = await Smoke.run(game, { tempDir: temp, maps: Array.from({ length: 30 }, (_, i) => i + 1), spawnGame: launcher, stopGame: () => {}, cleanupDelayMs: 0 });
    assert.strictEqual(result.status, 'SMOKE_INCOMPLETE');
    assert.strictEqual(result.ok, false);
  });

  await check('the summary is in Portuguese, says what was compared and shows no error message', () => {
    const base = { compared: true, mapsVisited: 3, mapsTotal: 3, newErrors: [], newMapsNotLoaded: [], errorsAlsoInOriginal: 2 };
    const good = Smoke.describe({ ...base, ok: true, status: 'SMOKE_PASSED' });
    assert.match(good, /sem erro novo/); assert.match(good, /3 de 3/); assert.match(good, /original já tinha: 2/);
    const bad = Smoke.describe({ ...base, ok: false, status: 'SMOKE_NEW_ERRORS', newErrors: [{ mapId: 2, count: 4, message: 'TypeError: Secret line' }], newMapsNotLoaded: [7] });
    assert.match(bad, /trouxe 2 problema/); assert.match(bad, /mapa 2: TypeError \(4 vezes\)/); assert.match(bad, /não abriram: 7/);
    assert.ok(!bad.includes('Secret line'));
    assert.match(Smoke.describe({ ...base, ok: true, status: 'SMOKE_PASSED', mapsNotLoaded: [5], stuck: [{ id: 5, where: 'Scene_Map' }] }), /não foram testados: 5[^]*Scene_Map/);
    for (const status of ['SMOKE_TIMEOUT', 'SMOKE_NO_REPORT']) assert.match(Smoke.describe({ ok: false, status, errors: [], maps: 0 }), /não dá para dizer/);
    assert.match(Smoke.describe({ ok: false, status: 'SMOKE_INCOMPLETE', compared: true, mapsVisited: 1, mapsTotal: 3, newErrors: [], newMapsNotLoaded: [] }), /parou antes do fim/);
    assert.match(Smoke.describe({ ok: false, status: 'NOT_RPGMAKER_MV_MZ' }), /^Teste não feito/);
  });

  await check('a killed run is cleaned later; one in use, or a folder that is not ours, is not', () => {
    const base = fs.mkdtempSync(path.join(temp, 'stale-'));
    const target = path.join(base, 'real-game'); fs.mkdirSync(target); fs.writeFileSync(path.join(target, 'keep.txt'), 'x');
    const make = (name, owner, mark = true) => {
      const dir = path.join(base, name); fs.mkdirSync(dir);
      if (mark) fs.writeFileSync(path.join(dir, 'ot-smoke.js'), '');
      if (owner) fs.writeFileSync(path.join(dir, 'ot-smoke-owner'), String(owner));
      fs.symlinkSync(target, path.join(dir, 'img'), 'junction');
      return dir;
    };
    const dead = make('ot-smoke-dead00', 2147483646), mine = make('ot-smoke-alive0', process.pid), recent = make('ot-smoke-recent'), other = make('ot-smoke-other0', 2147483646, false);
    const inUse = make('ot-smoke-inuse0', 2147483646);
    assert.strictEqual(Smoke.cleanStale(base, dir => ({ checked: true, running: dir === inUse ? [1] : [] })), 1);
    assert.deepStrictEqual([dead, mine, recent, other, inUse].map(dir => fs.existsSync(dir)), [false, true, true, true, true]);
    assert.ok(fs.existsSync(path.join(target, 'keep.txt')), 'the linked game folder is never touched');
  });

  await check('map lists: "1-3,7" and nothing', () => {
    assert.deepStrictEqual(Smoke.parseMaps('1-3,7'), [1, 2, 3, 7]);
    assert.strictEqual(Smoke.parseMaps(''), null);
  });

  try { fs.rmSync(temp, { recursive: true, force: true }); } catch { /* ignore */ }
  console.log(`pass=${pass} fail=${fail}`);
  process.exitCode = fail ? 1 : 0;
})();
