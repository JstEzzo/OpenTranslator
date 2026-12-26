'use strict';
// Keeps docs/ARQUIVOS-CATALOGO.md true. A person writes "Serve para", "Como funciona"
// and "Situação"; this script writes parents, children, tests, warnings and counts.
//   node tools/fileCatalog.js          update the catalog
//   node tools/fileCatalog.js --check  only say what is out of date
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const P = path.posix;
const root = path.join(__dirname, '..');
const CATALOG = 'docs/ARQUIVOS-CATALOGO.md';
const TODO = 'ESCREVA AQUI';
const MANY_PARENTS = 15;

// Libraries of other authors are described by package at the end of the catalog.
const THIRD_PARTY = /^(node_modules|third-party)\/|site-packages\/|^resources\/renpy\/(python|unrpyc_v2)\//;
const CODE = /\.(js|py|ps1|cs|csproj|html|css|cmd|yml|json)$/;
// Names that games and other projects also use: only a full path proves the relation.
const COMMON = /^(package(-lock)?\.json|LICENSE.*|README\.md|CHANGELOG\.md|index\.(html|js)|main\.js|\.gitignore|SKILL\.md|openai\.yaml|versions\.json|app\.js)$/;
// Relations that a program builds while running, or that a binary holds.
const EXTRA = {
  'OpenTranslator.exe': ['server.js'],
  'CLAUDE.md': ['AGENTS.md'],
  'launcher/OpenTranslatorLauncher.cs': ['OpenTranslator.exe'],
  'ui/index.html': ['ui/app.js'],
  'src/services/httpServer.js': ['ui/index.html', 'ui/favicon.ico'],
  'src/engines/rpgmaker/installCheats.js': ['resources/templates/OpenTranslatorCheats.js'],
  'src/engines/rpgmaker/installTextWrap.js': ['resources/templates/OpenTranslatorTextWrap.js'],
  'src/engines/rpgmaker/runtimeLayer.js': ['resources/templates/OpenTranslatorRuntime.js'],
  'package.json': ['server.js', 'tests/index.js', 'tools/repoLint.js', 'tools/successAudit.js', 'tools/package_release.js', 'tools/test_coverage.js'],
  '.github/workflows/verify.yml': ['package.json'],
  '.github/workflows/release.yml': ['package.json', 'tools/package_release.js'],
  'resources/unity/xunity_plugin/UltraBatchEndpoint.csproj': ['resources/unity/xunity_plugin/UltraBatchEndpoint.cs', 'resources/unity/xunity_plugin/UltraBatchEndpoint.dll']
};
const PARTS = [
  ['1. Raiz', ['']],
  ['2. Programa (`src`)', ['src']],
  ['3. Tela, iniciador e configuração', ['ui', 'launcher', 'config', 'loaders']],
  ['4. Ferramentas e modelos (`resources`, `tools`, `.github`)', ['resources', 'tools', '.github']],
  ['5. Testes', ['tests']],
  ['6. Guias e skills', ['docs', '.agents']]
];
const partOf = dir => PARTS.findIndex(([, tops]) => tops.includes(dir.split('/')[0]));
const isTest = file => file.startsWith('tests/');
const dirOf = file => (P.dirname(file) === '.' ? '' : P.dirname(file));
const byName = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

