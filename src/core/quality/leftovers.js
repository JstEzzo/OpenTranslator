'use strict';
// Audit 2026-12-15: finding what a translation left in the source language
// took a hand-written script for every game. This lists it by place and by
// reason, with counts only: no game text is printed.
//
// RPG Maker MV/MZ: every string of the data files and of the plugin
// parameters that is still in a CJK/Hangul script, and every extracted text
// still equal to the original kept in the newest translation backup (for
// games whose source is written in Latin letters). Other engines: the texts
// the adapter extracts from the current files that are still in a CJK/Hangul
// script.
const fs = require('fs');
const path = require('path');

const SOURCE_SCRIPT = /[぀-ヿ㐀-䶿一-鿿가-힯ｦ-ﾟ]/u;

const REASONS = {
  pending: 'extraído, mas ainda no idioma original (tradução recusada ou não recebida)',
  key: 'preservado de propósito: o jogo procura por esse texto',
  technical: 'parece nome técnico (arquivo, código, comando)',
  notExtracted: 'não extraído: o OpenTranslator não lê esse campo',
  pluginCommand: 'comando de plugin não lido: pode ou não aparecer na tela (depende do plugin)',
};

// RPG Maker MV/MZ fields the player never sees: comments, scripts, file
// names, editor-only names. Counted apart, not as leftovers.
const HIDDEN_COMMANDS = new Set([108, 408, 118, 119, 111, 355, 655, 402, 403, 231, 241, 245, 249, 250, 132, 133, 139, 140,
  205, 212, 261, 283, 284, 322, 323, 337,
  657]); // 657: the editor's own copy of a plugin command's arguments
const HIDDEN_FIELDS = new Set(['note', 'characterName', 'faceName', 'battlerName', 'parallaxName', 'battleback1Name',
  'battleback2Name', 'title1Name', 'title2Name', 'tilesetNames', 'effectName', 'animation1Name', 'animation2Name']);
const SOUND_HOLDERS = /^(bgm|bgs|me|se|sounds|titleBgm|battleBgm|victoryMe|defeatMe|gameoverMe|airship|boat|ship|timings)$/;
const EDITOR_NAMED = /^(CommonEvents|Troops|MapInfos|Animations|Tilesets)\.json$/;
function hidden(file, keys) {
  if (keys.some(key => typeof key === 'string' && key.startsWith('comando ') && HIDDEN_COMMANDS.has(Number(key.slice(8))))) return true;
  const last = keys[keys.length - 1];
  if (HIDDEN_FIELDS.has(last)) return true;
  if (last === 'name' && keys.slice(0, -1).some(key => SOUND_HOLDERS.test(String(key)))) return true;
  if (last === 'name' && keys.length === 3 && keys[0] === 'events') return true;
  if (last === 'name' && keys.length === 2 && EDITOR_NAMED.test(file)) return true;
  return keys.includes('se') || keys.includes('timings') || keys.includes('tilesetNames');
}
// A plugin parameter named for a file (picName, faceImage, BGM File...).
const FILE_PARAMETER = /(file|image|img|pic|picture|face|sound|se|bgm|bgs|me|font|icon|animation|movie|video)s?(name|id)?$/i;
function hiddenParameter(keys) {
  const last = [...keys].reverse().find(key => typeof key === 'string' && !/^\d+$/.test(key));
  return Boolean(last) && FILE_PARAMETER.test(String(last).replace(/[\s_-]/g, '').replace(/\d+$/, ''));
}

// Map012.json -> Map*.json; a path with indexes collapsed: events.*.pages.*
function fileKind(file) { return String(file).replace(/\d+(?=\.json$)/, '*'); }
function pattern(keys) { return keys.map(key => (typeof key === 'number' || /^\d+$/.test(String(key)) ? '*' : key)).join('.'); }

function addGroup(groups, where, reason) {
  const key = where + '\u0000' + reason;
  const group = groups.get(key) || { where, reason: REASONS[reason], count: 0 };
  group.count++;
  groups.set(key, group);
}

