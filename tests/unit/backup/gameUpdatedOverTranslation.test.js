'use strict';
// A new version unpacked over a translated game: translating again used to put
// the files of the old version over the new ones. And a new version in another
// folder starts from the lines and corrections of the old one. Invented games.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'opent-updated-'));
global.ROOT = path.resolve(__dirname, '../../..');
global.DATA_DIR = path.join(temp, 'state');
fs.mkdirSync(global.DATA_DIR, { recursive: true });
global.log = () => {};
require('../../../src/translation/translator').translateBatch = async () => new Map();
const gameService = require('../../../src/core/gameService');

const item = (id, name) => ({ id, name, description: '' });
const items = names => JSON.stringify([null, ...names.map((name, i) => item(i + 1, name))]);
function makeGame(name, names) {
  const game = path.join(temp, name);
  fs.mkdirSync(path.join(game, 'data'), { recursive: true });
  fs.mkdirSync(path.join(game, 'js', 'plugins'), { recursive: true });
  fs.writeFileSync(path.join(game, 'data', 'System.json'), JSON.stringify({ gameTitle: 'x', terms: { messages: {} } }));
  fs.writeFileSync(path.join(game, 'data', 'Items.json'), items(names));
  fs.writeFileSync(path.join(game, 'data', 'Weapons.json'), items(['Iron sword of the guard']));
  fs.writeFileSync(path.join(game, 'js', 'plugins.js'), 'var $plugins =\n[]\n;\n');
  fs.writeFileSync(path.join(game, 'js', 'rmmz_core.js'), '// synthetic');
  fs.writeFileSync(path.join(game, 'index.html'), '<html></html>');
  fs.writeFileSync(path.join(game, 'package.json'), '{"main":"index.html"}');
  return game;
}
const read = (game, file) => JSON.parse(fs.readFileSync(path.join(game, 'data', file), 'utf8')).slice(1).map(row => row.name);
async function run(game, options) {
  const started = await gameService.startTranslationJob(game, { sl: 'en', tl: 'pt', allowPartial: true, provider: 'mock', mockTranslations: true, ...options });
  if (!started.ok) return started;
  for (;;) {
    const { job } = gameService.getJob(started.jobId);
    if (!job.active) return job;
    await new Promise(resolve => setTimeout(resolve, 20));
  }
}
const LAMP = 'Old lamp of the harbor', ROPE = 'Long rope of the sailor', MAP = 'Torn map of the island';

