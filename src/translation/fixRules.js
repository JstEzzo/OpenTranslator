'use strict';
// Audit 2026-12-14: a service that keeps making the same mistake (a wrong
// honorific, a name spelled two ways, "Senhor" for a title) could only be
// fixed text by text. Correction rules run on every translation after the
// services answered and before the game is written:
//   data/fix-rules.json                     every game
//   data/fix-rules/<sha256 of game path>.json one game (runs after the global ones)
// Each file is an array of { "pattern": "regex", "replacement": "text", "flags": "gu" }.
// Protected markers such as ⟦OT_VAR_0⟧ are never touched; an invalid rule is
// skipped with a warning instead of stopping the job.
const fs = require('fs'), path = require('path'), crypto = require('crypto');

const MARKER = /⟦[^⟧]*⟧/g;

function readRules(file) {
  if (!file || !fs.existsSync(file)) return [];
  let list;
  try { list = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, '')); }
  catch (error) { global.log?.('warn', `[FixRules] ${file} ignorado: ${error.message}`); return []; }
  return Array.isArray(list) ? list : [];
}

function compile(list) {
  const rules = [];
  for (const entry of list) {
    if (!entry || typeof entry.pattern !== 'string' || !entry.pattern || typeof entry.replacement !== 'string') continue;
    let flags = typeof entry.flags === 'string' ? entry.flags : 'gu';
    if (!flags.includes('g')) flags += 'g';
    try { rules.push({ regex: new RegExp(entry.pattern, flags), replacement: entry.replacement }); }
    catch (error) { global.log?.('warn', `[FixRules] Regra ignorada (${entry.pattern}): ${error.message}`); }
  }
  return rules;
}

function load(dataDir, gameDir, extraFile) {
  const files = [path.join(dataDir, 'fix-rules.json')];
  if (gameDir) files.push(path.join(dataDir, 'fix-rules', crypto.createHash('sha256').update(path.resolve(gameDir)).digest('hex') + '.json'));
  if (extraFile) files.push(extraFile);
  return compile(files.flatMap(readRules));
}

function applyToText(text, rules) {
  if (typeof text !== 'string' || !rules.length) return text;
  const fix = plain => rules.reduce((value, rule) => value.replace(rule.regex, rule.replacement), plain);
  let out = '', last = 0;
  for (const marker of text.matchAll(MARKER)) {
    out += fix(text.slice(last, marker.index)) + marker[0];
    last = marker.index + marker[0].length;
  }
  return out + fix(text.slice(last));
}

// Changes the map in place; returns how many translations changed.
function applyAll(translations, rules) {
  if (!rules.length) return 0;
  let changed = 0;
  for (const [id, value] of translations) {
    const fixed = applyToText(value, rules);
    if (fixed !== value && fixed.trim()) { translations.set(id, fixed); changed++; }
  }
  return changed;
}

module.exports = { load, compile, applyToText, applyAll };
