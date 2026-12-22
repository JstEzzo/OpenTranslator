'use strict';
// Audit 2026-12-19: a Godot 4 game kept its story in its own JSON files and its
// menus in scripts; 29 of some 4,000 texts were found. Synthetic pack only.
// With OT_GODOT_EXE (a Godot 4 release executable) the engine itself is run.
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const { createHash } = require('crypto');
const zlib = require('zlib');
const { execFileSync } = require('child_process');
const GodotAdapter = require('../../../src/engines/godot/godotAdapter');
const Scripts = require('../../../src/engines/godot/godotScriptStrings');
const Runtime = require('../../../src/engines/godot/godotRuntimeLayer');

let pass = 0, fail = 0;
async function check(name, fn) {
  try { await fn(); pass++; console.log('  ok  ', name); } catch (error) { fail++; console.error('FAIL', name, error); }
}

function pack(files) {
  const names = Object.keys(files), u32 = n => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; }, u64 = n => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b; };
  const name = file => { const raw = Buffer.from('res://' + file); return Buffer.concat([raw, Buffer.alloc((4 - raw.length % 4) % 4)]); };
  const body = names.map(file => Buffer.from(files[file]));
  const directorySize = 4 + names.reduce((sum, file) => sum + 4 + name(file).length + 36, 0);
  const base = 96 + directorySize;
  let offset = 0;
  const entries = names.map((file, i) => {
    const row = Buffer.concat([u32(name(file).length), name(file), u64(offset), u64(body[i].length), createHash('md5').update(body[i]).digest(), u32(0)]);
    offset += body[i].length;
    return row;
  });
  return Buffer.concat([Buffer.from('GDPC'), u32(2), u32(4), u32(Number(process.env.OT_GODOT_MINOR || 4)), u32(0), u32(0), u64(base), Buffer.alloc(64), u32(names.length), ...entries, ...body]);
}

const STORY = { _note: 'Written for the team only', start: 'intro', nodes: { intro: { lines: [
  { speaker: 'guide', pose: 'Idle Loop', if: 'Gold >= 3', text: 'Welcome to the harbor.' },
  { speaker: 'guide', text: 'North gate', image: 'res://cg/one two.png' },
  { name: 'Old sailor', text: 'The tide is [i]late[/i] today.' },
  { text: 'locked_door' },
] }, shop: { popup: { title: 'New place', text: 'The shop is open.' }, name: 'Shop' } } };
const SCRIPT = `extends Control
func _ready() -> void:
	print("Debug line for developers")
	var day := Label.new()
	day.text = "Day %d" % 3
	add_child(day)
	var fixed := Label.new()
	if "auto_translate_mode" in fixed:
		fixed.set("auto_translate_mode", 2)
	else:
		fixed.set("auto_translate", false)
	fixed.text = "Gold: %d of %d" % [4, 9]
	add_child(fixed)
	var start := Button.new()
	start.text = "Start game"
	add_child(start)
	if "North gate" == "x":
		pass
	var story = JSON.parse_string(FileAccess.get_file_as_string("res://story/harbor.json"))
	await get_tree().create_timer(3.5).timeout
	var out := FileAccess.open(OS.get_executable_path().get_base_dir().path_join("seen.json"), FileAccess.WRITE)
	out.store_string(JSON.stringify([day.tr(day.text), fixed.text, start.tr(start.text), story.nodes.intro.lines[0].text]))
	out.close()
	get_tree().quit()
`;
const FILES = {
  'project.godot': 'config_version=5\n[application]\nconfig/name="OT test"\nrun/main_scene="res://main.tscn"\n',
  'main.tscn': '[gd_scene load_steps=2 format=3]\n[ext_resource type="Script" path="res://main.gd" id="1"]\n[node name="Main" type="Control"]\nscript = ExtResource("1")\n',
  'main.gd': SCRIPT, 'story/harbor.json': JSON.stringify(STORY, null, '\t'), 'assets/rig.json': '{"bones":["Left Arm"],"scale":1.0}',
};
const PT = { 'Welcome to the harbor.': 'Bem-vindo ao porto.', 'Day %d': 'Dia %d', 'Gold: %d of %d': 'Ouro: %d de %d', 'Start game': 'Iniciar jogo' };
function game() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ot-godot-json-'));
  fs.writeFileSync(path.join(dir, 'game.pck'), pack(FILES));
  return dir;
}
const translated = texts => new Map(texts.filter(text => PT[text.original]).map(text => [text.id, PT[text.original]]));

