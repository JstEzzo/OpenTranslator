'use strict';
// Lone option words ("普通", "高", "はい") come from a built-in table instead of
// the online translator, which got them wrong without context. Only whole texts
// match; the game's glossary still wins.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const temporary = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'opent-ui-terms-'));
global.DATA_DIR = path.join(temporary, 'state');
const Pipeline = require('../../../src/core/translationPipeline');
const Construct = require('../../../src/engines/construct/constructAdapter');
const UiTerms = require('../../../src/translation/uiTerms');

let pass = 0, fail = 0;
async function check(name, fn) {
  try { await fn(); pass++; console.log('  ok   ' + name); } catch (e) { fail++; console.log('  FAIL ' + name + '\n       ' + e.message); }
}

(async () => {
  await check('only a whole word matches, and only for Portuguese', () => {
    assert.equal(UiTerms.lookup(' 普通 ', 'pt-BR'), 'Normal');
    assert.equal(UiTerms.lookup('高', 'pt'), 'Alto');
    assert.equal(UiTerms.lookup('普通の人', 'pt-BR'), null);
    assert.equal(UiTerms.lookup('普通', 'en'), null);
  });

  await check('"Left" beside a count means what remains; beside "Right" it stays a side', () => {
    const rows = (...words) => words.map(clean => ({ file: 'a.ks', clean }));
    assert.equal(UiTerms.remaining(rows('Left')[0], rows('Left', 'Week', 'Day'), 'pt-BR'), 'Faltam');
    assert.equal(UiTerms.remaining(rows('Left')[0], rows('Left', 'Right', 'Day'), 'pt-BR'), null);
    assert.equal(UiTerms.remaining(rows('Left')[0], rows('Left', 'Up'), 'pt-BR'), null);
    assert.equal(UiTerms.remaining(rows('Left')[0], rows('Left', 'Week'), 'es'), null);
  });

  await check('a game with option words is translated without any provider request', async () => {
    const game = path.join(temporary, 'game');
    fs.mkdirSync(game);
    fs.writeFileSync(path.join(game, 'c3runtime.js'), '// Construct fixture marker');
    const file = path.join(game, 'lang.json');
    fs.writeFileSync(file, JSON.stringify({ speed: '普通', quality: '高', confirm: 'はい', title: 'ゲーム' }));
    const glossaryPath = path.join(temporary, 'glossary.json');
    // The game's glossary covers the one real word and overrides a built-in one.
    fs.writeFileSync(glossaryPath, JSON.stringify([{ term: 'ゲーム', translation: 'Jogo' }, { term: 'はい', translation: 'Certo' }]));
    const result = await new Pipeline().run(game, { sl: 'ja', tl: 'pt-BR', provider: 'google',
      allowProviderFallback: false, allowNetworkFallback: false, glossaryPath, sessionId: 'ui_terms' });
    // A synthetic folder has no known text universe, so the job reports INCOMPLETE; the file is what matters.
    assert.ok(!/PROVIDER|NETWORK/.test(String(result.status)), JSON.stringify(result).slice(0, 300));
    const written = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.deepEqual(written, { speed: 'Normal', quality: 'Alto', confirm: 'Certo', title: 'Jogo' });
  });

  try { fs.rmSync(temporary, { recursive: true, force: true }); } catch { /* state db may be open */ }
  console.log(`pass=${pass} fail=${fail}`);
  process.exitCode = fail ? 1 : 0;
})();
