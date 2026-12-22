'use strict';
// Audit 2026-12-13: Godot 4 games with an encrypted resource pack could not be
// translated. The runtime layer never reads the pack: it records the text the
// running game shows and serves our translations through override.cfg.
// Synthetic pack header and synthetic texts only.
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const GodotAdapter = require('../../../src/engines/godot/godotAdapter');
const Runtime = require('../../../src/engines/godot/godotRuntimeLayer');

let pass = 0, fail = 0;
async function check(name, fn) {
  try { await fn(); pass++; console.log('  ok  ', name); } catch (error) { fail++; console.error('FAIL', name, error); }
}

// A version 2 PCK header with the "encrypted directory" flag set.
function encryptedPack() {
  const head = Buffer.alloc(4 + 4 * 5 + 8 + 64 + 4);
  head.write('GDPC', 0, 'ascii');
  [2, 4, 2, 0, 1].forEach((value, i) => head.writeUInt32LE(value, 4 + i * 4));
  return head;
}

function game() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ot-godot-runtime-'));
  fs.writeFileSync(path.join(dir, 'game.pck'), encryptedPack());
  fs.writeFileSync(path.join(dir, 'override.cfg'), '[display]\nwindow/size/mode=3\n');
  return dir;
}

(async () => {
  await check('an encrypted pack without capture asks for the runtime capture and changes nothing', async () => {
    const dir = game();
    try {
      const result = await new GodotAdapter().extract(dir, {});
      assert.strictEqual(result.success, false);
      assert.strictEqual(result.status, 'RUNTIME_CAPTURE_REQUIRED', JSON.stringify(result));
      assert.ok(!fs.existsSync(path.join(dir, Runtime.FOLDER)));
      assert.strictEqual(fs.readFileSync(path.join(dir, 'override.cfg'), 'utf8'), '[display]\nwindow/size/mode=3\n');
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  });

  await check('captured text is translated into the layer and the game override is kept', async () => {
    const dir = game();
    try {
      Runtime.install(dir);
      const cfg = fs.readFileSync(path.join(dir, 'override.cfg'), 'utf8');
      assert.ok(cfg.includes('window/size/mode=3'), cfg);
      assert.ok(cfg.includes('[autoload]\n' + Runtime.AUTOLOAD + '="*'), cfg);
      fs.writeFileSync(path.join(dir, Runtime.FOLDER, 'captured.json'), JSON.stringify(['Start game', 'Quit [b]now[/b]']));

      const adapter = new GodotAdapter();
      const extracted = await adapter.extract(dir, {});
      assert.strictEqual(extracted.success, true, JSON.stringify(extracted));
      assert.deepStrictEqual(extracted.texts.map(t => t.original).sort(), ['Quit [b]now[/b]', 'Start game']);
      assert.ok(extracted.texts.every(t => t.format === 'godot_runtime'));

      const translations = new Map(extracted.texts.map(t => [t.id,
        t.original === 'Start game' ? 'Iniciar jogo' : t.protectedText.replace('Quit', 'Sair').replace('now', 'agora')]));
      const applied = await adapter.apply(dir, extracted.texts, translations, {});
      assert.strictEqual(applied.success, true, JSON.stringify(applied));
      assert.strictEqual(applied.count, 2);
      const table = JSON.parse(fs.readFileSync(path.join(dir, Runtime.FOLDER, 'translations.json'), 'utf8'));
      assert.strictEqual(table['Start game'], 'Iniciar jogo');
      assert.strictEqual(table['Quit [b]now[/b]'], 'Sair [b]agora[/b]');

      // The post-apply check reads what the game now shows.
      const reread = await adapter.extract(dir, { verifyTargetLocale: true });
      assert.deepStrictEqual(reread.texts.map(t => t.original).sort(), ['Iniciar jogo', 'Sair [b]agora[/b]']);
      assert.ok(fs.readFileSync(path.join(dir, 'game.pck')).equals(encryptedPack()), 'the pack is never touched');
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  });

  await check('removing the layer restores the game override.cfg exactly', async () => {
    const dir = game();
    try {
      Runtime.install(dir);
      Runtime.install(dir);
      const cfg = fs.readFileSync(path.join(dir, 'override.cfg'), 'utf8');
      assert.strictEqual(cfg.split(Runtime.AUTOLOAD + '=').length, 2, 'installed once: ' + cfg);
      Runtime.uninstall(dir);
      assert.strictEqual(fs.readFileSync(path.join(dir, 'override.cfg'), 'utf8'), '[display]\nwindow/size/mode=3\n');
      assert.ok(!fs.existsSync(path.join(dir, Runtime.FOLDER)));
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  });

  await check('a game without override.cfg gets none back after removal', async () => {
    const dir = game();
    try {
      fs.rmSync(path.join(dir, 'override.cfg'));
      Runtime.install(dir);
      assert.ok(Runtime.status(dir).installed);
      Runtime.uninstall(dir);
      assert.ok(!fs.existsSync(path.join(dir, 'override.cfg')));
      assert.strictEqual(Runtime.status(dir).installed, false);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  });

  await check('our autoload joins an existing [autoload] section', () => {
    const out = Runtime.withAutoload('[autoload]\nOther="*res://other.gd"\n', 'X="*a.gd"');
    assert.strictEqual(out, '[autoload]\nX="*a.gd"\nOther="*res://other.gd"\n');
  });

  await check('the translation installs the cheat panel and its rollback takes it away; cheats:false installs none', async () => {
    const Cheats = require('../../../src/engines/godot/installCheats');
    const run = async options => {
      const dir = game();
      Runtime.install(dir);
      fs.writeFileSync(path.join(dir, Runtime.FOLDER, 'captured.json'), JSON.stringify(['Start game']));
      const adapter = new GodotAdapter();
      const extracted = await adapter.extract(dir, {});
      const applied = await adapter.apply(dir, extracted.texts, new Map([[extracted.texts[0].id, 'Iniciar jogo']]), options);
      assert.strictEqual(applied.success, true, JSON.stringify(applied));
      return { dir, adapter, applied, Cheats };
    };
    const on = await run({ sessionId: 'job_godot_cheats_on' });
    try {
      assert.strictEqual(on.Cheats.status(on.dir).installed, true, 'the translation left no cheat panel');
      const cfg = fs.readFileSync(path.join(on.dir, 'override.cfg'), 'utf8');
      assert.ok(cfg.includes('window/size/mode=3') && cfg.includes(Runtime.AUTOLOAD), cfg);
      const back = await on.adapter.rollback(on.dir, { sessionId: on.applied.sessionId });
      assert.notStrictEqual(back.success, false, JSON.stringify(back));
      assert.strictEqual(on.Cheats.status(on.dir).installed, false, 'the rollback kept the panel');
      assert.ok(!fs.existsSync(path.join(on.dir, on.Cheats.FOLDER)));
    } finally { fs.rmSync(on.dir, { recursive: true, force: true }); }
    const off = await run({ sessionId: 'job_godot_cheats_off', cheats: false });
    try { assert.strictEqual(off.Cheats.status(off.dir).installed, false); }
    finally { fs.rmSync(off.dir, { recursive: true, force: true }); }
  });

  await check('a panel installed by hand survives the restore of a translation', async () => {
    const Cheats = require('../../../src/engines/godot/installCheats');
    const dir = game();
    try {
      Cheats.install(dir);
      const adapter = new GodotAdapter();
      adapter.installCheats(dir);
      adapter.afterRestore(dir);
      assert.strictEqual(Cheats.status(dir).installed, true);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  });

  console.log(`pass=${pass} fail=${fail}`);
  if (fail) process.exitCode = 1;
})();
