'use strict';
// Audit 2026-12-15: the leftovers report (counts by place and reason, no
// game text) replaces the hand-written scan used after every translation.
// Synthetic RPG Maker MV/MZ folder.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Leftovers = require('../../../src/core/quality/leftovers');

const J = '\u6751\u4eba\u3067\u3059'; // a CJK line
// Another one: J is also an event name, which makes it a text the game looks up.
const K = '\u5165\u308a\u53e3\u3078';
const L = '\u5c0f\u3055\u306a\u6728';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ot-leftovers-'));
fs.mkdirSync(path.join(dir, 'data')); fs.mkdirSync(path.join(dir, 'js'));
fs.writeFileSync(path.join(dir, 'js', 'plugins.js'), 'var $plugins = [{"name":"Pic","status":true,"description":"","parameters":{"picName":"' + J + '","Label":"' + L + '"}}];');
fs.writeFileSync(path.join(dir, 'data', 'System.json'), JSON.stringify({ gameTitle: 'Title', terms: { basic: [], commands: [], params: [], messages: {} },
  switches: [], variables: [], elements: [], skillTypes: [], weaponTypes: [], armorTypes: [], equipTypes: [] }));
fs.writeFileSync(path.join(dir, 'data', 'MapInfos.json'), JSON.stringify([null, { id: 1, name: J }]));
const command = (code, parameters) => ({ code, indent: 0, parameters });
fs.writeFileSync(path.join(dir, 'data', 'Map001.json'), JSON.stringify({ displayName: '', note: J, events: [null, { id: 1, name: J, note: '',
  pages: [{ image: { characterName: J }, list: [command(401, ['Already translated']), command(401, [J]), command(108, [J]),
    command(356, [K]), command(356, ['ShowInfo ' + K]), command(0, [])] }] }] }));

const found = Leftovers.rpgMaker(dir);
const groups = [...found.groups.values()];
const where = text => groups.find(group => group.where.includes(text));
let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log('  ok   ' + name); };
check('a dialogue line still in the source language is a pending leftover', () => {
  assert.strictEqual(where('comando 401').count, 1);
  assert.strictEqual(where('comando 401').reason, Leftovers.REASONS.pending);
});
check('a field the extractor does not read, and a text the game looks up, get their reason', () => {
  assert.strictEqual(where('plugins.js Pic.Label').reason, Leftovers.REASONS.notExtracted);
});
// Audit 2026-12-15: an MV plugin command (356) begins with the command's
// name; a CJK name alone made thousands of false leftovers.
check('a plugin command: its name is not a leftover, its CJK arguments are, named by the command', () => {
  const groupsOf = [...found.groups.values()].filter(group => group.where.includes('comando 356'));
  assert.strictEqual(groupsOf.length, 1, JSON.stringify(groupsOf));
  assert.ok(groupsOf[0].where.endsWith(' ShowInfo'), groupsOf[0].where);
  assert.strictEqual(groupsOf[0].reason, Leftovers.REASONS.pluginCommand);
});
check('what the player never sees is counted apart', () => {
  // comment 108, event name, map note, character image, MapInfos name, picName,
  // and the plugin command that is only a name
  assert.strictEqual(found.hiddenTotal, 7);
  assert(!where('comando 108') && !where('characterName') && !where('picName') && !where('MapInfos'));
  // The plugin command is listed apart from the visible total.
  assert.strictEqual(found.total, 2);
  assert.strictEqual(found.pluginCommandTotal, 1);
});
check('no game text goes into the report', () => {
  assert(!JSON.stringify(groups).includes(J) && !JSON.stringify(groups).includes(K) && !JSON.stringify(groups).includes(L));
});
console.log(`pass=${passed} fail=0`);