function parsedJson(value) {
  if (typeof value !== 'string' || !/^\s*[[{]/.test(value)) return undefined;
  try { return JSON.parse(value); } catch { return undefined; }
}

// Strings of a JSON value with their key path; event commands are named by
// their code ("comando 401") instead of a list index.
// `raw` is the plain key path (indexes kept), matched against extracted texts.
function walk(value, keys, raw, visit) {
  if (typeof value === 'string') {
    const nested = parsedJson(value);
    if (nested !== undefined && typeof nested === 'object' && nested) walk(nested, keys, raw, visit);
    else visit(value, keys, raw);
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => {
      if (item && typeof item === 'object' && Number.isInteger(item.code) && Array.isArray(item.parameters)) {
        item.parameters.forEach((parameter, at) => walk(parameter, keys.concat('comando ' + item.code, 'parâmetro ' + at),
          raw.concat(index, 'parameters', at), visit));
      } else walk(item, keys.concat(index), raw.concat(index), visit);
    });
    return;
  }
  if (value && typeof value === 'object') for (const key of Object.keys(value)) walk(value[key], keys.concat(key), raw.concat(key), visit);
}

// Where each extracted text sits, as file + plain key path: message blocks
// by each of their lines, command pieces by their parameter.
function locations(rows) {
  const found = new Set();
  const plain = keys => { const cut = keys.indexOf('$piece'); return (cut < 0 ? keys : keys.slice(0, cut)).filter(key => key !== '$json'); };
  for (const row of rows) {
    const file = path.basename(String(row.file || ''));
    if (row.nativeKind === 'messageBlock' && Array.isArray(row.listKeys)) {
      (row.sourceLines || []).forEach((_, line) => found.add(file + JSON.stringify(row.listKeys.concat(row.blockStart + line, 'parameters', 0))));
    } else if (Array.isArray(row.keys)) found.add(file + JSON.stringify(plain(row.keys)));
  }
  return found;
}

function rpgMaker(root) {
  const NativeTextData = require('../../engines/rpgmaker/nativeTextData');
  const PluginTextData = require('../../engines/rpgmaker/pluginTextData');
  const Annotations = require('../../engines/rpgmaker/pluginAnnotations');
  const LanguageFiles = require('../../engines/rpgmaker/languageFiles');
  const dataDir = NativeTextData.dataDirectory(root);
  if (!dataDir) return null;
  const native = NativeTextData.extract(root);
  const extractedRows = [...native.texts, ...PluginTextData.extract(root, { gameKeys: native.gameKeys })];
  const extracted = locations(extractedRows);
  const reasonOf = (value, where) => {
    const trimmed = value.trim();
    if (extracted.has(where)) return 'pending';
    if (native.gameKeys.has(trimmed)) return 'key';
    if (Annotations.looksTechnical(trimmed)) return 'technical';
    return 'notExtracted';
  };
  const groups = new Map();
  let total = 0, hiddenTotal = 0, pluginCommandTotal = 0;
  // Audit 2026-12-19: a game with its own language files shows those instead
  // of the data files, so 11,234 lines replaced while it runs were called
  // leftovers. What is left in the chosen language file itself counts.
  let language = null;
  for (const dir of [root, path.dirname(root)]) { if (!language) try { language = LanguageFiles.extract(dir); } catch { /* none */ } }
  const replaced = (file, raw, value) => Boolean(language?.covers({ file, keys: raw, original: value }));
  for (const text of language?.texts || []) {
    const value = language.terms.reduce((rest, term) => rest.split(term).join(''), text.original);
    if (!SOURCE_SCRIPT.test(value)) continue;
    total++;
    addGroup(groups, text.file + ' ' + text.keys[0], 'pending');
  }
  for (const file of fs.readdirSync(dataDir).filter(name => name.endsWith('.json')).sort()) {
    let data;
    try { data = JSON.parse(fs.readFileSync(path.join(dataDir, file), 'utf8')); } catch { continue; }
    walk(data, [], [], (value, keys, raw) => {
      if (!SOURCE_SCRIPT.test(value)) return;
      if (hidden(file, keys) || replaced(file, raw, value)) { hiddenTotal++; return; }
      // Audit 2026-12-15: an MV plugin command (356) starts with the
      // command's name, which the player never sees ("EMW_<kanji>" made
      // 19891 false leftovers in an English game). Only its arguments count,
      // and the group names the command, so a command that shows text
      // (D_TEXT, ShowInfo) stands apart from technical ones.
      let where = fileKind(file) + ' ' + pattern(keys);
      if (keys.includes('comando 356') && keys[keys.length - 1] === 'parâmetro 0') {
        const [name, ...args] = value.trim().split(/\s+/);
        if (!SOURCE_SCRIPT.test(args.join(' '))) { hiddenTotal++; return; }
        where += ' ' + name;
        const reason = reasonOf(value, file + JSON.stringify(raw));
        if (reason === 'notExtracted') { pluginCommandTotal++; addGroup(groups, where, 'pluginCommand'); return; }
      }
      // MZ plugin command (357): plugin, command and label are names.
      if (keys.includes('comando 357') && /^parâmetro [012]$/.test(keys[keys.length - 1])) { hiddenTotal++; return; }
      total++;
      addGroup(groups, where, reasonOf(value, file + JSON.stringify(raw)));
    });
  }
  const plugins = PluginTextData.load(root);
  (plugins?.plugins || []).forEach((plugin, index) => {
    if (!plugin || !plugin.status || typeof plugin.name !== 'string') return;
    walk(plugin.parameters || {}, [], [index, 'parameters'], (value, keys, raw) => {
      if (!SOURCE_SCRIPT.test(value)) return;
      if (hiddenParameter(keys)) { hiddenTotal++; return; }
      total++;
      addGroup(groups, 'plugins.js ' + plugin.name + '.' + pattern(keys), reasonOf(value, 'plugins.js' + JSON.stringify(raw)));
    });
  });
  // A Latin-script source (English) is not told apart by its letters: an
  // extracted text equal to the original in the newest backup is a leftover.
  const sameAsOriginal = latinLeftovers(root, dataDir, native.texts);
  for (const text of sameAsOriginal) {
    total++;
    addGroup(groups, fileKind(text.file) + ' ' + pattern(text.keys) + ' (igual ao original)', 'pending');
  }
  return { check: 'rpgmaker', total, groups, hiddenTotal, pluginCommandTotal };
}

function latinLeftovers(root, dataDir, texts) {
  const BackupManager = require('../backup/backupManager');
  const NativeTextData = require('../../engines/rpgmaker/nativeTextData');
  const manager = new BackupManager();
  const gameRoot = [root, path.dirname(root)].find(dir => manager.listSessions(dir).length);
  if (!gameRoot) return [];
  const session = manager.listSessions(gameRoot)[0];
  const originalRoot = path.join(gameRoot, manager.backupDirName, 'sessions', session.sessionId, 'original');
  const originalData = path.join(originalRoot, path.relative(gameRoot, dataDir));
  if (!fs.existsSync(path.join(originalData, 'System.json'))) return [];
  let originals;
  try { originals = new Map(NativeTextData.extract(originalRoot, { dataDir: originalData }).texts.map(text => [text.id, text.original])); } catch { return []; }
  // A game written in a CJK script: its leftovers are found by their letters.
  const values = [...originals.values()];
  if (values.filter(value => SOURCE_SCRIPT.test(value)).length * 2 > values.length) return [];
  return texts.filter(text => !SOURCE_SCRIPT.test(text.original) && /\p{L}{2}/u.test(text.original) &&
    originals.get(text.id) === text.original);
}

async function generic(root, adapter) {
  const result = await adapter.extract(root, {});
  const texts = Array.isArray(result) ? result : (result?.texts || []);
  const groups = new Map();
  let total = 0;
  for (const text of texts) {
    if (!SOURCE_SCRIPT.test(String(text.original ?? text.clean ?? ''))) continue;
    total++;
    addGroup(groups, (text.file ? fileKind(path.basename(String(text.file))) + ' ' : '') + (text.category || text.nativeKind || 'texto'), 'pending');
  }
  return { check: 'extracted', total, groups,
    note: 'Só detecta texto em escrita CJK/Hangul extraído pelo adaptador desta engine.' };
}

async function find(gameDir) {
  const EngineDetector = require('../detection/engineDetector');
  const registry = require('../detection/engineRegistry');
  const detection = await EngineDetector.detect(gameDir);
  const root = detection.detectedSubdir || gameDir;
  const adapter = registry.resolveAdapter(detection);
  let found = ['mv', 'mz'].includes(String(detection.engine).toLowerCase()) ? rpgMaker(root) : null;
  if (!found) {
    if (!adapter) return { ok: false, status: 'UNSUPPORTED_ENGINE', engine: detection.engine, error: 'No adapter for this engine.' };
    found = await generic(root, adapter);
  }
  // Plugin commands not read are listed apart from the visible total: whether
  // they show on screen depends on each plugin.
  const all = [...found.groups.values()].sort((a, b) => b.count - a.count || a.where.localeCompare(b.where));
  const groups = all.filter(group => group.reason !== REASONS.pluginCommand);
  const pluginCommands = all.filter(group => group.reason === REASONS.pluginCommand);
  const byReason = {};
  for (const group of groups) byReason[group.reason] = (byReason[group.reason] || 0) + group.count;
  return { ok: true, engine: detection.engine, check: found.check, total: found.total, byReason, groups,
    ...(found.pluginCommandTotal ? { pluginCommandTotal: found.pluginCommandTotal, pluginCommands } : {}),
    ...(Number.isInteger(found.hiddenTotal) ? { notShownInGame: found.hiddenTotal,
      notShownNote: 'Comentários, scripts, nomes de arquivo e nomes internos do editor: o jogador não vê, ficam como estão.' } : {}),
    ...(found.note ? { note: found.note } : {}) };
}

module.exports = { find, rpgMaker, SOURCE_SCRIPT, REASONS };
