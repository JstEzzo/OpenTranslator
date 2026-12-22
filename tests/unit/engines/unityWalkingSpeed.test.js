'use strict';
// Audit 2026-12-19: holding Ctrl makes the player walk faster in Unity Mono
// games. The Unity classes here are small stand-ins compiled by the test.
const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs'), os = require('os'), path = require('path');
const { execFileSync } = require('child_process');
const Panel = require('../../../src/services/cheatPanel');
const Speed = require('../../../src/engines/unity/installSpeed');

if (process.platform !== 'win32') { console.log('pass=0 fail=0'); process.exit(0); }
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ot-walk-'));
const framework = path.join(process.env.WINDIR, 'Microsoft.NET', 'Framework64', 'v4.0.30319');
const sha = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const compile = (out, source, refs = []) => {
  const file = path.join(temp, path.basename(out) + '.cs');
  fs.writeFileSync(file, source);
  execFileSync(path.join(framework, 'csc.exe'), ['/nologo', '/target:library', '/out:' + out, ...refs.map(r => '/r:' + r), file], { encoding: 'utf8' });
};
const UNITY = `namespace UnityEngine {
  public struct Vector2 { public float x, y; public Vector2(float a, float b) { x = a; y = b; } }
  public struct Vector3 { public float x, y, z; public Vector3(float a, float b, float c) { x = a; y = b; z = c; } }
  public static class Application { public static bool isFocused { get { return true; } } } }`;
const PHYSICS = `namespace UnityEngine { public class Rigidbody2D { public Vector2 position { get; set; }
  public void MovePosition(Vector2 p) { position = p; } } }`;
const mover = (name, user) => `public class ${name} { public UnityEngine.Rigidbody2D body = new UnityEngine.Rigidbody2D();
  public void Step() { var p = body.position; body.MovePosition(new UnityEngine.Vector2(p.x + 1f, p.y)); } }
  public class ${user} { public ${name} m = new ${name}(); public void Go() { m.Step(); } }`;
let count = 0;
function game(source) {
  const dir = path.join(temp, 'game' + ++count), managed = path.join(dir, 'Game_Data', 'Managed');
  fs.mkdirSync(managed, { recursive: true });
  fs.copyFileSync(path.join(framework, 'mscorlib.dll'), path.join(managed, 'mscorlib.dll'));
  const core = path.join(managed, 'UnityEngine.CoreModule.dll'), physics = path.join(managed, 'UnityEngine.Physics2DModule.dll');
  compile(core, UNITY); compile(physics, PHYSICS, [core]);
  compile(path.join(managed, 'Assembly-CSharp.dll'), source, [core, physics]);
  return { dir, managed, assembly: path.join(managed, 'Assembly-CSharp.dll') };
}
let pass = 0, fail = 0;
const check = (name, fn) => { try { fn(); pass++; console.log('  ok   ' + name); } catch (e) { fail++; console.log('  FAIL ' + name + '\n       ' + e.message); } };