(async () => {
  const dir = game(), adapter = new GodotAdapter(), original = fs.readFileSync(path.join(dir, 'game.pck'));
  let texts, applied;
  try {
    await check('dialogue fields are read; conditions, poses, files and notes are not', async () => {
      const result = await adapter.extract(dir, {});
      assert.strictEqual(result.success, true, JSON.stringify(result));
      texts = result.texts;
      assert.deepStrictEqual(texts.filter(t => t.format === 'godot_pck_dialogue_json').map(t => t.original),
        ['Welcome to the harbor.', 'Old sailor', 'The tide is [i]late[/i] today.', 'New place', 'The shop is open.']);
    });
    await check('script text, and a value the scripts also use, go to the runtime layer; log lines do not', () => {
      const layer = texts.filter(t => t.format === 'godot_runtime').map(t => t.original);
      for (const text of ['Day %d', 'Gold: %d of %d', 'Start game', 'North gate']) assert.ok(layer.includes(text), text + ' in ' + layer);
      assert.ok(!layer.some(text => /Debug|res:|Gold >=|locked|team only/.test(text)), String(layer));
    });
    await check('applying changes only those values and installs the layer', async () => {
      applied = await adapter.apply(dir, texts, translated(texts), { sessionId: 'job_godot_json_1', cheats: false });
      assert.strictEqual(applied.success, true, JSON.stringify(applied));
      assert.strictEqual(applied.count, 4);
      const now = (await adapter.extract(dir, { verifyTargetLocale: true })).texts;
      assert.deepStrictEqual(new Set(now.map(t => t.id)), new Set(texts.map(t => t.id)));
      for (const text of texts) assert.strictEqual(now.find(t => t.id === text.id).original, PT[text.original] || text.original);
      const raw = fs.readFileSync(path.join(dir, 'game.pck')).toString('utf8');
      const last = raw.slice(raw.lastIndexOf('{\n\t"_note"'));
      const expected = structuredClone(STORY); expected.nodes.intro.lines[0].text = 'Bem-vindo ao porto.';
      assert.strictEqual(last, JSON.stringify(expected, null, '\t'));
    });
    await check('the engine shows the dialogue, the menu and the filled-in templates translated', () => {
      if (!process.env.OT_GODOT_EXE) return console.log('       (sem OT_GODOT_EXE: motor nao executado)');
      fs.copyFileSync(process.env.OT_GODOT_EXE, path.join(dir, 'game.exe'));
      const log = execFileSync(path.join(dir, 'game.exe'), ['--headless'], { cwd: dir, encoding: 'utf8', timeout: 60000 });
      assert.ok(!/SCRIPT ERROR|Parse Error/.test(log), log);
      const seen = JSON.parse(fs.readFileSync(path.join(dir, 'seen.json'), 'utf8'));
      assert.deepStrictEqual(seen, ['Dia 3', 'Ouro: 4 de 9', 'Iniciar jogo', 'Bem-vindo ao porto.']);
      fs.rmSync(path.join(dir, 'game.exe'));
    });
    await check('the undo brings the pack back and removes the layer', async () => {
      const back = await adapter.rollback(dir, { sessionId: applied.sessionId });
      assert.notStrictEqual(back.success, false, JSON.stringify(back));
      assert.ok(fs.readFileSync(path.join(dir, 'game.pck')).equals(original));
      assert.ok(!fs.existsSync(path.join(dir, Runtime.FOLDER)) && !fs.existsSync(path.join(dir, 'override.cfg')));
    });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }

  await check('a compiled script gives its strings, without the ones it only logs', () => {
    const u32 = n => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; };
    const name = text => Buffer.concat([u32(text.length), ...[...text].map(c => Buffer.from(u32(c.codePointAt(0)).map(x => x ^ 0xb6)))]);
    const string = text => { const raw = Buffer.from(text); return Buffer.concat([u32(4), u32(raw.length), raw, Buffer.alloc((4 - raw.length % 4) % 4)]); };
    const indexed = (type, index) => Buffer.concat([u32((index << 8 | type | 0x80) >>> 0), u32(1)]), plain = type => Buffer.concat([Buffer.from([type]), u32(1)]);
    const tokens = [indexed(2, 0), plain(77), indexed(3, 0), plain(78), indexed(2, 1), plain(28), indexed(3, 1)];
    for (const spare of [0, 4]) {
      const body = Buffer.concat([u32(2), u32(2), u32(0), Buffer.alloc(spare), u32(tokens.length), name('print'), name('label'), string('Only for the log'), string('Open the door'), ...tokens]);
      const file = Buffer.concat([Buffer.from('GDSC'), u32(spare ? 100 : 101), u32(body.length), zlib.zstdCompressSync(body)]);
      const found = Scripts.stringsOf(file, 'a.gdc');
      assert.deepStrictEqual([...found.shown], ['Open the door']);
      assert.ok(found.all.has('Open the door'));
    }
  });

  console.log(`pass=${pass} fail=${fail}`);
  if (fail) process.exitCode = 1;
})();
