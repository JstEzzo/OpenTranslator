'use strict';
// Audit 2026-12-14: RPG Maker MV/MZ text built by plugins or scripts while the
// game runs is not in the data files, so file extraction never saw it. The
// runtime layer records the text the game draws and serves translations of
// it. Synthetic project and synthetic texts only.
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), vm = require('vm');
const Adapter = require('../../../src/engines/rpgmaker/rpgMakerAdapter');
const Runtime = require('../../../src/engines/rpgmaker/runtimeLayer');

let pass = 0, fail = 0;
async function check(name, fn) {
  try { await fn(); pass++; console.log('  ok  ', name); } catch (error) { fail++; console.error('FAIL', name, error); }
}

function game() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ot-rpgm-runtime-'));
  const data = path.join(root, 'data');
  fs.mkdirSync(data, { recursive: true });
  fs.mkdirSync(path.join(root, 'js', 'plugins'), { recursive: true });
  const write = (file, value) => fs.writeFileSync(path.join(data, file), JSON.stringify(value));
  write('System.json', { gameTitle: 'Synthetic', elements: [''], skillTypes: [''], weaponTypes: [''], armorTypes: [''], equipTypes: [''],
    terms: { basic: [], commands: [], params: [], messages: {} }, currencyUnit: 'G' });
  write('Map001.json', { displayName: '', note: '', events: [null, { id: 1, name: 'Npc', note: '', pages: [{ list: [
    { code: 101, indent: 0, parameters: ['', 0, 0, 2] },
    { code: 401, indent: 0, parameters: ['Hello there'] },
    { code: 0, indent: 0, parameters: [] }] }] }] });
  fs.writeFileSync(path.join(root, 'js', 'plugins.js'), 'var $plugins =\n[\n{"name":"Other","status":true,"description":"","parameters":{}}\n];\n');
  return root;
}

const fake = text => text.replace('Hello there', 'Olá').replace('Quest board', 'Quadro de missões').replace(/^Breed$/, 'Criar').replace('Choose a partner', 'Escolha um par');

async function translateAll(adapter, root) {
  const extracted = await adapter.extract(root, {});
  const translations = new Map(extracted.texts.map(t => [t.id, fake(t.protectedText)]));
  const applied = await adapter.apply(root, extracted.texts, translations, { sessionId: 'runtime-test-' + Date.now(), tl: 'pt-BR' });
  assert.strictEqual(applied.success, true, JSON.stringify(applied));
  return { extracted, applied };
}

