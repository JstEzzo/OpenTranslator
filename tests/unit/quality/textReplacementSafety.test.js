'use strict';
// Audit 2026-12-05 (A-07/A-08): a translation is data, not a replacement
// pattern. "$&", "$$" or "$1" in a translated line must be written literally,
// and Cocos .plist/.strings values must stay valid after the write.
// Synthetic folders only.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'opent-replace-'));
let failures = 0;
let passes = 0;
async function check(name, fn) {
  try { await fn(); passes++; console.log('  ok   ' + name); }
  catch (error) { failures++; console.log('  FAIL ' + name + '\n       ' + error.message); }
}
function folder(name, files) {
  const dir = path.join(root, name);
  for (const [relative, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, relative)), { recursive: true });
    fs.writeFileSync(path.join(dir, relative), content);
  }
  return dir;
}

(async () => {
  const GenericAdapter = require('../../../src/engines/generic/genericAdapter');
  const Cocos2dxAdapter = require('../../../src/engines/cocos/cocos2dxAdapter');

  await check('generic .txt: "$&" and "$$" in a translation are written literally', async () => {
    const dir = folder('generic', { 'lines.txt': 'The merchant sells potions here\nAnother line for the village\n' });
    const adapter = new GenericAdapter();
    const text = { id: 'g1', file: 'lines.txt', line: 1, original: 'The merchant sells potions here', clean: 'The merchant sells potions here', tokens: [] };
    const translation = 'O mercador vende poções por $$5 ($& incluído)';
    const result = await adapter.apply(dir, [text], new Map([['g1', translation]]), { sessionId: 'job_1_aaaaaaaa' });
    assert.equal(result.success, true, result.error);
    const firstLine = fs.readFileSync(path.join(dir, 'lines.txt'), 'utf8').split('\n')[0];
    assert.equal(firstLine, translation);
  });

  await check('cocos .plist: "&" and "<" in a translation keep the XML valid and re-extract', async () => {
    const plist = '<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0"><dict>\n<key>title</key>\n<string>Start game</string>\n</dict></plist>\n';
    const dir = folder('cocos-plist', { 'Resources/lang/text.plist': plist });
    const adapter = new Cocos2dxAdapter();
    const extracted = await adapter.extract(dir);
    const text = extracted.texts.find(t => t.key === 'title');
    const translation = 'Iniciar & continuar <agora> por $1';
    const result = await adapter.apply(dir, [text], new Map([[text.id, translation]]), { sessionId: 'job_2_aaaaaaaa' });
    assert.equal(result.success, true, result.error);
    const written = fs.readFileSync(path.join(dir, 'Resources/lang/text.plist'), 'utf8');
    assert.match(written, /<string>Iniciar &amp; continuar &lt;agora&gt; por \$1<\/string>/);
    const again = await adapter.extract(dir);
    assert.equal(again.texts.find(t => t.key === 'title')?.original, translation, 'the decoded value read back must equal the translation');
  });

  await check('cocos .plist: entities in the file are decoded for translation and written back encoded', async () => {
    const plist = '<plist><dict><key>name</key><string>Tom &amp; Jerry</string></dict></plist>';
    const dir = folder('cocos-entity', { 'Resources/lang/names.plist': plist });
    const adapter = new Cocos2dxAdapter();
    const text = (await adapter.extract(dir)).texts[0];
    assert.equal(text.original, 'Tom & Jerry');
    const result = await adapter.apply(dir, [text], new Map([[text.id, 'Tom & Jerry (PT)']]), { sessionId: 'job_3_aaaaaaaa' });
    assert.equal(result.success, true, result.error);
    assert.match(fs.readFileSync(path.join(dir, 'Resources/lang/names.plist'), 'utf8'), /<string>Tom &amp; Jerry \(PT\)<\/string>/);
  });

  await check('cocos .strings: quotes in a translation are escaped and the entry re-extracts', async () => {
    const dir = folder('cocos-strings', { 'Resources/lang/en.strings': '"greeting" = "Say hello";\n"bye" = "Goodbye";\n' });
    const adapter = new Cocos2dxAdapter();
    const extracted = await adapter.extract(dir);
    const text = extracted.texts.find(t => t.key === 'greeting');
    const result = await adapter.apply(dir, [text], new Map([[text.id, 'Diga "olá" por $&']]), { sessionId: 'job_4_aaaaaaaa' });
    assert.equal(result.success, true, result.error);
    const again = await adapter.extract(dir);
    assert.equal(again.texts.length, 2, 'the file no longer parses as two entries');
    assert.equal(again.texts.find(t => t.key === 'greeting')?.original, 'Diga "olá" por $&');
    assert.match(fs.readFileSync(path.join(dir, 'Resources/lang/en.strings'), 'utf8'), /"greeting" = "Diga \\"olá\\" por \$&";/);
    assert.equal(again.texts.find(t => t.key === 'bye')?.original, 'Goodbye');
  });

  await check('cocos .strings: a source value with escaped quotes is replaced, not skipped', async () => {
    const dir = folder('cocos-strings-quoted', { 'Resources/lang/en.strings': '"intro" = "He said \\"hi\\" twice";\n' });
    const adapter = new Cocos2dxAdapter();
    const text = (await adapter.extract(dir)).texts[0];
    assert.equal(text.original, 'He said "hi" twice');
    const result = await adapter.apply(dir, [text], new Map([[text.id, 'Ele disse "oi" duas vezes']]), { sessionId: 'job_5_aaaaaaaa' });
    assert.equal(result.success, true, result.error);
    assert.equal(result.count, 1, 'the entry was not written');
    assert.equal((await adapter.extract(dir)).texts[0].original, 'Ele disse "oi" duas vezes');
  });

  fs.rmSync(root, { recursive: true, force: true });
  console.log(`pass=${passes} fail=${failures}`);
  process.exitCode = failures ? 1 : 0;
})();
