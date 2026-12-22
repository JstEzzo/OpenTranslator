'use strict';
// Audit 2026-12-13: a title command written in a plugin's code
// (`var LABEL = '<Japanese>'`) stayed in Japanese after translation: only the
// database and declared plugin parameters were read. Visible strings in the
// code of active plugins are now offered as text; comparisons, keys, file
// names, regular expressions and lookup arguments are left alone. The
// replacement of replace(pattern, replacement) is shown text (2026-12-13).
// Synthetic plugin and game only.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'opent-plugin-script-'));
if (!global.DATA_DIR) { global.DATA_DIR = path.join(temp, 'state'); fs.mkdirSync(global.DATA_DIR); }
global.ROOT = global.ROOT || path.resolve(__dirname, '../../..');
global.log = global.log || (() => {});

const Script = require('../../../src/engines/rpgmaker/pluginScriptText');
let passes = 0, failures = 0;
async function check(name, fn) {
  try { await fn(); passes++; console.log('  ok   ' + name); }
  catch (error) { failures++; console.log('  FAIL ' + name + '\n       ' + (error.stack || error.message)); }
}

const PLUGIN = [
  '/*:',
  ' * @plugindesc 説明文はコメントなので対象外',
  ' * @param Label @default ラベル',
  ' */',
  '(function() {',
  "  var TITLE_LABEL = 'ギャラリー', TITLE_SYMBOL = 'gallery';",
  "  var MSG = \"\\\\C[2]報酬\\\\C[0]を受け取った\\n次へ\";",
  "  if (mode === '比較用') { return; }",
  "  var table = { 'キー': '表示する値', other: `テンプレート` };",
  "  var re = /'正規表現'/g, half = total / 2 + '割り算の後';",
  "  ImageManager.loadPicture('画像名です'); text.replace('置換前', '置換後');",
  "  var kana = ['あ', 'い'];",
  "  var withSub = `前の文${name}後の文`;",
  "  this.addCommand(TITLE_LABEL, TITLE_SYMBOL);",
  "  this.drawText('所持金', 0, 0);",
  '})();',
  ''
].join('\n');

function game(name, www) {
  const dir = path.join(temp, name), base = www ? path.join(dir, 'www') : dir;
  fs.mkdirSync(path.join(base, 'js', 'plugins'), { recursive: true });
  fs.mkdirSync(path.join(base, 'data'), { recursive: true });
  fs.writeFileSync(path.join(base, 'data', 'System.json'), JSON.stringify({ gameTitle: 'Title' }));
  fs.writeFileSync(path.join(base, 'js', 'plugins.js'), 'var $plugins =\n[\n{"name":"MyMenu","status":true,"description":"","parameters":{}},\n' +
    '{"name":"Disabled","status":false,"description":"","parameters":{}}\n];\n');
  fs.writeFileSync(path.join(base, 'js', 'plugins', 'MyMenu.js'), PLUGIN);
  fs.writeFileSync(path.join(base, 'js', 'plugins', 'Disabled.js'), "var X = '無効なプラグイン';");
  return { dir, base, plugin: path.join(base, 'js', 'plugins', 'MyMenu.js') };
}

