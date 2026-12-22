'use strict';
// The Ren'Py buttons (pack, extract, decompile) on invented files, through the
// same operations the screen calls. An older copy of the tools used to be
// picked first: packing always failed but was announced as done, and
// decompiling was refused for an option neither copy knows.
const fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert');
const { spawnSync } = require('child_process');
global.log = global.log || (() => {});
const { handlers } = require('../../../src/services/rpcHandlers');
const python = path.join(global.ROOT, 'resources/renpy/python/python.exe');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ot renpy tools '));
const call = (name, args) => Promise.resolve(handlers[name](args)).catch(error => ({ ok: false, error: error.message }));
let pass = 0, fail = 0;
async function test(name, run) { try { await run(); pass++; console.log('  ok   ' + name); } catch (e) { fail++; console.error('  FAIL ' + name, e); } }

(async () => {
  const input = path.join(temp, 'a=b', 'in');
  fs.mkdirSync(path.join(input, 'sub'), { recursive: true });
  fs.writeFileSync(path.join(input, 'one.txt'), 'um');
  fs.writeFileSync(path.join(input, 'sub', 'dois ç.txt'), 'dois');
  await test('a packed folder comes back byte for byte', async () => {
    const archive = path.join(temp, 'made.rpa'), out = path.join(temp, 'out');
    const packed = await call('packRpa', { inputDir: input, outputPath: archive });
    assert.notStrictEqual(packed.ok, false, JSON.stringify(packed));
    assert.ok(fs.existsSync(archive));
    const back = await call('extractRpa', { rpaPath: archive, outputDir: out });
    assert.notStrictEqual(back.ok, false, JSON.stringify(back));
    assert.strictEqual(fs.readFileSync(path.join(out, 'one.txt'), 'utf8'), 'um');
    assert.strictEqual(fs.readFileSync(path.join(out, 'sub', 'dois ç.txt'), 'utf8'), 'dois');
  });
  await test('a pack that cannot be saved is a failure', async () => {
    const result = await call('packRpa', { inputDir: input, outputPath: path.join(temp, 'missing', 'x.rpa') });
    assert.strictEqual(result.ok, false);
  });
  // A script with one "return", stored the way Ren'Py 8 stores it.
  const script = path.join(temp, 'story.rpyc');
  const made = spawnSync(python, ['-c', `
import sys,types,pickle,zlib,struct
for n in ('renpy','renpy.ast'): sys.modules[n]=types.ModuleType(n)
class Return: pass
Return.__module__='renpy.ast'; Return.__qualname__='Return'; sys.modules['renpy.ast'].Return=Return
r=Return(); r.expression=None; r.linenumber=1; r.filename='story.rpy'; r.next=None; r.name=('story.rpy',1,1)
d=zlib.compress(pickle.dumps(({'version':1,'key':'k'},[r]),2))
open(sys.argv[1],'wb').write(b'RENPY RPC2'+struct.pack('<III',1,34,len(d))+struct.pack('<III',0,0,0)+d)`, script], { encoding: 'utf8' });
  assert.strictEqual(made.status, 0, made.stderr);
  await test('a compiled script is decompiled beside the original', async () => {
    const result = await call('decompileRpyc', { filePath: script });
    assert.notStrictEqual(result.ok, false, JSON.stringify(result));
    assert.match(fs.readFileSync(path.join(temp, 'story.rpy'), 'utf8'), /return/);
  });
  await test('a chosen output folder receives the script', async () => {
    const out = path.join(temp, 'scripts');
    const result = await call('decompileRpyc', { filePath: script, outputDir: out });
    assert.notStrictEqual(result.ok, false, JSON.stringify(result));
    assert.ok(fs.existsSync(path.join(out, 'story.rpy')));
  });
  await test('a broken script is a failure', async () => {
    const broken = path.join(temp, 'broken.rpyc'); fs.writeFileSync(broken, 'not a script');
    assert.strictEqual((await call('decompileRpyc', { filePath: broken })).ok, false);
  });
  fs.rmSync(temp, { recursive: true, force: true });
  console.log(`pass=${pass} fail=${fail}`);
  process.exit(fail ? 1 : 0);
})();
