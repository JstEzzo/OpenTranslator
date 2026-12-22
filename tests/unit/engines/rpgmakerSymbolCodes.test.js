'use strict';
// Audit 2026-12-10: RPG Maker MV/MZ symbol codes (\{ \} \! \| \^ \> \< \$)
// went to the translation services unprotected; on a real MZ game 184 of them
// were lost and one came back as "{}" plus a line break inside a 401 line.
// Synthetic strings and a synthetic data folder only.
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const CodeProtector = require('../../../src/core/quality/codeProtector');
const native = require('../../../src/engines/rpgmaker/nativeTextData');

let pass = 0, fail = 0;
function check(name, fn) {
  try { fn(); pass++; console.log('  ok  ', name); } catch (error) { fail++; console.error('FAIL', name, error); }
}
const B = String.fromCharCode(92);

check('every symbol code is protected and restored', () => {
  const source = B + '{Big!' + B + '} small' + B + '! wait' + B + '| pause' + B + '^ go' + B + '>fast' + B + '< gold' + B + '$';
  const p = new CodeProtector().protect(source, 'rpgmaker');
  assert.strictEqual(p.tokens.length, 8, p.protectedText);
  assert.ok(!p.protectedText.includes(B), 'no backslash reaches the service: ' + p.protectedText);
  const restored = new CodeProtector().restore(p.protectedText, p.tokens);
  assert.ok(restored.valid);
  assert.strictEqual(restored.restoredText, source);
});

check('a service that drops a symbol code is caught', () => {
  const p = new CodeProtector().protect(B + '{Hello!', 'rpgmaker');
  const restored = new CodeProtector().restore('Olá!', p.tokens);
  assert.strictEqual(restored.valid, false);
});

check('existing codes keep working next to the new ones', () => {
  const source = B + 'C[2]' + B + '{Ghost' + B + 'C[0]' + B + '}';
  const p = new CodeProtector().protect(source, 'rpgmaker');
  assert.deepStrictEqual(p.tokens.map(t => t.raw), [B + 'C[2]', B + 'C[0]', B + '{', B + '}']);
});

check('a line break in the answer never ends up inside a message line', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ot-rpgm-symbol-'));
  try {
    const data = path.join(dir, 'data');
    fs.mkdirSync(data);
    fs.writeFileSync(path.join(data, 'System.json'), JSON.stringify({ gameTitle: '' }));
    const lines = [B + '{Good morning, everyone!', 'See you later!'];
    fs.writeFileSync(path.join(data, 'Map001.json'), JSON.stringify({ displayName: '', events: [null, { pages: [{ list: [
      { code: 101, indent: 0, parameters: ['', 0, 0, 2, ''] },
      { code: 401, indent: 0, parameters: [lines[0]] },
      { code: 401, indent: 0, parameters: [lines[1]] },
      { code: 0, indent: 0, parameters: [] },
    ] }] }] }));
    const { texts } = native.extract(dir, { dataDir: data });
    const block = texts.find(t => t.nativeKind === 'messageBlock');
    native.apply(dir, [block], new Map([[block.id, B + '{Bom dia,\npessoal! Até\nmais tarde!']]));
    const written = JSON.parse(fs.readFileSync(path.join(data, 'Map001.json'), 'utf8')).events[1].pages[0].list;
    const out = [written[1].parameters[0], written[2].parameters[0]];
    assert.ok(out.every(line => !line.includes('\n')), JSON.stringify(out));
    assert.ok(out[0].startsWith(B + '{'), JSON.stringify(out));
    assert.strictEqual(out.join(' '), B + '{Bom dia, pessoal! Até mais tarde!');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

console.log(`pass=${pass} fail=${fail}`);
if (fail) process.exitCode = 1;
