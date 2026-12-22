'use strict';
// Audit 2026-12-20: every generation of Godot (2, 3 and 4) from pack to screen.
// tests/fixtures/godot/versions.json holds small files that the official
// engines wrote from our own synthetic project: compressed scene, compiled
// localization, resource of a script and compiled script.
// With OT_GODOT_DIR=<folder with 2.1.6, 3.6.2, 4.0.4, 4.4.1/*.exe> the engines run:
// they open the translated pack and say what is on screen. OT_GODOT_WRITE=1
// also writes the fixtures again.
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const { createHash } = require('crypto');
const { execFile } = require('child_process');
const GodotAdapter = require('../../../src/engines/godot/godotAdapter');
const Scripts = require('../../../src/engines/godot/godotScriptStrings');
const { inflate } = require('../../../src/engines/godot/godotInflate');

const FIXTURES = path.join(__dirname, '..', '..', 'fixtures', 'godot', 'versions.json');
const ENGINES = process.env.OT_GODOT_DIR;
const VERSIONS = { '2.1.6': [0, 2, 1], '3.6.2': [1, 3, 6], '4.0.4': [2, 4, 0], '4.4.1': [2, 4, 4] };

let pass = 0, fail = 0;
async function check(name, fn) {
  try { await fn(); pass++; console.log('  ok  ', name); } catch (error) { fail++; console.error('FAIL', name, error); }
}
const u32 = n => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; }, u64 = n => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b; };

// `emptySum`: the pack tool of Godot 2 and 3 writes no checksums.
function pack(files, [format, major, minor], emptySum = false, at = 0) {
  const names = Object.keys(files), four = format >= 2;
  const name = file => { const raw = Buffer.from('res://' + file); return Buffer.concat([raw, Buffer.alloc((4 - raw.length % 4) % 4)]); };
  const body = names.map(file => Buffer.from(files[file]));
  const start = (four ? 96 : 84) + 4 + names.reduce((sum, file) => sum + 4 + name(file).length + (four ? 36 : 32), 0);
  let offset = four ? 0 : at + start;
  const entries = names.map((file, i) => {
    const row = Buffer.concat([u32(name(file).length), name(file), u64(offset), u64(body[i].length),
      emptySum ? Buffer.alloc(16) : createHash('md5').update(body[i]).digest(), four ? u32(0) : Buffer.alloc(0)]);
    offset += body[i].length;
    return row;
  });
  return Buffer.concat([Buffer.from('GDPC'), u32(format), u32(major), u32(minor), u32(0), four ? Buffer.concat([u32(0), u64(at + start)]) : Buffer.alloc(0),
    Buffer.alloc(64), u32(names.length), ...entries, ...body]);
}

