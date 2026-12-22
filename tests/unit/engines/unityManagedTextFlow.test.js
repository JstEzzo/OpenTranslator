'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const root = path.resolve(__dirname, '../../..');
fs.mkdirSync(path.join(root, 'scratch'), { recursive: true });
const folder =fs.mkdtempSync(path.join(root, 'scratch', 'unity-managed-flow-'));
const bridge = path.join(root, 'src/engines/unity/cecil_bridge.ps1');
const compiler = path.join(process.env.WINDIR || 'C:/Windows', 'Microsoft.NET/Framework64/v4.0.30319/csc.exe');
let passed = 0;
function run(file, args, expected = 0) {
  const result = spawnSync(file, args, { encoding: 'utf8', windowsHide: true, timeout: 30000 });
  assert.ifError(result.error);
  if (expected === 0) assert.strictEqual(result.status, 0, result.stderr || result.stdout);
  else assert.notStrictEqual(result.status, 0);
}
try {
  for (const name of ['ForestDialog', 'SpaceDialog']) {
    const source = path.join(folder, name + '.cs');
    const assembly = path.join(folder, name + '.dll');
    const output = path.join(folder, name + '.json');
    const payload = path.join(folder, name + '-edits.json');
    fs.writeFileSync(source, [
      'namespace UnityEngine.UI { public class Text { public string text {get;set;} } }',
      'public class ' + name + ' {',
      ' public UnityEngine.UI.Text label = new UnityEngine.UI.Text(); public string scene;',
      ' public void Show(string words) { label.text = words; }',
      ' public void DualUse(string words) { scene = words; label.text = words; }',
      ' public void Show(int speaker, string words) { string local = words; Show(local); }',
      ' public void Start() { Show(1, "Welcome to our village!"); scene = "Internal Scene Key";',
      ' DualUse("Scene With Words");',
      ' System.Console.WriteLine("Diagnostic logging message."); }',
      ' public class Routine { public void Next(' + name + ' owner) { owner.Show("Another visible line."); } }',
      '}'
    ].join('\n'));
    run(compiler, ['/nologo', '/target:library', '/out:' + assembly, source]);
    const args = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', bridge, '-AssemblyPath', assembly];
    run('powershell.exe', [...args, '-Mode', 'extract', '-OutputFile', output]);
    const extracted = JSON.parse(fs.readFileSync(output, 'utf8').replace(/^\uFEFF/, ''));
    assert.deepStrictEqual(extracted.texts.map(row => row.original).sort(),
      ['Another visible line.', 'Welcome to our village!']);
    const edits = extracted.texts.map(row => ({ ...row, translation:
      row.original === 'Another visible line.' ? 'Outra fala visível.' : 'Bem-vindo à nossa aldeia!' }));
    fs.writeFileSync(payload, JSON.stringify({ items: edits }));
    run('powershell.exe', [...args, '-Mode', 'inject', '-PayloadFile', payload]);
    run('powershell.exe', [...args, '-Mode', 'extract', '-OutputFile', output]);
    const after = JSON.parse(fs.readFileSync(output, 'utf8').replace(/^\uFEFF/, ''));
    assert.deepStrictEqual(after.texts.map(row => [row.id, row.original]).sort(),
      edits.map(row => [row.id, row.translation]).sort());
    const saved = fs.readFileSync(assembly);
    run('powershell.exe', [...args, '-Mode', 'inject', '-PayloadFile', payload], 1);
    assert.deepStrictEqual(fs.readFileSync(assembly), saved);
    passed++;
  }
  console.log('pass=' + passed + ' fail=0');
} catch (error) {
  console.error(error);
  console.log('pass=' + passed + ' fail=1');
  process.exitCode = 1;
} finally {
  fs.rmSync(folder, { recursive: true, force: true });
}
