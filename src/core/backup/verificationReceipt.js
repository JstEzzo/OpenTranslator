'use strict';
// Audit 2026-12-19: `verify` compared file hashes and repeated the result the
// translation had recorded, so reading the texts back later needed scripts
// written by hand. A translation now keeps a receipt: for each text, hashes
// of its place, of what was written and of the original. No game text is in
// it. `verify` extracts the game again (reading only) and compares.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { normKey, visibleText, locationKey, extractTextList } = require('./applyVerifier');

const VERSION = 1;
const hash = value => crypto.createHash('sha256').update(String(value)).digest('base64').slice(0, 16);

function receiptFile(jobId) {
  if (!/^[\w-]{1,120}$/.test(String(jobId || ''))) return null;
  return path.join(global.DATA_DIR || path.resolve(__dirname, '../../../data'), 'receipts', jobId + '.json.gz');
}

// translations: id -> text as written to the game.
function build(texts, translations) {
  const rows = [];
  for (const text of texts) {
    const written = text && translations.get(text.id);
    if (written === undefined || written === null || written === '') continue;
    const place = locationKey(text);
    rows.push([place ? hash(place) : null, hash(normKey(written)), hash(normKey(visibleText(text))), text.id]);
  }
  return rows;
}

function save(jobId, rows, options = {}) {
  const file = receiptFile(jobId);
  if (!file || !rows.length) return null;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temporary, zlib.gzipSync(JSON.stringify({ version: VERSION, sl: options.sl, tl: options.tl, rows })));
  fs.renameSync(temporary, file);
  return file;
}

function load(jobId) {
  const file = receiptFile(jobId);
  if (!file || !fs.existsSync(file)) return null;
  const receipt = JSON.parse(zlib.gunzipSync(fs.readFileSync(file)).toString('utf8'));
  return receipt.version === VERSION && Array.isArray(receipt.rows) ? receipt : null;
}

// Reads the game again: how many texts are as written, back to the original,
// or different from both.
async function check(adapter, targetDir, receipt) {
  const onDisk = extractTextList(await adapter.extract(targetDir,
    { sl: receipt.sl, tl: receipt.tl, verifyTargetLocale: true }));
  if (!onDisk?.length) return { verified: false, checked: receipt.rows.length, error: 'The game could not be read again.' };
  const places = new Map(), anywhere = new Map();
  for (const entry of onDisk) {
    const key = normKey(visibleText(entry));
    if (!key) continue;
    const value = hash(key), place = locationKey(entry);
    anywhere.set(value, (anywhere.get(value) || 0) + 1);
    if (place) {
      const at = hash(place);
      if (!places.has(at)) places.set(at, []);
      places.get(at).push(value);
    }
  }
  const result = { verified: false, checked: 0, present: 0, backToOriginal: 0, different: 0, ids: [] };
  for (const [place, written, original, id] of receipt.rows) {
    result.checked++;
    const here = place ? places.get(place) || [] : null;
    const at = here ? here.indexOf(written) : -1;
    if (here ? at >= 0 : anywhere.get(written) > 0) {
      if (here) here.splice(at, 1); else anywhere.set(written, anywhere.get(written) - 1);
      result.present++;
      continue;
    }
    if (here ? here.includes(original) : anywhere.get(original) > 0) result.backToOriginal++;
    else result.different++;
    if (result.ids.length < 20) result.ids.push(id);
  }
  result.verified = result.checked > 0 && result.present === result.checked;
  return result;
}

module.exports = { build, save, load, check, receiptFile };
