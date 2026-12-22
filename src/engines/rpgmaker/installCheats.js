"use strict";
/**
 * Instala, remove e verifica o painel de cheats do OpenTranslator em jogos
 * RPG Maker MV/MZ. O painel e um plugin comum (js/plugins/OpenTranslatorCheats.js)
 * registrado por ultimo em js/plugins.js, entao carrega depois de todos os
 * outros plugins (VisuStella incluida) e funciona mesmo quando o jogo e
 * aberto direto pelo Game.exe, sem o OpenTranslator rodando.
 *
 * A instalacao so toca nesses dois arquivos e e reversivel com uninstall():
 * a entrada sai de plugins.js e o arquivo do plugin e apagado. Saves nao sao
 * lidos nem alterados.
 */
const fs = require('fs'), path = require('path');

const NAME = 'OpenTranslatorCheats';
const OWNER = '/* OpenTranslator:';
const DEFAULT_KEY = 'F8';
const TEMPLATE = path.resolve(__dirname, '../../../resources/templates/' + NAME + '.js');

function resolveRoot(gameDir) {
  for (const candidate of [path.join(gameDir, 'www'), gameDir]) {
    if (fs.existsSync(path.join(candidate, 'js', 'plugins.js'))) return candidate;
  }
  return null;
}

function readIndex(file) {
  const text = fs.readFileSync(file, 'utf8');
  const start = text.indexOf('['), end = text.lastIndexOf(']');
  if (start < 0 || end < start) throw new Error('Unsupported RPG Maker plugin index');
  const plugins = JSON.parse(text.slice(start, end + 1));
  if (!Array.isArray(plugins)) throw new Error('RPG Maker plugin index must contain an array');
  return { text, start, end, plugins };
}

function owned(file) {
  return fs.existsSync(file) && fs.readFileSync(file, 'utf8').startsWith(OWNER);
}

function entryFor(key) {
  return { name: NAME, status: true, description: 'OpenTranslator cheat panel', parameters: { key: key || DEFAULT_KEY } };
}

function checkKey(key) {
  if (key !== undefined && !/^[A-Za-z0-9]{1,24}$/.test(String(key))) {
    throw new Error('Invalid cheat key; use a KeyboardEvent.code such as F8 or F7');
  }
}

function plan(gameDir) {
  const root = resolveRoot(gameDir);
  if (!root) return null;
  const index = path.join(root, 'js', 'plugins.js');
  const file = path.join(root, 'js', 'plugins', NAME + '.js');
  if (fs.existsSync(file) && !owned(file)) throw new Error('Refusing to overwrite a plugin not owned by OpenTranslator');
  return { root, index, file, created: !fs.existsSync(file), ...readIndex(index) };
}

function parseText(text) {
  const start = text.indexOf('['), end = text.lastIndexOf(']');
  const plugins = JSON.parse(text.slice(start, end + 1));
  if (!Array.isArray(plugins)) throw new Error('RPG Maker plugin index must contain an array');
  return plugins;
}

