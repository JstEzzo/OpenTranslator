'use strict';
// Audit 2026-12-14: with source "auto" Bing took Japanese lines for Sanskrit,
// Arabic or Catalan. The game's language is decided once and each line goes
// with its language; a mostly-kana line in a Chinese game goes as Japanese.
// A fake Bing answers at the https level; no real provider is contacted.
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const { EventEmitter } = require('events');
const https = require('https');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ot-source-lang-'));
global.ROOT = path.resolve(__dirname, '../../..');
global.DATA_DIR = path.join(temp, 'state'); fs.mkdirSync(global.DATA_DIR, { recursive: true });
global.log = () => {};

let pass = 0, fail = 0;
async function check(name, fn) { try { await fn(); pass++; console.log('  ok   ' + name); } catch (e) { fail++; console.log('  FAIL ' + name + '\n       ' + e.message); } }

const urls = [];
const originalRequest = https.request;
https.request = (url, options, callback) => {
  const req = new EventEmitter();
  let body = '';
  req.write = chunk => { body += chunk; };
  req.setTimeout = () => {}; req.destroy = () => {};
  req.end = chunk => {
    if (chunk) body += chunk;
    urls.push(String(url));
    const answer = JSON.parse(body).map(t => ({ translations: [{ text: 'pt ' + t.length }] }));
    const res = new EventEmitter();
    res.statusCode = 200; res.headers = {}; res.setEncoding = () => {};
    callback(res);
    setImmediate(() => { res.emit('data', JSON.stringify(answer)); res.emit('end'); });
  };
  return req;
};

const SD = require('../../../src/core/quality/scriptDetector');
const T = require('../../../src/translation/translator');

(async () => {
  await check('a Japanese game: a line of kanji only is Japanese', () => {
    const texts = [{ clean: '\u4eca\u65e5\u306f\u6674\u308c' }, { clean: '\u3053\u3093\u306b\u3061\u306f\u4e16\u754c' }, { clean: '\u6226\u95d8' }, { clean: 'Start' }];
    const result = SD.assignSourceLanguages(texts);
    assert.strictEqual(result.game, 'ja');
    assert.deepStrictEqual(texts.map(t => t.sl), ['ja', 'ja', 'ja', undefined]);
  });

  await check('a Chinese game: Han lines are Chinese, a mostly-kana moan is Japanese', () => {
    const texts = [{ clean: '\u6211\u4eec\u8d70\u5427' }, { clean: '\u4f60\u597d\u4e16\u754c' }, { clean: '\u8fd9\u662f\u4ec0\u4e48' },
      { clean: '\u3042\u3041\u3093\u2665' }, { clean: '\\c[27]\u4f60\u597d\\c[0]' }];
    const result = SD.assignSourceLanguages(texts);
    assert.strictEqual(result.game, 'zh-CN');
    assert.deepStrictEqual(texts.map(t => t.sl), ['zh-CN', 'zh-CN', 'zh-CN', 'ja', 'zh-CN']);
  });

  await check('Microsoft gets Chinese by script', () => {
    assert.strictEqual(T.microsoftLang('zh-CN'), 'zh-Hans');
    assert.strictEqual(T.microsoftLang('zh-TW'), 'zh-Hant');
    assert.strictEqual(T.microsoftLang('ja'), 'ja');
  });

  await check('with "auto", each language goes in its own request with that language', async () => {
    const rows = [{ id: 'a', original: 'X', clean: 'X', sl: 'zh-CN' }, { id: 'b', original: 'YY', clean: 'YY', sl: 'ja' },
      { id: 'c', original: 'ZZZ', clean: 'ZZZ', sl: 'zh-CN' }];
    const result = await T.translateBatch(rows, 'auto', 'pt', 'bing', [], null, { allowProviderFallback: false });
    const froms = urls.map(url => new URL(url).searchParams.get('from')).sort();
    assert.deepStrictEqual(froms, ['ja', 'zh-Hans']);
    assert.deepStrictEqual([...result.keys()].sort(), ['a', 'b', 'c']);
  });

  https.request = originalRequest;
  try { fs.rmSync(temp, { recursive: true, force: true }); } catch { /* ignore */ }
  console.log(`pass=${pass} fail=${fail}`);
  process.exitCode = fail ? 1 : 0;
})();
