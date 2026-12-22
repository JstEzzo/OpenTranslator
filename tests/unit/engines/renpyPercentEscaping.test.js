const path = require('path');
const fs = require('fs');
const assert = require('assert');
const R = path.resolve(__dirname, '..', '..', '..');
const RC = require(path.join(R, 'src/engines/renpy/renpyCommon.js'));

let pass = 0, fail = 0; const failures = [];
function test(n, f) {
  try { f(); console.log('  ok   ' + n); pass++; }
  catch (e) { console.log('  FALHA ' + n + '  <<< ' + e.message); failures.push({ n, m: e.message }); fail++; }
}

// O QUE o Ren'Py faz com % em string de traducao:
// Ren'Py usa %-formatting Python em `translate` blocks? NAO. Mas o JOGO
// usa `[...!t]` / `%` em substituicao de texto, e o Ren'Py ESCAPA % em
// literais de traducao porque o texto pode passar por `old % (...)`.
//
// Precisamos do comportamento REAL do Ren'Py: em `translate <lang> strings:`,
// o valor de `old` e procurado LITERALMENTE. Se o jogo tem "75%% OFF" no
// source, o Ren'Py le como "75%% OFF" (%% nao e formatado em bloco de
// traducao). Logo o `old` gerado tem de ser IDENTICO ao que o jogo tem.

console.log('='.repeat(70));
console.log('PASSO 7 — %% / % no gerador de literais Ren\'Py');
console.log('='.repeat(70));
console.log('');

test('PC.1 % simples NAO vira %% (sobra um %)', () => {
  const r = RC.formatRenpyStringLiteral('75% OFF');
  assert(r.includes('75% OFF'), 'esperado "75% OFF", veio ' + r);
  assert(!r.includes('%%'), 'nao deve introduzir %%: ' + r);
});

test('PC.2 %% que ja veio do jogo preserva os DOIS sinais', () => {
  const r = RC.formatRenpyStringLiteral('75%% OFF');
  assert(r.includes('75%% OFF'), 'esperado "75%% OFF", veio ' + r);
});

test('PC.3 texto sem % nao muda', () => {
  assert(RC.formatRenpyStringLiteral('Hello') === '"Hello"');
  assert(RC.formatRenpyStringLiteral('Are you sure?') === '"Are you sure?"');
});

test('PC.4 % no meio do texto', () => {
  const r = RC.formatRenpyStringLiteral('Battery usage: [game.size:.0%] now');
  assert(r.includes('[game.size:.0%]'), r);
});

test('PC.5 %s e %d nao sao convertidos', () => {
  const a = RC.formatRenpyStringLiteral('%s and %d');
  assert(a === '"%s and %d"', a);
  const b = RC.formatRenpyStringLiteral('%(name)s');
  assert(b === '"%(name)s"', b);
});

test('PC.6 escape de aspas continua funcionando junto com %', () => {
  const r = RC.formatRenpyStringLiteral('50% "off" now');
  assert(r.includes('\\"off\\"'), r);
  assert(r.includes('50%'), r);
});

test('PC.7 ida e volta: gerado -> lido devolve o texto original', () => {
  // O ciclo real: o que o extrator le do jogo -> gera -> o Ren'Py le de volta.
  const casos = ['75% OFF', '100% sure', 'a %s and %d', '50% "off"'];
  for (const c of casos) {
    const gerado = RC.formatRenpyStringLiteral(c);
    const lido = RC.unescapeRenpyString(gerado.slice(1, -1));
    assert.strictEqual(lido, c, `round-trip falhou: "${c}" -> ${gerado} -> "${lido}"`);
  }
});

test('PC.8 ida e volta com %% do jogo', () => {
  const c = '75%% OFF';
  const gerado = RC.formatRenpyStringLiteral(c);
  const lido = RC.unescapeRenpyString(gerado.slice(1, -1));
  assert.strictEqual(lido, c, `round-trip %% falhou: ${gerado} -> "${lido}"`);
});

// Audit 2026-12-06 (A-21): this section read a real installed game. It is
// now a synthetic Ren'Py project in a temporary folder: a script with %, %%,
// [interpolation] and %s, extracted, written as a tl file and read back.
const os = require('os');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'opent-renpy-percent-'));
try {
  const script = [
    'label start:',
    '    e "That was 100%% worth it."',
    '    e "Buffer usage: [game.size:.0%%] now"',
    '    e "Hello [player], take 75% off."',
    '    "%s and %d"',
    '',
  ].join('\n');
  fs.mkdirSync(path.join(tmp, 'game', 'tl', 'pt_BR'), { recursive: true });
  fs.writeFileSync(path.join(tmp, 'game', 'script.rpy'), script);
  const extracted = RC.extractRenpyRpyTexts(fs.readFileSync(path.join(tmp, 'game', 'script.rpy'), 'utf8'), 'game/script.rpy');
  const translations = {
    'That was 100%% worth it.': 'Valeu 100%% a pena.',
    'Buffer usage: [game.size:.0%%] now': 'Uso do buffer: [game.size:.0%%] agora',
    'Hello [player], take 75% off.': 'Olá [player], leve 75% de desconto.',
    '%s and %d': '%s e %d',
  };

  test('PC.9 the extractor keeps the script form of %, %%, [..] and %s', () => {
    assert.deepStrictEqual(extracted.map(e => e.original), Object.keys(translations));
  });

  const tlFile = path.join(tmp, 'game', 'tl', 'pt_BR', 'strings.rpy');
  fs.writeFileSync(tlFile, RC.buildRenpyStringTlContent(
    extracted.map(e => ({ oldText: e.original, newText: translations[e.original] })), 'pt_BR'));
  const reread = fs.readFileSync(tlFile, 'utf8');
  const pairs = [];
  const re = /^ {4}old "((?:[^"\\]|\\.)*)"\r?\n {4}new "((?:[^"\\]|\\.)*)"/gm;
  for (let m; (m = re.exec(reread));) pairs.push([RC.unescapeRenpyString(m[1]), RC.unescapeRenpyString(m[2])]);
  const byOld = new Map(pairs);

  test('PC.10 every old line read back from disk equals the script text exactly', () => {
    for (const source of Object.keys(translations)) {
      assert.ok(byOld.has(source), 'missing old for ' + JSON.stringify(source));
    }
  });

  test('PC.11 every new line read back keeps %, %% and the interpolation', () => {
    for (const [source, target] of Object.entries(translations)) {
      assert.strictEqual(byOld.get(source), target);
      assert.deepStrictEqual(RC.extractRenpyInterpolations(byOld.get(source)), RC.extractRenpyInterpolations(source));
    }
  });

  test('PC.12 no single % became %% and no %% lost a sign on disk', () => {
    assert.ok(reread.includes('old "Hello [player], take 75% off."'), 'single % must stay single');
    assert.ok(reread.includes('new "Valeu 100%% a pena."'), '%% must keep both signs');
    assert.ok(reread.includes('[game.size:.0%%]'));
  });
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log('');
console.log(`RESULTADO: pass=${pass} fail=${fail}`);
if (fail > 0) { for (const f of failures) console.log(`  * ${f.n}: ${f.m}`); process.exitCode = 1; }
else console.log('PASS');