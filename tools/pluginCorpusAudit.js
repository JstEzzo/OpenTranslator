'use strict';
// Reads a folder of RPG Maker MV/MZ plugins (as text, nothing is executed) and
// reports how the OpenTranslator rules classify every declared parameter:
//   node tools/pluginCorpusAudit.js <plugin folder> [...] [--out base.json] [--show 25] [--no-samples]
//   node tools/pluginCorpusAudit.js --games <folder with games> [--out counts.json] [--compare before.json]
//   node tools/pluginCorpusAudit.js --damage <folder with games>   (translated games against their backups)
// The game modes print parameter names and counts only, never game text.
const fs = require('fs'), path = require('path');
const Annotations = require('../src/engines/rpgmaker/pluginAnnotations');
const { comparedLiterals } = require('../src/engines/rpgmaker/gameKeys');

const argv = process.argv.slice(2);
const quiet = argv.includes('--no-samples') && Boolean(argv.splice(argv.indexOf('--no-samples'), 1));
const option = name => { const at = argv.indexOf(name); return at < 0 ? null : argv.splice(at, 2)[1]; };
const out = option('--out'), compare = option('--compare'), gamesRoot = option('--games'), damageRoot = option('--damage'), show = Number(option('--show') || 25);

function* pluginFiles(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === '.git' || entry.name === 'node_modules') continue;
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* pluginFiles(file);
    else if (entry.isFile() && entry.name.endsWith('.js') && fs.statSync(file).size <= 5_000_000) yield file;
  }
}

function classify(entry, siblings, declared) {
  const type = Annotations.effectiveType(entry.name, entry.type).replace(/(?:\[\])+$/, '');
  if (/^struct</.test(type) || type === 'code') return { type, kind: type === 'code' ? 'code' : 'group' };
  const value = Annotations.unwrapDefault(entry.default), text = type === 'json' ? 'note' : type;
  if (entry.command) return { type, kind: Annotations.isDisplayField({ top: entry.name, field: entry.name, type: text, command: true, siblings }) ? 'text' : 'setting' };
  const kind = Annotations.parameterKind({ plugin: entry.plugin, top: entry.name, field: entry.name, type: text, value, siblings, declared });
  // An empty or numeric factory value says nothing: the author fills it in.
  return { type, kind: kind === 'technical' && !/\p{L}/u.test(value) ? 'text' : kind === 'technical' || kind === 'value' || kind === 'unset' ? 'setting' : kind };
}

const SETTING = /^(?:select|combo|file|number|boolean|switch|variable|common_event|actor|class|skill|item|weapon|armor|enemy|troop|state|animation|tileset|map|location|icon|color)/;
const prose = value => /[぀-ヿ㐀-鿿가-힯]/.test(value) || /^[A-Z][a-z]+(?:[ ,.!?][^=(){};<>]*)+$/.test(value);

