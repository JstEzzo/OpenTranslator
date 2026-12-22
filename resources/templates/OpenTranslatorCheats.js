/* OpenTranslator: painel de cheats dentro do jogo para RPG Maker MV/MZ. Remover: opentranslator cheats --game <pasta> --action remove */
/*:
 * @target MZ
 * @plugindesc [OpenTranslator] Painel de cheats dentro do jogo (tecla F8).
 * @author OpenTranslator
 *
 * @param key
 * @text Tecla do painel
 * @desc Codigo da tecla que abre e fecha o painel (KeyboardEvent.code), por exemplo F8.
 * @default F8
 *
 * @help
 * F8 abre o painel numa janela separada e o jogo continua rodando; F8 ou Esc fecham.
 * Sem suporte a janelas, o painel abre por cima do jogo.
 * F7 liga e desliga a velocidade rapida; Shift+F7 troca a velocidade rapida.
 * Os cheats ligados ficam so na memoria e nao sao gravados nos saves.
 */
(function (root) {
  'use strict';
  var NAME = 'OpenTranslatorCheats';
  if (root.OpenTranslatorCheats) return;

  function has(name) { return typeof root[name] !== 'undefined' && root[name] !== null; }
  function params() {
    try { return (has('PluginManager') && root.PluginManager.parameters(NAME)) || {}; } catch (e) { return {}; }
  }
  var settings = params();
  var SPEEDS = [1, 1.5, 2, 3, 4, 6, 8, 10];
  var state = {
    open: false, tab: 'geral', through: false, noEncounter: false, godMode: false, infiniteMp: false,
    speed: 1, turbo: 3, moveSpeed: 0, pauseWhileOpen: false, inGame: false, spots: [],
    key: String(settings.key || 'F8'), speedKey: 'F7', left: 24, top: 24
  };
  var accum = 0, liveTick = 0;

  // ---------- Ganchos no motor (o plugin carrega depois de todos os outros) ----------
  function wrap(proto, method, make) {
    if (!proto || typeof proto[method] !== 'function' || proto[method].__opentCheats) return;
    var replaced = make(proto[method]);
    replaced.__opentCheats = true;
    proto[method] = replaced;
  }

  function installHooks() {
    if (has('Game_Player')) {
      var player = root.Game_Player.prototype;
      wrap(player, 'isDebugThrough', function (original) {
        return function () { return state.through || original.apply(this, arguments); };
      });
      wrap(player, 'isThrough', function (original) {
        return function () { return state.through || original.apply(this, arguments); };
      });
      wrap(player, 'canEncounter', function (original) {
        return function () { return state.noEncounter ? false : original.apply(this, arguments); };
      });
      wrap(player, 'realMoveSpeed', function (original) {
        return function () { return state.moveSpeed > 0 ? state.moveSpeed : original.apply(this, arguments); };
      });
    }
    if (has('Game_Actor')) {
      var actor = root.Game_Actor.prototype;
      wrap(actor, 'setHp', function (original) {
        return function (hp) { return original.call(this, state.godMode ? this.mhp : hp); };
      });
      wrap(actor, 'setMp', function (original) {
        return function (mp) { return original.call(this, state.infiniteMp ? this.mmp : mp); };
      });
      wrap(actor, 'setTp', function (original) {
        return function (tp) {
          var max = typeof this.maxTp === 'function' ? this.maxTp() : 100;
          return original.call(this, state.infiniteMp ? max : tp);
        };
      });
    }
    if (has('SceneManager')) {
      wrap(root.SceneManager, 'updateScene', function (original) {
        return function () {
          if (state.open && state.pauseWhileOpen) return undefined;
          var result = original.apply(this, arguments);
          if (state.speed > 1) {
            accum += state.speed - 1;
            while (accum >= 1) {
              accum -= 1;
              if (this._nextScene || !this._scene) { accum = 0; break; }
              original.apply(this, arguments);
            }
          } else accum = 0;
          return result;
        };
      });
      wrap(root.SceneManager, 'updateMain', function (original) {
        return function () { var r = original.apply(this, arguments); tickToast(); tickLive(); return r; };
      });
      // O MZ so atualiza a cena com a janela do jogo em foco; a janela do painel conta como foco.
      wrap(root.SceneManager, 'isGameActive', function (original) {
        return function () { return windowOpen() || original.apply(this, arguments); };
      });
    }
  }

  // ---------- Acoes (sem DOM, testaveis) ----------
  function party() { return has('$gameParty') ? root.$gameParty : null; }
  function members() { var p = party(); return p && typeof p.members === 'function' ? p.members() : []; }
  function inBattle() { var p = party(); return !!(p && typeof p.inBattle === 'function' && p.inBattle()); }
  function toInt(value) { var n = Number(value); if (!isFinite(n)) throw new Error('Número inválido'); return Math.floor(n); }
  function database(kind) {
    return kind === 'weapon' ? root.$dataWeapons : kind === 'armor' ? root.$dataArmors : root.$dataItems;
  }
  // Search used by Items, Variables and Switches. "10" finds id 10 or value 10;
  // "=10 >5 <3 >=1 <=9 !=0 5-10" compare the value (the quantity for items);
  // "#12" or "#10-20" match ids only; "ligado"/"desligado" match switches; text matches names.
  function matcher(query) {
    var q = String(query || '').trim().toLowerCase();
    if (!q) return function () { return true; };
    var num = function (v) {
      if (typeof v === 'number') return v;
      if (typeof v === 'boolean') return v ? 1 : 0;
      if (typeof v === 'string' && /^\s*-?\d+(?:\.\d+)?\s*$/.test(v)) return Number(v);
      return NaN;
    };
    var m;
    if ((m = q.match(/^#\s*(\d+)(?:\s*-\s*(\d+))?$/))) {
      var a = Number(m[1]), b = m[2] ? Number(m[2]) : a;
      return function (id) { return id >= Math.min(a, b) && id <= Math.max(a, b); };
    }
    if ((m = q.match(/^(>=|<=|!=|=|>|<)\s*(-?\d+(?:\.\d+)?)$/))) {
      var op = m[1], n = Number(m[2]);
      return function (id, names, value) {
        var v = num(value); if (isNaN(v)) return op === '!=' ? true : false;
        return op === '=' ? v === n : op === '!=' ? v !== n : op === '>' ? v > n : op === '<' ? v < n : op === '>=' ? v >= n : v <= n;
      };
    }
    if ((m = q.match(/^(-?\d+(?:\.\d+)?)\s*-\s*(-?\d+(?:\.\d+)?)$/))) {
      var lo = Math.min(Number(m[1]), Number(m[2])), hi = Math.max(Number(m[1]), Number(m[2]));
      return function (id, names, value) { var v = num(value); return !isNaN(v) && v >= lo && v <= hi; };
    }
    if (/^-?\d+(?:\.\d+)?$/.test(q)) {
      var exact = Number(q);
      return function (id, names, value) { return id === exact || num(value) === exact; };
    }
    if (/^(ligad[oa]s?|on|true|sim)$/.test(q)) return function (id, names, value) { return value === true; };
    if (/^(desligad[oa]s?|off|false|não|nao)$/.test(q)) return function (id, names, value) { return value === false; };
    var words = q.split(/\s+/);
    return function (id, names, value) {
      var hay = names.join(' ').toLowerCase() + (typeof value === 'string' ? ' ' + value.toLowerCase() : '');
      return words.every(function (w) { return hay.indexOf(w) >= 0; });
    };
  }
  function pad3(n) { n = String(n); while (n.length < 3) n = '0' + n; return n; }

  var actions = {
    setGold: function (value) {
      var p = party(); if (!p) return false;
      var max = typeof p.maxGold === 'function' ? p.maxGold() : 99999999;
      var target = Math.max(0, Math.min(max, toInt(value)));
      p.gainGold(target - p.gold());
      return p.gold();
    },
    setItemCount: function (kind, id, value) {
      var p = party(), list = database(kind), item = list && list[toInt(id)];
      if (!p || !item) return false;
      var max = typeof p.maxItems === 'function' ? p.maxItems(item) : 99;
      var target = Math.max(0, Math.min(max, toInt(value)));
      p.gainItem(item, target - p.numItems(item), false);
      return p.numItems(item);
    },
    searchItems: function (kind, query, limit) {
      var list = database(kind) || [], p = party(), match = matcher(query), out = [];
      for (var i = 1; i < list.length && out.length < (limit || 200); i++) {
        var item = list[i];
        if (!item || !item.name) continue;
        // The translated display name (names the game looks up keep the original).
        var shownName = typeof item.otDisplayName === 'string' && item.otDisplayName ? item.otDisplayName : item.name;
        var count = p ? p.numItems(item) : 0;
        if (!match(i, [shownName, item.name], count)) continue;
        out.push({ id: i, name: shownName, count: count });
      }
      return out;
    },
    recoverParty: function () { members().forEach(function (a) { if (a.recoverAll) a.recoverAll(); }); return true; },
    setLevel: function (index, value) {
      var a = members()[index]; if (!a || typeof a.changeLevel !== 'function') return false;
      var max = typeof a.maxLevel === 'function' ? a.maxLevel() : 99;
      a.changeLevel(Math.max(1, Math.min(max, toInt(value))), false);
      return a.level;
    },
    addParam: function (index, paramId, value) {
      var a = members()[index]; if (!a || typeof a.addParam !== 'function') return false;
      a.addParam(toInt(paramId), toInt(value)); return true;
    },
    // Plugins of event-own variables/switches (self variables) throw when one
    // of their ids is read outside an event: those rows are shown locked.
    safeValue: function (store, id) {
      try { return { value: store.value(id), locked: false }; }
      catch (e) { return { value: store._data ? store._data[id] : undefined, locked: true }; }
    },
    variables: function (query, limit) {
      var names = (root.$dataSystem && root.$dataSystem.variables) || [], q = String(query || '').trim(), match = matcher(query), out = [];
      var values = root.$gameVariables;
      var count = Math.max(names.length, values && values._data ? values._data.length : 0);
      for (var i = 1; i < count && out.length < (limit || 150); i++) {
        var read = values ? actions.safeValue(values, i) : { value: 0, locked: false }, name = names[i] || '', value = read.value;
        if (!q && !name && !value) continue;
        if (q && !match(i, [String(name)], value)) continue;
        out.push({ id: i, name: name, value: value, type: typeof value, locked: read.locked });
      }
      return out;
    },
    setVariable: function (id, text) {
      var vars = root.$gameVariables; if (!vars) return false;
      var read = actions.safeValue(vars, toInt(id)), current = read.value, next;
      if (read.locked) return false;
      if (typeof current === 'number') next = Number(text);
      else if (typeof current === 'boolean') next = String(text).toLowerCase() === 'true';
      else if (typeof current === 'string') next = String(text);
      else if (current === null || current === undefined) next = isFinite(Number(text)) && String(text).trim() !== '' ? Number(text) : String(text);
      else return false; // listas e objetos ficam como estao
      if (typeof next === 'number' && !isFinite(next)) return false;
      try { vars.setValue(toInt(id), next); return vars.value(toInt(id)); } catch (e) { return false; }
    },
    switches: function (query, limit) {
      var names = (root.$dataSystem && root.$dataSystem.switches) || [], q = String(query || '').trim(), match = matcher(query), out = [];
      var sw = root.$gameSwitches;
      var count = Math.max(names.length, sw && sw._data ? sw._data.length : 0);
      for (var i = 1; i < count && out.length < (limit || 150); i++) {
        var read = sw ? actions.safeValue(sw, i) : { value: false, locked: false }, name = names[i] || '', value = !!read.value;
        if (!q && !name && !value) continue;
        if (q && !match(i, [String(name)], value)) continue;
        out.push({ id: i, name: name, value: value, locked: read.locked });
      }
      return out;
    },
    setSwitch: function (id, value) {
      if (!root.$gameSwitches) return false;
      if (actions.safeValue(root.$gameSwitches, toInt(id)).locked) return false;
      try { root.$gameSwitches.setValue(toInt(id), !!value); return root.$gameSwitches.value(toInt(id)); } catch (e) { return false; }
    },
    maps: function () {
      var info = root.$dataMapInfos || [], out = [];
      for (var i = 1; i < info.length; i++) if (info[i]) out.push({ id: i, name: info[i].name || ('Mapa ' + i) });
      return out;
    },
    position: function () {
      if (!has('$gameMap') || !has('$gamePlayer')) return null;
      return { mapId: root.$gameMap.mapId(), x: root.$gamePlayer.x, y: root.$gamePlayer.y };
    },
    teleport: function (mapId, x, y) {
      var info = root.$dataMapInfos || [];
      var id = toInt(mapId);
      if (!info[id] || !has('$gamePlayer') || inBattle()) return false;
      var dir = typeof root.$gamePlayer.direction === 'function' ? root.$gamePlayer.direction() : 2;
      root.$gamePlayer.reserveTransfer(id, Math.max(0, toInt(x)), Math.max(0, toInt(y)), dir, 0);
      return true;
    },
    // ---------- Eventos do mapa atual (inspecionar e alterar, como no MTool) ----------
    gameEvent: function (id) {
      return has('$gameMap') && typeof root.$gameMap.event === 'function' ? root.$gameMap.event(toInt(id)) || null : null;
    },
    events: function () {
      if (!has('$gameMap') || typeof root.$gameMap.events !== 'function') return [];
      var mapId = root.$gameMap.mapId(), self = root.$gameSelfSwitches;
      return root.$gameMap.events().filter(Boolean).map(function (ev) {
        var data = typeof ev.event === 'function' ? ev.event() : null, sw = {};
        ['A', 'B', 'C', 'D'].forEach(function (letter) {
          try { sw[letter] = !!(self && self.value([mapId, ev.eventId(), letter])); } catch (e) { sw[letter] = false; }
        });
        return { id: ev.eventId(), name: (data && data.name) || '', x: ev.x, y: ev.y,
          page: typeof ev._pageIndex === 'number' ? ev._pageIndex + 1 : 0, pages: data && data.pages ? data.pages.length : 0,
          trigger: typeof ev._trigger === 'number' ? ev._trigger : null, erased: !!ev._erased,
          through: typeof ev.isThrough === 'function' ? ev.isThrough() : false, self: sw };
      });
    },
    eventAction: function (id, what, x, y) {
      var ev = actions.gameEvent(id), player = root.$gamePlayer, map = root.$gameMap;
      if (!ev || !player) return false;
      if (what === 'start') { if (ev._erased || typeof ev.start !== 'function') return false; ev.start(); return true; }
      if (what === 'erase') { ev.erase(); return true; }
      if (what === 'restore') { ev._erased = false; ev.refresh(); return true; }
      if (what === 'through') { ev.setThrough(!ev.isThrough()); return ev.isThrough(); }
      if (what === 'bring') {
        var d = player.direction();
        ev.locate(map.roundXWithDirection(player.x, d), map.roundYWithDirection(player.y, d)); return true;
      }
      if (what === 'goto') {
        if (inBattle()) return false;
        var below = typeof map.isValid === 'function' && map.isValid(ev.x, ev.y + 1);
        player.locate(ev.x, below ? ev.y + 1 : ev.y); return true;
      }
      if (what === 'move') { ev.locate(toInt(x), toInt(y)); return true; }
      return false;
    },
    setSelfSwitch: function (id, letter, value) {
      if (!has('$gameSelfSwitches') || !has('$gameMap') || 'ABCD'.indexOf(String(letter)) < 0) return false;
      root.$gameSelfSwitches.setValue([root.$gameMap.mapId(), toInt(id), String(letter)], !!value);
      return true;
    },
    saveSpot: function (label) {
      var here = actions.position(); if (!here) return false;
      here.label = String(label || ('Local ' + (state.spots.length + 1)));
      state.spots.push(here); return here;
    },
    // Mapa de passagem: 1 = da para andar, 0 = bloqueado (mesma regra do Game_Map.checkPassage).
    passability: function (map) {
      if (!map || !map.data || !map.width || !map.height) return null;
      var tileset = (root.$dataTilesets || [])[map.tilesetId], flags = (tileset && tileset.flags) || [];
      var w = map.width, h = map.height, out = [];
      for (var y = 0; y < h; y++) {
        for (var x = 0; x < w; x++) {
          var pass = 0;
          for (var z = 3; z >= 0; z--) {
            var tile = map.data[(z * h + y) * w + x] || 0, flag = flags[tile] || 0;
            if ((flag & 0x10) !== 0) continue;
            if ((flag & 0x0f) === 0) { pass = 1; break; }
            if ((flag & 0x0f) === 0x0f) break;
          }
          out.push(pass);
        }
      }
      return { width: w, height: h, cells: out };
    },
    loadMap: function (mapId, done) {
      var id = toInt(mapId);
      if (has('$gameMap') && root.$gameMap.mapId() === id && root.$dataMap) { done(root.$dataMap); return; }
      if (state.mapCache && state.mapCache.id === id) { done(state.mapCache.data); return; }
      if (typeof XMLHttpRequest === 'undefined') { done(null); return; }
      var finish = done;
      done = function (data) { if (data) state.mapCache = { id: id, data: data }; finish(data); };
      var xhr = new XMLHttpRequest();
      xhr.open('GET', 'data/Map' + pad3(id) + '.json');
      xhr.overrideMimeType && xhr.overrideMimeType('application/json');
      xhr.onload = function () { try { done(xhr.status < 400 ? JSON.parse(xhr.responseText) : null); } catch (e) { done(null); } };
      xhr.onerror = function () { done(null); };
      xhr.send();
    },
    setSpeed: function (value) {
      var n = Number(value);
      state.speed = isFinite(n) ? Math.max(1, Math.min(10, n)) : 1;
      if (state.speed > 1) state.turbo = state.speed;
      return state.speed;
    },
    toggleTurbo: function () { state.speed = state.speed > 1 ? 1 : state.turbo; return state.speed; },
    nextTurbo: function () {
      var i = SPEEDS.indexOf(state.turbo);
      state.turbo = SPEEDS[(i + 1) % SPEEDS.length] === 1 ? SPEEDS[1] : SPEEDS[(i + 1) % SPEEDS.length];
      if (state.speed > 1) state.speed = state.turbo;
      return state.turbo;
    },
    winBattle: function () {
      if (!inBattle() || !has('$gameTroop')) return false;
      root.$gameTroop.members().forEach(function (e) { e.setHp(0); if (e.refresh) e.refresh(); });
      return true;
    },
    enemiesTo1: function () {
      if (!inBattle() || !has('$gameTroop')) return false;
      root.$gameTroop.members().forEach(function (e) { if (e.isAlive && e.isAlive()) e.setHp(1); });
      return true;
    },
    escapeBattle: function () {
      if (!inBattle() || !has('BattleManager')) return false;
      var p = party(); if (p && p.performEscape) p.performEscape();
      root.BattleManager._escaped = true;
      root.BattleManager.processAbort();
      return true;
    }
  };

  // ---------- Interface (DOM criado so quando o painel abre) ----------
  var panel = null, body = null, toast = null, toastFrames = 0, win = null, doc = null, pressing = false;
  var TABS = [['geral', 'Geral', '⚙'], ['grupo', 'Grupo', '♥'], ['itens', 'Itens', '◆'], ['vars', 'Variáveis', '#'],
    ['switches', 'Interruptores', '◐'], ['teleporte', 'Mapa', '➤'], ['batalha', 'Batalha', '⚔']];
  var LIVE = { geral: true, grupo: true, batalha: true, teleporte: true };

  function el(tag, attrs, children) { return make(doc || document, tag, attrs, children); }
  function make(d, tag, attrs, children) {
    var node = d.createElement(tag);
    for (var k in attrs || {}) {
      if (k === 'text') node.textContent = attrs[k];
      else if (k === 'on') for (var ev in attrs.on) node.addEventListener(ev, attrs.on[ev]);
      else node.setAttribute(k, attrs[k]);
    }
    (children || []).forEach(function (c) { if (c) node.appendChild(typeof c === 'string' ? d.createTextNode(c) : c); });
    return node;
  }
  function act(fn, keep) {
    return function () { try { fn(); } catch (e) { notify('Erro: ' + e.message); } if (!keep) render(); };
  }
  function button(text, fn, kind) { return el('button', { class: 'otc-btn' + (kind ? ' ' + kind : ''), text: text, on: { click: act(fn) } }); }
  function input(value, size) {
    return el('input', { class: 'otc-in' + (size ? ' ' + size : ''), value: value === undefined || value === null ? '' : String(value), spellcheck: 'false' });
  }
  function section(title) { return el('div', { class: 'otc-sec', text: title }); }
  function line(children, cls) { return el('div', { class: 'otc-line' + (cls ? ' ' + cls : '') }, children); }
  function note(text) { return el('div', { class: 'otc-note', text: text }); }
  function toggle(text, key, hint) {
    var box = el('input', { type: 'checkbox' });
    box.checked = !!state[key];
    box.addEventListener('change', function () { state[key] = box.checked; });
    return el('label', { class: 'otc-toggle' }, [box, el('span', { class: 'otc-knob' }),
      el('span', { class: 'otc-tl' }, [text, hint ? el('small', { text: hint }) : null])]);
  }
  function list() { return el('div', { class: 'otc-list' }); }

  var P = '#otc-panel';
  var CSS = [
    P + '{--bg:#0f1116;--side:#14171d;--card:#171a21;--line:#252a34;--text:#e8eaf0;--muted:#8b92a1;--acc:#8ea2ff;--accbg:rgba(142,162,255,.14);',
    'display:flex;flex-direction:column;background:var(--bg);color:var(--text);font:13px/1.45 "Segoe UI",system-ui,sans-serif;user-select:none}',
    P + ' *{box-sizing:border-box}',
    P + '.otc-float{position:fixed;z-index:2147483000;width:700px;height:590px;max-height:90vh;border:1px solid var(--line);',
    'border-radius:12px;overflow:hidden;box-shadow:0 18px 50px rgba(0,0,0,.6)}',
    P + '.otc-win{position:fixed;left:0;top:0;right:0;bottom:0}',
    '.otc-head{display:flex;align-items:center;gap:12px;padding:12px 16px;background:var(--side);border-bottom:1px solid var(--line)}',
    '.otc-float .otc-head{cursor:move}',
    '.otc-logo{width:30px;height:30px;border-radius:9px;background:linear-gradient(135deg,#8ea2ff,#c08eff);display:flex;',
    'align-items:center;justify-content:center;color:#0f1116;font-weight:700;font-size:13px;flex:none}',
    '.otc-title{flex:1;min-width:0}.otc-title b{display:block;font-size:14px;font-weight:600}',
    '.otc-title span{display:block;color:var(--muted);font-size:12px}',
    '.otc-keys{display:flex;gap:6px;align-items:center;color:var(--muted);font-size:11.5px;white-space:nowrap}',
    '.otc-k{font:600 11px "Segoe UI",sans-serif;background:#222733;border:1px solid #333a47;border-bottom-width:2px;',
    'border-radius:5px;padding:1px 6px;color:var(--text)}',
    '.otc-x{background:none;border:0;color:var(--muted);font:18px/1 sans-serif;cursor:pointer;padding:5px 9px;border-radius:7px}',
    '.otc-x:hover{background:#262b35;color:#fff}',
    '.otc-main{display:flex;flex:1;min-height:0}',
    '.otc-nav{width:156px;flex:none;background:var(--side);border-right:1px solid var(--line);padding:10px 8px;display:flex;flex-direction:column;gap:2px}',
    '.otc-nav button{display:flex;align-items:center;gap:10px;width:100%;text-align:left;background:none;border:0;border-radius:8px;',
    'color:#b4bac6;font:inherit;padding:8px 10px;cursor:pointer}',
    '.otc-nav button i{font-style:normal;width:16px;text-align:center;color:var(--muted)}',
    '.otc-nav button:hover{background:#1c2028;color:#fff}',
    '.otc-nav button.on{background:var(--accbg);color:#fff;box-shadow:inset 3px 0 0 var(--acc)}.otc-nav button.on i{color:var(--acc)}',
    '.otc-body{flex:1;overflow:auto;padding:18px 22px 22px}',
    '.otc-body::-webkit-scrollbar{width:10px}.otc-body::-webkit-scrollbar-thumb{background:#2a303b;border-radius:10px;border:2px solid #0f1116}',
    '.otc-sec{margin:20px 0 8px;font-size:11px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:var(--muted)}',
    '.otc-sec:first-child{margin-top:0}',
    '.otc-line{display:flex;align-items:center;gap:8px;margin:6px 0;flex-wrap:wrap}',
    '.otc-line > .otc-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.otc-id{color:var(--muted);font-variant-numeric:tabular-nums;min-width:36px}',
    '.otc-btn{background:#1f232c;color:var(--text);border:1px solid #2e3440;border-radius:8px;font:inherit;padding:5px 12px;cursor:pointer}',
    '.otc-btn:hover{background:#272c37;border-color:#3b4250}',
    '.otc-btn.main{background:var(--acc);border-color:var(--acc);color:#0f1116;font-weight:600}.otc-btn.main:hover{background:#a3b3ff}',
    '.otc-btn.on{background:var(--accbg);border-color:var(--acc);color:#fff}',
    '.otc-in{background:#0b0d11;color:var(--text);border:1px solid #2b313c;border-radius:8px;font:inherit;padding:5px 9px;width:96px;user-select:text}',
    '.otc-in:focus,' + P + ' select:focus{outline:0;border-color:var(--acc);box-shadow:0 0 0 3px var(--accbg)}',
    '.otc-in.s{width:64px}.otc-in.l{width:240px}',
    P + ' select{background:#0b0d11;color:var(--text);border:1px solid #2b313c;border-radius:8px;font:inherit;padding:5px 8px}',
    '.otc-toggle{display:flex;align-items:center;gap:12px;margin:2px -10px;padding:8px 10px;border-radius:9px;cursor:pointer}',
    '.otc-toggle:hover{background:#151820}.otc-toggle input{display:none}',
    '.otc-knob{width:36px;height:20px;border-radius:20px;background:#2a2f3a;position:relative;flex:none;transition:background .15s}',
    '.otc-knob:after{content:"";position:absolute;left:3px;top:3px;width:14px;height:14px;border-radius:50%;background:#9aa1ae;transition:left .15s}',
    '.otc-toggle input:checked + .otc-knob{background:var(--acc)}.otc-toggle input:checked + .otc-knob:after{left:19px;background:#fff}',
    '.otc-tl small{display:block;color:var(--muted);font-size:11.5px}',
    '.otc-list{border:1px solid var(--line);border-radius:10px;overflow:hidden}.otc-list .otc-line{margin:0;padding:5px 10px}',
    '.otc-list .otc-line:nth-child(odd){background:#13161c}',
    '.otc-note{color:var(--muted);font-size:12px;margin:8px 0}',
    '.otc-card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:12px 14px;margin-bottom:10px}',
    '.otc-card h4{margin:0 0 6px;font-size:13.5px;color:#fff;font-weight:600}',
    '.otc-bar{height:6px;border-radius:6px;background:#232833;margin:2px 0 8px;overflow:hidden}.otc-bar i{display:block;height:100%;border-radius:6px}',
    '.otc-speed{gap:6px}.otc-speed button{min-width:46px}',
    '.otc-map{display:block;cursor:crosshair;image-rendering:pixelated}',
    '.otc-mapbox{max-height:440px;overflow:auto;margin-top:8px;border:1px solid var(--line);border-radius:8px;background:#0c0e12}',
    '.otc-badge{font-size:11px;padding:1px 7px;border-radius:6px;background:#232833;color:var(--muted);white-space:nowrap}',
    '.otc-badge.off{background:#3a2328;color:#f0a3ad}',
    '.otc-ss{display:inline-flex;gap:3px}.otc-ss button{min-width:26px;padding:2px 6px}',
    '.otc-ss button.on{background:var(--acc);color:#0f1116;border-color:var(--acc)}',
    '.otc-ev{display:block!important}.otc-ev .otc-line{margin:4px 0;padding:0!important;background:none!important}',
    '.otc-ev.sel{box-shadow:inset 3px 0 0 var(--acc)}',
    '.otc-btn.sm{padding:3px 9px;font-size:12px}',
    '.otc-in.grow{flex:1;min-width:180px}',
    '.otc-here{display:flex;align-items:center;gap:6px;flex-wrap:wrap;background:var(--accbg);border:1px solid rgba(142,162,255,.35);',
    'border-radius:10px;padding:8px 12px;margin-bottom:10px;color:var(--text)}.otc-here b{color:#fff}',
    '.otc-dot{width:9px;height:9px;border-radius:50%;background:#4fd18b;box-shadow:0 0 0 3px rgba(79,209,139,.2)}'
  ].join('');
  var TOAST_CSS = '#otc-toast{position:fixed;left:16px;bottom:16px;z-index:2147483000;background:rgba(15,17,22,.94);color:#e8eaf0;' +
    'border:1px solid #2a303b;border-radius:10px;font:13px "Segoe UI",sans-serif;padding:8px 14px;pointer-events:none;box-shadow:0 8px 24px rgba(0,0,0,.45)}';

  function addStyle(d, id, text) {
    if (!d || d.getElementById(id)) return;
    var style = make(d, 'style', { id: id, text: text });
    (d.head || d.documentElement || d.body).appendChild(style);
  }
  function addStyles(d) { addStyle(d, 'otc-style', CSS); }

  function isolate(node) {
    ['keydown', 'keyup', 'keypress', 'mousedown', 'mouseup', 'mousemove', 'wheel', 'touchstart', 'touchmove',
      'touchend', 'pointerdown', 'pointerup', 'contextmenu', 'click', 'dblclick'].forEach(function (type) {
      node.addEventListener(type, function (event) {
        if (type === 'keydown' && event.key === 'Escape') { event.preventDefault(); close(); }
        event.stopPropagation();
      });
    });
  }

  var drag = null;
  function draggable(handle) {
    handle.addEventListener('mousedown', function (e) {
      if (e.target.tagName === 'BUTTON') return;
      drag = { x: e.clientX, y: e.clientY, left: state.left, top: state.top };
    });
  }
  function dragListeners() {
    document.addEventListener('mousemove', function (e) {
      if (!drag || !panel) return;
      state.left = Math.max(0, drag.left + e.clientX - drag.x);
      state.top = Math.max(0, drag.top + e.clientY - drag.y);
      panel.style.left = state.left + 'px'; panel.style.top = state.top + 'px';
    }, true);
    document.addEventListener('mouseup', function () { drag = null; }, true);
  }

  function watchPress(node, d) {
    node.addEventListener('mousedown', function () { pressing = true; });
    d.addEventListener('mouseup', function () { pressing = false; }, true);
  }
  // Painel por cima do jogo: so quando nao da para abrir uma janela.
  function buildOverlay() {
    addStyles(document);
    panel = el('div', { id: 'otc-panel', class: 'otc-float', tabindex: '-1' });
    isolate(panel);
    dragListeners();
    watchPress(panel, document);
    document.body.appendChild(panel);
  }

  function render() {
    if (!panel) return;
    var scroll = body ? body.scrollTop : 0, sameTab = panel.getAttribute('data-tab') === state.tab;
    panel.textContent = '';
    if (!windowOpen()) { panel.style.left = state.left + 'px'; panel.style.top = state.top + 'px'; }
    var head = el('div', { class: 'otc-head' }, [el('div', { class: 'otc-logo', text: 'OT' }),
      el('div', { class: 'otc-title' }, [el('b', { text: 'Cheats' }),
        el('span', { text: windowOpen() ? 'O jogo continua rodando enquanto esta janela está aberta' : 'OpenTranslator' })]),
      el('div', { class: 'otc-keys' }, [el('span', { class: 'otc-k', text: state.key }), 'fecha',
        el('span', { class: 'otc-k', text: state.speedKey }), state.speed > 1 ? 'velocidade x' + state.speed : 'velocidade']),
      el('button', { class: 'otc-x', title: 'Fechar', text: '✕', on: { click: close } })]);
    if (!windowOpen()) draggable(head);
    var nav = el('div', { class: 'otc-nav' }, TABS.map(function (t) {
      return el('button', { class: state.tab === t[0] ? 'on' : '', on: { click: act(function () { state.tab = t[0]; }) } },
        [el('i', { text: t[2] }), t[1]]);
    }));
    body = el('div', { class: 'otc-body' });
    panel.appendChild(head);
    panel.appendChild(el('div', { class: 'otc-main' }, [nav, body]));
    panel.setAttribute('data-tab', state.tab);
    try { (views[state.tab] || views.geral)(); } catch (e) { body.appendChild(note('Erro: ' + e.message)); }
    if (sameTab) body.scrollTop = scroll;
  }

  function needGame() {
    if (party() && has('$gameMap') && root.$gameMap.mapId && root.$gameMap.mapId() > 0) return false;
    body.appendChild(note('Comece ou carregue um jogo para usar esta aba.'));
    return true;
  }

  function speedRow() {
    var row = line([], 'otc-speed');
    SPEEDS.forEach(function (s) {
      row.appendChild(button('x' + s, function () { actions.setSpeed(s); }, state.speed === s ? 'on' : ''));
    });
    return row;
  }

  var views = {
    geral: function () {
      if (needGame()) return;
      body.appendChild(section('Dinheiro'));
      var gold = input(party().gold(), 'l');
      body.appendChild(line([gold, button('Definir', function () { actions.setGold(gold.value); }, 'main'),
        button('+1.000', function () { actions.setGold(party().gold() + 1000); }),
        button('+100.000', function () { actions.setGold(party().gold() + 100000); })]));
      body.appendChild(section('Velocidade do jogo'));
      body.appendChild(speedRow());
      body.appendChild(note(state.speedKey + ' liga e desliga a velocidade rápida (x' + state.turbo + '); Shift+' + state.speedKey + ' troca o valor.'));
      body.appendChild(section('Movimento'));
      body.appendChild(toggle('Atravessar paredes', 'through'));
      body.appendChild(toggle('Sem encontros aleatórios', 'noEncounter'));
      var move = el('select');
      [[0, 'Normal do jogo'], [5, 'Rápido'], [6, 'Muito rápido'], [7, 'Máximo']].forEach(function (s) {
        var o = el('option', { value: String(s[0]), text: s[1] }); if (s[0] === state.moveSpeed) o.selected = true; move.appendChild(o);
      });
      move.addEventListener('change', function () { state.moveSpeed = Number(move.value) || 0; });
      body.appendChild(line([el('span', { text: 'Passo do personagem' }), move]));
      body.appendChild(section('Batalha'));
      body.appendChild(toggle('Modo deus', 'godMode', 'o HP do grupo não cai'));
      body.appendChild(toggle('MP e TP infinitos', 'infiniteMp'));
      if (!windowOpen()) {
        body.appendChild(section('Painel'));
        body.appendChild(toggle('Pausar o jogo com o painel aberto', 'pauseWhileOpen'));
      }
      body.appendChild(note('Os cheats ligados ficam só na memória e não entram no save.'));
    },
    grupo: function () {
      if (needGame()) return;
      body.appendChild(line([button('Curar todo o grupo', actions.recoverParty, 'main')]));
      members().forEach(function (a, index) {
        var card = el('div', { class: 'otc-card' });
        card.appendChild(el('h4', { text: a.name() + '  ·  Nível ' + a.level }));
        [['HP', a.hp, a.mhp, '#d9534f'], ['MP', a.mp, a.mmp, '#4a90d9']].forEach(function (b) {
          var pct = b[2] ? Math.round(100 * b[1] / b[2]) : 0;
          card.appendChild(line([el('span', { class: 'otc-id', text: b[0] }), el('span', { class: 'otc-name', text: b[1] + ' / ' + b[2] })]));
          card.appendChild(el('div', { class: 'otc-bar' }, [el('i', { style: 'width:' + pct + '%;background:' + b[3] })]));
        });
        var level = input(a.level, 's');
        card.appendChild(line([el('span', { text: 'Nível' }), level, button('Definir', function () { actions.setLevel(index, level.value); })]));
        var stats = el('div', { class: 'otc-list' });
        for (var p = 0; p < 8; p++) (function (paramId) {
          var name = has('TextManager') && root.TextManager.param ? root.TextManager.param(paramId) : ('Atributo ' + paramId);
          stats.appendChild(line([el('span', { class: 'otc-name', text: name }), el('span', { class: 'otc-id', text: String(a.param(paramId)) }),
            button('+10', function () { actions.addParam(index, paramId, 10); }),
            button('+100', function () { actions.addParam(index, paramId, 100); })]));
        })(p);
        card.appendChild(stats);
        body.appendChild(card);
      });
    },
    itens: function () {
      if (needGame()) return;
      var kind = el('select');
      [['item', 'Itens'], ['weapon', 'Armas'], ['armor', 'Armaduras']].forEach(function (k) {
        var o = el('option', { value: k[0], text: k[1] }); if (state.itemKind === k[0]) o.selected = true; kind.appendChild(o);
      });
      var query = input(state.itemQuery || '', 'l'); query.setAttribute('placeholder', 'Nome, nº ou quantidade: 10  =5  >0  1-9  #12');
      var rows = list();
      function fill() {
        state.itemKind = kind.value; state.itemQuery = query.value; rows.textContent = '';
        actions.searchItems(kind.value, query.value).forEach(function (it) {
          var count = input(it.count, 's');
          rows.appendChild(line([el('span', { class: 'otc-id', text: String(it.id) }), el('span', { class: 'otc-name', text: it.name }), count,
            button('Definir', function () { actions.setItemCount(kind.value, it.id, count.value); }),
            button('+1', function () { actions.setItemCount(kind.value, it.id, Number(count.value) + 1); }),
            button('Máx', function () { actions.setItemCount(kind.value, it.id, 9999); })]));
        });
      }
      kind.addEventListener('change', fill); query.addEventListener('input', fill);
      body.appendChild(line([kind, query]));
      body.appendChild(note('Texto procura no nome · um número acha o nº ou a quantidade · =  >  <  >=  <=  != comparam a quantidade · 5-10 é uma faixa · #12 só o nº'));
      body.appendChild(rows); fill();
    },
    vars: function () {
      if (needGame()) return;
      var query = input(state.varQuery || '', 'l'), rows = list();
      query.setAttribute('placeholder', 'Nome, nº ou valor: 10  =5  >100  1-9  #12');
      function fill() {
        state.varQuery = query.value; rows.textContent = '';
        actions.variables(query.value).forEach(function (v) {
          var editable = !v.locked && (v.type === 'number' || v.type === 'string' || v.type === 'boolean' || v.value === null || v.value === undefined);
          var value = input(v.locked ? 'própria de cada evento' : editable ? v.value : '[' + (Array.isArray(v.value) ? 'lista' : 'objeto') + ']');
          if (!editable) value.disabled = true;
          rows.appendChild(line([el('span', { class: 'otc-id', text: String(v.id) }), el('span', { class: 'otc-name', text: v.name || '(sem nome)' }), value,
            editable ? button('Definir', function () { if (actions.setVariable(v.id, value.value) === false) notify('Valor inválido para esta variável'); }) : null]));
        });
      }
      query.addEventListener('input', fill);
      body.appendChild(line([query]));
      body.appendChild(note('Texto procura no nome · um número acha o nº ou o valor · =  >  <  >=  <=  != comparam o valor · 5-10 é uma faixa · #12 só o nº'));
      body.appendChild(rows); fill();
    },
    switches: function () {
      if (needGame()) return;
      var query = input(state.swQuery || '', 'l'), rows = list();
      query.setAttribute('placeholder', 'Nome, nº, ligado ou desligado  ·  #12');
      function fill() {
        state.swQuery = query.value; rows.textContent = '';
        actions.switches(query.value).forEach(function (s) {
          var box = el('input', { type: 'checkbox' }); box.checked = s.value; box.disabled = !!s.locked;
          if (s.locked) box.title = 'Própria de cada evento';
          box.addEventListener('change', function () { if (actions.setSwitch(s.id, box.checked) === false) notify('Este interruptor não pode ser alterado aqui'); });
          rows.appendChild(line([el('label', { class: 'otc-toggle', style: 'margin:0' }, [box, el('span', { class: 'otc-knob' })]),
            el('span', { class: 'otc-id', text: String(s.id) }), el('span', { class: 'otc-name', text: s.name || '(sem nome)' })]));
        });
      }
      query.addEventListener('input', fill);
      body.appendChild(line([query]));
      body.appendChild(note('Texto procura no nome · ligado / desligado filtram pelo estado · #12 ou #10-20 procuram pelo nº'));
      body.appendChild(rows); fill();
    },
    teleporte: function () {
      if (needGame()) return;
      var here = actions.position() || { mapId: 1, x: 0, y: 0 };
      // The destination follows the player until one is chosen; entering
      // another map always starts again from where the player is.
      if (!state.tp || state.tpMap !== here.mapId) {
        state.tp = { mapId: here.mapId, x: here.x, y: here.y, auto: true }; state.tpMap = here.mapId; state.selEvent = null;
      } else if (state.tp.auto) { state.tp.mapId = here.mapId; state.tp.x = here.x; state.tp.y = here.y; }
      var tp = state.tp, current = tp.mapId === here.mapId;
      var TRIGGERS = ['Botão', 'Toque do jogador', 'Toque do evento', 'Automático', 'Paralelo'];

      // Mapa de destino, com busca (há jogos com centenas de mapas).
      var find = input(state.mapFind || '', 'grow'); find.setAttribute('placeholder', 'Buscar mapa por nome ou número');
      var map = el('select');
      function fillMaps() {
        var q = String(find.value || '').toLowerCase().trim(); map.textContent = '';
        actions.maps().forEach(function (m) {
          if (q && m.id !== tp.mapId && String(m.id) !== q && String(m.name).toLowerCase().indexOf(q) < 0) return;
          var o = el('option', { value: String(m.id), text: m.id + ' · ' + m.name }); if (m.id === tp.mapId) o.selected = true; map.appendChild(o);
        });
      }
      find.addEventListener('input', function () { state.mapFind = find.value; fillMaps(); });
      map.addEventListener('change', function () { tp.mapId = Number(map.value); tp.x = 0; tp.y = 0; tp.auto = false; state.selEvent = null; render(); });
      fillMaps();
      var x = input(tp.x, 's'), y = input(tp.y, 's');
      x.addEventListener('input', function () { tp.auto = false; }); y.addEventListener('input', function () { tp.auto = false; });
      function go() {
        tp.x = toInt(x.value); tp.y = toInt(y.value);
        if (!actions.teleport(tp.mapId, tp.x, tp.y)) notify('Não foi possível teleportar agora');
        else { notify('Teleportando para o mapa ' + tp.mapId + ' (' + tp.x + ', ' + tp.y + ')'); state.tp = null; state.tpMap = null; }
      }
      var mapName = function (id) { var info = (root.$dataMapInfos || [])[id]; return info && info.name ? info.name : 'Mapa ' + id; };
      body.appendChild(el('div', { class: 'otc-here' }, [el('span', { class: 'otc-dot' }), el('span', { text: 'Você está em: ' }),
        el('b', { text: 'mapa ' + here.mapId + ' · ' + mapName(here.mapId) }), el('span', { text: '  (' + here.x + ', ' + here.y + ')' }),
        current ? null : el('span', { class: 'otc-badge', text: 'vendo o mapa ' + tp.mapId + ' · ' + mapName(tp.mapId) })]));
      body.appendChild(section('Destino'));
      body.appendChild(line([find, map]));
      body.appendChild(line([el('span', { text: 'X' }), x, el('span', { text: 'Y' }), y, button('Teleportar', go, 'main'),
        button('Aqui', function () { state.tp = { mapId: here.mapId, x: here.x, y: here.y, auto: true }; }),
        button('Salvar local atual', function () { actions.saveSpot(); }),
        button('−', function () { state.mapZoom = Math.max(2, (state.mapZoom || 8) - 2); }),
        button('+', function () { state.mapZoom = Math.min(32, (state.mapZoom || 8) + 2); })]));
      var info = note('Clique: escolhe o destino ou o evento · duplo clique: teleporta · rodinha/barras: navegar');
      body.appendChild(info);
      var canvas = el('canvas', { class: 'otc-map' });
      body.appendChild(el('div', { class: 'otc-mapbox' }, [canvas]));
      body.appendChild(note('Verde: você · Azul: eventos · Cinza: evento apagado · Amarelo: destino/evento escolhido · Claro: dá para andar'));

      var liveEvents = current ? actions.events() : null;
      var eventsBox = el('div');
      function eventAt(list, cx, cy) {
        for (var i = 0; i < list.length; i++) if (list[i] && list[i].x === cx && list[i].y === cy) return list[i];
        return null;
      }
      function draw(data) {
        var grid = actions.passability(data);
        if (!grid) { info.textContent = 'Não consegui ler este mapa; use X e Y.'; canvas.style.display = 'none'; return; }
        var auto = Math.max(3, Math.min(16, Math.floor(560 / Math.max(grid.width, grid.height))));
        var cell = state.mapZoom || auto;
        canvas.width = grid.width * cell; canvas.height = grid.height * cell;
        var g = canvas.getContext('2d');
        for (var i = 0; i < grid.cells.length; i++) {
          g.fillStyle = grid.cells[i] ? '#3b4250' : '#16181d';
          g.fillRect((i % grid.width) * cell, Math.floor(i / grid.width) * cell, cell, cell);
        }
        var shown = liveEvents || (data.events || []).filter(Boolean).map(function (ev) { return { id: ev.id, name: ev.name, x: ev.x, y: ev.y }; });
        shown.forEach(function (ev) {
          g.fillStyle = ev.erased ? '#5a5f6b' : '#6a8fbf';
          g.fillRect(ev.x * cell + cell * 0.18, ev.y * cell + cell * 0.18, cell * 0.64, cell * 0.64);
          if (state.selEvent === ev.id) { g.strokeStyle = '#f0c35a'; g.lineWidth = 2; g.strokeRect(ev.x * cell, ev.y * cell, cell, cell); }
        });
        if (current) { g.fillStyle = '#4fd18b'; g.fillRect(here.x * cell, here.y * cell, cell, cell); }
        g.strokeStyle = '#f0c35a'; g.lineWidth = 2; g.strokeRect(tp.x * cell + 1, tp.y * cell + 1, cell - 2, cell - 2);
        function cellOf(e) {
          var r = canvas.getBoundingClientRect(), k = canvas.width / r.width;
          return { x: Math.floor((e.clientX - r.left) * k / cell), y: Math.floor((e.clientY - r.top) * k / cell) };
        }
        canvas.onmousemove = function (e) {
          var c = cellOf(e), ev = eventAt(shown, c.x, c.y);
          info.textContent = '(' + c.x + ', ' + c.y + ')' + (ev ? ' · evento ' + ev.id + (ev.name ? ' ' + ev.name : '') : '') +
            (grid.cells[c.y * grid.width + c.x] ? ' · dá para andar' : '');
        };
        canvas.onclick = function (e) {
          var c = cellOf(e), ev = eventAt(shown, c.x, c.y);
          tp.x = c.x; tp.y = c.y; tp.auto = false; x.value = c.x; y.value = c.y;
          state.selEvent = ev ? ev.id : null; draw(data); events(data, shown);
          if (ev && doc) { var row = doc.getElementById('otc-ev-' + ev.id); if (row && row.scrollIntoView) row.scrollIntoView({ block: 'nearest' }); }
        };
        canvas.ondblclick = function (e) { canvas.onclick(e); go(); };
        events(data, shown);
      }

      // Lista de eventos: no mapa atual, com tudo o que dá para mudar.
      function events(data, shown) {
        eventsBox.textContent = '';
        var q = String(state.evFind || '').toLowerCase().trim();
        var filter = input(state.evFind || '', 'grow'); filter.setAttribute('placeholder', 'Filtrar eventos por nome ou número');
        filter.addEventListener('input', function () { state.evFind = filter.value; events(data, shown); var f = eventsBox.querySelector('input'); if (f) { f.focus(); f.selectionStart = f.selectionEnd = f.value.length; } });
        eventsBox.appendChild(section(current ? 'Eventos deste mapa (' + shown.length + ')' : 'Eventos do mapa ' + tp.mapId + ' (' + shown.length + ')'));
        eventsBox.appendChild(line([filter, current ? button('Atualizar', function () {}) : null]));
        var rows = list(), count = 0;
        shown.forEach(function (ev) {
          if (q && String(ev.id) !== q && String(ev.name).toLowerCase().indexOf(q) < 0) return;
          if (++count > 300) return;
          var head = [el('span', { class: 'otc-id', text: String(ev.id) }), el('span', { class: 'otc-name', text: ev.name || '(sem nome)' }),
            el('span', { class: 'otc-badge', text: '(' + ev.x + ', ' + ev.y + ')' })];
          var actionsRow;
          if (current) {
            head.push(el('span', { class: 'otc-badge', text: ev.page ? 'página ' + ev.page + '/' + ev.pages : 'nenhuma página ativa' }));
            if (ev.trigger !== null) head.push(el('span', { class: 'otc-badge', text: TRIGGERS[ev.trigger] || ('gatilho ' + ev.trigger) }));
            if (ev.erased) head.push(el('span', { class: 'otc-badge off', text: 'apagado' }));
            var ss = el('span', { class: 'otc-ss', title: 'Interruptores locais' }, ['A', 'B', 'C', 'D'].map(function (letter) {
              return el('button', { class: 'otc-btn sm' + (ev.self[letter] ? ' on' : ''), text: letter,
                on: { click: act(function () { actions.setSelfSwitch(ev.id, letter, !ev.self[letter]); }) } });
            }));
            actionsRow = line([
              button('Ir até', function () { actions.eventAction(ev.id, 'goto'); }),
              button('Trazer', function () { actions.eventAction(ev.id, 'bring'); }),
              button('Executar', function () { if (!actions.eventAction(ev.id, 'start')) notify('Este evento não pode ser executado agora'); }),
              ev.erased ? button('Restaurar', function () { actions.eventAction(ev.id, 'restore'); })
                : button('Apagar', function () { actions.eventAction(ev.id, 'erase'); }),
              button(ev.through ? 'Atravessar: sim' : 'Atravessar: não', function () { actions.eventAction(ev.id, 'through'); }),
              button('Mover p/ destino', function () { actions.eventAction(ev.id, 'move', tp.x, tp.y); }),
              el('span', { class: 'otc-tl', text: 'Locais' }), ss]);
          } else {
            actionsRow = line([button('Ir até', function () {
              if (!actions.teleport(tp.mapId, ev.x, ev.y + 1)) notify('Não foi possível teleportar agora');
            })]);
          }
          var row = el('div', { class: 'otc-line otc-ev' + (state.selEvent === ev.id ? ' sel' : ''), id: 'otc-ev-' + ev.id },
            [line(head), actionsRow]);
          rows.appendChild(row);
        });
        if (!count) rows.appendChild(note(shown.length ? 'Nenhum evento com esse filtro.' : 'Este mapa não tem eventos.'));
        if (count > 300) rows.appendChild(note('Mostrando 300 de ' + count + ': use o filtro.'));
        eventsBox.appendChild(rows);
      }
      body.appendChild(eventsBox);
      actions.loadMap(tp.mapId, draw);

      if (state.spots.length) {
        body.appendChild(section('Locais salvos'));
        var saved = list();
        state.spots.forEach(function (s) {
          saved.appendChild(line([el('span', { class: 'otc-name', text: s.label + ' · mapa ' + s.mapId + ' (' + s.x + ', ' + s.y + ')' }),
            button('Ir', function () { actions.teleport(s.mapId, s.x, s.y); })]));
        });
        body.appendChild(saved);
      }
    },
    batalha: function () {
      if (!inBattle()) { body.appendChild(note('Disponível durante uma batalha.')); return; }
      body.appendChild(line([button('Vencer a batalha', function () { actions.winBattle(); close(); }, 'main'),
        button('Inimigos com 1 HP', actions.enemiesTo1),
        button('Fugir', function () { actions.escapeBattle(); close(); }),
        button('Curar o grupo', actions.recoverParty)]));
    }
  };

  function clearInput() {
    try { if (has('Input')) root.Input.clear(); } catch (e) {}
    try { if (has('TouchInput')) root.TouchInput.clear(); } catch (e) {}
  }
  // ---------- Janela separada: o jogo continua rodando ----------
  function windowOpen() { try { return !!(win && !win.closed); } catch (e) { return false; } }
  function windowClosed() {
    if (!win) return;
    win = null; doc = null; panel = null; body = null; pressing = false; state.open = false;
  }
  function onWindowKey(event) {
    var code = event.code || event.key;
    if (code === 'Escape' || (code === state.key && !event.repeat)) { event.preventDefault(); close(); return; }
    if (code === state.speedKey && !event.repeat) {
      event.preventDefault();
      if (event.shiftKey) actions.nextTurbo(); else actions.toggleTurbo();
      render();
    }
  }
  function openWindow() {
    if (state.inGame || typeof root.open !== 'function') return false;
    if (windowOpen()) { try { win.focus(); } catch (e) {} return true; }
    var w = null, d = null;
    try {
      var left = (root.screenX || 0) + 40, top = (root.screenY || 0) + 40;
      w = root.open('', 'OpenTranslatorCheats', 'width=780,height=620,left=' + left + ',top=' + top);
      d = w && w.document;
      if (!d || !d.body) throw new Error('janela sem documento');
    } catch (e) {
      try { if (w && w.close) w.close(); } catch (x) {}
      return false;
    }
    win = w; doc = d;
    d.title = 'Cheats · OpenTranslator';
    d.body.textContent = '';
    addStyle(d, 'otc-page', 'html,body{margin:0;height:100%;background:#0f1116;overflow:hidden}');
    addStyles(d);
    panel = el('div', { id: 'otc-panel', class: 'otc-win' });
    watchPress(panel, d);
    d.body.appendChild(panel);
    w.addEventListener('keydown', onWindowKey, true);
    w.addEventListener('beforeunload', windowClosed);
    w.addEventListener('pagehide', windowClosed);
    state.open = true; clearInput(); render();
    try { w.focus(); } catch (e) {}
    return true;
  }
  function openOverlay() {
    if (typeof document === 'undefined' || !document.body) return false;
    if (!panel) buildOverlay();
    state.open = true; panel.style.display = 'flex'; clearInput(); render();
    try { panel.focus(); } catch (e) {}
    return true;
  }
  function open() { return openWindow() || openOverlay(); }
  function close() {
    if (windowOpen()) { var w = win; windowClosed(); try { w.close(); } catch (e) {} return; }
    if (win) windowClosed();
    state.open = false; if (panel) panel.style.display = 'none'; clearInput();
    try { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); } catch (e) {}
  }
  // Atualiza os numeros das abas Geral, Grupo e Batalha enquanto o jogo roda.
  function tickLive() {
    if (!state.open || !panel || !LIVE[state.tab] || ++liveTick < 60) return;
    liveTick = 0;
    var d = doc || document, focus = d && d.activeElement;
    if (pressing || (focus && /^(INPUT|SELECT|TEXTAREA)$/.test(focus.tagName))) return;
    render();
  }
  function toggle_() { return state.open ? close() : open(); }

  function notify(text, frames) {
    if (typeof document === 'undefined' || !document.body) return;
    addStyle(document, 'otc-toast-style', TOAST_CSS);
    if (!toast) { toast = make(document, 'div', { id: 'otc-toast' }); document.body.appendChild(toast); }
    toast.textContent = text; toast.style.display = 'block'; toastFrames = frames || 150;
  }
  function tickToast() { if (toast && toastFrames > 0 && --toastFrames === 0) toast.style.display = 'none'; }

  function onKey(event) {
    var code = event.code || event.key;
    if (event.repeat || (code !== state.key && code !== state.speedKey)) return;
    event.preventDefault();
    event.stopPropagation();
    if (code === state.key) { toggle_(); return; }
    if (event.shiftKey) notify('Velocidade rápida: x' + actions.nextTurbo());
    else notify(actions.toggleTurbo() > 1 ? 'Velocidade x' + state.speed : 'Velocidade normal');
    if (state.open) render();
  }

  installHooks();
  if (typeof root.addEventListener === 'function') {
    root.addEventListener('keydown', onKey, true);
    // Fechar o jogo fecha tambem a janela do painel (o NW.js nao fecharia sozinho).
    root.addEventListener('beforeunload', function () { if (windowOpen()) close(); });
  }
  if (has('Scene_Boot')) {
    wrap(root.Scene_Boot.prototype, 'start', function (original) {
      return function () {
        var r = original.apply(this, arguments);
        notify('Cheats do OpenTranslator: ' + state.key + ' abre o painel, ' + state.speedKey + ' acelera o jogo', 300);
        return r;
      };
    });
  }

  root.OpenTranslatorCheats = { state: state, actions: actions, open: open, close: close, toggle: toggle_, installHooks: installHooks,
    windowOpen: windowOpen };
})(typeof window !== 'undefined' ? window : this);
