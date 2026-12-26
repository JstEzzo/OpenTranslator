'use strict';
// The catalog must notice each kind of mistake that a guide written by hand had.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { relations, check, projectFiles, CATALOG } = require('../../../tools/fileCatalog.js');
let pass = 0;
const test = (name, run) => { run(); pass++; console.log('  ok ' + name); };

const sources = {
  'src/a.js': "const b = require('./b');\n// require('./c')\nrun(path.join(root, 'tools', 'd.py'));",
  'src/b.js': '', 'src/c.js': '', 'tools/d.py': 'import e\n', 'tools/e.py': '',
  'ui/app/texts.js': '', 'tests/x.test.py': "open(root / 'texts.json'); log('texts.js')",
  'config/list.json': '["src/b.js", "src/c.js"]', 'src/one/same.js': '', 'src/two/same.js': '', 'src/f.js': "load('same.js')"
};
const { kids, parents } = relations(Object.keys(sources), file => sources[file]);
test('links come from real paths, and every link has two sides', () => {
  assert.deepStrictEqual([...kids.get('src/a.js')].sort(), ['src/b.js', 'tools/d.py']);
  assert.deepStrictEqual([...kids.get('tools/d.py')], ['tools/e.py']);
  assert.deepStrictEqual([...kids.get('config/list.json')], ['src/b.js', 'src/c.js']);
  for (const [file, set] of kids) for (const kid of set) assert(parents.get(kid).includes(file));
});
test('texts.json is not texts.js, and a name two files share proves nothing', () => {
  assert.deepStrictEqual([...kids.get('tests/x.test.py')], []);
  assert.deepStrictEqual([...kids.get('src/f.js')], []);
});

const files = projectFiles();
const text = fs.readFileSync(path.join(__dirname, '../../..', CATALOG), 'utf8').replace(/\r\n/g, '\n');
const says = (changed, expected, list = files) => {
  assert.notStrictEqual(changed, text, 'the test changed nothing');
  assert(check(changed, list).some(item => item.includes(expected)), expected);
};
const card = file => { const from = text.indexOf('**`' + file + '`**'); return text.slice(from, text.indexOf('\n\n', from) + 2); };
test('the catalog of this project is current', () => assert.deepStrictEqual(check(text, files), []));
test('a stale count, a one-sided link, a repeated line, card or file is noticed', () => {
  says(text.replace(/\*\*(\d+)\*\* \|/, (all, count) => `**${Number(count) + 1}** |`), 'out of date');
  says(text.replace(card('src/cli/main.js'), card('src/cli/main.js').replace(/^Filhos: .*$/m, 'Filhos: nenhum.')), 'out of date');
  says(text.replace(/^(\| `data\/update-check\.json` .*\n)/m, '$1$1'), 'repeated line');
  says(text.replace(card('src/cli/main.js'), card('src/cli/main.js').repeat(2)), 'two cards');
  says(text.replace(card('src/cli/main.js'), ''), 'no card for src/cli/main.js');
  says(text.replace(card('src/cli/main.js'), card('src/cli/main.js').replace(/^Serve para: .*$/m, 'Serve para: ESCREVA AQUI  ')), 'write "Serve para"');
  assert(check(text, files.filter(file => file !== 'server.js')).includes('card for a file that is gone: server.js'));
});
console.log(`pass=${pass} fail=0`);
