'use strict';
// Runs inside a clean Windows with the packaged Node: a synthetic RPG Maker
// game is translated with the mock provider (no network), checked and undone.
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const app = path.resolve(process.argv[2]), out = path.resolve(process.argv[3]);
const results = [];
const step = (name, fn) => {
  try { results.push({ name, ok: true, detail: String(fn() ?? '') }); }
  catch (error) { results.push({ name, ok: false, detail: String(error.message).slice(0, 1500) }); }
  fs.writeFileSync(out, JSON.stringify(results, null, 1));
};
const cli = (...args) => {
  const run = spawnSync(path.join(app, 'bin', 'node.exe'), [path.join(app, 'src', 'cli', 'main.js'), ...args, '--json'], { cwd: app, encoding: 'utf8', timeout: 180000 });
  let data = null;
  try { data = JSON.parse(run.stdout); } catch (_) { /* reported below */ }
  return { code: run.status, data, text: (run.stdout + run.stderr).slice(-1200) };
};
const game = path.join(path.dirname(app), 'SyntheticGame'), items = path.join(game, 'data', 'Items.json');
for (const dir of ['data', 'js/plugins']) fs.mkdirSync(path.join(game, dir), { recursive: true });
fs.writeFileSync(path.join(game, 'data', 'System.json'), JSON.stringify({ gameTitle: 'A traveler arrives at the village.' }));
fs.writeFileSync(items, JSON.stringify([null, { id: 1, name: 'Silver lantern of the old mill', description: '' }]));
fs.writeFileSync(path.join(game, 'js', 'plugins.js'), 'var $plugins =\n[]\n;\n');
fs.writeFileSync(path.join(game, 'js', 'rmmz_core.js'), '// synthetic');
fs.writeFileSync(path.join(game, 'index.html'), '<html><head><title>x</title></head></html>');
fs.writeFileSync(path.join(game, 'package.json'), '{"main":"index.html"}');
const original = fs.readFileSync(items, 'utf8');
const name = () => JSON.parse(fs.readFileSync(items, 'utf8'))[1].name;

step('native module (SQLite) loads', () => { const D = require(path.join(app, 'node_modules', 'better-sqlite3')); const db = new D(':memory:'); return 'SQLite ' + db.prepare('select sqlite_version() v').get().v; });
step('the game is detected', () => { const r = cli('detect', '--game', game); if (r.code !== 0) throw new Error(r.text); return 'exit 0'; });
step('a translation is written', () => {
  // The CLI has no mock provider, so the same service is called directly.
  const code = `global.ROOT=process.argv[1];global.DATA_DIR=require('path').join(global.ROOT,'data');global.log=(l,m)=>console.error(l,m);
    require(global.ROOT+'/src/core/gameService').applyTranslation(process.argv[2],{sl:'en',tl:'pt-BR',provider:'mock',mockTranslations:true,allowPartial:true})
      .then(r=>console.log(JSON.stringify({status:r.status,applied:r.appliedCount,transaction:r.transactionInfo,error:r.error})))`;
  const run = spawnSync(path.join(app, 'bin', 'node.exe'), ['-e', code, app, game], { cwd: app, encoding: 'utf8', timeout: 180000 });
  if (name() === JSON.parse(original)[1].name) throw new Error('exit ' + run.status + ': ' + (run.stdout + run.stderr).slice(-1200));
  return run.stdout.trim();
});
step('the rollback restores the original bytes', () => {
  const r = cli('rollback', '--game', game);
  if (fs.readFileSync(items, 'utf8') !== original) throw new Error('exit ' + r.code + ': ' + r.text);
  return 'exit ' + r.code;
});
process.on('exit', () => { process.exitCode = results.every(result => result.ok) ? 0 : 1; });
step('doctor answers', () => { const r = cli('doctor', '--game', game); if (!r.data) throw new Error(r.text); return JSON.stringify(r.data).slice(0, 3000); });
