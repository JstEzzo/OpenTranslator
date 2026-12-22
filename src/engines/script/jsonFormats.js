'use strict';
// Games whose texts are fields of JSON documents.
const fs = require('fs');
const path = require('path');
const lettered = value => typeof value === 'string' && /\p{L}/u.test(value);
const list = folder => { try { return fs.readdirSync(folder); } catch (_) { return []; } };

// select(parent, name, keys, data) names the texts; the rest stays as it is.
function openJson(gameDir, files, select) {
  const documents = new Map(), units = [], warnings = [];
  for (const file of files) {
    try {
      const source = fs.readFileSync(path.join(gameDir, file), 'utf8');
      const data = JSON.parse(source.replace(/^\uFEFF/, ''));
      documents.set(file, { data, bom: source.startsWith('\uFEFF'), pretty: /^\uFEFF?\s*[[{]\r?\n/.test(source) });
      const visit = (value, keys) => {
        if (!value || typeof value !== 'object') return;
        for (const [name, child] of Object.entries(value)) {
          const at = [...keys, name];
          if (typeof child !== 'string') visit(child, at);
          else if (lettered(child) && select(value, name, at, data)) units.push({ file, key: JSON.stringify(at), value: child, parent: value, name });
        }
      };
      visit(data, []);
    } catch (error) { warnings.push(`${file}: not read (${error.message})`); }
  }
  const plan = changes => {
    for (const [unit, value] of changes) unit.parent[unit.name] = value;
    return [...new Set([...changes.keys()].map(unit => unit.file))].map(relative => {
      const { data, bom, pretty } = documents.get(relative);
      return { relative, bytes: Buffer.from((bom ? '\uFEFF' : '') + JSON.stringify(data, null, pretty ? 2 : 0), 'utf8') };
    });
  };
  return { units, plan, warnings };
}

// ---- Visual Novel Maker: documents named by a 36-digit id. A shown text is
// { lcId, defaultText }; a phrase of the language bundle wins over defaultText
// (FormatHelper.lcsg in the official help), so both are translated.
const VNM_FOLDERS = ['data', 'www/data', 'app/data', 'resources/app/data', 'package.nw/data'];
const VNM_NAME = /^[0-9A-F]{36}\.json$/i;
const visualNovelMaker = {
  id: 'vnmaker_json',
  codes: 'vnmaker',
  locate: gameDir => VNM_FOLDERS.find(folder => list(path.join(gameDir, folder)).some(name => VNM_NAME.test(name))) || null,
  open(gameDir) {
    const folder = visualNovelMaker.locate(gameDir);
    if (!folder) return { units: [], plan: () => [], code: 'VNMAKER_DATA_NOT_FOUND', error: 'No Visual Novel Maker data folder with readable JSON documents.' };
    const files = list(path.join(gameDir, folder)).filter(name => VNM_NAME.test(name)).sort().map(name => folder + '/' + name);
    // A bundle named "Name.de" holds one other language: left as it is.
    const otherLanguage = data => /\.[a-z]{2}(?:[-_][a-z]{2})?$/i.test(String(data?.items?.name || ''));
    return openJson(gameDir, files, (parent, name, at, data) => (name === 'defaultText' && 'lcId' in parent)
      || (at.at(-2) === 'phrases' && !otherLanguage(data)));
  }
};

// ---- SRPG Studio: the official "Localization/<folder>" JSON of a project.
// The published game keeps it encrypted (localization.dat, data.dts) and is
// not read. characters.json must match story_character.txt, and the tag,
// switch and variable files are not shown, so they stay as they are.
const SRPG_SKIP = /^(?:characters|texttags|globalswitches|variables?\d*)\.json$/i;
const srpgStudio = {
  id: 'srpg_localization_json',
  codes: 'srpg',
  folders: gameDir => list(path.join(gameDir, 'Localization')).filter(name => fs.existsSync(path.join(gameDir, 'Localization', name, 'players.json'))),
  open(gameDir) {
    const folders = srpgStudio.folders(gameDir);
    const folder = folders.find(name => /^(?:pt|portugu|brazil|brasil)/i.test(name)) || (folders.length === 1 ? folders[0] : null);
    if (!folder) {
      return { units: [], plan: () => [], code: 'SRPG_LOCALIZATION_REQUIRED', error: folders.length
        ? 'Several folders in Localization; create one named "portuguese" in SRPG Studio.'
        : 'Export the texts in SRPG Studio first (Localization > Output Data in JSON Format).' };
    }
    const base = 'Localization/' + folder, files = [];
    const walk = from => {
      for (const entry of fs.readdirSync(path.join(gameDir, from), { withFileTypes: true })) {
        if (entry.isDirectory()) walk(from + '/' + entry.name);
        else if (/\.json$/i.test(entry.name) && !SRPG_SKIP.test(entry.name)) files.push(from + '/' + entry.name);
      }
    };
    walk(base);
    const document = openJson(gameDir, files.sort(), (parent, name, at) => !at.some(key => /^id\d*$/i.test(key)));
    if (list(path.join(gameDir, base, '_EventText')).length) document.warnings.push('Event text (_EventText) is not translated.');
    return document;
  }
};

module.exports = { visualNovelMaker, srpgStudio };
