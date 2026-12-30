'use strict';
// Texts written in the code of a Unity IL2CPP game: the string literals of
// il2cpp_data/Metadata/global-metadata.dat. The table keeps its place; the
// text block is written again at the end of the file and the header points to
// it. A file with another signature is encrypted and is refused.
const fs = require('fs');
const path = require('path');
const { classifyDisplayText } = require('../../core/quality/displayTextClassifier');
const SIGNATURE = 0xfab11baf;
// Same header start and literal table in all of these; later ones changed it.
const FIRST = 24, LAST = 31;

function find(gameDir) {
  for (const name of fs.readdirSync(gameDir)) {
    if (!/_data$/i.test(name)) continue;
    const relative = name + '/il2cpp_data/Metadata/global-metadata.dat';
    if (fs.existsSync(path.join(gameDir, relative))) return relative;
  }
  return null;
}

// Only sentences: a single word in code is as often a key as a label.
const isText = value => /\p{L}/u.test(value) && (/\s/.test(value.trim()) || /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/.test(value))
  && classifyDisplayText(value).display
  && !/Exception|\bnull\b|\bshader\b|\bassembly\b|^\s*(?:at|SELECT|Error|Failed|Cannot|Could not|Invalid|Missing|Unable|Unexpected|Argument)\b|[{};]\s*$|=\s*["{]/i.test(value);

function open(gameDir, options = {}) {
  const fail = (code, error) => ({ units: [], plan: () => [], code, error });
  const file = find(gameDir);
  if (!file) return fail('IL2CPP_METADATA_NOT_FOUND', 'global-metadata.dat was not found.');
  const bytes = fs.readFileSync(path.join(gameDir, file));
  if (bytes.length < 24 || bytes.readUInt32LE(0) !== SIGNATURE) return fail('IL2CPP_METADATA_PROTECTED', 'global-metadata.dat is encrypted; OpenTranslator does not bypass it.');
  const version = bytes.readInt32LE(4);
  if (version < FIRST || version > LAST) return fail('IL2CPP_METADATA_VERSION', `Metadata version ${version} is not supported (${FIRST} to ${LAST}).`);
  const [table, tableSize, data, dataSize] = [8, 12, 16, 20].map(at => bytes.readUInt32LE(at));
  if (table + tableSize > bytes.length || data + dataSize > bytes.length || tableSize % 8) return fail('IL2CPP_METADATA_DAMAGED', 'The string table of global-metadata.dat is damaged.');
  const literals = [], units = [];
  for (let at = table; at < table + tableSize; at += 8) {
    const size = bytes.readUInt32LE(at), start = data + bytes.readUInt32LE(at + 4);
    if (start + size > data + dataSize) return fail('IL2CPP_METADATA_DAMAGED', 'The string table of global-metadata.dat is damaged.');
    const raw = bytes.subarray(start, start + size), value = raw.toString('utf8');
    literals.push({ at, raw });
    // Kept only when the bytes survive a round trip.
    // A checked translation may be a single word, which is not offered.
    if ((options.verifyTargetLocale || isText(value)) && Buffer.from(value, 'utf8').equals(raw)) units.push({ file, key: 'literal:' + (literals.length - 1), value, literal: literals.length - 1 });
  }
  const plan = changes => {
    const head = Buffer.from(bytes);
    const replaced = new Map([...changes].map(([unit, value]) => [unit.literal, Buffer.from(value, 'utf8')]));
    const pad = Buffer.alloc((8 - (bytes.length % 8)) % 8), blocks = [];
    let size = 0;
    literals.forEach(({ at, raw }, index) => {
      const text = replaced.get(index) || raw;
      head.writeUInt32LE(text.length, at);
      head.writeUInt32LE(size, at + 4);
      blocks.push(text);
      size += text.length;
    });
    const tail = Buffer.alloc((8 - (size % 8)) % 8);
    head.writeUInt32LE(bytes.length + pad.length, 16);
    head.writeUInt32LE(size + tail.length, 20);
    return [{ relative: file, bytes: Buffer.concat([head, pad, ...blocks, tail]) }];
  };
  return { units, plan, warnings: [] };
}

// A game with a column per language keeps its texts there; what is left in the
// code are messages of the engine and names it looks for. Only a sentence written
// beside its version in another script, one call with every language, is shown.
const OTHER_SCRIPT = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/;
function besideOtherLanguages(units, all) {
  const values = new Map(all.map(unit => [unit.literal, unit.value]));
  return units.filter(unit => !OTHER_SCRIPT.test(unit.value) &&
    [-1, 1].some(step => OTHER_SCRIPT.test(values.get(unit.literal + step) || '')));
}

module.exports = { besideOtherLanguages, id: 'il2cpp_literal', codes: 'unity', open };
