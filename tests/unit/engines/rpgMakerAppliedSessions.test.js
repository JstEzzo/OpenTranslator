'use strict';
// Audit 2026-12-06: a game translated over several apply sessions must have
// every applied text recognised on a re-run, whichever session backed up its
// original. Using one session only sent translated texts to translation again.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'opent-rpg-sessions-'));
if (!global.DATA_DIR) { global.DATA_DIR = path.join(temp, 'state'); fs.mkdirSync(global.DATA_DIR); }
global.ROOT = global.ROOT || path.resolve(__dirname, '../../..');
global.log = global.log || (() => {});

const Rpg = require('../../../src/engines/rpgmaker/rpgMakerAdapter');
const native = require('../../../src/engines/rpgmaker/nativeTextData');
const memory = require('../../../src/core/quality/translationMemory');

let pass = 0;
const check = (name, fn) => { fn(); pass++; console.log('ok ' + name); };

(async () => {
  const game = path.join(temp, 'game');
  fs.mkdirSync(path.join(game, 'data'), { recursive: true });
  const system = path.join(game, 'data', 'System.json');
  const items = path.join(game, 'data', 'Items.json');
  fs.writeFileSync(system, JSON.stringify({ gameTitle: 'A traveler arrives at the village.' }));
  fs.writeFileSync(items, JSON.stringify([null, { id: 1, name: 'Silver lantern of the old mill', description: '' }]));

  const adapter = new Rpg();
  const sources = native.extract(game).texts;
  const title = sources.find(text => text.file && text.file.endsWith('System.json'));
  const item = sources.find(text => text.file && text.file.endsWith('Items.json'));
  assert(title && item, 'fixture must expose one text per file');
  const titlePt = 'Um viajante chega à aldeia.';
  const itemPt = 'Lanterna de prata do velho moinho';

  // Session 1 backs up and translates the title only.
  assert(adapter.backupManager.createSessionBackup(game, [system], { engine: 'rpgmaker', sessionId: 'session-one' }).success);
  memory.store(title.clean, titlePt, { langSource: 'auto', langTarget: 'pt' });
  native.apply(game, [title], new Map([[title.id, titlePt]]));
  // Session 2 backs up and translates the item only.
  assert(adapter.backupManager.createSessionBackup(game, [items], { engine: 'rpgmaker', sessionId: 'session-two' }).success);
  memory.store(item.clean, itemPt, { langSource: 'auto', langTarget: 'pt' });
  native.apply(game, [item], new Map([[item.id, itemPt]]));

  const rerun = (await adapter.extract(game, { sl: 'auto', tl: 'pt', reuseAppliedSource: true })).texts;
  const byId = new Map(rerun.map(text => [text.id, text]));
  check('text applied by the first session is recognised as applied', () => {
    assert.equal(byId.get(title.id).appliedTranslation, titlePt);
    assert.equal(byId.get(title.id).original, title.original);
  });
  check('text applied by the second session is recognised as applied', () => {
    assert.equal(byId.get(item.id).appliedTranslation, itemPt);
    assert.equal(byId.get(item.id).original, item.original);
  });

  // A text saved by an earlier run under en -> pt-BR is still ours for tl pt;
  // one saved only in another target language is not.
  const armors = path.join(game, 'data', 'Armors.json');
  const weapons = path.join(game, 'data', 'Weapons.json');
  fs.writeFileSync(armors, JSON.stringify([null, { id: 1, name: 'Woven cloak of the northern guard', description: '' }]));
  fs.writeFileSync(weapons, JSON.stringify([null, { id: 1, name: 'Iron spear of the river watch', description: '' }]));
  const fresh = native.extract(game).texts;
  const armor = fresh.find(text => text.file && text.file.endsWith('Armors.json'));
  const weapon = fresh.find(text => text.file && text.file.endsWith('Weapons.json'));
  assert(adapter.backupManager.createSessionBackup(game, [armors, weapons], { engine: 'rpgmaker', sessionId: 'session-three' }).success);
  const armorPt = 'Manto tecido da guarda do norte';
  const weaponEs = 'Lanza de hierro de la guardia del río';
  memory.store(armor.clean, armorPt, { langSource: 'en', langTarget: 'pt-BR' });
  memory.store(weapon.clean, weaponEs, { langSource: 'en', langTarget: 'es' });
  native.apply(game, [armor, weapon], new Map([[armor.id, armorPt], [weapon.id, weaponEs]]));
  const variants = new Map((await adapter.extract(game, { sl: 'auto', tl: 'pt', reuseAppliedSource: true })).texts.map(text => [text.id, text]));
  check('a translation saved as en -> pt-BR is recognised for target pt', () => {
    assert.equal(variants.get(armor.id).appliedTranslation, armorPt);
  });
  check('a translation saved only for another target language is not taken as applied', () => {
    assert.equal(variants.get(weapon.id).appliedTranslation, undefined);
  });

  fs.writeFileSync(system, JSON.stringify({ gameTitle: 'A different updated scene.' }));
  const changed = (await adapter.extract(game, { sl: 'auto', tl: 'pt', reuseAppliedSource: true })).texts;
  check('a text changed after the apply is not taken as applied', () => {
    const current = changed.find(text => text.id === title.id);
    assert.equal(current.appliedTranslation, undefined);
  });
  console.log(`pass=${pass} fail=0`);
})().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => {
  try { require('../../../src/services/cache').closeDb(); } catch {}
  try { if (memory.db) memory.db.close(); } catch {}
  fs.rmSync(temp, { recursive: true, force: true });
});
