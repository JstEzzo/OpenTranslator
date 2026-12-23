'use strict';
// Folders that hold no readable game text must not look like a successful
// extraction: protected Bakin packages, empty folders, and logs or readmes
// shipped next to the game.
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'opent-nongame-'));
global.ROOT = path.resolve(__dirname, '../../..');
global.DATA_DIR = path.join(root, 'state');
global.log = () => {};
fs.mkdirSync(global.DATA_DIR, { recursive: true });
const detector = require('../../../src/core/detection/engineDetector');
const Pipeline = require('../../../src/core/translationPipeline');
const GenericAdapter = require('../../../src/engines/generic/genericAdapter');
const { isNonGameDocument } = require('../../../src/core/quality/nonGameDocuments');
let pass = 0;
const write = (file, content) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, content); };

(async () => {
  try {
    const pipeline = new Pipeline();

    // Bakin: data/data.rbpack with the BKNPAK signature is a protected package.
    const bakin = path.join(root, 'bakin');
    write(path.join(bakin, 'Game.exe'), 'MZ');
    write(path.join(bakin, 'data', 'data.rbpack'), Buffer.concat([Buffer.from('BKNPAK\0'), Buffer.alloc(32)]));
    write(path.join(bakin, 'data', 'bakinengine.dll'), 'MZ');
    write(path.join(bakin, 'data', 'bakinplayer_log.txt'), 'Loading scene "Title" finished without errors\n');
    const bakinDetection = await detector.detect(bakin);
    assert.strictEqual(bakinDetection.engine, 'bakin');
    assert.strictEqual(bakinDetection.protectedArchive, 'data.rbpack');
    pass++;
    const bakinDry = await pipeline.dryRun(bakin);
    assert.strictEqual(bakinDry.success, false);
    assert.strictEqual(bakinDry.status, 'BLOCKED_PROTECTED_ARCHIVE');
    pass++;
    const bakinRun = await pipeline.run(bakin, { sl: 'ja', tl: 'pt-BR', provider: 'google', allowProviderFallback: false, allowPartial: true });
    assert.strictEqual(bakinRun.status, 'BLOCKED_PROTECTED_ARCHIVE');
    pass++;

    // An empty folder is not a game.
    const empty = path.join(root, 'empty');
    fs.mkdirSync(empty);
    const emptyDetection = await detector.detect(empty);
    assert.strictEqual(emptyDetection.noGame, true);
    const emptyDry = await pipeline.dryRun(empty);
    assert.strictEqual(emptyDry.success, false);
    assert.strictEqual(emptyDry.status, 'NO_GAME_FOUND');
    pass++;
    const emptyRun = await pipeline.run(empty, { sl: 'ja', tl: 'pt-BR', provider: 'google', allowProviderFallback: false, allowPartial: true });
    assert.strictEqual(emptyRun.success, false);
    assert.strictEqual(emptyRun.status, 'NO_GAME_FOUND');
    pass++;

    // Logs and readmes are not game text; a localization table is.
    for (const name of ['bakinplayer_log.txt', 'output_log.txt', 'debug.log.txt', 'QA_EN.txt', 'ReadMe.txt',
      'readme_jp.txt', 'Read Me DLC  EN.txt', '◆ 操作方法 ◆.txt', '(免责声明) .txt', '説明書.txt', 'お読みください.txt', 'ErrorLog.txt',
      'Léame_Español.txt', '说明文件_简体中文.txt', '說明文件_繁體中文.txt', '읽어주세요_한국어.txt', 'LEIA-ME.txt', 'OFL-NotoSans.txt', 'MIT-three.js.txt']) {
      assert.strictEqual(isNonGameDocument(name), true, name);
      pass++;
    }
    for (const name of ['dialogue.json', 'Strings_EN.txt', 'catalog.txt', 'blog.json', 'dialog.txt', 'mitra.json', 'oflaherty.txt', 'mitsuki_lines.txt']) {
      assert.strictEqual(isNonGameDocument(name), false, name);
      pass++;
    }
    const generic = path.join(root, 'generic');
    write(path.join(generic, 'Game.exe'), 'MZ');
    write(path.join(generic, 'QA_EN.txt'), 'Q. How do I save the game?\nA. Open the menu and choose save.\n');
    write(path.join(generic, 'player_log.txt'), 'Initialize engine version: 1.0 finished loading\n');
    write(path.join(generic, 'lang', 'dialogue.json'), JSON.stringify({ greeting: 'Welcome to the village, traveler!' }));
    const extracted = await new GenericAdapter().extract(generic, {});
    const files = new Set((extracted.texts || []).map(text => String(text.file).split(path.sep).join('/')));
    assert.deepStrictEqual([...files], ['lang/dialogue.json']);
    pass++;

    // A generic folder with only documents has nothing to translate.
    const docsOnly = path.join(root, 'docs-only');
    write(path.join(docsOnly, 'Game.exe'), 'MZ');
    write(path.join(docsOnly, 'readme_jp.txt'), 'This is a readme with installation notes for players.\n');
    write(path.join(docsOnly, 'licenses', 'WARNING.txt'), 'Do not remove this folder from the package.\n');
    const docsDry = await pipeline.dryRun(docsOnly);
    assert.strictEqual(docsDry.success, false);
    assert.strictEqual(docsDry.status, 'NO_DISPLAY_TEXT_FOUND');
    pass++;

    // The app applies validated texts by default; the owner can still opt out.
    const ui = require('../../screenSource').screenSource();
    assert.match(ui, /<input id="mAllowPartial" type="checkbox" checked>/);
    pass++;

    // The Unity bridge applies the same document rule to loose files.
    const python = require('../../../src/utils/pythonResolver').resolvePythonBinary();
    const script = 'import runpy,sys;b=runpy.run_path(sys.argv[1]);f=b["is_non_game_document"];' +
      'assert f("QA_EN.txt") and f("output_log.txt") and f("説明書.txt");' +
      'assert not f("Strings_EN.txt") and not f("dialogue.json");print("ok")';
    const result = spawnSync(python, ['-B', '-c', script, path.join(global.ROOT, 'src/engines/unity/unity_asset_bridge.py')],
      { encoding: 'utf8', windowsHide: true, timeout: 60000 });
    assert.strictEqual(result.status, 0, result.stderr);
    pass++;
    console.log('pass=' + pass + ' fail=0');
  } catch (error) {
    console.error(error);
    console.log('pass=' + pass + ' fail=1');
    process.exitCode = 1;
  } finally {
    // The pipeline keeps its SQLite state open until the process exits.
    try { fs.rmSync(root, { recursive: true, force: true }); } catch (_) {}
  }
})();