function install(gameDir, prepared, options = {}) {
  checkKey(options.key);
  const update = prepared || plan(gameDir);
  if (!update) return { installed: false, reason: 'No supported plugin index found' };
  const existing = update.plugins.find(item => item && item.name === NAME);
  const key = options.key || existing?.parameters?.key || DEFAULT_KEY;
  const entry = entryFor(key);
  let next;
  const raw = existing && JSON.stringify(existing);
  const at = raw ? update.text.indexOf(raw) : -1;
  if (existing && existing.status === true && existing.parameters?.key === key) {
    // Ja registrado e ligado: o indice fica como esta (rodar de novo nao muda bytes).
    next = update.text;
  } else if (existing && update.plugins[update.plugins.length - 1] === existing && at > update.start && update.text.indexOf(raw, at + 1) < 0) {
    // Ja e o ultimo: troca so a propria linha.
    next = update.text.slice(0, at) + JSON.stringify(entry) + update.text.slice(at + raw.length);
  } else if (existing) {
    const plugins = update.plugins.filter(item => !(item && item.name === NAME)).concat([entry]);
    next = update.text.slice(0, update.start) + JSON.stringify(plugins, null, 2) + update.text.slice(update.end + 1);
  } else {
    // Acrescenta uma linha no fim da lista sem reescrever as entradas dos outros plugins.
    let at = update.end;
    while (at > update.start && /\s/.test(update.text[at - 1])) at--;
    const separator = update.plugins.length ? ',\n' : '\n';
    next = update.text.slice(0, at) + separator + JSON.stringify(entry) + update.text.slice(at);
  }
  const plugins = parseText(next);
  if (plugins.length !== update.plugins.length + (existing ? 0 : 1) || !plugins.some(item => item && item.name === NAME && item.status === true)) {
    throw new Error('Cheat registration could not be verified; plugin index left unchanged');
  }
  fs.mkdirSync(path.dirname(update.file), { recursive: true });
  const body = fs.readFileSync(TEMPLATE, 'utf8');
  if (update.created || fs.readFileSync(update.file, 'utf8') !== body) fs.writeFileSync(update.file, body, 'utf8');
  if (next !== update.text) fs.writeFileSync(update.index, next, 'utf8');
  return { installed: true, key, files: [update.file, update.index], created: update.created };
}

function uninstall(gameDir) {
  const root = resolveRoot(gameDir);
  if (!root) return { removed: false, reason: 'No supported plugin index found', files: [] };
  const index = path.join(root, 'js', 'plugins.js');
  const file = path.join(root, 'js', 'plugins', NAME + '.js');
  if (fs.existsSync(file) && !owned(file)) throw new Error('Refusing to delete a plugin not owned by OpenTranslator');
  const current = readIndex(index);
  const files = [];
  const remaining = current.plugins.filter(item => !(item && item.name === NAME));
  if (remaining.length !== current.plugins.length) {
    let next = null;
    const ours = current.plugins.filter(item => item && item.name === NAME);
    if (ours.length === 1) {
      const raw = JSON.stringify(ours[0]);
      const at = current.text.indexOf(raw);
      if (at > current.start && current.text.indexOf(raw, at + 1) < 0) {
        const before = current.text.slice(current.start + 1, at);
        const after = current.text.slice(at + raw.length);
        const lead = before.match(/,\s*$/), trail = after.match(/^\s*,/);
        if (lead) next = current.text.slice(0, current.start + 1) + before.slice(0, before.length - lead[0].length) + after;
        else if (trail) next = current.text.slice(0, at) + after.slice(trail[0].length).replace(/^\s*/, '');
        else next = current.text.slice(0, at) + after;
      }
    }
    if (next !== null) {
      try { if (parseText(next).length !== remaining.length) next = null; } catch { next = null; }
    }
    if (next === null) next = current.text.slice(0, current.start) + JSON.stringify(remaining, null, 2) + current.text.slice(current.end + 1);
    fs.writeFileSync(index, next, 'utf8');
    files.push(index);
  }
  if (fs.existsSync(file)) { fs.unlinkSync(file); files.push(file); }
  return { removed: files.length > 0, files };
}

function status(gameDir) {
  const root = resolveRoot(gameDir);
  if (!root) return { supported: false, installed: false, reason: 'No RPG Maker MV/MZ plugin index found' };
  const index = path.join(root, 'js', 'plugins.js');
  const file = path.join(root, 'js', 'plugins', NAME + '.js');
  const entry = readIndex(index).plugins.find(item => item && item.name === NAME);
  const fileOwned = owned(file);
  return {
    supported: true,
    installed: Boolean(entry && entry.status === true && fileOwned),
    registered: Boolean(entry), enabled: entry?.status === true, fileExists: fs.existsSync(file), fileOwned,
    key: entry?.parameters?.key || DEFAULT_KEY, plugin: file, index
  };
}

module.exports = { NAME, DEFAULT_KEY, resolveRoot, plan, install, uninstall, status };
