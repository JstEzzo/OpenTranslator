'use strict';
// Electron games built as a bundled web app (Vite/webpack) keep their text in
// the JS bundle: inline JSON.parse('…') payloads, object literals and template
// literals. The adapter used to read only *.json inside app.asar (so it found
// package.json/tsconfig.json fields and no dialogue) and its repack refused
// archives with per-file integrity. Synthetic fixtures only.

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

let passes = 0;
let failures = 0;
async function check(name, fn) {
  try { await fn(); passes++; console.log('  ok   ' + name); }
  catch (error) { failures++; console.log('  FAIL ' + name + '\n       ' + (error.stack || error.message)); }
}

const WebBundle = require('../../../src/engines/electron/webBundleStrings');
const Electron = require('../../../src/engines/electron/electronAdapter');
const AsarRepacker = require('../../../src/engines/electron/asarRepacker');
const AsarUtil = require('../../../src/engines/electron/asarUtil');
const acorn = require('../../../resources/javascript/acorn.cjs');

const payload = { stories: [{ id: '序章', kind: 'story', bg: '部屋_夜', title: '最初の朝',
  lines: [{ k: 'say', who: 'ミナ', text: 'おはよう' }, { k: 'narr', text: '窓の外は雨だ。' }] }] };
const bundle = [
  `const D=JSON.parse(${JSON.stringify(JSON.stringify(payload)).replace(/^"|"$/g, "'")});`,
  `const V={"おはよう":"v01","窓の外は雨だ。":"v02"};`,
  `const extra=[{k:"say",who:"ミナ",text:"こんにちは"}];`,
  `const extra2=[{k:"say",who:"ミナ",text:"やあ"}];`,
  `function speak(l,n){if(l.who==="ミナ")play(V[l.text]);if(l.text.includes("はい"))beep();`,
  `  el.textContent=\`\${n}回目の朝\`;el.className="msg-box";document.querySelector("#選択");return l.text}`,
  `const img="art/bg/"+"部屋_夜"+".webp";`,
  `const Z={あ1:"一つ目",あ2:"二つ目"};console.log(Z.あ1);`,
].join('\n');
const assets = WebBundle.assetTokensFrom(['dist/art/bg/部屋_夜.webp', 'dist/index.html']);

const PROFILE = {
  id: 'electron-asar-web-bundle-json-parse', engine: 'electron', fixtureEngineVersion: 'Electron 33 / Vite 6 bundle',
  platform: process.platform,
  resource: 'Bundled JS inside app.asar: JSON.parse payloads, string and template literals, per-file integrity',
  states: ['EXTRACTABLE', 'APPLICABLE', 'DISK_VERIFIED'],
  conditions: ['app.asar without app.asar.unpacked', 'EmbeddedAsarIntegrityValidation fuse off', 'Display text with non-ASCII letters'],
  scope: 'Synthetic bundle and asar: extraction, consistent rewrite of keys and comparisons, integrity rehash, fuse refusal and byte-exact rollback',
};

