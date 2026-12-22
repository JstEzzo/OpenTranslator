'use strict';
// Audit 2026-12-13: the cheat panel used to exist only when the game was
// launched from the OpenTranslator window (CheatOverlay.js in index.html plus a
// panel in the app). A game translated by the CLI and opened by Game.exe had no
// cheats at all. The panel is now an RPG Maker plugin registered last in
// js/plugins.js, opened in game with F8, installed by translate, removed by the
// translation rollback or by `opentranslator cheats --action remove`.
// Synthetic folders and a fake engine only; no real game is touched.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'opent-cheats-'));
if (!global.DATA_DIR) { global.DATA_DIR = path.join(temp, 'state'); fs.mkdirSync(global.DATA_DIR); }
global.ROOT = global.ROOT || path.resolve(__dirname, '../../..');
global.log = global.log || (() => {});

const Cheats = require('../../../src/engines/rpgmaker/installCheats');
const TEMPLATE = path.resolve(__dirname, '../../../resources/templates/OpenTranslatorCheats.js');

let passes = 0, failures = 0;
async function check(name, fn) {
  try { await fn(); passes++; console.log('  ok   ' + name); }
  catch (error) { failures++; console.log('  FAIL ' + name + '\n       ' + (error.stack || error.message)); }
}
const INDEX = 'var $plugins =\n[\n{"name":"VisuMZ_0_CoreEngine","status":true,"description":"core","parameters":{"a":"1"}},\n{"name":"Other","status":false,"description":"","parameters":{}}\n];\n';
function game(name, www) {
  const dir = path.join(temp, name), base = www ? path.join(dir, 'www') : dir;
  fs.mkdirSync(path.join(base, 'js', 'plugins'), { recursive: true });
  fs.mkdirSync(path.join(base, 'data'), { recursive: true });
  fs.writeFileSync(path.join(base, 'js', 'plugins.js'), INDEX);
  fs.mkdirSync(path.join(dir, 'save'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'save', 'file1.rmmzsave'), 'synthetic-save');
  return { dir, base, index: path.join(base, 'js', 'plugins.js'), plugin: path.join(base, 'js', 'plugins', 'OpenTranslatorCheats.js') };
}
const plain = value => JSON.parse(JSON.stringify(value)); // values made inside vm come from another realm
const plugins = file => { const t = fs.readFileSync(file, 'utf8'); return JSON.parse(t.slice(t.indexOf('['), t.lastIndexOf(']') + 1)); };

