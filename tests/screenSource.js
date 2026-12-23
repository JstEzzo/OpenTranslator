'use strict';
// The screen code (ui/app.js and ui/app/) as one text, for tests that look at
// it or run a piece of it. The import and export words are left out.
const fs = require('fs');
const path = require('path');

const UI = path.resolve(__dirname, '../ui');
const PARTS = ['core', 'texts', 'games', 'page', 'library', 'jobs', 'editGame', 'saves', 'settings', 'tools', 'logPanel', 'cheats', 'compatibility'];

/** Every file of the screen code, relative to ui/. */
function screenFiles() {
  const found = fs.readdirSync(path.join(UI, 'app')).filter(name => name.endsWith('.js')).map(name => name.slice(0, -3));
  const unknown = found.filter(name => !PARTS.includes(name));
  if (unknown.length) throw new Error(`Add to PARTS in tests/screenSource.js: ${unknown.join(', ')}`);
  return [...PARTS.map(name => `app/${name}.js`), 'app.js'];
}

function screenSource() {
  return screenFiles().map(name => fs.readFileSync(path.join(UI, name), 'utf8').replace(/\r\n/g, '\n')
    .replace(/^import [\s\S]*?;\n/gm, '')
    .replace(/^export /gm, '')).join('\n');
}

module.exports = { UI, screenFiles, screenSource };
