'use strict';
// The application is killed in the middle of each file it writes, with only
// half of that file on disk. The next start must bring every byte back and
// leave no file the write created. Synthetic games; the same child runs on a
// copy of a real one: --child <state folder> <game copy> <number of the write>.
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

if (process.argv[2] === '--child') {
  const [, , , state, root, wanted] = process.argv;
  global.DATA_DIR = state;
  global.log = () => {};
  const registry = require('../../../src/core/detection/engineRegistry');
  const Detector = require('../../../src/core/detection/engineDetector');
  const { applyTransaction } = require('../../../src/core/backup/applyTransaction');
  (async () => {
    const adapter = registry.resolveAdapter(await Detector.detect(root));
    const { texts } = await adapter.extract(root, { sl: 'en' });
    const translations = new Map(texts.map(text => [text.id, (text.protectedText || text.original) + ' ok']));
    const options = { sl: 'en', tl: 'pt-BR', sessionId: 'crash-' + wanted };
    options.filesToBackup = await adapter.planApply(root, texts, translations, options);
    const write = fs.writeFileSync, base = path.resolve(root) + path.sep;
    let count = 0;
    const own = target => typeof target === 'string' && path.resolve(target).startsWith(base) && !/[\\/]\.(?:opent|ot)_/.test(target);
    const apply = adapter.apply.bind(adapter);
    adapter.apply = (...args) => {
      fs.writeFileSync = (target, data, ...rest) => {
        if (!own(target) || ++count < Number(wanted)) return write(target, data, ...rest);
        const bytes = Buffer.from(data);
        write(target, bytes.subarray(0, Math.floor(bytes.length / 2)));
        process.kill(process.pid, 'SIGKILL');
      };
      return apply(...args);
    };
    const result = await applyTransaction({ adapter, gameDir: root, texts, translations, options });
    // Reached only when the write asked for does not exist.
    write(1, `writes=${count} status=${result.status} ${result.error || ''}`);
    process.exit(result.status === 'COMMITTED' ? 0 : 3);
  })().catch(error => { process.stderr.write(String(error.stack)); process.exit(4); });
} else if (process.argv[2] === '--guarded') {
  // Readers protected by their own session backup, through the whole pipeline.
  // A native writer (Python, PowerShell) is "killed" with half of its file on
  // disk and its temporary file left beside it.
  const [, , , state, root, wanted, glossaryPath, watched] = process.argv;
  global.DATA_DIR = state;
  global.log = () => {};
  const native = require('node:child_process'), path2 = path, write = fs.writeFileSync;
  const base = path.resolve(root) + path.sep;
  let count = 0;
  const die = () => process.kill(process.pid, 'SIGKILL');
  const nativeWrote = (args) => {
    if (!Array.isArray(args) || !args.some(arg => arg === 'inject' || arg === 'apply') || ++count < Number(wanted)) return;
    const target = path2.join(root, watched), bytes = fs.readFileSync(target);
    write(target, bytes.subarray(0, Math.floor(bytes.length / 2)));
    write(path2.join(path2.dirname(target), '.opent-text-abc123.tmp'), 'half');
    die();
  };
  for (const name of ['execFileSync', 'spawnSync']) {
    const run = native[name];
    native[name] = (file, args, ...rest) => { const out = run(file, args, ...rest); nativeWrote(args); return out; };
  }
  const execFile = native.execFile;
  native.execFile = (file, args, options, done) => execFile(file, args, options, (...result) => { nativeWrote(args); done(...result); });
  fs.writeFileSync = (target, data, ...rest) => {
    const own = typeof target === 'string' && path.resolve(target).startsWith(base) && !/[\\/]\.(?:opent|ot)_/.test(target);
    if (!own || ++count < Number(wanted)) return write(target, data, ...rest);
    const bytes = Buffer.from(data);
    write(target, bytes.subarray(0, Math.floor(bytes.length / 2)));
    return die();
  };
  // A package is built beside the original and then takes its place.
  const rename = fs.renameSync;
  fs.renameSync = (from, to) => {
    if (path.resolve(to) === path.resolve(root, watched) && ++count >= Number(wanted)) die();
    return rename(from, to);
  };
  // The glossary has every text; nothing may be asked from a real service.
  for (const name of ['node:http', 'node:https']) require(name).request = () => { throw new Error('network blocked in this test'); };
  global.fetch = async () => { throw new Error('network blocked in this test'); };
  const Pipeline = require('../../../src/core/translationPipeline');
  new Pipeline().run(root, { sl: 'en', tl: 'pt-BR', provider: 'google', allowProviderFallback: false, allowNetworkFallback: false, glossaryPath, sessionId: 'crash-' + wanted })
    .then(result => {
      write(1, JSON.stringify({ writes: count, committed: result.transactionInfo?.committed, applied: result.appliedCount, status: result.status, error: result.error }));
      process.exit(0);
    }).catch(error => { process.stderr.write(String(error.stack)); process.exit(4); });
} else {
  const { check, game, snapshot, finish, temporary } = require('../../formatFixture');
  const { recoverAtStartup } = require('../../../src/core/backup/applyTransaction');
  const { build } = require('../../../src/engines/script/xp3');
  const { buildPak } = require('../../../src/engines/unreal/pakFormat');
  const LocRes = require('../../../src/engines/unreal/unrealLocResProvider');
  const entry = value => ({ value, sourceHash: 1, keyHash: 2, namespaceHash: 3 });
  const id = letter => 'data/' + letter.repeat(36) + '.json';
  const games = {
    'TyranoScript, two scenarios': [2, { 'tyrano/a.js': '', 'data/scenario/a.ks': 'The gate is open.', 'data/scenario/b.ks': 'The river is wide.' }],
    'Kirikiri, a new patch archive': [1, { 'data.xp3': build([['Initialize.tjs', Buffer.from('patch.xp3')], ['a.ks', Buffer.from('The gate is open.')]]) }],
    'Visual Novel Maker, two documents': [2, { [id('A')]: '{"m":{"lcId":"1","defaultText":"The gate is open."}}', [id('B')]: '{"m":{"lcId":"2","defaultText":"The river is wide."}}' }],
    'Unreal, a new patch package': [1, { 'Engine/Binaries/ThirdParty/a.txt': '',
      'Demo/Content/Paks/Demo.pak': buildPak('../../../', [['Demo/Content/Localization/Game/en/Game.locres', LocRes.buildLocRes({ UI: { a: entry('The gate is open.') } }, { version: 1 })]]) }],
    'RPG Maker MZ': [2, { 'data/System.json': JSON.stringify({ gameTitle: 'A traveler arrives at the village.' }), 'js/rmmz_core.js': '', 'js/plugins.js': 'var $plugins =\n[]\n;\n',
      'data/Items.json': JSON.stringify([null, { id: 1, name: 'Silver lantern of the old mill', description: '' }]), 'index.html': '<html><head></head><body></body></html>' }],
  };
  const state = path.join(temporary, 'crash-state');
  const child = (root, number) => spawnSync(process.execPath, [__filename, '--child', state, root, String(number)], { encoding: 'utf8', windowsHide: true, timeout: 60000 });
  (async () => {
    fs.mkdirSync(state, { recursive: true });
    global.DATA_DIR = state;
    for (const [name, [writes, files]] of Object.entries(games)) {
      for (let number = 1; number <= writes; number++) {
        await check(`${name}: killed inside write ${number}`, () => {
          const root = game(files), before = snapshot(root), died = child(root, number);
          assert.equal(died.status === null || died.status === 1, true, `status ${died.status} ${died.stdout} ${died.stderr}`);
          assert.equal(died.stdout + died.stderr, '');
          assert.notDeepEqual(snapshot(root), before, 'the game must be half written before the recovery');
          const results = recoverAtStartup().filter(item => path.resolve(item.gamePath || root) === path.resolve(root));
          assert.deepEqual(results.map(item => item.status), ['RECOVERED'], JSON.stringify(results));
          assert.deepEqual(snapshot(root), before);
        });
      }
      await check(`${name}: without a crash the same write is committed`, () => {
        const done = child(game(files), 9999);
        assert.equal(done.status, 0, done.stdout + done.stderr);
        assert.ok(Number(/writes=(\d+)/.exec(done.stdout)[1]) >= writes, done.stdout);
      });
    }
    // Ren'Py, Unity, Godot, Wolf, Electron and the old RPG Maker.
    const glossaryPath = path.join(temporary, 'crash-glossary.json');
    fs.writeFileSync(glossaryPath, JSON.stringify([['The gate is open.', 'O portão está aberto.'], ['The river is wide.', 'O rio é largo.']].map(([term, translation]) => ({ term, translation }))));
    const { spawnSync: run } = require('node:child_process');
    const symbol = s => Buffer.concat([Buffer.from([0x3a, s.length + 5]), Buffer.from(s)]);
    const ruby = s => Buffer.concat([Buffer.from([0x49, 0x22, s.length + 5]), Buffer.from(s), Buffer.from([6]), symbol('E'), Buffer.from('T')]);
    const actors = Buffer.concat([Buffer.from([4, 8, 0x5b, 6, 0x6f]), symbol('RPG::Actor'), Buffer.from([6]), symbol('@description'), ruby('The gate is open.')]);
    const web = { 'resources/app/package.json': '{"main":"main.js"}', 'resources/app/main.js': '', 'demo.exe': 'MZ' };
    const locale = JSON.stringify({ gate: 'The gate is open.', river: 'The river is wide.' });
    const packedAt = path.join(temporary, 'crash.asar');
    require('../../../src/engines/electron/asarRepacker').pack(path.join(game({ ...web, 'resources/app/locales/en.json': locale }), 'resources/app'), packedAt);
    const packed = fs.readFileSync(packedAt);
    const guarded = {
      "Ren'Py": ['game/script.rpy', { 'demo.exe': 'MZ', 'renpy/__init__.py': '', 'game/script.rpy': 'label start:\n    "The gate is open."\n    "The river is wide."\n' }],
      "Ren'Py, with a pt_BR folder of its own": ['game/script.rpy', { 'demo.exe': 'MZ', 'renpy/__init__.py': '', 'game/tl/pt_BR/strings.rpy': '# from the game\n', 'game/tl/pt_BR/strings.rpyc': 'compiled', 'game/tl/pt_BR/other.rpy': '# other\n',
        'game/script.rpy': 'label start:\n    "The gate is open."\n    "The river is wide."\n' }],
      Unity: ['Demo_Data/StreamingAssets/lines.json', { 'Demo.exe': 'MZ', 'UnityPlayer.dll': 'MZ', 'Demo_Data/globalgamemanagers': '',
        'Demo_Data/StreamingAssets/lines.json': JSON.stringify({ dialogue: [{ text: 'The gate is open.' }, { text: 'The river is wide.' }] }) }],
      'Godot, with a settings file of its own': ['locale/en.csv', { 'demo.exe': 'MZ', 'project.godot': 'config_version=5\n', 'override.cfg': '[display]\nwindow/size=1\n', 'locale/en.csv': 'keys,en\nA,The gate is open.\nB,The river is wide.\n' }],
      Wolf: ['Data/BasicData/lines.txt', { 'Game.exe': 'MZ', 'Data/BasicData/lines.txt': 'The gate is open.\nThe river is wide.\n' }],
      Electron: ['resources/app/locales/en.json', { ...web, 'resources/app/locales/en.json': locale }],
      'Electron, packed in app.asar': ['resources/app.asar', { 'demo.exe': 'MZ', 'resources/app.asar': packed }],
      'RPG Maker VX Ace': ['Data/Actors.rvdata2', { 'Game.exe': 'MZ', 'Game.rvproj2': '', 'Data/Actors.rvdata2': actors }],
    };
    const only = process.env.OPENT_CRASH_ONLY;
    for (const [name, [watched, files]] of Object.entries(guarded)) {
      if (only && name !== only) continue;
      const guardedChild = (root, number) => run(process.execPath, [__filename, '--guarded', state, root, String(number), glossaryPath, watched], { encoding: 'utf8', windowsHide: true, timeout: 120000 });
      let writes = 0;
      await check(`${name}: without a crash the translation is committed`, () => {
        const done = guardedChild(game(files), 9999);
        assert.equal(done.status, 0, done.stdout + done.stderr);
        const said = JSON.parse(done.stdout);
        assert.equal(said.committed, true, done.stdout);
        assert.ok(said.applied >= 1, done.stdout);
        writes = said.writes;
        assert.ok(writes >= 1, done.stdout);
      });
      for (let number = 1; number <= writes; number++) {
        await check(`${name}: killed inside write ${number} of ${writes}`, () => {
          const root = game(files), before = snapshot(root), died = guardedChild(root, number);
          assert.equal(died.status === null || died.status === 1, true, `status ${died.status} ${died.stdout} ${died.stderr}`);
          assert.notDeepEqual(snapshot(root), before, 'the game must be half written before the recovery');
          const results = recoverAtStartup().filter(item => path.resolve(item.gamePath || root) === path.resolve(root));
          assert.deepEqual(results.map(item => item.status), ['RECOVERED'], JSON.stringify(results));
          assert.deepEqual(snapshot(root), before);
        });
      }
    }
    finish();
  })();
}
