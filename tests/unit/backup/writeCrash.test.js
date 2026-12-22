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
    finish();
  })();
}
