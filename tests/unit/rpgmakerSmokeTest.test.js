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
const Smoke = require('../../src/engines/rpgmaker/smokeTest');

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
    seen.push({ exe, main: pkg.main, flag, smokeScript: fs.existsSync(path.join(appDir, 'ot-smoke.js')) });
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

  await check('MZ layout (game files next to the executable) works the same', async () => {
    const { game } = makeGame('mz', { www: false });
    const seen = [];
    const result = await Smoke.run(game, { tempDir: temp, spawnGame: fakeLauncher(seen), stopGame: () => {}, cleanupDelayMs: 0 });
    assert.deepStrictEqual(seen.map(s => s.main), ['index.html', 'index.html']);
    assert.strictEqual(result.status, 'SMOKE_NEW_ERRORS');
  });

  await check('the same error in both runs compares equal whatever the temporary folder', () => {
    const a = Smoke.errorKey({ message: 'X is not defined\n    at chrome-extension://aaa/ot-app/js/plugins/P.js:3:9' });
    const b = Smoke.errorKey({ message: 'X is not defined\n    at chrome-extension://bbb/js/plugins/P.js:3:9' });
    assert.strictEqual(a, b);
  });

  await check('the in-game script visits every map, keeps going after an error and turns saving off', async () => {
    const source = fs.readFileSync(path.join(__dirname, '../../resources/templates/OpenTranslatorSmoke.js'), 'utf8');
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
    let mapId = 0;
    sandbox.$gameMap = { mapId: () => mapId, _interpreter: { clear() {} } };
    sandbox.$gamePlayer = { reserveTransfer: id => { mapId = id; }, isTransferring: () => false };
    sandbox.SceneManager = { _scene: new Scene_Title(), goto: () => { sandbox.SceneManager._scene = new Scene_Map(); }, catchException: () => { throw new Error('stopped'); } };
    vm.createContext(sandbox);
    vm.runInContext(source, sandbox);
    const step = () => { for (const fn of timers) fn(); };
    step(); // start: map 1 reserved
    assert.strictEqual(sandbox.DataManager.saveGame(), true);
    sandbox.ConfigManager.save(); sandbox.StorageManager.saveToLocalFile();
    assert.strictEqual(saved, 0, 'saving is off');
    step(); // map 1 loaded
    sandbox.SceneManager.catchException(new Error('EventId(0) is invalid.')); // an error does not stop the test
    now += 1500; step(); // map 3 reserved
    step(); now += 1500; step(); // map 3 done -> finish
    assert.ok(quit, 'the window closes at the end');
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

  await check('map lists: "1-3,7" and nothing', () => {
    assert.deepStrictEqual(Smoke.parseMaps('1-3,7'), [1, 2, 3, 7]);
    assert.strictEqual(Smoke.parseMaps(''), null);
  });

  try { fs.rmSync(temp, { recursive: true, force: true }); } catch { /* ignore */ }
  console.log(`pass=${pass} fail=${fail}`);
  process.exitCode = fail ? 1 : 0;
})();
