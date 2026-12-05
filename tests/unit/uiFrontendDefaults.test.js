'use strict';
// Front-end defaults and hygiene: offline provider first, bounded log panel,
// no blocking browser dialogs, every looked-up element exists, and one
// interface language without leftover Portuguese strings.
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../../ui/app.js'), 'utf8');
let pass = 0;

// 1. The offline Marian provider is the default and the first choice.
assert.doesNotMatch(source, /S\.cfg\.engine \|\| ["']google["']/, 'No UI path may fall back to Google');
assert.match(source, /S\.cfg\.engine \|\| ["']local_marian["']/);
const engineSelect = source.slice(source.indexOf('<select id="cfgEngine">'), source.indexOf('</select>', source.indexOf('<select id="cfgEngine">')));
assert.match(engineSelect.split('<option')[1], /value="local_marian"/, 'Offline provider must be listed first');
pass++;
const names = source.slice(source.indexOf('const ENG_NAMES = {'), source.indexOf('};', source.indexOf('const ENG_NAMES = {')));
assert.match(names, /local_marian:/);
pass++;
const health = source.slice(source.indexOf('async function refreshProviderHealth'), source.indexOf('let SESSION_TOKEN'));
assert.match(health, /h.local_marian/, 'Provider health must show the offline provider');
pass++;

// 2. The log panel keeps a bounded number of lines and polls only when visible.
const poll = source.slice(source.indexOf('async function pollLogs()'), source.indexOf('setInterval(pollLogs'));
assert.match(poll, /MAX_LOG_LINES/);
assert.match(poll, /document\.hidden/);
assert.match(source, /const MAX_LOG_LINES = \d+;/);
pass++;

// 3. Browser alert() is replaced by the application's own dialog.
assert.match(source, /function alert\(message\)/, 'alert() must be routed to the in-app dialog');
const nativeDialogs = source.match(/window\.(alert|prompt)\(/g) || [];
assert.deepStrictEqual(nativeDialogs, []);
pass++;

// 4. Every element looked up by id is defined, and ids are unique.
const ids = [...source.matchAll(/\bid="([A-Za-z0-9_-]+)"/g)].map(m => m[1]);
const defined = new Set(ids.concat([...source.matchAll(/\.id = "([A-Za-z0-9_-]+)"/g)].map(m => m[1])));
const missing = [...new Set([...source.matchAll(/\$\(\s*"([A-Za-z0-9_-]+)"\s*\)/g)].map(m => m[1]))]
  .filter(id => !defined.has(id) && id !== 'root');
assert.deepStrictEqual(missing, [], 'Missing elements: ' + missing.join(', '));
pass++;
const duplicated = ids.filter((id, index) => ids.indexOf(id) !== index);
assert.deepStrictEqual(duplicated, []);
pass++;

// 5. app.js keeps English base text; Portuguese comes only from ui/i18n.js
// (owner decision of 2026-12-05: English and Portuguese, see uiLanguage).
const start = source.indexOf('const LANG = {');
const end = source.indexOf('\n  };', start) + 4;
const LANG = vm.runInNewContext('(' + source.slice(start + 'const LANG = '.length, end) + ')');
for (const key of ['ok', 'tabImages', 'tabCheats', 'tabCompatibility', 'cfgEngineLocal', 'jobAllowPartial', 'jobPauseImages']) {
  assert(LANG.en[key], 'Missing English string: ' + key);
}
pass++;
const visible = source.split('\n').filter(line => !/^\s*(\/\/|\*)/.test(line)).join('\n');
for (const mixed of ['Traduzir imagens', 'Aplicar textos validados', 'Pausar etapa', 'Aplicar Atalhos', 'Medindo Throughput',
  'Pausa solicitada', 'Digite o caminho', 'Por favor, selecione', 'Fontes detectadas', 'Origem:', 'Destino:', 'Reconectando',
  'Velocidade &amp; Atalhos', 'Executando QA', 'Usar API Gratuita', 'Executar Self-Test', 'Acompanhamento interrompido', 'Extraindo', '>🌐 Trad<']) {
  assert(!visible.includes(mixed), 'Portuguese UI string left: ' + mixed);
}
pass++;
console.log('pass=' + pass + ' fail=0');
