'use strict';
// The current guides must not name files, commands or operations that do not exist.
// Dated audits and historical records are left out: they describe an earlier state.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '../../..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const list = dir => fs.readdirSync(path.join(root, dir)).filter(name => name.endsWith('.md')).map(name => dir + '/' + name);
let pass = 0;

const guides = ['README.md', 'AGENTS.md', ...list('docs'), ...list('docs/user'), ...list('docs/architecture'), 'docs/engines/ENGINE_SUPPORT_MATRIX.md', 'docs/engines/GODOT_VERSOES.md', 'docs/engines/OPENTRANSLATOR_CLI.md'];

// 1. Relative links open a file that exists.
const broken = [];
for (const file of guides) {
  for (const [, target] of read(file).matchAll(/\]\((?!https?:|#|mailto:)([^)#\s]+)[^)]*\)/g)) {
    if (!fs.existsSync(path.resolve(root, path.dirname(file), decodeURIComponent(target)))) broken.push(file + ' -> ' + target);
  }
}
assert.deepStrictEqual(broken, [], 'Broken links in the guides');
pass++;

// 2. "node some/file.js" and "npm run x" can be run.
const scripts = JSON.parse(read('package.json')).scripts;
const missing = [];
for (const file of guides) {
  const text = read(file);
  for (const [, script] of text.matchAll(/npm run ([\w:-]+)/g)) if (!scripts[script]) missing.push(file + ' -> npm run ' + script);
  for (const [, target] of text.matchAll(/node(?:\.exe)? (?:--[^\s`]+ )*((?:src|tools|tests|docs)\/[\w./-]+\.js)/g)) {
    if (!fs.existsSync(path.join(root, target))) missing.push(file + ' -> ' + target);
  }
}
assert.deepStrictEqual(missing, [], 'Commands in the guides that cannot run');
pass++;

// 3. The RPC reference lists exactly the operations the application has.
const { handlers } = require('../../../src/services/rpcHandlers.js');
const real = Object.keys(handlers).filter(name => typeof handlers[name] === 'function').sort();
const listed = [...read('docs/REFERENCIA-RPC.md').matchAll(/^\| `([\w$]+)` \|/gm)].map(match => match[1]).sort();
assert.deepStrictEqual(listed, real, 'docs/REFERENCIA-RPC.md is out of date');
pass++;

// 4. The engine table shows the same status as the compatibility tab.
const { profiles } = require('../../../config/engineCompatibility.json');
const count = (items, status) => items.filter(item => item === status).length;
const table = [...read('docs/engines/ENGINE_SUPPORT_MATRIX.md').matchAll(/^\|[^|]+\|[^\n]*\| (PARTIAL|INCOMPLETE) \|/gm)].map(match => match[1]);
assert.strictEqual(table.length, profiles.length);
for (const status of ['PARTIAL', 'INCOMPLETE']) assert.strictEqual(count(table, status), count(profiles.map(profile => profile.status), status), status);
pass++;

// 5. docs/ARQUIVOS.md, the owner's main guide, has one entry per project file and none for a file that is gone.
// Third-party libraries are described there by package, so they are left out here.
const { execFileSync, spawnSync } = require('child_process');
const thirdParty = /^(node_modules|third-party)\/|site-packages\/|^resources\/renpy\/(python|unrpyc_v2)\/|^loaders\//;
const tracked = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8', maxBuffer: 64e6 })
  .split('\0').filter(file => file && fs.existsSync(path.join(root, file)));
const mapped = new Set();
let folder = null;
for (const line of read('docs/ARQUIVOS.md').split(/\r?\n/)) {
  if (line.startsWith('## ')) folder = null;
  const section = line.match(/^### `([^`]+)`/);
  if (section) folder = section[1] === 'OpenTranslator' ? '' : section[1] + '/';
  const entry = line.match(/^\*\*`([^`]+)`\*\*/);
  if (entry && folder !== null) mapped.add(folder + entry[1]);
  const loader = line.match(/^\| `([^`]+)` \|/);
  if (loader && folder === 'loaders/') mapped.add(folder + loader[1]);
}
const wanted = tracked.filter(file => !thirdParty.test(file) || file.startsWith('loaders/'));
assert.deepStrictEqual(wanted.filter(file => !mapped.has(file)), [], 'Files with no entry in docs/ARQUIVOS.md: add one before creating a file');
// Files git ignores exist only on the owner's computer: a clean clone does not have them.
const absent = [...mapped].filter(file => !fs.existsSync(path.join(root, file)));
const ignored = new Set((spawnSync('git', ['check-ignore', '-z', '--stdin'], { cwd: root, input: absent.join('\0'), encoding: 'utf8' }).stdout || '').split('\0'));
assert.deepStrictEqual(absent.filter(file => !ignored.has(file)), [], 'docs/ARQUIVOS.md describes files that no longer exist');
pass++;

console.log(`pass=${pass} fail=0`);
process.exit(0);
