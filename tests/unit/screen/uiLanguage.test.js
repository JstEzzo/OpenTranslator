'use strict';
// English/Portuguese application language (ui/i18n.js). The UI is written in
// English; Portuguese mode swaps known phrases. Checks the language choice,
// the phrase lookup, and that the images and compatibility tabs are covered.
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../../..');
const i18nSource = fs.readFileSync(path.join(root, 'ui/i18n.js'), 'utf8');
const imageSource = fs.readFileSync(path.join(root, 'ui/imageTranslation.js'), 'utf8');
const appSource = fs.readFileSync(path.join(root, 'ui/app.js'), 'utf8');
const compatibility = JSON.parse(fs.readFileSync(path.join(root, 'config/engineCompatibility.json'), 'utf8'));
let pass = 0;

function loadI18n(saved, browserLanguage) {
  const context = {
    stored: {},
    localStorage: { getItem: () => saved, setItem(key, value) { context.stored[key] = value; } },
    navigator: { language: browserLanguage },
    document: { documentElement: { lang: 'en' }, body: null, title: 'OpenTranslator', addEventListener() {} },
    NodeFilter: {},
    MutationObserver: class { observe() {} },
    alert: message => { context.alerted = message; },
    confirm: message => { context.confirmed = message; return true; },
    prompt: message => { context.prompted = message; return ''; },
  };
  context.window = context;
  vm.runInNewContext(i18nSource, context);
  return context;
}

// 1. Language choice: saved choice first, then the browser language.
assert.strictEqual(loadI18n('pt', 'en-US').OT_I18N.lang, 'pt');
assert.strictEqual(loadI18n('en', 'pt-BR').OT_I18N.lang, 'en');
assert.strictEqual(loadI18n(null, 'pt-BR').OT_I18N.lang, 'pt');
assert.strictEqual(loadI18n(null, 'ja-JP').OT_I18N.lang, 'en');
assert.strictEqual(loadI18n('fr', 'en-US').OT_I18N.lang, 'en');
const chooser = loadI18n('en', 'en-US');
assert.strictEqual(chooser.OT_I18N.setLang('pt'), true);
assert.strictEqual(chooser.stored['ot-ui-lang'], 'pt');
assert.strictEqual(chooser.OT_I18N.setLang('de'), false);
pass++;

// 2. Lookup: exact phrases, kept surrounding spaces, "Prefix: details", and
// English mode left untouched.
const pt = loadI18n('pt', 'en-US');
const { tr } = pt.OT_I18N;
assert.strictEqual(tr('Translate images'), 'Traduzir imagens');
assert.strictEqual(tr('  Library \n'), '  Biblioteca \n');
assert.strictEqual(tr('Launch failed: EXE not found'), 'Falha ao abrir: EXE not found');
assert.strictEqual(tr('Could not start runtime session: busy'), 'Não foi possível iniciar a sessão de execução: busy');
assert.strictEqual(tr('Launch failed:x'), 'Launch failed:x', 'a prefix needs a space after the colon');
assert.strictEqual(tr('Some game title'), 'Some game title');
assert.strictEqual(tr(''), '');
assert.strictEqual(tr(42), 42);
assert.strictEqual(pt.document.documentElement.lang, 'pt-BR');
pt.alert('Translation failed: timeout');
assert.strictEqual(pt.alerted, 'Falha na tradução: timeout');
pt.confirm('Delete this game?');
assert.strictEqual(pt.confirmed, 'Excluir este jogo?');
const en = loadI18n('en', 'pt-BR');
assert.strictEqual(en.OT_I18N.tr('Translate images'), 'Translate images');
assert.strictEqual(en.document.documentElement.lang, 'en');
pass++;

// 3. Every phrase has a non-empty Portuguese text.
const phrases = pt.OT_I18N.phrases;
for (const [english, portuguese] of Object.entries(phrases)) {
  assert(typeof portuguese === 'string' && portuguese.trim(), 'Empty Portuguese text for: ' + english);
}
pass++;

// 4. The images tab is fully covered: template text, attributes and tr() calls.
const missing = new Set();
const need = text => {
  const key = text.replace(/\s+/g, ' ').trim();
  if (/[A-Za-z]{2}/.test(key) && !Object.prototype.hasOwnProperty.call(phrases, key)) missing.add(key);
};
for (const match of imageSource.matchAll(/\btr\((['`])((?:(?!\1).)+)\1\)/g)) need(match[2]);
for (const match of imageSource.matchAll(/>([^<>`${}]+)</g)) need(match[1]);
for (const match of imageSource.matchAll(/(?:placeholder|title|aria-label)="([^"$]+)"/g)) need(match[1]);
assert.deepStrictEqual([...missing], [], 'Images tab text without Portuguese');
assert(!/'(?:Pendente|Aplicada|Restaurada|Selecione um jogo|Aguarde…)'/.test(imageSource), 'Images tab base text must be English');
pass++;

// 5. The compatibility tab is covered: every profile field shown on screen,
// the notice, and the status labels.
for (const profile of compatibility.profiles) {
  for (const text of [profile.versions, profile.coverage, profile.cheats, profile.commonIssue, ...profile.missing]) need(text);
}
need(compatibility.notice);
for (const label of ['Partial support', 'Integration pending', 'Available in the application', 'Known issues for this game type',
  'Remaining work and verification', 'No engine matches your search.', 'Source', 'Reviewed', 'profiles', 'of', 'All',
  'Compatibility depends on the game and version.']) need(label);
assert.deepStrictEqual([...missing], [], 'Compatibility text without Portuguese');
assert(!appSource.includes('Reviewed November 1, 2026'), 'Review date must come from config/engineCompatibility.json');
assert(appSource.includes('compatibility?.reviewedAt'));
assert(!/MTool reference|listed by MTool/.test(JSON.stringify(compatibility.profiles.find(profile => profile.id === 'bakin'))));
pass++;

// 6. The LANG table in app.js is covered, except brand and unit names that stay the same.
const start = appSource.indexOf('const LANG = {');
const end = appSource.indexOf('\n  };', start) + 4;
const LANG = vm.runInNewContext('(' + appSource.slice(start + 'const LANG = '.length, end) + ')');
const sameInBothLanguages = /^(Google|Bing|Multi|Gemini|Google GTX|Google Cloud|HP|MP|OpenTranslator v[\d.]+|Claude\/Anthropic|Ollama\/LM Studio \(Local\)|Google 🌐|Bing 🔍)$/;
for (const value of Object.values(LANG.en)) if (!sameInBothLanguages.test(value.trim())) need(value);
assert.deepStrictEqual([...missing], [], 'LANG strings without Portuguese');
pass++;

console.log('pass=' + pass + ' fail=0');
