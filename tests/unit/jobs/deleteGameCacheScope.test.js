'use strict';
// Audit 2026-12-06 (A-22): "delete this game's cache" removes only the game's
// own trans_cache.json; the caches shared by every game are kept. Temporary
// game folder and data folder only.
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ot-gamecache-'));
global.DATA_DIR = path.join(temp, 'data'); fs.mkdirSync(global.DATA_DIR, { recursive: true });
global.ROOT = path.join(temp, 'root'); fs.mkdirSync(global.ROOT, { recursive: true });
global.log = () => {};
const { handlers } = require('../../../src/services/rpcHandlers');

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; console.log('ok', name); }
  catch (e) { fail++; console.log('FAIL', name, '-', e.message); }
}
const gameDir = path.join(temp, 'Game'); fs.mkdirSync(gameDir);
const exe = path.join(gameDir, 'Game.exe'); fs.writeFileSync(exe, 'synthetic');
const local = path.join(gameDir, 'trans_cache.json');
const shared = path.join(global.DATA_DIR, 'global_trans_cache.json');
const legacy = path.join(global.ROOT, 'global_trans_cache.json');
handlers.loadGames = () => ({ games: { Game: { constArgs: { gameExe: exe } } } });

test('only the game file is removed; shared caches stay byte-identical', () => {
  fs.writeFileSync(local, '{"a":"b"}');
  fs.writeFileSync(shared, '{"en|pt":{"Hello":"Olá"}}');
  fs.writeFileSync(legacy, '{"x":"y"}');
  const before = [fs.readFileSync(shared), fs.readFileSync(legacy)];
  const r = handlers.deleteGameCache({ gameKey: 'Game' });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.sharedCacheKept, true);
  assert.ok(!fs.existsSync(local), 'game cache removed');
  assert.ok(before[0].equals(fs.readFileSync(shared)), 'shared JSON kept');
  assert.ok(before[1].equals(fs.readFileSync(legacy)), 'legacy JSON kept');
  assert.deepStrictEqual(r.removidos, ['trans_cache.json (local do jogo)']);
});
test('nothing to remove is still a success, and says so', () => {
  const r = handlers.deleteGameCache({ gameKey: 'Game' });
  assert.strictEqual(r.ok, true);
  assert.deepStrictEqual(r.removidos, []);
  assert.ok(fs.existsSync(shared));
});
test('unknown game is refused without touching anything', () => {
  const r = handlers.deleteGameCache({ gameKey: 'Other' });
  assert.strictEqual(r.ok, false);
  assert.ok(fs.existsSync(shared));
});

console.log(`pass=${pass} fail=${fail}`);
process.exit(fail ? 1 : 0);