function projectFiles() {
  return [...new Set(execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8', maxBuffer: 64e6 }).split('\0'))]
    .filter(file => file && !THIRD_PARTY.test(file) && fs.existsSync(path.join(root, file))).sort(byName);
}

function withoutComments(file, text) {
  if (file === 'tools/fileCatalog.js') return text.replace(/^const EXTRA = [\s\S]*?^};/m, '');
  if (/\.(js|cs|css)$/.test(file)) return text.replace(/^\s*\/\*[\s\S]*?\*\//gm, '').replace(/^\s*(\/\/|\*).*$/gm, '');
  if (/\.(py|ps1|yml)$/.test(file)) return text.replace(/^\s*#.*$/gm, '');
  return text;
}

function relations(files, read = file => fs.readFileSync(path.join(root, file), 'utf8')) {
  const known = new Set(files), names = new Map(), kids = new Map();
  for (const file of files) names.set(P.basename(file), [...(names.get(P.basename(file)) || []), file]);
  const pick = target => [target, target + '.js', target + '.json', target + '.py', target + '/index.js'].find(item => known.has(item));
  for (const file of files) {
    const found = new Set((EXTRA[file] || []).filter(item => known.has(item)));
    kids.set(file, found);
    const dir = dirOf(file);
    if (/\.md$/.test(file)) {
      if (file === CATALOG || file === 'CHANGELOG.md' || file.startsWith('docs/auditoria/')) continue;
      for (const [, target] of read(file).matchAll(/\]\((?!https?:|#|mailto:)([^)#\s]+)/g)) {
        const item = P.join(dir, decodeURIComponent(target));
        if (known.has(item) && item !== file) found.add(item);
      }
      continue;
    }
    if (!CODE.test(file) || file === 'package-lock.json' || file === 'skills-lock.json') continue;
    const text = withoutComments(file, read(file));
    for (const [, target] of text.matchAll(/(?:\brequire\s*\(\s*|\bfrom\s+|\bimport\s*\(?\s*|\brequire\.resolve\s*\(\s*)['"`](\.[^'"`]+)['"`]/g)) {
      const item = pick(P.join(dir, target));
      if (item) found.add(item);
    }
    if (/\.py$/.test(file)) for (const [, name] of text.matchAll(/^\s*(?:from|import)\s+(\w+)/gm)) {
      const item = pick(P.join(dir, name)) || ((names.get(name + '.py') || []).length === 1 && names.get(name + '.py')[0]);
      if (item) found.add(item);
    }
    // path.join(root, 'src', 'core', 'x.js') reads as root/src/core/x.js
    // but a list of files ('a.js', 'b.js') stays a list.
    const flat = text.replace(/%~dp0/g, '').replace(/\\+/g, '/')
      .replace(/([\w.@/-]*)(['"`])\s*,\s*(?=['"`])(['"`])/g, (all, left) => (/\.[a-z]\w*$/i.test(left) ? all : left + '/'));
    for (const [token] of flat.matchAll(/[\w.@-]+(?:\/+[\w.@-]+)*/g)) {
      const clean = token.replace(/\/{2,}/g, '/').replace(/^(\.{1,2}\/)+/, '');
      const base = P.basename(clean);
      if (!clean.includes('/')) {
        const same = names.get(base) || [];
        // ui/app is loaded with import, so its short names (texts.js, games.js) prove nothing here.
        if (/\.\w+$/.test(base) && same.length === 1 && !COMMON.test(base) && !same[0].startsWith('ui/app/') && !/\.md$/.test(base)) found.add(same[0]);
        continue;
      }
      const near = pick(P.join(dir, token));
      if (near && /\.\w+$/.test(near)) { found.add(near); continue; }
      const exact = pick(clean);
      if (exact) { found.add(exact); continue; }
      const ends = (names.get(base) || names.get(base + '.js') || []).filter(item => item.endsWith('/' + clean) || item.endsWith('/' + clean + '.js') || clean.endsWith('/' + item));
      if (ends.length === 1) found.add(ends[0]);
      else if (/\.ps1$/.test(file) && known.has(P.join(dir, base))) found.add(P.join(dir, base));
    }
    found.delete(file);
  }
  const parents = new Map(files.map(file => [file, []]));
  for (const [file, set] of kids) for (const kid of set) parents.get(kid).push(file);
  return { kids, parents };
}

function parse(text) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const start = lines.findIndex(line => /^## 1\. /.test(line)), end = lines.findIndex(line => /^## 7\. /.test(line));
  if (start < 0 || end < 0) throw new Error(CATALOG + ': sections 1 and 7 must exist');
  const cards = new Map(), folders = new Map(), repeated = [];
  let card = null;
  for (const line of lines.slice(start, end)) {
    const folder = line.match(/^### `([^`]+)`(.*)$/), title = line.match(/^\*\*`([^`]+)`\*\*/), field = line.match(/^(Serve para|Como funciona|Situação|Observação): (.*?) *$/);
    if (folder) { folders.set(folder[1] === 'OpenTranslator' ? '' : folder[1], folder[2]); card = null; }
    else if (title) { if (cards.has(title[1])) repeated.push(title[1]); cards.set(title[1], card = {}); }
    else if (field && card) card[field[1]] = field[2];
  }
  return { head: lines.slice(0, start), tail: lines.slice(end), cards, folders, repeated };
}

function render(old, files) {
  const { kids, parents } = relations(files);
  const seen = new Map();
  for (const file of files) seen.set(P.basename(file), (seen.get(P.basename(file)) || 0) + 1);
  const name = file => '`' + (seen.get(P.basename(file)) > 1 ? file : P.basename(file)) + '`';
  const list = items => items.map(name).join(', ');
  const out = [];
  const testCount = files.filter(file => /^tests\/.*\.test\.(js|py)$/.test(file)).length;
  const untested = [];
  PARTS.forEach(([title], part) => {
    out.push('## ' + title, '');
    if (title.startsWith('5.')) out.push('Cada teste roda num processo separado, com dados temporários e jogos inventados. O pai de todos é o `tests/index.js`. Em "Filhos" estão os arquivos que o teste usa.', '');
    const dirs = [...new Set(files.map(dirOf))].filter(dir => partOf(dir) === part)
      .sort((a, b) => PARTS[part][1].indexOf(a.split('/')[0]) - PARTS[part][1].indexOf(b.split('/')[0]) || byName(a, b));
    for (const dir of dirs) {
      out.push('### `' + (dir || 'OpenTranslator') + '`' + (old.folders.get(dir) || ''), '');
      for (const file of files.filter(item => dirOf(item) === dir)) {
        const card = old.cards.get(file) || {}, all = parents.get(file).slice().sort(byName), own = [...kids.get(file)].sort(byName);
        const program = isTest(file) ? all : all.filter(item => !isTest(item)), tests = isTest(file) ? [] : all.filter(isTest);
        const lines = ['**`' + file + '`**', 'Serve para: ' + (card['Serve para'] || TODO)];
        for (const field of ['Como funciona', 'Situação', 'Observação']) if (card[field]) lines.push(field + ': ' + card[field]);
        const used = program.filter(item => !/\.md$/.test(item)).length;
        if (used >= MANY_PARENTS && !isTest(file)) lines.push(`Cuidado: ${used} arquivos dependem dele. Rode os testes de todos antes de enviar.`);
        lines.push('Pai: ' + (list(program) || (tests.length ? 'nenhum no programa; só os testes o usam' : 'nenhum')) + '.');
        lines.push('Filhos: ' + (file === 'tests/index.js' ? `os ${testCount} testes e o que mais ele abre` : list(own) || 'nenhum') + '.');
        if (tests.length) lines.push('Testes que o conferem: ' + list(tests.slice(0, 5)) + (tests.length > 5 ? ` e mais ${tests.length - 5}` : '') + '.');
        else if (/^src\/.*\.(js|py)$/.test(file)) { untested.push(file); lines.push('Testes que o conferem: nenhum cita este arquivo.'); }
        out.push(...lines.map((line, i) => line + (i < lines.length - 1 ? '  ' : '')), '');
      }
    }
  });
  const groups = [['Programa (`src`)', /^src\//], ['Tela (`ui`)', /^ui\//], ['Testes (`tests`)', /^tests\//], ['Ferramentas e modelos', /^(resources|tools)\//], ['Guias e skills', /^(docs|\.agents)\//]];
  const rows = groups.map(([label, re]) => [label, files.filter(file => re.test(file)).length]);
  rows.push(['Outros', files.length - rows.reduce((sum, row) => sum + row[1], 0)]);
  const numbers = ['| Grupo | Arquivos |', '|---|---|', ...rows.map(row => `| ${row[0]} | ${row[1]} |`), `| **Total do projeto** | **${files.length}** |`, '',
    `São ${testCount} testes. Dos arquivos de \`src/\`, ${untested.length} não são citados por nenhum teste. Mais abaixo está a lista, com os que uma medição não viu rodar.`];
  const block = (lines, key, body) => {
    const from = lines.indexOf(`<!-- ${key} -->`), to = lines.indexOf(`<!-- fim ${key} -->`);
    if (from < 0 || to < from) throw new Error(CATALOG + ': missing block ' + key);
    return [...lines.slice(0, from + 1), ...body, ...lines.slice(to)];
  };
  const lone = files.filter(file => /^(src|resources|ui|config|tools|launcher)\//.test(file) && !parents.get(file).some(item => !isTest(item)));
  let head = block(old.head, 'numeros', numbers);
  head = block(head, 'sem-pai', lone.map(file => `- \`${file}\`: ${(old.cards.get(file) || {})['Serve para'] || TODO}`));
  head = block(head, 'sem-teste', untested.map(file => `- \`${file}\``));
  return { text: [...head, ...out, ...old.tail].join('\n').trimEnd() + '\n', untested };
}

function check(text, files = projectFiles()) {
  const problems = [], old = parse(text), known = new Set(files);
  for (const name of old.repeated) problems.push('two cards for ' + name);
  for (const file of files) {
    const card = old.cards.get(file);
    if (!card) problems.push('no card for ' + file);
    else if (!card['Serve para'] || card['Serve para'].includes(TODO)) problems.push('write "Serve para" for ' + file);
  }
  for (const file of old.cards.keys()) if (!known.has(file)) problems.push('card for a file that is gone: ' + file);
  let section = '', rows = new Set();
  for (const line of old.tail) {
    if (line.startsWith('#')) { section = line; rows = new Set(); }
    const row = line.match(/^\| (`[^|]+?) \|/);
    if (row) { if (rows.has(row[1])) problems.push(`repeated line ${row[1]} in ${section}`); rows.add(row[1]); }
  }
  if (!problems.length) {
    const now = text.replace(/\r\n/g, '\n').split('\n'), wanted = render(old, files).text.split('\n');
    const at = wanted.findIndex((line, i) => line !== now[i]);
    if (at >= 0 || now.length !== wanted.length) problems.push(`line ${at + 1} is out of date: run node tools/fileCatalog.js`);
  }
  return problems;
}

function main() {
  const file = path.join(root, CATALOG), text = fs.readFileSync(file, 'utf8');
  if (process.argv.includes('--check')) {
    const problems = check(text);
    console.log(problems.length ? problems.join('\n') : 'The catalog matches the project.');
    process.exit(problems.length ? 1 : 0);
  }
  const files = projectFiles(), result = render(parse(text), files);
  fs.writeFileSync(file, text.includes('\r\n') ? result.text.replace(/\n/g, '\r\n') : result.text);
  const left = check(result.text, files);
  console.log(`${files.length} files.` + (left.length ? '\n' + left.join('\n') : ' The catalog matches the project.'));
  process.exitCode = left.length ? 1 : 0;
}

module.exports = { relations, parse, render, check, projectFiles, CATALOG, TODO };
if (require.main === module) main();