(async () => {
  await check('translating installs the runtime plugin last in the plugin list', async () => {
    const root = game();
    try {
      const { applied } = await translateAll(new Adapter(), root);
      assert.strictEqual(applied.runtime?.installed, true, JSON.stringify(applied.runtime));
      const index = fs.readFileSync(path.join(root, 'js', 'plugins.js'), 'utf8');
      const list = JSON.parse(index.slice(index.indexOf('['), index.lastIndexOf(']') + 1));
      assert.strictEqual(list.at(-1).name, Runtime.NAME);
      assert.ok(list.some(p => p.name === 'Other'), 'the game plugins stay');
      assert.ok(fs.readFileSync(path.join(root, 'js', 'plugins', Runtime.NAME + '.js'), 'utf8').startsWith('/* OpenTranslator:'));
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  // Audit 2026-12-26: an English game keeps its own menus in plugin code, and
  // they stayed in English until the player opened each screen once.
  await check('labels in the code of an English game go to the table on the first run; the code stays', async () => {
    const root = game();
    try {
      const file = path.join(root, 'js', 'plugins', 'Other.js');
      const code = "const w={Mode:1};if(kind==='Night Shift')go();warn('Bad save file');this.addCommand('Breed','breed');"
        + "this.drawText('Choose a partner',0,0);this.drawText('Vita Nova',0,0);ImageManager.loadPicture('Big House');ctx.font='bold 12px sans';this.drawText(`Day ${n} of the week`,0,0);";
      fs.writeFileSync(file, code.replace("warn(", "console.warn("));
      const before = fs.readFileSync(file, 'utf8');
      const adapter = new Adapter(), { extracted } = await translateAll(adapter, root);
      assert.deepStrictEqual(extracted.texts.filter(t => t.nativeKind === 'runtime').map(t => t.clean), ['Breed', 'Choose a partner', 'Vita Nova']);
      const table = JSON.parse(fs.readFileSync(path.join(root, 'opentranslator', 'runtime.json'), 'utf8'));
      assert.ok(table.Breed === 'Criar' && table['Choose a partner'] === 'Escolha um par');
      assert.strictEqual(fs.readFileSync(file, 'utf8'), before, 'plugin code untouched');
      const read = (await adapter.extract(root, { verifyTargetLocale: true })).texts.filter(t => t.nativeKind === 'runtime').map(t => t.key);
      assert.ok(['Breed', 'Choose a partner', 'Vita Nova'].every(text => read.includes(text)), 'the check after writing finds them, also one that kept its words');
      assert.strictEqual((await adapter.rollback(root, {})).success, true);
      assert.ok(!fs.existsSync(path.join(root, 'opentranslator')));
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  // Audit 2026-12-26: an English game with its own data files showed most of its
  // screens in English: only fields with a telling name were read, and a label
  // that also stood in another file was skipped.
  await check('own data files of plugins: sentences are translated in place, labels in the layer, ids stay', async () => {
    const root = game();
    try {
      const file = path.join(root, 'data', 'VillageTalk.json');
      const talk = { 'key-1': { lines: ['The mill is closed until spring.'], id: 'MillScene', script: 'Do not touch this one.', tab: 'Losing scenes', button: 'Back', color: '#AABBCC' }, tone: 'Hello there' };
      fs.writeFileSync(file, JSON.stringify(talk));
      const adapter = new Adapter(), { texts } = await adapter.extract(root, { tl: 'pt-BR' });
      assert.deepStrictEqual(texts.filter(t => t.file === 'VillageTalk.json').map(t => t.clean), ['The mill is closed until spring.']);
      const labels = texts.filter(t => t.nativeKind === 'runtime').map(t => t.clean);
      fs.mkdirSync(path.join(root, Runtime.FOLDER), { recursive: true });
      fs.writeFileSync(path.join(root, Runtime.FOLDER, 'captured.json'), JSON.stringify(['●  Losing scenes', 'Back  ›', 'Old lamp  ›']));
      const again = (await adapter.extract(root, { tl: 'pt-BR' })).texts.filter(t => t.nativeKind === 'runtime').map(t => t.clean);
      assert.deepStrictEqual(again.filter(text => /[●›]/.test(text)), ['Old lamp  ›'], 'a known label with signs is not sent again');
      fs.rmSync(path.join(root, Runtime.FOLDER), { recursive: true });
      assert.ok(['Losing scenes', 'Back', 'Hello there'].every(text => labels.includes(text)), labels.join());
      assert.ok(!labels.includes('MillScene') && !labels.includes('#AABBCC'));
      const translations = new Map(texts.map(t => [t.id, 'pt ' + t.protectedText]));
      assert.strictEqual((await adapter.apply(root, texts, translations, { sessionId: 'talk', tl: 'pt-BR' })).success, true);
      talk['key-1'].lines[0] = 'pt The mill is closed until spring.';
      assert.deepStrictEqual(JSON.parse(fs.readFileSync(file, 'utf8')), talk);
      const read = (await adapter.extract(root, { verifyTargetLocale: true })).texts;
      assert.ok(read.some(t => t.file === 'VillageTalk.json' && t.clean === talk['key-1'].lines[0]), 'found again after writing');
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  await check('a label drawn with signs, icons or beside another label is still shown translated', () => {
    const root = game(), folder = path.join(root, Runtime.FOLDER);
    try {
      fs.mkdirSync(folder, { recursive: true });
      fs.writeFileSync(path.join(folder, 'runtime.json'), JSON.stringify({ Everything: 'Tudo', Preset: 'Modelo', 'Really?': 'Mesmo?', Gold: 'Ouro' }));
      const drawn = [];
      class Window_Base { convertEscapeCharacters(text) { return text; } }
      class Bitmap { drawText(text) { drawn.push(text); } }
      const sandbox = { Window_Base, Bitmap, JSON, Object, Array, String, RegExp, require, process: { mainModule: { filename: path.join(root, 'index.html') } },
        setInterval() {}, window: { addEventListener() {} } };
      vm.runInNewContext(fs.readFileSync(path.resolve(__dirname, '../../../resources/templates/OpenTranslatorRuntime.js'), 'utf8'), sandbox);
      const bitmap = new Bitmap();
      for (const text of ['●  Everything', 'Everything  ›', 'Preset: Everything', 'Preset: Unknown', 'Really?', '\\I[5]Gold', 'Gold 12', 'Golden', 'Everything is lost', '100%'])
        bitmap.drawText(text);
      assert.deepStrictEqual(drawn, ['●  Tudo', 'Tudo  ›', 'Modelo: Tudo', 'Preset: Unknown', 'Mesmo?', '\\I[5]Ouro', 'Ouro 12', 'Golden', 'Everything is lost', '100%']);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  await check('a label with a sign that is in the table is found when reading back', () => {
    const root = game();
    try {
      fs.mkdirSync(path.join(root, Runtime.FOLDER), { recursive: true });
      Runtime.writeTable(root, [['Really!', 'Mesmo!'], ['Really', 'Mesmo']]);
      // The file that held "Really!" is translated now, so only "Really" is still a candidate.
      const read = Runtime.texts(root, { applied: true, target: 'pt-BR', candidates: ['Really'] }).map(row => row.clean);
      assert.deepStrictEqual(read.sort(), ['Mesmo', 'Mesmo!']);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  // Audit 2026-12-23: a game that loads its plugins by its own script has no
  // js/plugins.js, so the layer was skipped without a word and its menus stayed.
  await check('without js/plugins.js the layer goes in through index.html, before main.js, and the undo is exact', async () => {
    const root = game();
    try {
      fs.rmSync(path.join(root, 'js', 'plugins.js')); fs.rmSync(path.join(root, 'js', 'plugins'), { recursive: true });
      fs.writeFileSync(path.join(root, 'js', 'rpg_core.js'), '');
      const page = path.join(root, 'index.html'), html = '<title>x</title>\n<body>\n  <script type="text/javascript" src="js/loader.js"></script>\n  <script type="text/javascript" src="js/main.js"></script>\n</body>\n';
      fs.writeFileSync(page, html);
      const adapter = new Adapter(), { applied } = await translateAll(adapter, root);
      assert.strictEqual(applied.runtime?.installed, true, JSON.stringify(applied.runtime));
      const scripts = [...fs.readFileSync(page, 'utf8').matchAll(/src="([^"]+)"/g)].map(match => match[1]);
      assert.deepStrictEqual(scripts, ['js/loader.js', 'js/' + Runtime.NAME + '.js', 'js/main.js']);
      Runtime.install(root);
      assert.strictEqual(fs.readFileSync(page, 'utf8').split(Runtime.NAME).length, 2, 'only one tag');
      assert.strictEqual((await adapter.rollback(root, {})).success, true);
      assert.strictEqual(fs.readFileSync(page, 'utf8'), html);
      assert.ok(!fs.existsSync(path.join(root, 'js', Runtime.NAME + '.js')));
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  await check('captured text outside the data files is translated into the runtime table', async () => {
    const root = game();
    try {
      const adapter = new Adapter();
      await translateAll(adapter, root);
      fs.mkdirSync(path.join(root, Runtime.FOLDER), { recursive: true });
      // "Olá" is already on disk (from the data files): it must not be translated again.
      fs.writeFileSync(path.join(root, Runtime.FOLDER, 'captured.json'), JSON.stringify(['Quest board', 'Olá']));
      const { extracted } = await translateAll(adapter, root);
      const runtimeRows = extracted.texts.filter(t => t.nativeKind === 'runtime');
      assert.deepStrictEqual(runtimeRows.map(t => t.original), ['Quest board']);
      const table = JSON.parse(fs.readFileSync(path.join(root, Runtime.FOLDER, 'runtime.json'), 'utf8'));
      assert.strictEqual(table['Quest board'], 'Quadro de missões');
      assert.strictEqual(table.Continue, 'Continuar', 'menu words go along without being recorded');
      const reread = await adapter.extract(root, { verifyTargetLocale: true });
      assert.deepStrictEqual(reread.texts.filter(t => t.nativeKind === 'runtime').map(t => t.clean),
        ['Quadro de missões', ...require('../../../src/translation/uiTerms').latin('pt-BR').map(([, text]) => text)]);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  await check('the plugin shows translations and records new text, without digits or single letters', () => {
    const root = game();
    try {
      const folder = path.join(root, Runtime.FOLDER);
      fs.mkdirSync(folder, { recursive: true });
      fs.writeFileSync(path.join(folder, 'runtime.json'), JSON.stringify({ 'Quest board': 'Quadro de missões' }));
      const drawn = [];
      class Window_Base { convertEscapeCharacters(text) { return text; } }
      class Bitmap { drawText(text) { drawn.push(text); } }
      const timers = [];
      const sandbox = { Window_Base, Bitmap, JSON, Object, Array, String, RegExp, require,
        process: { mainModule: { filename: path.join(root, 'index.html') } },
        setInterval: fn => timers.push(fn), window: { addEventListener() {} } };
      vm.runInNewContext(fs.readFileSync(path.resolve(__dirname, '../../../resources/templates/OpenTranslatorRuntime.js'), 'utf8'), sandbox);
      const win = new Window_Base();
      assert.strictEqual(win.convertEscapeCharacters('Quest board'), 'Quadro de missões');
      assert.strictEqual(win.convertEscapeCharacters('Shop is closed'), 'Shop is closed');
      const bitmap = new Bitmap();
      bitmap.drawText('Quest board');
      bitmap.drawText('Day 12');
      bitmap.drawText('A');
      bitmap.drawText('Gold pouch');
      assert.deepStrictEqual(drawn, ['Quadro de missões', 'Day 12', 'A', 'Gold pouch']);
      timers.forEach(fn => fn());
      const captured = JSON.parse(fs.readFileSync(path.join(folder, 'captured.json'), 'utf8'));
      assert.deepStrictEqual(captured.sort(), ['Gold pouch', 'Shop is closed']);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  await check('the name the player typed is neither translated nor recorded', () => {
    const root = game();
    try {
      const folder = path.join(root, Runtime.FOLDER);
      fs.mkdirSync(folder, { recursive: true });
      fs.writeFileSync(path.join(folder, 'runtime.json'), JSON.stringify({ zed: 'você é', Guard: 'Guarda', 'アリス': 'Alice' }));
      const drawn = [], timers = [];
      class Window_Base { convertEscapeCharacters(text) { return text; } }
      class Bitmap { drawText(text) { drawn.push(text); } }
      const sandbox = { Window_Base, Bitmap, JSON, Object, Array, String, RegExp, require,
        $dataActors: [null, { name: 'Hero', nickname: '' }, { name: 'Guard', nickname: '' }, { name: 'Alice', nickname: '' }],
        $gameActors: { _data: [null, { _name: 'zed', _nickname: 'Zeddy' }, { _name: 'Guard', _nickname: '' }, { _name: 'アリス', _nickname: '' }] },
        process: { mainModule: { filename: path.join(root, 'index.html') } },
        setInterval: fn => timers.push(fn), window: { addEventListener() {} } };
      vm.runInNewContext(fs.readFileSync(path.resolve(__dirname, '../../../resources/templates/OpenTranslatorRuntime.js'), 'utf8'), sandbox);
      const bitmap = new Bitmap();
      for (const text of ['zed', 'Zeddy', 'Guard', 'アリス', 'Old lamp']) bitmap.drawText(text);
      assert.deepStrictEqual(drawn, ['zed', 'Zeddy', 'Guarda', 'Alice', 'Old lamp']);
      timers.forEach(fn => fn());
      assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(folder, 'captured.json'), 'utf8')), ['Old lamp']);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  await check('translating again after playing does not send our own translation to be translated', async () => {
    const root = game(), service = require('../../../src/core/gameService');
    try {
      const adapter = new Adapter(), file = path.join(root, Runtime.FOLDER, 'captured.json');
      await translateAll(adapter, root);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      // Drawn while playing: the whole line, a target-language line of unknown origin, and new text.
      fs.writeFileSync(file, JSON.stringify(['Olá', 'Você não pode fazer isso agora.', 'Quest board']));
      const undone = await service.restorePreviousTranslations(root, adapter, { tl: 'pt-BR' });
      assert.strictEqual(undone.ok, true);
      assert.strictEqual(undone.restored.length, 1);
      assert.deepStrictEqual(JSON.parse(fs.readFileSync(file, 'utf8')), ['Quest board']);
      const { texts } = await adapter.extract(root, { tl: 'pt-BR' });
      assert.deepStrictEqual(texts.filter(t => t.nativeKind === 'runtime').map(t => t.original), ['Quest board']);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  await check('one word that also occurs inside a translated line is not taken for our own text', () => {
    const root = game(), folder = path.join(root, Runtime.FOLDER);
    try {
      fs.mkdirSync(folder, { recursive: true });
      fs.writeFileSync(path.join(folder, 'captured.json'), JSON.stringify(['Continue', 'pela estrada', 'Sair']));
      // A whole translated line may be that word too; the menu dictionary knows it is not ours.
      Runtime.forgetOwnText(root, ['Continue andando pela estrada', 'Continue', 'Sair'], 'pt-BR');
      assert.strictEqual(require('../../../src/translation/uiTerms').lookup('Continue', 'pt-BR'), 'Continuar');
      assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(folder, 'captured.json'), 'utf8')), ['Continue']);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  await check('an undo alone takes the recorded text along; a list left without the plugin is dropped', async () => {
    const root = game(), service = require('../../../src/core/gameService');
    try {
      const adapter = new Adapter(), folder = path.join(root, Runtime.FOLDER);
      await translateAll(adapter, root);
      fs.mkdirSync(folder, { recursive: true });
      fs.writeFileSync(path.join(folder, 'captured.json'), '["Olá"]');
      await service.restorePreviousTranslations(root, adapter);
      assert.ok(!fs.existsSync(folder), 'undo');
      fs.mkdirSync(folder, { recursive: true });
      fs.writeFileSync(path.join(folder, 'captured.json'), '["Olá"]');
      await service.restorePreviousTranslations(root, adapter, { tl: 'pt-BR' });
      assert.ok(!fs.existsSync(folder), 'left over');
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  await check('after the plugin is gone, cleanup removes the captured text and table', () => {
    const root = game();
    try {
      fs.mkdirSync(path.join(root, Runtime.FOLDER), { recursive: true });
      fs.writeFileSync(path.join(root, Runtime.FOLDER, 'captured.json'), '[]');
      assert.strictEqual(Runtime.cleanup(root), true);
      assert.ok(!fs.existsSync(path.join(root, Runtime.FOLDER)));
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  console.log(`pass=${pass} fail=${fail}`);
  if (fail) process.exitCode = 1;
})();
