'use strict';
// Audit 2026-12-15: which OpenTranslator plugins a game carries and whether
// each is the current one. Installers copy resources/templates verbatim, so
// a byte comparison tells "current" from "old". Before this, checking that a
// fixed plugin reached a game meant searching its file by hand.
const fs = require('fs');
const path = require('path');

const TEMPLATES = path.resolve(__dirname, '../../../resources/templates');

function pluginDirs(gameDir) {
  return [path.join(gameDir, 'www', 'js', 'plugins'), path.join(gameDir, 'js', 'plugins')].filter(dir => fs.existsSync(dir));
}

// [{ name, state: 'current' | 'old' }] for each OpenTranslator plugin found.
function status(gameDir, templatesDir = TEMPLATES) {
  if (!gameDir || !fs.existsSync(templatesDir)) return [];
  const templates = fs.readdirSync(templatesDir).filter(name => /^OpenTranslator\w*\.js$/.test(name));
  const found = [];
  for (const dir of pluginDirs(gameDir)) {
    for (const name of templates) {
      const file = path.join(dir, name);
      if (!fs.existsSync(file)) continue;
      const same = fs.readFileSync(file).equals(fs.readFileSync(path.join(templatesDir, name)));
      found.push({ name: name.replace(/\.js$/, ''), state: same ? 'current' : 'old' });
    }
  }
  return found;
}

module.exports = { status };