// What the engine does on its own files: same scene in the language of each version.
// Godot 2 calls its compiled localization .xl.
const table = (name, version) => `${name}.en.${version[0] === '2' ? 'xl' : 'translation'}`;
const MESSAGES = [['MENU_START', 'Start the adventure'], ['MENU_QUIT', 'Leave the village'], ['HINT', 'The door, at the end of the hall, is open.'], ['NUMBER', '12']];
function project(version) {
  const major = Number(version[0]);
  const add = (type, name, sets) => `\tvar ${name} = ${type}.new()\n\t${name}.set_name("${name}")\n${sets.map(([k, v]) => `\t${name}.set("${k}", ${JSON.stringify(v)})\n`).join('')}\troot.add_child(${name})\n\t${name}.set_owner(root)\n`;
  const rich = major === 2 ? [['bbcode/enabled', true], ['bbcode/bbcode', '[b]Hello[/b] friend']] : major === 3 ? [['bbcode_enabled', true], ['bbcode_text', '[b]Hello[/b] friend']]
    : [['bbcode_enabled', true], ['text', '[b]Hello[/b] friend']];
  const save = (what, where, flags) => major === 4 ? `\tResourceSaver.save(${what}, "${where}", ${flags})\n` : `\tResourceSaver.save("${where}", ${what}, ${flags})\n`;
  const language = major === 2 ? 't.set_locale("en")' : 't.locale = "en"';
  const generator = `extends SceneTree
func _init():
	var root = Control.new()
	root.set_name("Main")
	root.set_script(load("res://main.gd"))
${add('Label', 'L', [['text', 'Start game']])}${add('Button', 'K', [['text', 'MENU_START'], [['', '', 'hint/tooltip', 'hint_tooltip', 'tooltip_text'][major], 'Opens the first chapter']])}${add('RichTextLabel', 'R', rich)}${add('Label', 'D', [])}	for i in range(400):
		var extra = Label.new()
		extra.set_name("Filler" + str(i * 7919))
		extra.set_text(str(i * 104729))
		root.add_child(extra)
		extra.set_owner(root)
	var scene = PackedScene.new()
	scene.pack(root)
	root.get_node("L").set("text", 'Say "yes"')
	var second = PackedScene.new()
	second.pack(root.get_node("L"))
${save('scene', 'res://main.scn', 'ResourceSaver.FLAG_COMPRESS')}${save('second', 'res://second.tscn', 0)}	var t = Translation.new()
	${language}
${MESSAGES.map(([k, v]) => `\tt.add_message("${k}", "${v}")\n`).join('')}	var small = ${major === 4 ? 'OptimizedTranslation' : 'PHashTranslation'}.new()
	small.generate(t)
${save('small', 'res://' + table('text', version), 0)}	var plain = Translation.new()
	${language.replace('t.', 'plain.')}
	plain.add_message("PLACE", "Old harbor")
${save('plain', 'res://' + table('plain', version), 0)}	var npc = load("res://npc.gd").new()
	npc.set("line", "Nice to meet you")
	npc.set("id", "npc_guide")
${save('npc', 'res://npc.res', 'ResourceSaver.FLAG_COMPRESS')}${major < 4 ? `	var f = File.new()
	f.open("res://menu.gdc", File.WRITE)
	f.store_buffer(load("res://menu.gd").get_as_byte_code())
	f.close()
` : ''}	quit()
`;
  const wait = { 2: 'set_process(true)', 3: 'yield(get_tree().create_timer(3.5), "timeout")\n\tdone()', 4: 'await get_tree().create_timer(3.5).timeout\n\tdone()' }[major];
  const bb = { 2: 'get_bbcode()', 3: 'bbcode_text', 4: 'text' }[major];
  const write = major === 4 ? 'var f = FileAccess.open(OS.get_executable_path().get_base_dir().path_join("seen.txt"), FileAccess.WRITE)'
    : 'var f = File.new()\n\tf.open(OS.get_executable_path().get_base_dir().plus_file("seen.txt"), File.WRITE)';
  const main = `extends Control
var t = 0
func _ready():
	get_node("D").set_text(load("res://menu.gd").new().day(3))
	${wait}
${major === 2 ? 'func _process(delta):\n\tt += delta\n\tif t > 3.5:\n\t\tset_process(false)\n\t\tdone()\n' : ''}func done():
	${write}
	var npc = load("res://npc.res")
	var second = load("res://second.tscn").${major === 4 ? 'instantiate' : 'instance'}()
	for text in [tr(get_node("L").get_text()), tr(get_node("K").get_text()), get_node("R").${bb}, tr(get_node("D").get_text()), tr("HINT"), tr("PLACE"), tr(npc.line), npc.id, tr("MENU_QUIT"), tr("SHIP"), tr(second.get_text())]:
		f.store_line(text)
	f.close()
	get_tree().quit()
`;
  const exported = major === 4 ? '@export' : 'export';
  const scripts = {
    'main.gd': main,
    'npc.gd': `extends Resource\n${exported} var line = ""\n${exported} var id = ""\n`,
    'menu.gd': `extends Reference\nfunc day(n):\n\tprint("Only for the log")\n\tvar where = @"Path/To"\n\tvar speed = 1.5\n\treturn "Day %d" % n\n`.replace(/Reference/, major === 4 ? 'RefCounted' : 'Reference').replace('@"', major === 4 ? '^"' : '@"'),
  };
  const names = `"res://more.en.po", "res://${table('text', version)}", "res://${table('plain', version)}"`;
  const list = { 2: `[${names}]`, 3: `PoolStringArray( ${names} )`, 4: `PackedStringArray( ${names} )` }[major];
  const settings = major === 2 ? `[application]\nname="t"\nmain_scene="res://main.scn"\n[locale]\ntranslations=${list}\n`
    : major === 3 ? `config_version=4\n[application]\nconfig/name="t"\nrun/main_scene="res://main.scn"\n[locale]\ntranslations=${list}\n`
      : `config_version=5\n[application]\nconfig/name="t"\nrun/main_scene="res://main.scn"\n[internationalization]\nlocale/translations=${list}\n`;
  return { generator, scripts, settings: { name: major === 2 ? 'engine.cfg' : 'project.godot', content: settings } };
}
const generated = version => ['main.scn', table('text', version), table('plain', version), 'npc.res', 'second.tscn', 'menu.gdc'];
const PO = 'msgid ""\nmsgstr ""\n"Language: en\\n"\n\n#: ship.gd\nmsgid "SHIP"\nmsgstr ""\n"The ship "\n"leaves at \\"dawn\\"."\n';

