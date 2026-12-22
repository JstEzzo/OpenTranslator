'use strict';
// Audit 2026-12-22: a string field of a game script is translated only when the
// game's code sends it to a text component and never uses it as a key.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const root = path.resolve(__dirname, '../../..');
fs.mkdirSync(path.join(root, 'scratch'), { recursive: true });
const folder = fs.mkdtempSync(path.join(root, 'scratch', 'unity-display-fields-'));
const compiler = path.join(process.env.WINDIR || 'C:/Windows', 'Microsoft.NET/Framework64/v4.0.30319/csc.exe');
const run = (file, args) => {
  const result = spawnSync(file, args, { encoding: 'utf8', windowsHide: true, timeout: 60000 });
  assert.ifError(result.error);
  assert.strictEqual(result.status, 0, result.stderr || result.stdout);
};
try {
  const source = path.join(folder, 'Game.cs'), assembly = path.join(folder, 'Game.dll'), output = path.join(folder, 'out.json');
  fs.writeFileSync(source, `
namespace TMPro { public class TMP_Text { public string text {get;set;} } }
public class Item { public string title; public string guarded; public string key; public string both; public string saved;
  public string copied; public string returned; public string unused; public string upper; }
public class Weapon : Item { }
public class Save { public string name; }
public class Panel {
  public TMPro.TMP_Text label = new TMPro.TMP_Text(); public string header; public Save save = new Save();
  public System.Collections.Generic.Dictionary<string, int> map = new System.Collections.Generic.Dictionary<string, int>();
  void Put(string words) { label.text = words; }
  public void Show(Item item) {
    label.text = item.title + "!";
    if (!string.IsNullOrEmpty(item.guarded)) Put(item.guarded);
    label.text = item.upper.ToUpper();
    label.text = item.both; if (item.both == "Sword") map[item.key] = 1;
    label.text = item.saved; save.name = item.saved;
    header = item.copied; label.text = header;
    label.text = item.returned;
  }
  public string Name(Item item) { return item.returned; }
}`);
  run(compiler, ['/nologo', '/target:library', '/out:' + assembly, source]);
  run('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(root, 'src/engines/unity/cecil_bridge.ps1'),
    '-AssemblyPath', assembly, '-Mode', 'extract', '-OutputFile', output]);
  const { displayFields, keyFields } = JSON.parse(fs.readFileSync(output, 'utf8').replace(/^\uFEFF/, ''));
  const expected = ['copied', 'guarded', 'title', 'upper'];
  assert.deepStrictEqual(displayFields, ['Item', 'Weapon'].flatMap(t => expected.map(f => `${t}::${f}`)).concat('Panel::header').sort());
  // `both` is compared with a fixed text and `key` looks up a dictionary.
  assert.deepStrictEqual(keyFields, ['Item::both', 'Item::key', 'Weapon::both', 'Weapon::key']);
  console.log('pass=1 fail=0');
} catch (error) {
  console.error(error);
  console.log('pass=0 fail=1');
  process.exitCode = 1;
} finally {
  fs.rmSync(folder, { recursive: true, force: true });
}