(async () => {
  let pass = 0, fail = 0;
  const check = async (name, fn) => {
    try { await fn(); pass++; console.log('ok ' + name); } catch (error) { fail++; console.log('FAIL ' + name + ' ' + error.stack); }
  };
  const game = makeGame('game', [LAMP, ROPE]);
  await check('translating twice, and our own plugins, are not taken for an update', async () => {
    await run(game);
    assert.equal(read(game, 'Items.json')[0], '[PT] ' + LAMP);
    require('../../../src/engines/rpgmaker/installCheats').install(game);
    assert.deepEqual(await gameService.changedGameFiles(game), []);
    assert.equal((await run(game)).appliedCount > 0, true);
  });
  const update = () => fs.writeFileSync(path.join(game, 'data', 'Items.json'), items([LAMP, MAP]));
  await check('a new version over the translation stops the translation and the undo, with nothing changed', async () => {
    update();
    const before = [read(game, 'Items.json'), read(game, 'Weapons.json')];
    for (const refused of [await run(game), await gameService.rollback(game, { all: true }), await gameService.rollback(game, {})]) {
      assert.equal(refused.ok, false);
      assert.equal(refused.status, 'GAME_FILES_CHANGED');
      assert.equal(refused.changedCount, 1);
    }
    const sessions = (await gameService.listRecoveryBackups(game)).backups;
    assert.equal((await gameService.rollback(game, { sessionId: sessions[0].sessionId, backupStore: sessions[0].store })).status, 'GAME_FILES_CHANGED');
    assert.deepEqual([read(game, 'Items.json'), read(game, 'Weapons.json')], before);
  });
  await check('told of the update, it keeps the new files, undoes the rest and translates the new version', async () => {
    await run(game, { gameUpdated: true });
    assert.deepEqual(read(game, 'Items.json'), ['[PT] ' + LAMP, '[PT] ' + MAP]);
    assert.deepEqual(read(game, 'Weapons.json'), ['[PT] Iron sword of the guard']);
    assert.equal((await gameService.listRecoveryBackups(game)).backups.length, 1, 'the sessions of the old version no longer undo the new one');
    assert.equal(fs.readdirSync(path.join(game, '.opent_backup', 'replaced')).length, 1, 'and its files are kept');
    assert.equal((await gameService.rollback(game, { all: true })).ok, true);
    assert.deepEqual(read(game, 'Items.json'), [LAMP, MAP], 'undoing gives the original of the new version');
    assert.deepEqual(read(game, 'Weapons.json'), ['Iron sword of the guard']);
  });
  await check('the old files can still be put back when the user asks for it', async () => {
    await run(game);
    update();
    fs.appendFileSync(path.join(game, 'data', 'Items.json'), ' ');
    assert.equal((await gameService.rollback(game, { all: true, overwriteChanged: true })).ok, true);
    assert.deepEqual(read(game, 'Items.json'), [LAMP, MAP]);
  });
  await check('a translation made before the record existed is checked by the hashes of its job', async () => {
    await run(game);
    const sessions = path.join(game, '.opent_backup', 'sessions');
    fs.rmSync(path.join(sessions, fs.readdirSync(sessions)[0], 'written.json'));
    assert.deepEqual(await gameService.changedGameFiles(game), []);
    fs.writeFileSync(path.join(game, 'data', 'Items.json'), items([LAMP, MAP, ROPE]));
    assert.deepEqual(await gameService.changedGameFiles(game), ['data/Items.json']);
    await run(game, { gameUpdated: true });
  });
  await check('a new version in another folder takes the lines and corrections of the old one', async () => {
    const FIXED = 'Lampada velha do porto';
    const row = (await gameService.lineReview(game, { action: 'list', filter: 'all' })).rows.find(line => line.source === LAMP);
    assert.equal((await gameService.lineReview(game, { action: 'correct', id: row.id, source: LAMP, translated: FIXED })).ok, true);
    const next = makeGame('game-v2', ['Brand new ladder of wood', LAMP, ROPE]);
    const job = await run(next, { carryFrom: game, provider: 'google', mockTranslations: false });
    assert.deepEqual(read(next, 'Items.json'), ['Brand new ladder of wood', FIXED, '[PT] ' + ROPE], 'moved lines are found by their text');
    assert.ok(job.carriedCount >= 1, 'the job says how many came along');
    const other = makeGame('never-translated', [LAMP]);
    assert.equal((await run(next, { carryFrom: other })).ok, false);
    assert.equal((await run(next, { carryFrom: next })).ok, false);
  });
  await check('one text with two old translations is not guessed', () => {
    const LineReview = require('../../../src/core/quality/lineReview');
    const texts = [1, 2].map(id => ({ id: 'a' + id, clean: LAMP, original: LAMP }));
    LineReview.saveReview('old', { texts, translations: new Map([['a1', 'um'], ['a2', 'dois']]), sl: 'en', tl: 'pt' });
    const carry = LineReview.carrySource('old', 'pt');
    assert.equal(carry({ id: 'a2', clean: LAMP }), 'dois');
    assert.equal(carry({ id: 'elsewhere', clean: LAMP }), null);
    assert.equal(LineReview.carrySource('old', 'es'), null);
  });
  console.log(`pass=${pass} fail=${fail}`);
  process.exitCode = fail ? 1 : 0;
  try { fs.rmSync(temp, { recursive: true, force: true }); } catch (_) { /* state.db still open */ }
})();
