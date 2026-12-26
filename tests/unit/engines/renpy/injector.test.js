/**
 * injector.test.js — Suíte de testes automatizados para RenpyInjector
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const RenpyInjector = require('../../../../src/engines/renpy/renpyInjector');

function sha256(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

async function run() {
  console.log('--- [TEST] RenpyInjector Unit Tests ---');

  const injector = new RenpyInjector();

  const tempDir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'ot-renpy-injector-'));
  const gameDir = path.join(tempDir, 'game');
  fs.mkdirSync(gameDir, { recursive: true });

  // Cria scripts originais de teste simulando um jogo real
  const origFiles = ['script.rpy', 'screens.rpy', 'options.rpy', 'gui.rpy'];
  const hashesBefore = {};

  for (const f of origFiles) {
    const p = path.join(gameDir, f);
    fs.writeFileSync(p, `# Original content of ${f}\nlabel start_${f.replace('.rpy','')}:\n    return\n`, 'utf8');
    hashesBefore[f] = sha256(p);
  }

  const sampleTranslations = [
    { id: '1', type: 'menu_choice', original: 'Start Game', translated: 'Iniciar Jogo', file: 'screens.rpy', line: 10 },
    { id: '2', type: 'dialogue', original: 'Hello [player]!', translated: 'Olá [player]!', file: 'script.rpy', line: 20 },
    { id: '3', type: 'screen_text', original: 'Save Game', translated: 'Salvar Jogo', file: 'screens.rpy', line: 30 }
  ];

  try {
    // Test 1: Injection
    const res = await injector.inject(tempDir, sampleTranslations, { includeCommonStrings: false });
    assert.strictEqual(res.success, true, 'Injeção deve ser bem sucedida');
    assert.strictEqual(res.stringsCount, 3, 'Deve conter 3 strings injetadas');

    const tlDir = path.join(gameDir, 'tl', 'pt_BR');
    assert(fs.existsSync(tlDir), 'Diretório game/tl/pt_BR/ deve existir');

    // Test 2: Arquivos obrigatórios gerados
    const initFile = path.join(tlDir, '000_opentranslator_init.rpy');
    const stringsFile = path.join(tlDir, 'strings.rpy');
    const dialoguesFile = path.join(tlDir, 'dialogues.rpy');
    const screensFile = path.join(tlDir, 'screens.rpy');

    assert(fs.existsSync(initFile), '000_opentranslator_init.rpy deve existir');
    assert(fs.existsSync(stringsFile), 'strings.rpy deve existir');
    assert(fs.existsSync(dialoguesFile), 'dialogues.rpy deve existir');
    assert(fs.existsSync(screensFile), 'screens.rpy deve existir');

    const initContent = fs.readFileSync(initFile, 'utf8');
    assert(initContent.includes('config.language = "pt_BR"'), 'Ativação automática de pt_BR deve estar presente');

    const strContent = fs.readFileSync(stringsFile, 'utf8');
    assert(strContent.includes('Iniciar Jogo'), 'strings.rpy deve conter menu choices');

    const diaContent = fs.readFileSync(dialoguesFile, 'utf8');
    assert(diaContent.includes('Olá [player]!'), 'dialogues.rpy deve conter diálogos');

    const scrContent = fs.readFileSync(screensFile, 'utf8');
    assert(scrContent.includes('Salvar Jogo'), 'screens.rpy deve conter screen texts');

    console.log('  ✔ Estrutura aditiva game/tl/pt_BR/ gerada com 100% de conformidade');

    // Test 3: Verificação de Não-Modificação dos arquivos originais
    for (const f of origFiles) {
      const p = path.join(gameDir, f);
      const hashAfter = sha256(p);
      assert.strictEqual(hashesBefore[f], hashAfter, `Arquivo original ${f} foi modificado! Invariância violada.`);
    }
    console.log('  ✔ Invariância estrita: script.rpy, screens.rpy, options.rpy, gui.rpy 100% intactos');

    // Test 4: Rollback Atômico
    const rollbackRes = await injector.rollback(tempDir);
    assert.strictEqual(rollbackRes.success, true, 'Rollback deve retornar success: true');
    assert(!fs.existsSync(tlDir), 'Diretório game/tl/pt_BR/ deve ter sido completamente removido');

    for (const f of origFiles) {
      const p = path.join(gameDir, f);
      const hashAfterRollback = sha256(p);
      assert.strictEqual(hashesBefore[f], hashAfterRollback, `Hash pós-rollback de ${f} difere do original!`);
    }
    console.log('  ✔ Rollback atômico aprovado com paridade SHA-256 BEFORE == RESTORED');

    // Test 5: a pt_BR translation that came with the game is not ours to delete
    await injector.inject(tempDir, sampleTranslations, { includeCommonStrings: false });
    const theirs = { 'chapter1.rpy': '# by the author', 'chapter1.rpyc': 'compiled', 'fonts/a.ttf': 'font' };
    fs.mkdirSync(path.join(tlDir, 'fonts'));
    for (const [name, text] of Object.entries(theirs)) fs.writeFileSync(path.join(tlDir, name), text);
    fs.writeFileSync(path.join(tlDir, 'strings.rpyc'), 'compiled from ours');
    const kept = await injector.rollback(tempDir);
    assert.strictEqual(kept.success, true);
    assert.deepStrictEqual(fs.readdirSync(tlDir).sort(), ['chapter1.rpy', 'chapter1.rpyc', 'fonts']);
    for (const [name, text] of Object.entries(theirs)) assert.strictEqual(fs.readFileSync(path.join(tlDir, name), 'utf8'), text);
    console.log('  ✔ A tradução pt_BR do próprio jogo fica');

  } finally {
    // Cleanup final
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch(e) {}
  }

  console.log('✅ injector.test.js: TODOS OS TESTES PASSARAM COM SUCESSO!\n');
}

if (require.main === module) {
  run().catch(err => {
    console.error('❌ Falha no injector.test.js:', err);
    process.exit(1);
  });
}

module.exports = run;