(async () => {
  await check('bundle: display strings are listed; ids, asset names and logic-only strings are not', async () => {
    const found = WebBundle.extractStrings(bundle, assets);
    assert.equal(found.parsed, true);
    const list = found.strings.slice().sort();
    for (const want of ['おはよう', '窓の外は雨だ。', 'ミナ', 'こんにちは', '最初の朝', '一つ目', '二つ目', '0回目の朝'])
      assert.ok(list.includes(want), 'missing ' + JSON.stringify(want) + ' in ' + JSON.stringify(list));
    for (const never of ['序章', '部屋_夜', 'はい', '#選択', 'あ1', 'story', 'msg-box'])
      assert.ok(!list.includes(never), 'should not list ' + never);
  });

  const tr = new Map([['おはよう', 'Bom dia'], ['窓の外は雨だ。', 'Lá fora chove.'], ['ミナ', 'Mina'],
    ['こんにちは', 'Olá'], ['やあ', 'Olá'], ['最初の朝', 'A primeira manhã'], ['0回目の朝', '0ª manhã'],
    ['序章', 'Prólogo'], ['部屋_夜', 'Quarto_noite']]);

  await check('bundle: rewrite translates every occurrence and keeps lookups and comparisons consistent', async () => {
    const out = WebBundle.rewrite(bundle, tr, assets);
    assert.equal(out.success, true, out.error);
    acorn.parse(out.source, { ecmaVersion: 'latest', sourceType: 'module' });
    const D = JSON.parse(JSON.parse(/JSON\.parse\(("(?:[^"\\]|\\.)*")\)/.exec(out.source)[1]));
    assert.equal(D.stories[0].id, '序章', 'id untouched');
    assert.equal(D.stories[0].bg, '部屋_夜', 'asset name untouched');
    assert.equal(D.stories[0].title, 'A primeira manhã');
    assert.deepEqual(D.stories[0].lines[0], { k: 'say', who: 'Mina', text: 'Bom dia' });
    assert.match(out.source, /\{"Bom dia":"v01","Lá fora chove\.":"v02"\}/, 'lookup keys follow the lines');
    assert.match(out.source, /l\.who==="Mina"/, 'comparison follows the name');
    assert.match(out.source, /includes\("はい"\)/, 'substring test untouched');
    assert.match(out.source, /`\$\{n\}ª manhã`/, 'template rebuilt with its expression');
    assert.match(out.source, /"art\/bg\/"\+"部屋_夜"\+"\.webp"/, 'asset path pieces untouched');
    assert.match(out.source, /Z\.あ1/, 'dotted member names untouched');
    assert.ok(!out.source.includes('Prólogo'), 'a protected string is never written');
  });

  await check('bundle: a translation that would merge two keys of one object is dropped', async () => {
    const src = 'const M={"はい":1,"うん":2};show("はい");show("うん");';
    const out = WebBundle.rewrite(src, new Map([['はい', 'Sim'], ['うん', 'Sim']]), new Set());
    assert.equal(out.success, true);
    assert.ok(out.source.includes('"はい":1') && out.source.includes('"うん":2'), out.source);
    assert.deepEqual(out.skipped.map(s => s.reason), ['OBJECT_KEY_COLLISION', 'OBJECT_KEY_COLLISION']);
  });

  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'opent-webbundle-'));
  const source = path.join(root, 'src');
  fs.mkdirSync(path.join(source, 'dist', 'assets'), { recursive: true });
  fs.mkdirSync(path.join(source, 'dist', 'art', 'bg'), { recursive: true });
  fs.writeFileSync(path.join(source, 'dist', 'assets', 'index-abc.js'), bundle);
  fs.writeFileSync(path.join(source, 'dist', 'art', 'bg', '部屋_夜.webp'), 'img');
  fs.writeFileSync(path.join(source, 'package.json'), JSON.stringify({ name: 'game', productName: 'ゲーム', version: '1.0.0' }));
  fs.writeFileSync(path.join(source, 'tsconfig.json'), JSON.stringify({ compilerOptions: { lib: ['DOM.Iterable'] } }));
  const makeGame = (name, fuseWire) => {
    const game = path.join(root, name);
    fs.mkdirSync(path.join(game, 'resources'), { recursive: true });
    const sentinel = Buffer.from('dL7pKGdnNz796PbbjQWNKmHXBZaB9tsX');
    fs.writeFileSync(path.join(game, 'Game.exe'), Buffer.concat([Buffer.alloc(1024 * 1024 + 10), sentinel, Buffer.from([1, 8]), Buffer.from(fuseWire, 'latin1')]));
    AsarRepacker.pack(source, path.join(game, 'resources', 'app.asar'), { integrity: true });
    return game;
  };
  const sha = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

  await check('adapter: packed asar with integrity is extracted, applied, re-hashed and rolled back', async () => {
    const game = makeGame('ok', '10110001');
    const asar = path.join(game, 'resources', 'app.asar');
    const before = sha(asar);
    const adapter = new Electron();
    const result = await adapter.extract(game);
    assert.equal(result.success, true, JSON.stringify(result.failures));
    assert.ok(!result.texts.some(t => /package\.json|tsconfig/.test(t.file)), 'manifests are not game text');
    const template = result.texts.find(t => t.jsValue === '0回目の朝');
    assert.ok(template && template.protectedText === '⟦OT_JSEXPR_0⟧回目の朝', template && template.protectedText);
    const translations = new Map();
    for (const t of result.texts) {
      if (t.jsValue === template.jsValue) translations.set(t.id, '⟦OT_JSEXPR_0⟧ª manhã');
      else if (tr.has(t.jsValue)) translations.set(t.id, tr.get(t.jsValue));
    }
    const applied = await adapter.apply(game, result.texts, translations, { sessionId: 'synthetic' });
    assert.equal(applied.success, true, JSON.stringify(applied));
    assert.equal(applied.count, translations.size);
    // The backup is a job session (listed by `backups`, restored by `rollback`), not app.asar.orig.
    assert.ok(!fs.existsSync(asar + '.orig'), 'no ad-hoc app.asar.orig');
    assert.deepEqual(adapter.backupManager.listSessions(game).map(s => s.sessionId), ['synthetic']);
    const out = path.join(root, 'out-ok');
    AsarUtil.extractAll(asar, out);
    const js = fs.readFileSync(path.join(out, 'dist', 'assets', 'index-abc.js'), 'utf8');
    assert.ok(js.includes('\\"who\\":\\"Mina\\",\\"text\\":\\"Bom dia\\"'), 'payload line translated');
    assert.ok(js.includes('`${n}ª manhã`'), 'template translated');
    const { filesTree } = AsarUtil.readHeader(asar);
    const entry = filesTree.dist.files.assets.files['index-abc.js'];
    assert.equal(entry.integrity.hash, crypto.createHash('sha256').update(fs.readFileSync(path.join(out, 'dist', 'assets', 'index-abc.js'))).digest('hex'), 'integrity recomputed');
    // Post-apply verification re-reads the bundle: ASCII-only translations
    // ("Bom dia", "Mina") and templates must be found (audit 2026-12-09:
    // 1316 of 4003 were reported missing on a real game).
    const { verifyApplied } = require('../../../src/core/backup/applyVerifier');
    const restored = new Map(result.texts.filter(t => translations.has(t.id)).map(t =>
      [t.id, t.jsValue === template.jsValue ? '0ª manhã' : tr.get(t.jsValue)]));
    const verification = await verifyApplied({ adapter, targetDir: game, texts: result.texts, translations: restored });
    assert.equal(verification.verified, true, JSON.stringify(verification));
    const rolled = await adapter.rollback(game, { sessionId: 'synthetic' });
    assert.equal(rolled.success, true);
    assert.equal(sha(asar), before, 'rollback restores the original bytes');
  });

  await check('adapter: executable with the asar integrity fuse on is refused before any write', async () => {
    const game = makeGame('fused', '10111001');
    const asar = path.join(game, 'resources', 'app.asar');
    const before = sha(asar);
    const adapter = new Electron();
    const result = await adapter.extract(game);
    const translations = new Map(result.texts.filter(t => tr.has(t.jsValue)).map(t => [t.id, tr.get(t.jsValue)]));
    const applied = await adapter.apply(game, result.texts, translations, {});
    assert.equal(applied.success, false);
    assert.equal(applied.code, 'ASAR_INTEGRITY_FUSE');
    assert.equal(sha(asar), before);
    assert.ok(!fs.existsSync(asar + '.orig'));
  });

  await check('labels that are also identifiers are translated on screen only; markup is not a path', async () => {
    // Audit 2026-12-10: room names were switch cases, map keys and image name
    // parts, so they were protected and the menu stayed in the source language;
    // `<span>電話</span>` was taken for a path because of its "/".
    const game = path.join(root, 'labels');
    const dist = path.join(game, 'resources', 'app', 'dist');
    fs.mkdirSync(path.join(dist, 'assets'), { recursive: true });
    fs.mkdirSync(path.join(dist, 'art'), { recursive: true });
    fs.writeFileSync(path.join(dist, 'art', 'bg_台所.webp'), 'img');
    fs.writeFileSync(path.join(dist, 'art', 'bg_居間.webp'), 'img');
    fs.writeFileSync(path.join(dist, 'art', '裸_まゆ3.webp'), 'img');
    const js = 'const R=["台所","居間"];const I={台所:"kitchen",居間:"sofa"};'
      + 'function go(r){if(r==="台所")a();el.textContent=r;b.innerHTML=`${ic()}<span>電話</span>`;load("bg_"+r)}'
      + 'const pic=(n,k)=>load(`裸_${n}${k}`)||load("裸_"+n);show(`${n}回目のお風呂`);';
    fs.writeFileSync(path.join(dist, 'assets', 'index-x.js'), js);
    fs.writeFileSync(path.join(game, 'resources', 'app', 'package.json'), JSON.stringify({ name: 'g', main: 'main.js' }));
    const html = '<html><head><script type="module" src="./assets/index-x.js"></script></head><body></body></html>';
    fs.writeFileSync(path.join(dist, 'index.html'), html);
    const adapter = new Electron();
    const result = await adapter.extract(game);
    assert.equal(result.success, true, JSON.stringify(result.failures));
    const dom = result.texts.filter(t => t.format === 'web-dom').map(t => t.domValue).sort();
    assert.deepEqual(dom, ['台所', '居間'].sort());
    assert.ok(result.texts.some(t => t.jsValue === '0<span>電話</span>'), 'markup with a closing tag is text');
    const names = { '台所': 'Cozinha', '居間': 'Sala', '0<span>電話</span>': '⟦OT_JSEXPR_0⟧<span>Telefone</span>' };
    const translations = new Map();
    for (const t of result.texts) {
      const key = t.domValue || t.jsValue;
      if (names[key]) translations.set(t.id, t.domValue ? names[key] : t.protectedText.replace('電話', 'Telefone'));
    }
    const applied = await adapter.apply(game, result.texts, translations, { sessionId: 'labels' });
    assert.equal(applied.success, true, JSON.stringify(applied));
    const outJs = fs.readFileSync(path.join(dist, 'assets', 'index-x.js'), 'utf8');
    assert.ok(outJs.includes('r==="台所"') && outJs.includes('I={台所:"kitchen"') && outJs.includes('"bg_"+r'), 'identifiers untouched');
    assert.ok(outJs.includes('<span>Telefone</span>'), 'button label translated in the bundle');
    assert.ok(outJs.includes('`裸_${n}${k}`') && outJs.includes('"裸_"+n'), 'image name pieces untouched');
    const page = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
    assert.ok(page.indexOf(WebBundle.DOM_LAYER_FILE) >= 0 && page.indexOf(WebBundle.DOM_LAYER_FILE) < page.indexOf('index-x.js'), 'layer loads before the game');
    const layer = fs.readFileSync(path.join(dist, WebBundle.DOM_LAYER_FILE), 'utf8');
    assert.deepEqual(WebBundle.readDomLayer(layer), { '台所': 'Cozinha', '居間': 'Sala' });
    // The layer swaps whole text nodes only, keeping their surrounding spaces.
    const nodes = [{ nodeType: 3, nodeValue: ' 台所 ' }, { nodeType: 3, nodeValue: '台所に行く' }];
    const doc = { documentElement: { nodeType: 1 }, createTreeWalker: () => { let i = 0; return { nextNode: () => nodes[i++] }; } };
    require('node:vm').runInNewContext(layer, { document: doc, MutationObserver: class { observe() {} } });
    assert.deepEqual(nodes.map(n => n.nodeValue), [' Cozinha ', '台所に行く']);
    const second = await adapter.extract(game);
    const tr2 = new Map(second.texts.filter(t => names[t.domValue]).map(t => [t.id, names[t.domValue]]));
    assert.equal(tr2.size, 2, 'labels are found again on the next run');
    const again = await adapter.apply(game, second.texts, tr2, { sessionId: 'labels2' });
    assert.equal(again.success, true);
    assert.equal(fs.readFileSync(path.join(dist, 'index.html'), 'utf8').split(WebBundle.DOM_LAYER_FILE).length, 2, 'injected once');
  });

  fs.rmSync(root, { recursive: true, force: true });
  if (!failures && process.env.OPENT_COMPATIBILITY_EVIDENCE === '1') console.log('OPENT_COMPATIBILITY ' + JSON.stringify([PROFILE]));
  console.log(`pass=${passes} fail=${failures}`);
  process.exitCode = failures ? 1 : 0;
})();