const engine = version => { const dir = path.join(ENGINES, version); return path.join(dir, fs.readdirSync(dir).find(name => /\.exe$/i.test(name) && !/console/i.test(name))); };
const run = (file, args, cwd) => new Promise(resolve => execFile(file, args, { cwd, timeout: 45000, windowsHide: true }, (error, stdout, stderr) => resolve(String(stdout) + stderr + (error?.killed ? ' TIMEOUT' : ''))));
const quiet = version => version[0] === '4' ? ['--headless'] : version[0] === '3' ? ['--no-window', '--audio-driver', 'Dummy'] : [];

async function generate(version) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ot-godot-make-')), source = project(version);
  try {
    fs.writeFileSync(path.join(dir, source.settings.name), source.settings.content);
    for (const [name, text] of Object.entries({ ...source.scripts, 'make.gd': source.generator })) fs.writeFileSync(path.join(dir, name), text);
    const log = await run(engine(version), [...quiet(version), version[0] === '2' ? '-path' : '--path', dir, '-s', 'res://make.gd'], dir);
    const out = {};
    for (const name of generated(version)) if (fs.existsSync(path.join(dir, name))) out[name] = fs.readFileSync(path.join(dir, name)).toString('base64');
    assert.ok(Object.keys(out).length >= 4, version + ' generated ' + Object.keys(out) + '\n' + log.slice(-2500));
    return out;
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

const PT = { 'Start game': 'Iniciar jogo', '[b]Hello[/b] friend': '[b]Olá[/b] amigo', 'Opens the first chapter': 'Abre o primeiro capítulo', 'Start the adventure': 'Começar a aventura, finalmente',
  'Leave the village': 'Sair da vila', 'The door, at the end of the hall, is open.': 'A porta no fim do corredor está aberta.', 'Old harbor': 'Porto antigo', 'Nice to meet you': 'Prazer em conhecer você', 'Day %d': 'Dia %d',
  'Say "yes"': 'Diga "sim"', 'The ship leaves at "dawn".': 'O navio sai ao "amanhecer".' };

// `embedded`: the pack is at the end of the executable, as many games ship.
async function version(name, files, embedded = false) {
  const label = `Godot ${name}${embedded ? ' in the executable' : ''}`;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ot-godot-version-')), source = project(name), major = Number(name[0]);
  const content = { [source.settings.name]: source.settings.content, ...source.scripts, 'more.en.po': PO };
  for (const [file, data] of Object.entries(files)) if (file !== 'menu.gdc') content[file] = Buffer.from(data, 'base64');
  const adapter = new GodotAdapter(), packFile = path.join(dir, embedded ? 'game.exe' : 'game.pck');
  try {
    const before = embedded ? (ENGINES ? fs.readFileSync(engine(name)) : Buffer.concat([Buffer.from('MZ'), Buffer.alloc(998)])) : Buffer.alloc(0);
    const body = pack(content, VERSIONS[name], major < 4, before.length);
    fs.writeFileSync(packFile, embedded ? Buffer.concat([before, body, u64(body.length), Buffer.from('GDPC')]) : body);
    const original = fs.readFileSync(packFile);
    let texts, applied;
    await check(`${label}: scene, localization, resource and script text are all found, keys are not`, async () => {
      const result = await adapter.extract(dir, {});
      assert.strictEqual(result.success, true, JSON.stringify(result));
      texts = result.texts;
      const of = format => texts.filter(text => text.format === format).map(text => text.original).sort();
      assert.deepStrictEqual(of('godot_pck_scene'), ['Opens the first chapter', 'Say "yes"', 'Start game', '[b]Hello[/b] friend']);
      assert.deepStrictEqual(of('godot_pck_translation'), ['Leave the village', 'Old harbor', 'Start the adventure', 'The door, at the end of the hall, is open.']);
      assert.deepStrictEqual(of('godot_pck_po'), ['The ship leaves at "dawn".']);
      assert.deepStrictEqual(of('godot_runtime'), ['Day %d', 'Nice to meet you']);
    });
    await check(`${label}: applied, read again and only that changed`, async () => {
      applied = await adapter.apply(dir, texts, new Map(texts.map(text => [text.id, PT[text.original]])), { sessionId: 'job_godot_version' });
      assert.strictEqual(applied.success, true, JSON.stringify(applied));
      assert.strictEqual(applied.count, texts.length);
      assert.strictEqual(Boolean(applied.cheats?.installed), major === 4, 'the cheat panel is a Godot 4 script');
      const now = (await adapter.extract(dir, { verifyTargetLocale: true })).texts;
      for (const text of texts) assert.strictEqual(now.find(t => t.id === text.id)?.original, PT[text.original], text.id);
    });
    if (ENGINES) await check(`${label}: the engine itself shows everything translated`, async () => {
      if (!embedded) fs.copyFileSync(engine(name), path.join(dir, 'game.exe'));
      const log = await run(path.join(dir, 'game.exe'), quiet(name), dir);
      assert.ok(fs.existsSync(path.join(dir, 'seen.txt')), log.slice(-3000));
      assert.deepStrictEqual(fs.readFileSync(path.join(dir, 'seen.txt'), 'utf8').trim().split(/\r?\n/), ['Iniciar jogo', 'Começar a aventura, finalmente', '[b]Olá[/b] amigo', 'Dia 3',
        'A porta no fim do corredor está aberta.', 'Porto antigo', 'Prazer em conhecer você', 'npc_guide', 'Sair da vila', 'O navio sai ao "amanhecer".', 'Diga "sim"'], log.slice(-1500));
      assert.ok(!/SCRIPT ERROR|Parse Error|Parser Error/i.test(log), log.slice(-3000));
    });
    await check(`${label}: the undo brings the pack back byte for byte`, async () => {
      const back = await adapter.rollback(dir, { sessionId: applied.sessionId });
      assert.notStrictEqual(back.success, false, JSON.stringify(back));
      assert.ok(fs.readFileSync(packFile).equals(original));
      assert.ok(!fs.existsSync(path.join(dir, 'override.cfg')));
    });
  } finally { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
}

(async () => {
  let fixtures = fs.existsSync(FIXTURES) ? JSON.parse(fs.readFileSync(FIXTURES, 'utf8')) : {};
  if (ENGINES && process.env.OT_GODOT_WRITE) {
    fixtures = Object.fromEntries(await Promise.all(Object.keys(VERSIONS).map(async name => [name, await generate(name)])));
    fs.writeFileSync(FIXTURES, JSON.stringify(fixtures, null, 1) + '\n');
  }
  assert.deepStrictEqual(Object.keys(fixtures), Object.keys(VERSIONS));
  await Promise.all(Object.entries(fixtures).map(([name, files]) => version(name, files)));
  await Promise.all(Object.entries(fixtures).map(([name, files]) => version(name, files, true)));

  await check('two packs and a loose file are applied together; a failure in one puts all back', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ot-godot-packs-')), adapter = new GodotAdapter();
    try {
      const scene = text => ({ 'a.tscn': `[gd_scene format=2]\n\n[node name="L" type="Label"]\ntext = "${text}"\n` });
      fs.writeFileSync(path.join(dir, 'a.pck'), pack(scene('Start game'), [1, 3, 5]));
      fs.writeFileSync(path.join(dir, 'b.pck'), pack(scene('Leave the village'), [1, 3, 5]));
      fs.writeFileSync(path.join(dir, 'loose.csv'), 'keys,en\nK,Old harbor\n');
      const before = ['a.pck', 'b.pck', 'loose.csv'].map(name => fs.readFileSync(path.join(dir, name)));
      const { texts } = await adapter.extract(dir, {}), table = new Map(texts.map(text => [text.id, PT[text.original]]));
      assert.strictEqual(texts.length, 3);
      const same = () => ['a.pck', 'b.pck', 'loose.csv'].forEach((name, i) => assert.ok(fs.readFileSync(path.join(dir, name)).equals(before[i]), name));
      const stale = texts.map(text => text.file === 'b.pck' ? { ...text, original: 'Leave the old village' } : text);
      await assert.rejects(() => adapter.apply(dir, stale, table, { sessionId: 'job_packs_1' }));
      same();
      const applied = await adapter.apply(dir, texts, table, { sessionId: 'job_packs_2' });
      assert.deepStrictEqual([applied.success, applied.count], [true, 3], JSON.stringify(applied));
      assert.ok(fs.readFileSync(path.join(dir, 'b.pck')).includes('Sair da vila'));
      await adapter.rollback(dir, { sessionId: 'job_packs_2' });
      same();
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  });
  await check('the scenes the engines saved are really compressed, one per method', () => {
    const methods = Object.values(fixtures).map(files => { const raw = Buffer.from(files['main.scn'], 'base64');
      assert.strictEqual(raw.toString('latin1', 0, 4), 'RSCC'); assert.ok(raw.readUInt32LE(12) / raw.readUInt32LE(8) > 3, 'several blocks'); assert.strictEqual(inflate(raw).length, raw.readUInt32LE(12)); return raw.readUInt32LE(4); });
    assert.deepStrictEqual(methods, [0, 2, 2, 2]);
  });
  await check('compiled scripts of Godot 2 and 3 give their strings, without the ones they only log', () => {
    for (const [name, files] of Object.entries(fixtures)) {
      if (!files['menu.gdc']) continue;
      const { shown, all } = Scripts.stringsOf(Buffer.from(files['menu.gdc'], 'base64'), 'menu.gdc', name);
      assert.deepStrictEqual([[...shown], [...all].sort()], [['Day %d'], ['Day %d', 'Only for the log']], name);
    }
  });

  console.log(`pass=${pass} fail=${fail}`);
  if (fail) process.exitCode = 1;
})().catch(error => { console.error(error); process.exitCode = 1; });