const one = game(mover('Walker', 'CharacterView_Protagonist') + mover('Crate', 'Conveyor'));
const before = sha(one.assembly);
check('only the movement used by the player is chosen', () => {
  const done = Panel.run(one.dir, 'install', { speed: '3' });
  assert.strictEqual(done.ok, true, JSON.stringify(done));
  assert.strictEqual(done.engine, 'unity');
  assert.deepStrictEqual(done.status.sites, ['Walker::Step']);
  assert.strictEqual(done.status.speed, 3);
});
check('Ctrl multiplies the step, + and - change it within the limits, and other objects keep their speed', () => {
  const script = path.join(temp, 'walk.ps1');
  fs.writeFileSync(script, `param($dir)
    foreach ($n in 'UnityEngine.CoreModule','UnityEngine.Physics2DModule','OpenTranslatorSpeed','Assembly-CSharp') { [void][Reflection.Assembly]::LoadFrom("$dir\\$n.dll") }
    $script:down = @()
    [OpenTranslatorSpeed]::Pressed = [Func[int,bool]]{ param($k) $script:down -contains $k }
    function Walk($o, $keys) { $script:down = $keys; $x = $o.body.position.x; $o.Step(); $o.body.position.x - $x }
    $w = New-Object Walker; $c = New-Object Crate
    $r = @((Walk $w @()), (Walk $w @(17)), (Walk $c @(17)), (Walk $w @(17,0xBB)), (Walk $w @(17,0xBB)), (Walk $w @(17)))
    foreach ($i in 1..5) { [void](Walk $w @(17,0xBB)); [void](Walk $w @(17)) }
    $r += Walk $w @(17); [void](Walk $w @(17,0xBD)); $r += Walk $w @(17); $r += Walk $w @(0xBB)
    $r -join ' '`);
  const out = execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, one.managed], { encoding: 'utf8' }).trim().replace(/,/g, '.');
  assert.strictEqual(out, '1 3 1 3.5 3.5 3.5 4 3.5 1');
  assert.strictEqual(Panel.run(one.dir, 'status').speed, 3.5, 'the choice is kept');
});
check('verify knows the change; installing again changes nothing', () => {
  assert.strictEqual(Speed.explains(one.assembly, before), true);
  assert.strictEqual(Speed.explains(one.assembly, 'f'.repeat(64)), false);
  const now = sha(one.assembly);
  Panel.run(one.dir, 'install', { speed: 2 });
  assert.strictEqual(sha(one.assembly), now);
  assert.strictEqual(Panel.run(one.dir, 'status').speed, 2);
  assert.throws(() => Panel.run(one.dir, 'install', { speed: 9 }), /between/);
  const said = execFileSync(process.execPath, [path.join(__dirname, '../../../src/cli/main.js'), 'cheats', '--game', one.dir, '--action', 'install', '--speed', '2.5'],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  assert.strictEqual(JSON.parse(said).speed, 2.5, 'the command takes --speed');
});
check('a running game is left alone; removing brings the same file back', () => {
  assert.strictEqual(Panel.run(one.dir, 'remove', { running: () => [1] }).status, 'GAME_RUNNING');
  assert.strictEqual(Panel.run(one.dir, 'remove').ok, true);
  assert.strictEqual(sha(one.assembly), before);
  assert.deepStrictEqual(fs.readdirSync(one.managed).filter(f => /OpenTranslator|tmp/.test(f)), []);
});
check('a file changed since is not overwritten; a restored one is cleaned up', () => {
  Panel.run(one.dir, 'install');
  const original = path.join(one.managed, 'OpenTranslatorSpeed.original'), first = fs.readFileSync(original);
  fs.appendFileSync(one.assembly, 'x');
  assert.strictEqual(Panel.run(one.dir, 'remove').ok, false);
  assert.strictEqual(Speed.explains(one.assembly, before), false);
  fs.writeFileSync(one.assembly, first);
  Speed.afterRestore(one.dir);
  assert.strictEqual(fs.existsSync(original), false);
  assert.strictEqual(Panel.run(one.dir, 'status').installed, false);
});
check('a game where the player is not found is not changed; IL2CPP is not supported', () => {
  const other = game(mover('Crate', 'Conveyor') + mover('Door', 'Switch')), was = sha(other.assembly);
  const refused = Panel.run(other.dir, 'install');
  assert.strictEqual(refused.ok, false); assert.strictEqual(refused.reason, 'NO_PLAYER_MOVEMENT');
  assert.strictEqual(sha(other.assembly), was);
  fs.writeFileSync(path.join(other.dir, 'GameAssembly.dll'), '');
  assert.strictEqual(Panel.run(other.dir, 'status').ok, false);
});
fs.rmSync(temp, { recursive: true, force: true });
console.log(`pass=${pass} fail=${fail}`);
process.exitCode = fail ? 1 : 0;