function corpus(folders) {
  const seen = new Set(), base = {}, groups = new Map(), totals = { files: 0, plugins: 0, parameters: 0, text: 0, setting: 0, key: 0, code: 0, group: 0 };
  const note = (group, entry, sample) => {
    const key = Annotations.words(entry.name).join(' ') || entry.name;
    if (!groups.has(group)) groups.set(group, new Map());
    const row = groups.get(group).get(key) || { count: 0, plugins: new Set(), samples: new Set() };
    row.count++; row.plugins.add(entry.plugin); if (sample && row.samples.size < 3) row.samples.add(String(sample).slice(0, 40));
    groups.get(group).set(key, row);
  };
  for (const folder of folders) for (const file of pluginFiles(folder)) {
    totals.files++;
    const source = fs.readFileSync(file, 'utf8');
    if (!/\/\*:/.test(source)) continue;
    const name = path.basename(file, '.js'), entries = Annotations.describe(source);
    const id = name + JSON.stringify(entries.map(e => [e.struct, e.command, e.name, e.type, e.default]));
    if (seen.has(id)) continue;
    seen.add(id);
    totals.plugins++;
    const compared = new Set(comparedLiterals(source.replace(/\/\*[\s\S]*?\*\//g, '')).map(v => v.trim()));
    const declared = { ...Annotations.parse(source), lookups: Annotations.lookupFields(source) };
    const summary = base[name] || (base[name] = {});
    for (const entry of entries) {
      entry.plugin = name;
      const siblings = entries.filter(e => e.struct && e.struct === entry.struct).map(e => e.name);
      const { type, kind } = classify(entry, siblings, declared);
      totals.parameters++; totals[kind]++;
      summary[[entry.struct && '~' + entry.struct, entry.command && '!' + entry.command, entry.name].filter(Boolean).join('/')] = kind === 'group' ? type : `${kind}:${type || 'string'}`;
      const value = Annotations.unwrapDefault(entry.default);
      if (kind === 'text') {
        if (SETTING.test(entry.type)) note('A. tratado como texto, mas o plugin declara uma escolha', entry, entry.type);
        if (value && compared.has(value) && !Annotations.looksTechnical(value)) note('B. texto cujo valor de fábrica o código compara', entry, value);
        if (/^[a-z][a-z-]*$/.test(value) && !Annotations.looksTechnical(value)) note('C. texto com valor de fábrica que parece código', entry, value);
      } else if (kind === 'setting') {
        if (/^combo/.test(entry.type) && entry.options.some(prose)) note('D. combo com opções que são frases', entry, entry.options.find(prose));
        if (!SETTING.test(entry.type) && prose(value)) note('E. deixado de fora, mas o valor de fábrica parece frase', entry, value);
      }
    }
  }
  console.log(`Arquivos .js lidos: ${totals.files}. Plugins diferentes: ${totals.plugins}. Parâmetros: ${totals.parameters}.`);
  console.log(`  texto: ${totals.text} | configuração: ${totals.setting} | chave de busca: ${totals.key} | código/número: ${totals.code} | grupos: ${totals.group}`);
  for (const [group, rows] of [...groups].sort()) {
    const list = [...rows].sort((a, b) => b[1].plugins.size - a[1].plugins.size || b[1].count - a[1].count);
    console.log(`\n${group}: ${list.reduce((n, [, r]) => n + r.count, 0)}`);
    for (const [key, row] of list.slice(0, show)) console.log(`  ${row.count}x em ${row.plugins.size} plugin(s)  ${key}${quiet ? '' : '  ex.: ' + [...row.samples].join(' | ')}`);
  }
  if (out) { fs.writeFileSync(out, JSON.stringify({ totals, plugins: base }, null, 1)); console.log(`\nBase gravada em ${out}`); }
}

// Compares the plugin parameters of every translated game with its backup and
// counts what today's rules would not have touched. Names and counts only.
function damage(rootFolder) {
  const Plugins = require('../src/engines/rpgmaker/pluginTextData');
  const parse = file => { const s = fs.readFileSync(file, 'utf8'); return JSON.parse(s.slice(s.indexOf('['), s.lastIndexOf(']') + 1)); };
  for (const entry of fs.readdirSync(rootFolder, { withFileTypes: true })) {
    const root = path.join(rootFolder, entry.name), store = path.join(root, '.opent_backup', 'sessions');
    if (!entry.isDirectory()) continue;
    let index; try { index = Plugins.load(root); } catch { /* not readable */ }
    if (!index) continue;
    const relative = path.relative(root, index.file);
    const originals = !fs.existsSync(store) ? [] : fs.readdirSync(store).map(id => path.join(store, id, 'original', relative))
      .filter(file => fs.existsSync(file)).sort((a, b) => fs.statSync(a).mtimeMs - fs.statSync(b).mtimeMs);
    if (!originals.length) { console.log(`sem original para comparar: ${entry.name}`); continue; }
    const found = new Map(), count = key => found.set(key, (found.get(key) || 0) + 1);
    let changed = 0, broken = 0, wrong = 0;
    for (const plugin of parse(originals[0])) {
      const now = index.plugins.find(item => item.name === plugin.name);
      if (!now || !plugin.status) continue;
      const declared = Annotations.load(root, plugin.name);
      for (const [name, value] of Object.entries(plugin.parameters || {})) {
        if (now.parameters[name] === value) continue;
        Annotations.walkValue(value, declared?.params.get(name), name, [name], declared?.structs || new Map(), (text, keys, field, type, siblings) => {
          let current; try { current = Plugins.read(now.parameters, keys); } catch { broken++; count(`não abre mais: ${plugin.name} ${field}`); return; }
          if (current === text) return;
          changed++;
          // Lists such as "item|<label>|icon" keep their shape; only the label changes.
          if (Plugins.splitPieces(text, field, false)) return;
          const kind = Annotations.parameterKind({ plugin: plugin.name, top: name, field, type, value: text, siblings, declared });
          if (kind !== 'text') { wrong++; count(`${kind}: ${plugin.name} ${field.replace(/\d+$/, 'N')}`); }
        });
      }
    }
    console.log(`\n${entry.name}\n  parâmetros mudados: ${changed} | não abrem mais: ${broken} | não deviam ter mudado: ${wrong}`);
    for (const [key, n] of [...found].sort((a, b) => b[1] - a[1]).slice(0, show)) console.log(`    ${n}x ${key}`);
  }
}

// A typed combo value that is not one of the options, in Latin letters.
function combos(rootFolder) {
  const Plugins = require('../src/engines/rpgmaker/pluginTextData'), found = new Map();
  for (const entry of fs.readdirSync(rootFolder, { withFileTypes: true })) {
    const root = path.join(rootFolder, entry.name);
    let index; try { index = entry.isDirectory() && Plugins.load(root); } catch { /* not readable */ }
    for (const plugin of index ? index.plugins : []) {
      const declared = plugin.status && Annotations.load(root, plugin.name);
      if (!declared) continue;
      for (const [name, value] of Object.entries(plugin.parameters || {})) Annotations.walkValue(value, declared.params.get(name), name, [], declared.structs, (text, _keys, field, type, siblings) => {
        if (type !== 'combo' || !/[A-Za-z]/.test(text) || declared.choices.has(text.trim()) || Annotations.isSettingValue(text) || Annotations.looksTechnical(text)) return;
        if (!Annotations.isDisplayField({ top: name, field, type: 'string', siblings, value: text })) return;
        const key = `${plugin.name} ${field}`; found.set(key, (found.get(key) || 0) + 1);
      });
    }
  }
  console.log(`\nListas com texto próprio em letras latinas: ${found.size}`);
  for (const [key, n] of found) console.log(`  ${n}x ${key}`);
}

function games(rootFolder) {
  const Native = require('../src/engines/rpgmaker/nativeTextData'), Plugins = require('../src/engines/rpgmaker/pluginTextData');
  const result = {};
  for (const entry of fs.readdirSync(rootFolder, { withFileTypes: true })) {
    const root = path.join(rootFolder, entry.name);
    if (!entry.isDirectory() || !Native.dataDirectory(root)) continue;
    try {
      const native = Native.extract(root), counts = {};
      const plugins = Plugins.load(root)?.plugins || [];
      for (const row of Plugins.extract(root, { gameKeys: native.gameKeys, verify: true })) {
        const key = plugins[row.keys[0]].name + ' ' + row.keys.slice(2).filter(k => k !== '$json' && typeof k === 'string' && k.length > 1).join('.');
        counts[key] = (counts[key] || 0) + 1;
      }
      result[entry.name] = { events: native.texts.length, plugin: counts };
      console.log(`${native.texts.length} textos dos dados, ${Object.values(counts).reduce((a, b) => a + b, 0)} de plugins  ${entry.name}`);
    } catch (error) { console.log(`não lido: ${entry.name} (${error.message.slice(0, 80)})`); }
  }
  if (out) fs.writeFileSync(out, JSON.stringify(result, null, 1));
  if (compare) {
    const before = JSON.parse(fs.readFileSync(compare, 'utf8')), changes = new Map();
    for (const [game, now] of Object.entries(result)) {
      const old = before[game]; if (!old) continue;
      if (old.events !== now.events) console.log(`dados: ${old.events} -> ${now.events}  ${game}`);
      for (const key of new Set([...Object.keys(old.plugin), ...Object.keys(now.plugin)])) {
        const delta = (now.plugin[key] || 0) - (old.plugin[key] || 0);
        if (delta) changes.set(key, (changes.get(key) || 0) + delta);
      }
    }
    console.log(`\nParâmetros com diferença: ${changes.size}`);
    for (const [key, delta] of [...changes].sort((a, b) => a[1] - b[1])) console.log(`  ${delta > 0 ? '+' : ''}${delta}  ${key}`);
  }
}

if (damageRoot) { damage(damageRoot); combos(damageRoot); } else if (gamesRoot) games(gamesRoot);
else if (argv.length) corpus(argv);
else { console.error('Uso: node tools/pluginCorpusAudit.js <pasta de plugins> [...] [--out base.json] | --games <pasta de jogos>'); process.exitCode = 2; }
