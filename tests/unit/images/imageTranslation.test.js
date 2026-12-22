'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { gameCandidates, list, preview, image, apply, importTrace } = require('../../../src/core/images/imageTranslationService');

async function main() {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'opent-image-ui-')));
  global.DATA_DIR = path.join(root, 'cache');
  try {
    const parent = path.join(root, 'Library');
    fs.mkdirSync(parent);
    const create = (name, engine, nested = '') => {
      const game = path.join(parent, name);
      const base = path.join(game, nested);
      for (const dir of ['js', 'data', 'img/parallaxes']) fs.mkdirSync(path.join(base, dir), { recursive: true });
      fs.writeFileSync(path.join(game, 'Game.exe'), 'MZ');
      fs.writeFileSync(path.join(base, 'js', engine === 'mz' ? 'rmmz_core.js' : 'rpg_core.js'), '');
      fs.writeFileSync(path.join(base, 'data/System.json'), '{"asset":"表紙"}');
      return { game, base };
    };
    const mz = create('Cópia', 'mz');
    create('Older', 'mv', 'www');
    fs.mkdirSync(path.join(parent, 'Python project'));
    fs.writeFileSync(path.join(parent, 'Python project', 'app.exe'), 'MZ');
    assert.deepEqual(gameCandidates(parent).map(row => row.engine).sort(), ['mv', 'mz']);
    const file = path.join(mz.base, 'img/parallaxes/表紙.png');
    fs.writeFileSync(file, 'original');
    fs.writeFileSync(path.join(mz.base, 'img/parallaxes/reused.png'), 'original');
    fs.writeFileSync(path.join(mz.base, 'img/parallaxes/encrypted.png_'), 'pack');
    const standalone = list(file)[0];
    const rows = list(mz.game, true);
    assert.equal(rows[0].file, file);
    assert.equal(rows[0].game, mz.game);
    assert.equal(rows[0].id, standalone.id);
    const trace = path.join(root, 'trace.json');
    fs.writeFileSync(trace, JSON.stringify({ events: [
      { kind: 'parallax', value: '表紙', scene: 'CustomScene', stack: ['renderer call'] },
      { kind: 'picture', value: '表紙', scene: 'UnrelatedScene' }
    ] }));
    const receipt = importTrace(mz.game, trace);
    const linked = list(mz.game, true).find(row => row.id === standalone.id);
    assert.deepEqual(linked.staticSources, ['data/System.json']);
    assert.deepEqual(linked.loads.map(load => load.scene), ['CustomScene']);
    assert.equal(linked.traceHash, receipt.sha256);
    assert(rows.some(row => row.state === 'DUPLICATE'));
    assert(rows.some(row => row.state === 'UNSUPPORTED'));
    assert.equal((await preview(standalone.id, [{ ignore: true }])).state, 'IGNORED');
    await assert.rejects(preview(standalone.id, [{ box: [1, 2, 3, 4] }]), /tradução/);
    assert(image(standalone.id, false).endsWith(Buffer.from('original').toString('base64')));
    fs.writeFileSync(file, 'changed');
    assert.throws(() => image(standalone.id, false), /alterada/);
    await assert.rejects(preview(standalone.id, []), /alterada/);
    assert.equal(list(file)[0].state, 'PENDING');
    // A picture inside a game, even opened by file, is that game's resource:
    // it still needs an approved preview. A loose PNG outside any game cannot be applied.
    assert.throws(() => apply(standalone.id, false, ''), /Confirme a prévia/);
    const loose = path.join(root, 'loose.png');
    fs.writeFileSync(loose, 'loose');
    assert.throws(() => apply(list(loose)[0].id, false, ''), /Recurso de jogo inválido/);
    console.log('pass=17 fail=0');
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