(async () => {
  await check('visible strings are offered; comments, keys, comparisons, files, regex and lookups are not', () => {
    const g = game('extract', false);
    const values = Script.extract(g.dir).map(row => row.original);
    assert.deepEqual(values, ['ギャラリー', '\\C[2]報酬\\C[0]を受け取った\n次へ', '表示する値', 'テンプレート', '割り算の後', '置換後', '所持金']);
  });

  await check('aliases next to code words, keyword lists and developer messages are left alone', () => {
    const dir = path.join(temp, 'aliases');
    fs.mkdirSync(path.join(dir, 'js', 'plugins'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'js', 'plugins.js'), 'var $plugins =\n[\n{"name":"Alias","status":true,"description":"","parameters":{}}\n];\n');
    fs.writeFileSync(path.join(dir, 'js', 'plugins', 'Alias.js'), [
      "var key = getParamString(['FileName', 'ファイル名']);",
      "var ops = ['set', '代入', '='], speed = ['x2 faster', '5', '二倍速'];",
      "var light = this.findCommentCommand('CharLight', 'ライト');",
      "throw new Error('設定が見つかりません');",
      "console.warn(`警告です`);",
      "this.drawText('所持金', x, y);",
      "var pair = ['表示A', '表示B'];",
      "var mt = new MultiLanguageText('Change button notation', 'ボタン表記変更');"
    ].join('\n'));
    const values = Script.extract(dir).map(row => row.original);
    assert.deepEqual(values, ['所持金', '表示A', '表示B', 'ボタン表記変更']);
  });

  // Audit 2026-12-14: an MV game's settings, tags and shop commands broke when
  // these names were translated (PictureVariableSetting lost '初期値').
  await check('setting and tag helpers and command tables keep their names', () => {
    const dir = path.join(temp, 'helpers');
    fs.mkdirSync(path.join(dir, 'js', 'plugins'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'js', 'plugins.js'), 'var $plugins =\n[\n{"name":"Helpers","status":true,"description":"","parameters":{}}\n];\n');
    fs.writeFileSync(path.join(dir, 'js', 'plugins', 'Helpers.js'), [
      "var a = getParamBoolean('初期値'), n = getParamNumber('最大表示数', 0);",
      "var b = getParamString(['FontUrl' + id, 'フォントURL' + id]);",
      "var c = readObjectMeta(this.enemy(), ['STS GET SP', 'スキル習得']);",
      "var t = [['ショップ拡張設定', '売却のみ', function(args) { shop = '店です'; }]];",
      "var shown = '本当に終了しますか？';"
    ].join('\n'));
    const values = Script.extract(dir).map(row => row.original);
    assert.deepEqual(values, ['店です', '本当に終了しますか？']);
  });

  await check('a string the game uses as a key is left alone', () => {
    const g = game('keys', false);
    const values = Script.extract(g.dir, { gameKeys: new Set(['所持金']) }).map(row => row.original);
    assert.ok(!values.includes('所持金'));
  });

  for (const www of [false, true]) {
    await check((www ? 'MV (www)' : 'MZ') + ': translate writes the plugin, the re-read finds it, rollback restores the bytes', async () => {
      const Rpg = require('../../../src/engines/rpgmaker/rpgMakerAdapter');
      const g = game('apply-' + (www ? 'mv' : 'mz'), www);
      const before = fs.readFileSync(g.plugin);
      const adapter = new Rpg();
      const texts = (await adapter.extract(g.dir)).texts.filter(t => t.nativeKind === 'pluginScript');
      assert.equal(texts.length, 7);
      const tr = new Map([[texts[0].id, 'Galeria'], [texts[1].id, "\\C[2]Recompensa\\C[0] recebida 'agora'\nPróximo"], [texts[6].id, 'Dinheiro']]);
      const applied = await adapter.apply(g.dir, texts, tr, { sessionId: 'job_1_plugscr0', cheats: false });
      assert.equal(applied.success, true, applied.error);
      const after = fs.readFileSync(g.plugin, 'utf8');
      assert.ok(after.includes("var TITLE_LABEL = 'Galeria', TITLE_SYMBOL = 'gallery';"));
      assert.ok(after.includes("\"\\\\C[2]Recompensa\\\\C[0] recebida 'agora'\\nPróximo\""), after);
      assert.ok(after.includes("this.drawText('Dinheiro', 0, 0);"));
      assert.ok(after.includes("mode === '比較用'") && after.includes('@plugindesc 説明文はコメントなので対象外'));
      new Function(after); // still valid JavaScript
      const reread = new Map((await adapter.extract(g.dir, { verifyTargetLocale: true })).texts.map(t => [t.id, t.original]));
      assert.equal(reread.get(texts[0].id), 'Galeria');
      assert.equal(reread.get(texts[1].id), "\\C[2]Recompensa\\C[0] recebida 'agora'\nPróximo");
      const restored = await adapter.rollback(g.dir, { sessionId: 'job_1_plugscr0' });
      assert.equal(restored.success, true, restored.error);
      assert.deepEqual(fs.readFileSync(g.plugin), before);
    });
  }

  await check('a plugin changed after extraction is refused and left untouched', async () => {
    const Rpg = require('../../../src/engines/rpgmaker/rpgMakerAdapter');
    const g = game('stale', false);
    const adapter = new Rpg();
    const texts = (await adapter.extract(g.dir)).texts.filter(t => t.nativeKind === 'pluginScript');
    const changed = PLUGIN.replace('ギャラリー', '別のラベル');
    fs.writeFileSync(g.plugin, changed);
    await assert.rejects(adapter.apply(g.dir, texts, new Map([[texts[0].id, 'Galeria']]), { sessionId: 'job_2_plugscr0', cheats: false }), /changed since extraction/);
    assert.equal(fs.readFileSync(g.plugin, 'utf8'), changed);
  });

  await check('encode/decode keep quotes, backslashes and line breaks', () => {
    for (const q of ["'", '"', '`']) {
      const value = "a'b\"c`d\\e\nf${g}";
      const lit = Script.scan('x = ' + q + Script.encode(value, q) + q + ';')[0];
      assert.equal(lit.value, value);
    }
  });

  try { fs.rmSync(temp, { recursive: true, force: true }); } catch { /* the state database may still be open */ }
  console.log(`pass=${passes} fail=${failures}`);
  process.exitCode = failures ? 1 : 0;
})();
