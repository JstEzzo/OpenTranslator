'use strict';
// Audit 2026-12-21: RPG Maker wrote with "Aplicação sem transação". If the
// application closed in the middle of the write, nothing undid the half
// written game at the next start. Synthetic game, temporary folder.
const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '../../..');
const child = process.argv[2] === '--child';
const temp = child ? process.argv[3] : fs.mkdtempSync(path.join(os.tmpdir(), 'opent-rpg-tx-'));
global.ROOT = ROOT;
global.DATA_DIR = path.join(temp, 'state');
fs.mkdirSync(global.DATA_DIR, { recursive: true });
global.log = () => {};

const Rpg = require('../../../src/engines/rpgmaker/rpgMakerAdapter');
const native = require('../../../src/engines/rpgmaker/nativeTextData');
const { applyTransaction, recoverAtStartup, STATUS } = require('../../../src/core/backup/applyTransaction');

function tree(dir, base = dir, out = {}) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.name === '.opent_backup' || entry.name === '.ot_tx_backup') continue;
    if (entry.isDirectory()) tree(full, base, out);
    else out[path.relative(base, full).replace(/\\/g, '/')] = crypto.createHash('sha256').update(fs.readFileSync(full)).digest('hex');
  }
  return out;
}
function makeGame(name) {
  const game = path.join(temp, name);
  fs.mkdirSync(path.join(game, 'data'), { recursive: true });
  fs.mkdirSync(path.join(game, 'js', 'plugins'), { recursive: true });
  fs.writeFileSync(path.join(game, 'data', 'System.json'), JSON.stringify({ gameTitle: 'A traveler arrives at the village.' }));
  fs.writeFileSync(path.join(game, 'data', 'Items.json'), JSON.stringify([null, { id: 1, name: 'Silver lantern of the old mill', description: '' }]));
  fs.writeFileSync(path.join(game, 'js', 'plugins.js'), 'var $plugins =\n[]\n;\n');
  fs.writeFileSync(path.join(game, 'index.html'), '<html><head><title>x</title></head><body></body></html>');
  return game;
}
async function run(game, sessionId) {
  const adapter = new Rpg();
  const texts = native.extract(game).texts;
  const translations = new Map(texts.map(text => [text.id, 'Tradução de teste ' + text.id.length]));
  const options = { sessionId };
  options.filesToBackup = await adapter.planApply(game, texts, translations, options);
  return { plan: options.filesToBackup, tx: await applyTransaction({ adapter, gameDir: game, texts, translations, options }) };
}

if (child) {
  // The application dies right after the data files were written.
  const apply = native.apply;
  native.apply = (...args) => { apply(...args); process.exit(77); };
  run(process.argv[4], 'crashed-session');
} else (async () => {
  let pass = 0, fail = 0;
  const check = async (name, fn) => {
    try { await fn(); pass++; console.log('ok ' + name); } catch (error) { fail++; console.log('FAIL ' + name + ' ' + error.stack); }
  };
  await check('a translation is committed, and the session rollback restores every byte', async () => {
    const game = makeGame('commit'), before = tree(game);
    const { plan, tx } = await run(game, 'commit-session');
    for (const file of ['data/System.json', 'data/Items.json', 'js/plugins.js', 'index.html']) assert(plan.includes(file), file);
    assert.equal(tx.status, STATUS.COMMITTED, tx.error);
    assert.equal(tx.txBackup.retained, false, tx.txBackup.reason);
    assert.notEqual(tree(game)['data/System.json'], before['data/System.json']);
    assert.equal((await new Rpg().rollback(game, { sessionId: 'commit-session' })).success, true);
    assert.deepEqual(tree(game), before);
  });
  await check('every file the apply reports as written was planned or created by it', async () => {
    const game = makeGame('covered'), before = tree(game);
    const { plan, tx } = await run(game, 'covered-session');
    for (const file of tx.adapterResult.modifiedFiles) {
      const relative = path.relative(game, file).replace(/\\/g, '/');
      assert(plan.includes(relative) || !(relative in before), relative);
    }
  });
  await check('a write that fails half way puts the game back', async () => {
    const game = makeGame('failed'), before = tree(game);
    const apply = native.apply;
    native.apply = (...args) => { apply(...args); throw new Error('disk full'); };
    let result;
    try { result = await run(game, 'failed-session'); } finally { native.apply = apply; }
    assert.equal(result.tx.status, STATUS.FAILED_ROLLED_BACK, result.tx.error);
    assert.deepEqual(tree(game), before);
  });
  await check('a write cut short by a closed application is undone at the next start', async () => {
    const game = makeGame('crash'), before = tree(game);
    const died = spawnSync(process.execPath, [__filename, '--child', temp, game], { encoding: 'utf8' });
    assert.equal(died.status, 77, died.stderr);
    assert.notDeepEqual(tree(game), before, 'the game must be half written before recovery');
    const results = recoverAtStartup();
    assert.equal(results.length, 1);
    assert.equal(results[0].status, 'RECOVERED', JSON.stringify(results[0].failed));
    assert.deepEqual(tree(game), before);
  });
  await check('a game without MV/MZ texts keeps the direct apply', async () => {
    assert.deepEqual(await new Rpg().planApply(temp, [{ id: 'x', file: 'Data/Map001.rvdata2' }], new Map()), []);
  });
  // The SQLite memory under DATA_DIR stays open until the process ends.
  try { require('../../../src/services/cache').close?.(); } catch (_) { /* not open */ }
  for (const name of fs.readdirSync(temp)) if (name !== 'state') fs.rmSync(path.join(temp, name), { recursive: true, force: true });
  try { fs.rmSync(temp, { recursive: true, force: true }); } catch (_) { /* state.db still open */ }
  console.log(`pass=${pass} fail=${fail}`);
  process.exitCode = fail ? 1 : 0;
})();
