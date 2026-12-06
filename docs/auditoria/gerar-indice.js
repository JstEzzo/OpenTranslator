// Uso: bin/node.exe docs/auditoria/gerar-indice.js
// Generates AUDITORIA_OPENTRANSLATOR.md (central index) from git ls-files and
// docs/auditoria/estado.tsv (path \t estado \t ficha \t nota).
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const repo = process.argv[2] || path.resolve(__dirname, '..', '..');
// -z keeps non-ASCII paths unquoted; --others lists new files not yet
// committed (new tests); paths deleted in the working tree are dropped.
const files = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: repo, encoding: 'utf8' })
  .split('\0').filter(Boolean)
  .filter((p, i, all) => all.indexOf(p) === i && fs.existsSync(path.join(repo, p)))
  .sort();
const statePath = path.join(repo, 'docs/auditoria/estado.tsv');
const state = new Map();
if (fs.existsSync(statePath)) {
  for (const line of fs.readFileSync(statePath, 'utf8').split(/\r?\n/).slice(1)) {
    if (!line.trim()) continue;
    const [p, estado, ficha, nota] = line.split('\t');
    state.set(p, { estado, ficha, nota });
  }
}
const cell = value => String(value || '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
const listed = new Set(files);
const stale = [...state.keys()].filter(p => !listed.has(p));
const binExt = /\.(exe|dll|pyd|png|ico|jpg|jpeg|gif|webp|ttf|otf|woff2?|zip|cat|bin|pck|so|dylib|pyo|pyc|arm64)$/i;
function categorize(p) {
  if (/^third-party\//.test(p) || /site-packages\//.test(p) || /^resources\/renpy\/(unrpyc_|python\/|unren_tools\/|rpatool\/)/.test(p) ||
      /^resources\/javascript\//.test(p) || /^ui\/NotoSans\//.test(p) || /^resources\/srpgstudio\//.test(p) ||
      /^resources\/unreal\//.test(p) || /^resources\/unity\/Mono\.Cecil/.test(p) || /^resources\/bakin\//.test(p) ||
      p === 'resources/UberWolfCli.exe' || /^resources\/renpy\/LICENSE/.test(p)) return 'terceiro';
  if (/^loaders\//.test(p)) return binExt.test(p) || !/\.(json|js)$/.test(p) ? 'binario-terceiro' : 'terceiro';
  if (p === 'OpenTranslator.exe') return 'gerado';
  if (p === 'package-lock.json' || /^docs\/(reports|audit|audits|history)\//.test(p) || /^docs\/skill-audits\//.test(p)) return 'gerado';
  if (binExt.test(p)) return 'binario';
  if (/\.md$/i.test(p) || /^docs\//.test(p)) return 'documentacao';
  if (/^tests\//.test(p)) return 'teste';
  return 'proprio';
}
const groups = new Map();
const counts = {};
const statusCounts = {};
for (const p of files) {
  const cat = categorize(p);
  const parts = p.split('/');
  const group = parts.length > 2 ? parts.slice(0, 2).join('/') : parts.length === 2 ? parts[0] : '(raiz)';
  const s = state.get(p) || { estado: ['proprio', 'teste', 'documentacao'].includes(cat) ? 'pendente' : 'registrado (grupo)' };
  counts[cat] = (counts[cat] || 0) + 1;
  const key = cat + ' | ' + s.estado;
  statusCounts[key] = (statusCounts[key] || 0) + 1;
  if (!groups.has(group)) groups.set(group, []);
  groups.get(group).push({ p, cat, ...s });
}
let out = fs.readFileSync(path.join(repo, 'docs/auditoria/_cabecalho.md'), 'utf8');
out += '\n## Contagem por categoria e estado\n\n| Categoria | Estado | Arquivos |\n|---|---|---|\n';
for (const [k, v] of Object.entries(statusCounts).sort()) { const [c, e] = k.split(' | '); out += `| ${c} | ${e} | ${v} |\n`; }
out += '\n## Índice por caminho\n\nOs arquivos de terceiros, binários e gerados são registrados por grupo nas fichas de pasta; não são lidos linha a linha.\n';
for (const [group, rows] of [...groups.entries()].sort()) {
  const compact = rows.every(r => !['proprio', 'teste', 'documentacao'].includes(r.cat)) && rows.length > 5;
  out += `\n### ${group} (${rows.length})\n\n`;
  if (compact) {
    const cats = [...new Set(rows.map(r => r.cat))].join(', ');
    const ficha = rows.find(r => r.ficha)?.ficha;
    out += `${rows.length} arquivos (${cats}), registrados em grupo${ficha ? ` — ficha: [${ficha}](${ficha})` : ''}.\n`;
    continue;
  }
  out += '| Arquivo | Categoria | Estado | Ficha | Nota |\n|---|---|---|---|---|\n';
  for (const r of rows) out += `| \`${r.p}\` | ${r.cat} | ${cell(r.estado)} | ${r.ficha ? `[ficha](${r.ficha})` : ''} | ${cell(r.nota)} |\n`;
}
if (stale.length) {
  out += '\n## Entradas de estado.tsv sem arquivo\n\n';
  for (const p of stale) out += `- \`${p}\`\n`;
}
fs.writeFileSync(path.join(repo, 'AUDITORIA_OPENTRANSLATOR.md'), out);
console.log(JSON.stringify(counts), JSON.stringify(statusCounts));
if (stale.length) console.warn(`estado.tsv: ${stale.length} entradas sem arquivo: ${stale.join(', ')}`);