(async () => {
  for (const [label, www] of [['MZ (js/ na raiz)', false], ['MV (www/js/)', true]]) {
    await check(label + ': install registers the panel last, keeps the other entries and remove restores the exact bytes', () => {
      const g = game('install-' + (www ? 'mv' : 'mz'), www);
      const result = Cheats.install(g.dir);
      assert.equal(result.installed, true);
      const list = plugins(g.index);
      assert.equal(list.length, 3);
      assert.equal(list[2].name, 'OpenTranslatorCheats');
      assert.equal(list[2].parameters.key, 'F8');
      assert.deepEqual(list.slice(0, 2), plugins(path.join(temp, 'install-' + (www ? 'mv' : 'mz'), www ? 'www' : '', 'js', 'plugins.js')).slice(0, 2));
      assert.ok(fs.readFileSync(g.index, 'utf8').startsWith(INDEX.slice(0, INDEX.lastIndexOf('}') + 1)), 'other entries were rewritten');
      assert.ok(fs.readFileSync(g.plugin, 'utf8').startsWith('/* OpenTranslator:'));
      assert.equal(Cheats.status(g.dir).installed, true);
      Cheats.install(g.dir);
      assert.equal(plugins(g.index).filter(p => p.name === 'OpenTranslatorCheats').length, 1, 'install twice duplicated the entry');
      const removed = Cheats.uninstall(g.dir);
      assert.equal(removed.removed, true);
      assert.equal(fs.readFileSync(g.index, 'utf8'), INDEX);
      assert.equal(fs.existsSync(g.plugin), false);
      assert.equal(Cheats.status(g.dir).installed, false);
      assert.equal(fs.readFileSync(path.join(g.dir, 'save', 'file1.rmmzsave'), 'utf8'), 'synthetic-save');
    });
  }

  await check('a custom key is stored and kept on reinstall; an unsafe key is refused', () => {
    const g = game('key', false);
    Cheats.install(g.dir, null, { key: 'F7' });
    Cheats.install(g.dir);
    assert.equal(Cheats.status(g.dir).key, 'F7');
    assert.throws(() => Cheats.install(g.dir, null, { key: 'F8"});alert(1)//' }), /Invalid cheat key/);
  });

  await check('remove still works after another tool reformatted plugins.js, and leaves the others', () => {
    const g = game('reformat', false);
    Cheats.install(g.dir);
    const wrap = require('../../../src/engines/rpgmaker/installTextWrap');
    wrap.install(g.base);
    Cheats.install(g.dir);
    const settled = fs.readFileSync(g.index, 'utf8');
    wrap.install(g.base); Cheats.install(g.dir);
    assert.equal(fs.readFileSync(g.index, 'utf8'), settled, 'a repeated translation keeps changing plugins.js');
    Cheats.uninstall(g.dir);
    const names = plugins(g.index).map(p => p.name);
    assert.deepEqual(names, ['VisuMZ_0_CoreEngine', 'Other', 'OpenTranslatorTextWrap']);
  });

  await check('a foreign plugin with the same name is never overwritten nor deleted', () => {
    const g = game('foreign', false);
    fs.writeFileSync(g.plugin, '// someone else');
    assert.throws(() => Cheats.install(g.dir), /not owned/);
    assert.throws(() => Cheats.uninstall(g.dir), /not owned/);
    assert.equal(fs.readFileSync(g.plugin, 'utf8'), '// someone else');
    assert.equal(fs.readFileSync(g.index, 'utf8'), INDEX);
  });

  await check('a folder without plugins.js is reported as unsupported, not changed', () => {
    const dir = path.join(temp, 'not-rpgmaker'); fs.mkdirSync(dir);
    assert.equal(Cheats.install(dir).installed, false);
    assert.equal(Cheats.status(dir).supported, false);
    assert.deepEqual(fs.readdirSync(dir), []);
  });

  await check('translate installs the panel and the translation rollback removes it', async () => {
    const Rpg = require('../../../src/engines/rpgmaker/rpgMakerAdapter');
    const native = require('../../../src/engines/rpgmaker/nativeTextData');
    const g = game('translate', false);
    fs.writeFileSync(path.join(g.base, 'data', 'System.json'), JSON.stringify({ gameTitle: 'A traveler arrives at the village.' }));
    const adapter = new Rpg();
    const texts = native.extract(g.dir).texts;
    const title = texts.find(t => t.file && t.file.endsWith('System.json'));
    const applied = await adapter.apply(g.dir, [title], new Map([[title.id, 'Um viajante chega à aldeia.']]), { sessionId: 'job_1_cheat000' });
    assert.equal(applied.success, true, applied.error);
    assert.equal(applied.cheats?.installed, true, JSON.stringify(applied.cheats));
    assert.equal(Cheats.status(g.dir).installed, true);
    const restored = await adapter.rollback(g.dir, { sessionId: 'job_1_cheat000' });
    assert.equal(restored.success, true, restored.error);
    assert.equal(fs.readFileSync(g.index, 'utf8'), INDEX);
    assert.equal(fs.existsSync(g.plugin), false);
    assert.equal(fs.readFileSync(path.join(g.dir, 'save', 'file1.rmmzsave'), 'utf8'), 'synthetic-save');
  });

  await check('translate with cheats:false leaves no panel', async () => {
    const Rpg = require('../../../src/engines/rpgmaker/rpgMakerAdapter');
    const native = require('../../../src/engines/rpgmaker/nativeTextData');
    const g = game('translate-off', false);
    fs.writeFileSync(path.join(g.base, 'data', 'System.json'), JSON.stringify({ gameTitle: 'A traveler arrives at the village.' }));
    const title = native.extract(g.dir).texts.find(t => t.file && t.file.endsWith('System.json'));
    const applied = await new Rpg().apply(g.dir, [title], new Map([[title.id, 'Um viajante chega à aldeia.']]), { sessionId: 'job_2_cheat000', cheats: false });
    assert.equal(applied.success, true, applied.error);
    assert.equal(fs.existsSync(g.plugin), false);
  });

  // ---- The plugin itself, run against a small fake engine ----
  function engine(setup) {
    const ctx = {};
    function Base() {}
    Base.prototype.isThrough = function () { return false; };
    Base.prototype.realMoveSpeed = function () { return 4; };
    function Game_Player() { this.x = 3; this.y = 4; this.transfer = null; }
    Game_Player.prototype = Object.create(Base.prototype);
    Game_Player.prototype.isDebugThrough = function () { return false; };
    Game_Player.prototype.canEncounter = function () { return true; };
    Game_Player.prototype.direction = function () { return 2; };
    Game_Player.prototype.reserveTransfer = function (m, x, y) { this.transfer = [m, x, y]; };
    function Battler() {}
    Battler.prototype.setHp = function (v) { this._hp = Math.max(0, Math.min(this.mhp, v)); };
    Battler.prototype.setMp = function (v) { this._mp = v; };
    Battler.prototype.setTp = function (v) { this._tp = v; };
    function Game_Actor(name) { this._name = name; this.mhp = 100; this.mmp = 50; this._hp = 100; this.level = 1; this.params = [0, 0, 0, 0, 0, 0, 0, 0]; }
    Game_Actor.prototype = Object.create(Battler.prototype);
    Object.defineProperty(Game_Actor.prototype, 'hp', { get() { return this._hp; } });
    Game_Actor.prototype.name = function () { return this._name; };
    Game_Actor.prototype.maxLevel = function () { return 99; };
    Game_Actor.prototype.changeLevel = function (l) { this.level = l; };
    Game_Actor.prototype.addParam = function (id, v) { this.params[id] += v; };
    Game_Actor.prototype.recoverAll = function () { this._hp = this.mhp; };
    const actor = new Game_Actor('Hero');
    const items = [null, { id: 1, name: 'Potion' }, { id: 2, name: 'Ether' }];
    const owned = new Map();
    const party = {
      _gold: 10, gold() { return this._gold; }, maxGold() { return 99999999; }, gainGold(n) { this._gold += n; },
      members() { return [actor]; }, inBattle() { return false; }, maxItems() { return 99; },
      numItems(i) { return owned.get(i) || 0; }, gainItem(i, n) { owned.set(i, (owned.get(i) || 0) + n); }
    };
    let updates = 0;
    const SceneManager = { _scene: {}, _nextScene: null, updateScene() { updates++; }, updateMain() { this.updateScene(); } };
    const vars = { _data: [0, 5, 'abc', true, [1]], value(i) { return this._data[i]; }, setValue(i, v) { this._data[i] = v; } };
    const sw = { _data: [false, false, true], value(i) { return !!this._data[i]; }, setValue(i, v) { this._data[i] = v; } };
    Object.assign(ctx, {
      Game_Player, Game_Actor, SceneManager, PluginManager: { parameters: () => ({ key: 'F8' }) },
      $gameParty: party, $gamePlayer: new Game_Player(), $gameMap: { mapId: () => 1 }, $gameVariables: vars, $gameSwitches: sw,
      $dataItems: items, $dataWeapons: [null], $dataArmors: [null],
      $dataSystem: { variables: ['', 'Gold bonus', 'Name', 'Flag', 'List'], switches: ['', 'Door', 'Boss'] },
      $dataMapInfos: [null, { name: 'Town' }, { name: 'Cave' }]
    });
    ctx.window = ctx;
    if (setup) setup(ctx);
    vm.runInNewContext(fs.readFileSync(TEMPLATE, 'utf8'), ctx);
    return { ctx, actor, party, owned, items, updates: () => updates };
  }

  await check('plugin: noclip, encounters, step speed and god mode only change the game while switched on', () => {
    const { ctx, actor } = engine();
    const api = ctx.OpenTranslatorCheats, player = ctx.$gamePlayer;
    assert.equal(player.isThrough(), false); assert.equal(player.canEncounter(), true); assert.equal(player.realMoveSpeed(), 4);
    Object.assign(api.state, { through: true, noEncounter: true, moveSpeed: 6, godMode: true, infiniteMp: true });
    assert.equal(player.isThrough(), true); assert.equal(player.isDebugThrough(), true);
    assert.equal(player.canEncounter(), false); assert.equal(player.realMoveSpeed(), 6);
    actor.setHp(0); assert.equal(actor.hp, 100, 'god mode let HP fall');
    actor.setMp(0); assert.equal(actor._mp, 50);
    Object.assign(api.state, { through: false, noEncounter: false, moveSpeed: 0, godMode: false, infiniteMp: false });
    actor.setHp(30); assert.equal(actor.hp, 30);
    assert.equal(player.isThrough(), false); assert.equal(player.canEncounter(), true);
  });

  await check('plugin: game speed runs extra scene updates; the panel pauses the scene only when asked', () => {
    const { ctx, updates } = engine();
    const api = ctx.OpenTranslatorCheats;
    for (let i = 0; i < 10; i++) ctx.SceneManager.updateMain();
    assert.equal(updates(), 10);
    api.state.speed = 3;
    for (let i = 0; i < 10; i++) ctx.SceneManager.updateMain();
    assert.equal(updates(), 40);
    api.state.speed = 1.5;
    for (let i = 0; i < 10; i++) ctx.SceneManager.updateMain();
    assert.equal(updates(), 55);
    api.state.open = true;
    ctx.SceneManager.updateMain();
    assert.equal(updates(), 56, 'the open panel paused the game by default');
    api.state.pauseWhileOpen = true;
    ctx.SceneManager.updateMain();
    assert.equal(updates(), 56);
  });

  // Minimal DOM: enough for the panel to build its tabs.
  function fakeDocument() {
    const ids = new Map();
    const node = tag => ({
      tagName: String(tag).toUpperCase(), children: [], style: {}, attrs: {}, listeners: {}, _text: '', scrollTop: 0,
      set textContent(v) { this._text = String(v); this.children = []; },
      get textContent() { return this._text + this.children.map(c => c.textContent).join(''); },
      appendChild(c) { this.children.push(c); return c; },
      setAttribute(k, v) { this.attrs[k] = String(v); if (k === 'id') ids.set(String(v), this); },
      getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; },
      addEventListener(t, f) { (this.listeners[t] = this.listeners[t] || []).push(f); }, focus() {}, blur() {}
    });
    const d = { createElement: node, createTextNode: t => ({ textContent: String(t) }), getElementById: id => ids.get(id) || null,
      addEventListener() {}, activeElement: null };
    d.head = node('head'); d.body = node('body'); d.documentElement = node('html');
    return d;
  }

  await check('plugin: F8 opens the panel in its own window, the game keeps running and F8 there closes it', () => {
    const opened = [];
    const child = { closed: false, document: fakeDocument(), listeners: {}, focus() {},
      addEventListener(t, f) { (this.listeners[t] = this.listeners[t] || []).push(f); },
      close() { this.closed = true; (this.listeners.beforeunload || []).forEach(f => f()); } };
    let focused = true;
    const { ctx, updates } = engine(c => {
      c.document = fakeDocument();
      c.open = (url, name) => { opened.push(name); child.closed = false; return child; };
      // MZ only updates the scene while the game window has the focus.
      c.SceneManager.isGameActive = () => focused;
      c.SceneManager.updateScene = function () { if (this.isGameActive()) updates.count = (updates.count || 0) + 1; };
    });
    const api = ctx.OpenTranslatorCheats;
    assert.equal(api.open(), true);
    assert.deepEqual(opened, ['OpenTranslatorCheats']);
    assert.equal(api.windowOpen(), true);
    assert.equal(ctx.document.getElementById('otc-panel'), null, 'the panel was drawn over the game');
    const panel = child.document.getElementById('otc-panel');
    assert.ok(panel && /Dinheiro/.test(panel.textContent), 'the window has no panel');
    assert.ok(!/Pausar o jogo/.test(panel.textContent), 'the window offers to pause the game');
    focused = false;
    for (let i = 0; i < 5; i++) ctx.SceneManager.updateMain();
    assert.equal(updates.count, 5, 'the game stopped while the panel window had the focus');
    const keys = child.listeners.keydown[0];
    keys({ code: 'F8', key: 'F8', preventDefault() {} });
    assert.equal(child.closed, true); assert.equal(api.windowOpen(), false); assert.equal(api.state.open, false);
    ctx.SceneManager.updateMain();
    assert.equal(updates.count, 5, 'the closed window still counted as focus');
  });

  await check('plugin: without windows (blocked pop-up) the panel opens over the game without pausing it', () => {
    const { ctx, updates } = engine(c => { c.document = fakeDocument(); c.open = () => null; });
    const api = ctx.OpenTranslatorCheats;
    assert.equal(api.open(), true);
    assert.equal(api.windowOpen(), false);
    assert.ok(ctx.document.body.children.some(n => n.attrs.id === 'otc-panel'));
    const before = updates();
    ctx.SceneManager.updateMain();
    assert.equal(updates(), before + 1);
  });

  await check('plugin: gold, items, level, stats, variables, switches and teleport', () => {
    const { ctx, actor, party, items } = engine();
    const a = ctx.OpenTranslatorCheats.actions;
    assert.equal(a.setGold(5000), 5000); assert.equal(a.setGold(-3), 0); assert.equal(party.gold(), 0);
    assert.deepEqual(plain(a.searchItems('item', 'eth').map(i => i.name)), ['Ether']);
    assert.equal(a.setItemCount('item', 1, 7), 7); assert.equal(party.numItems(items[1]), 7);
    assert.equal(a.setItemCount('item', 1, 500), 99);
    assert.equal(a.setLevel(0, 42), 42); assert.equal(actor.level, 42);
    a.addParam(0, 2, 10); assert.equal(actor.params[2], 10);
    assert.equal(a.setVariable(1, '12'), 12);
    assert.equal(a.setVariable(2, 'xyz'), 'xyz');
    assert.equal(a.setVariable(3, 'false'), false);
    assert.equal(a.setVariable(4, '9'), false, 'a list variable must not be overwritten');
    assert.equal(a.setVariable(1, 'abc'), false, 'a number variable must stay a number');
    assert.deepEqual(plain(a.variables('gold').map(v => v.id)), [1]);
    assert.deepEqual(plain(a.switches('').map(s => s.id)), [1, 2]);
    assert.equal(a.setSwitch(1, true), true);
    assert.deepEqual(plain(a.maps().map(m => m.name)), ['Town', 'Cave']);
    assert.equal(a.teleport(2, 5, 6), true); assert.deepEqual(plain(ctx.$gamePlayer.transfer), [2, 5, 6]);
    assert.equal(a.teleport(9, 1, 1), false, 'teleport to a missing map');
    assert.equal(a.saveSpot('Casa').label, 'Casa');
    assert.equal(a.winBattle(), false, 'win only inside a battle');
  });

  await check('plugin: a self variable or switch that throws outside an event is listed locked, not an error', () => {
    const { ctx } = engine();
    const a = ctx.OpenTranslatorCheats.actions;
    const selfError = () => { throw new Error('invalid timing'); };
    const vars = ctx.$gameVariables, sw = ctx.$gameSwitches;
    const readVar = vars.value.bind(vars), readSw = sw.value.bind(sw);
    vars.value = i => (i === 2 ? selfError() : readVar(i));
    sw.value = i => (i === 2 ? selfError() : readSw(i));
    const list = plain(a.variables(''));
    assert.deepEqual(list.map(v => [v.id, v.locked]), [[1, false], [2, true], [3, false], [4, false]]);
    assert.equal(a.setVariable(2, 'x'), false);
    assert.equal(vars._data[2], 'abc', 'a locked variable is not written');
    assert.deepEqual(plain(a.switches('').filter(s => s.locked).map(s => s.id)), [2]);
    assert.equal(a.setSwitch(2, false), false);
  });

  await check('plugin: F7 speed toggle keeps the chosen fast speed; passability follows the engine flags', () => {
    const { ctx } = engine();
    const a = ctx.OpenTranslatorCheats.actions, st = ctx.OpenTranslatorCheats.state;
    assert.equal(a.toggleTurbo(), 3); assert.equal(a.toggleTurbo(), 1);
    a.setSpeed(6); assert.equal(st.turbo, 6); assert.equal(a.toggleTurbo(), 1); assert.equal(a.toggleTurbo(), 6);
    assert.equal(a.setSpeed(50), 10);
    ctx.$dataTilesets = [null, { flags: [0x10, 0x00, 0x0f, 0x01] }];
    // 3x1 map: floor, wall, floor under a star tile; a one-direction tile over a wall stays blocked.
    const grid = a.passability({ width: 3, height: 1, tilesetId: 1, data: [1, 2, 1, 0, 3, 0, 0, 0, 0, 0, 0, 0] });
    assert.deepEqual(plain(grid.cells), [1, 0, 1]);
    assert.equal(a.passability(null), null);
  });

  await check('search finds by name, id, value or quantity: 10, =5, >0, 1-9, #2, ligado/desligado', () => {
    const { ctx, owned, items } = engine();
    const a = ctx.OpenTranslatorCheats.actions;
    owned.set(items[1], 5); owned.set(items[2], 0);
    const names = list => JSON.parse(JSON.stringify(list.map(row => row.id)));
    assert.deepEqual(names(a.searchItems('item', 'pot')), [1]);
    assert.deepEqual(names(a.searchItems('item', '5')), [1], 'a number finds the quantity');
    assert.deepEqual(names(a.searchItems('item', '2')), [2], 'or the id');
    assert.deepEqual(names(a.searchItems('item', '>0')), [1]);
    assert.deepEqual(names(a.searchItems('item', '=0')), [2]);
    assert.deepEqual(names(a.searchItems('item', '#2')), [2]);
    assert.deepEqual(names(a.searchItems('item', '3-9')), [1]);
    // variables: [0, 5, 'abc', true, [1]]
    assert.deepEqual(names(a.variables('5')), [1]);
    assert.deepEqual(names(a.variables('>=1')), [1, 3]);
    assert.deepEqual(names(a.variables('abc')), [2], 'text also matches a text value');
    assert.deepEqual(names(a.variables('#2-3')), [2, 3]);
    assert.deepEqual(names(a.variables('gold')), [1]);
    // switches: [false, false, true]
    assert.deepEqual(names(a.switches('ligado')), [2]);
    assert.deepEqual(names(a.switches('desligado')), [1]);
    assert.deepEqual(names(a.switches('door')), [1]);
  });

  await check('Map tab: lists the current map events and changes them (go to, bring, erase/restore, through, self switches, run)', () => {
    const { ctx } = engine(c => {
      function Ev(id, x, y) { this._id = id; this.x = x; this.y = y; this._pageIndex = 0; this._trigger = 0; this._erased = false; this._through = false; this.started = 0; }
      Ev.prototype.eventId = function () { return this._id; };
      Ev.prototype.event = function () { return { name: 'Door ' + this._id, pages: [{}, {}] }; };
      Ev.prototype.isThrough = function () { return this._through; };
      Ev.prototype.setThrough = function (v) { this._through = v; };
      Ev.prototype.locate = function (x, y) { this.x = x; this.y = y; };
      Ev.prototype.erase = function () { this._erased = true; };
      Ev.prototype.refresh = function () { this.refreshed = true; };
      Ev.prototype.start = function () { this.started++; };
      const list = [null, new Ev(1, 5, 5), new Ev(2, 8, 2)];
      c.$gameMap = { mapId: () => 7, events: () => list.filter(Boolean), event: id => list[id],
        roundXWithDirection: (x, d) => x + (d === 6 ? 1 : d === 4 ? -1 : 0), roundYWithDirection: (y, d) => y + (d === 2 ? 1 : d === 8 ? -1 : 0),
        isValid: (x, y) => x >= 0 && y >= 0 && y < 20 };
      const store = {};
      c.$gameSelfSwitches = { value: k => !!store[k.join()], setValue: (k, v) => { store[k.join()] = v; } };
      c.$gamePlayer.locate = function (x, y) { this.x = x; this.y = y; };
      c.__events = list;
    });
    const a = ctx.OpenTranslatorCheats.actions, list = ctx.__events;
    const rows = a.events();
    assert.equal(rows.length, 2);
    assert.deepEqual({ id: rows[0].id, name: rows[0].name, x: rows[0].x, page: rows[0].page, pages: rows[0].pages }, { id: 1, name: 'Door 1', x: 5, page: 1, pages: 2 });
    assert.equal(a.eventAction(1, 'goto'), true);
    assert.deepEqual([ctx.$gamePlayer.x, ctx.$gamePlayer.y], [5, 6]);
    a.eventAction(2, 'bring');
    assert.deepEqual([list[2].x, list[2].y], [5, 7]);
    a.eventAction(1, 'erase'); assert.equal(a.events()[0].erased, true);
    assert.equal(a.eventAction(1, 'start'), false, 'an erased event does not run');
    a.eventAction(1, 'restore'); assert.equal(list[1]._erased, false); assert.ok(list[1].refreshed);
    assert.equal(a.eventAction(1, 'start'), true); assert.equal(list[1].started, 1);
    assert.equal(a.eventAction(2, 'through'), true);
    a.eventAction(2, 'move', 10, 11); assert.deepEqual([list[2].x, list[2].y], [10, 11]);
    assert.equal(a.setSelfSwitch(2, 'B', true), true);
    assert.equal(a.events()[1].self.B, true);
    assert.equal(a.setSelfSwitch(2, 'Z', true), false);
    assert.equal(a.eventAction(99, 'goto'), false);
  });

  await check('translate extracts variable and switch names, but not names with plugin tags, code, a symbol prefix (SelfVariable % #) or used as keys', () => {
    const native = require('../../../src/engines/rpgmaker/nativeTextData');
    const g = game('names', false);
    fs.writeFileSync(path.join(g.base, 'data', 'System.json'), JSON.stringify({ gameTitle: 'Title',
      variables: ['', 'Gold earned', 'Kills <Self>', 'Score', '', 'Kills (boss) = 3', '%Target event ID', '#Speed'],
      switches: ['', 'Door opened', 'Night <JS> true', '', 'Code {x}', '%Shared flag', '!Hidden'] }));
    fs.writeFileSync(path.join(g.base, 'data', 'CommonEvents.json'), JSON.stringify([null, { list: [
      { code: 355, indent: 0, parameters: ['if ($dataSystem.variables[3] === "Score") {}'] }, { code: 0, indent: 0, parameters: [] }] }]));
    const rows = native.extract(g.dir).texts.filter(t => ['variables', 'switches'].includes(t.keys[0]));
    assert.deepEqual(rows.map(t => t.original).sort(), ['Door opened', 'Gold earned', 'Kills (boss) = 3']);
    assert.ok(rows.every(t => t.category === 'system.' + t.keys[0]));
  });

  try { fs.rmSync(temp, { recursive: true, force: true }); } catch { /* the state database may still be open */ }
  console.log(`pass=${passes} fail=${failures}`);
  process.exitCode = failures ? 1 : 0;
})();
