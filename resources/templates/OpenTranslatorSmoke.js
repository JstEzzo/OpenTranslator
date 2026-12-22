/*
 * OpenTranslator smoke test for RPG Maker MV/MZ.
 *
 * Loaded only by `opentranslator smoke`, from a temporary copy of the game's
 * index.html (the game's own files are never changed). It starts a new game,
 * plays the opening (messages, first choice, name input), since many games
 * prepare themselves there and some have no title screen, then
 * visits every map for a few seconds and records script errors, so a
 * translation that breaks a plugin is seen before the player opens the game.
 * Saving is switched off: nothing is written to the game's save folder.
 *
 * Settings come from window.OT_SMOKE ({ secondsPerMap, maps, reportFile }).
 * For the original game also `expected` (the errors of the translated game):
 * the run ends as soon as all of them were seen here too. The maps keep the
 * same order in both, since one map can change how the next one opens.
 * The result is written as JSON to reportFile, then the window closes.
 */
(function () {
  'use strict';
  var settings = window.OT_SMOKE || {};
  var report = { started: Date.now(), engine: null, maps: [], errors: [], finished: false, note: null, messages: 0, opening: null };
  var current = { mapId: 0 };

  function message(error) {
    if (!error) return 'erro desconhecido';
    if (typeof error === 'string') return error;
    return String(error.message || error) + (error.stack ? '\n' + String(error.stack).split('\n').slice(1, 4).join('\n') : '');
  }
  function record(where, error) {
    var text = message(error);
    for (var i = 0; i < report.errors.length; i++) {
      if (report.errors[i].message === text) { report.errors[i].count++; return; }
    }
    if (report.errors.length < 200) report.errors.push({ mapId: current.mapId, where: where, message: text, count: 1 });
  }
  function finish(note) {
    if (report.finished) return;
    report.finished = true;
    report.note = note || null;
    report.ended = Date.now();
    try {
      if (settings.reportFile && typeof require === 'function') {
        require('fs').writeFileSync(settings.reportFile, JSON.stringify(report, null, 1));
      }
    } catch (e) { /* the runner times out and says so */ }
    try { if (typeof nw !== 'undefined') nw.App.quit(); else window.close(); } catch (e) { window.close(); }
  }
  window.OT_SMOKE_REPORT = report;
  window.addEventListener('error', function (event) { record('window', event.error || event.message); });
  window.addEventListener('unhandledrejection', function (event) { record('promise', event.reason); });

  function ready() {
    return typeof SceneManager !== 'undefined' && typeof DataManager !== 'undefined'
      && typeof Scene_Map !== 'undefined' && window.$dataMapInfos && window.$dataSystem
      && SceneManager._scene && !(typeof Scene_Boot !== 'undefined' && SceneManager._scene instanceof Scene_Boot);
  }

  function patch() {
    report.engine = typeof Utils !== 'undefined' && Utils.RPGMAKER_NAME ? Utils.RPGMAKER_NAME : 'MV';
    // An error stops the game; here it is recorded and the test goes on.
    var keepGoing = function (e) { record('scene', e); };
    SceneManager.catchException = keepGoing;
    if (SceneManager.catchNormalError) SceneManager.catchNormalError = keepGoing;
    if (SceneManager.catchLoadError) SceneManager.catchLoadError = function (url) { record('load', 'não carregou: ' + url); };
    if (SceneManager.onError) SceneManager.onError = function (e) { record('window', e && (e.error || e.message) || e); };
    // Silent: the test should not play the game's music.
    try { if (typeof AudioManager !== 'undefined') AudioManager.masterVolume = 0; } catch (e) { /* older core */ }
    try { if (typeof WebAudio !== 'undefined' && WebAudio.setMasterVolume) WebAudio.setMasterVolume(0); } catch (e) { /* none */ }
    // MZ stops while its window has no focus, and an event may close the game.
    if (SceneManager.isGameActive) SceneManager.isGameActive = function () { return true; };
    SceneManager.exit = function () { report.exitAsked = true; };
    if (typeof Window_Message !== 'undefined' && Window_Message.prototype.startMessage) {
      var startMessage = Window_Message.prototype.startMessage;
      Window_Message.prototype.startMessage = function () { report.messages++; return startMessage.apply(this, arguments); };
    }
    // An event that starts by itself and moves the player (a scene that sends
    // everyone back to its map) replaced the test's own transfer, and every
    // map after it waited 15 s and was never tested. While the test changes
    // maps, only its own transfer counts.
    if (typeof Game_Player !== 'undefined' && Game_Player.prototype.reserveTransfer) {
      var reserveTransfer = Game_Player.prototype.reserveTransfer;
      Game_Player.prototype.reserveTransfer = function () {
        if (phase === 'loading' && !ownTransfer) return;
        return reserveTransfer.apply(this, arguments);
      };
    }
    // No save, no autosave.
    var mz = report.engine === 'MZ';
    DataManager.saveGame = function () { return mz ? Promise.resolve(0) : true; };
    if (DataManager.saveGameWithoutRescue) DataManager.saveGameWithoutRescue = function () { return true; };
    if (typeof ConfigManager !== 'undefined') ConfigManager.save = function () {};
    if (typeof StorageManager !== 'undefined') {
      if (StorageManager.save) StorageManager.save = function () {};
      if (StorageManager.saveObject) StorageManager.saveObject = function () { return Promise.resolve(); };
      if (StorageManager.saveToLocalFile) StorageManager.saveToLocalFile = function () {};
    }
    if (typeof Scene_Map !== 'undefined' && Scene_Map.prototype.requestAutosave) Scene_Map.prototype.requestAutosave = function () {};
  }

  function mapList() {
    var ids = [];
    for (var id = 1; id < $dataMapInfos.length; id++) if ($dataMapInfos[id]) ids.push(id);
    var wanted = settings.maps;
    if (wanted && wanted.length) ids = ids.filter(function (id) { return wanted.indexOf(id) >= 0; });
    return ids;
  }

  // Same key as errorKey() in smokeTest.js.
  function errorKey(text) {
    return String(text || '').split('\n').slice(0, 2).join(' ')
      .replace(/chrome-extension:\/\/[a-z]+\/(?:ot-app\/)?/g, '').replace(/:\d+:\d+/g, '');
  }
  function allExpectedSeen() {
    var expected = settings.expected;
    if (!expected || !expected.length) return false;
    var seen = report.errors.map(function (error) { return errorKey(error.message); });
    return expected.every(function (key) { return seen.indexOf(key) >= 0; });
  }

  var ownTransfer = false;
  var queue = [], phase = 'start', phaseSince = 0, mapEntry = null;
  var perMap = Math.max(0.5, Number(settings.secondsPerMap) || 2) * 1000;

  // ---- plays like a person who only presses OK --------------------------------
  var pressed = false, stuckScene = null, stuckSince = 0;
  function visible(el) { return !el.disabled && el.offsetParent !== null || !!(el.getClientRects && el.getClientRects().length && !el.disabled); }
  // A name box made of HTML by a plugin: fill it, Enter, then its first button.
  function answerHtmlInput() {
    if (typeof document === 'undefined' || !document.querySelectorAll) return false;
    var boxes = Array.prototype.filter.call(document.querySelectorAll('input, textarea'), function (el) {
      return (el.tagName === 'TEXTAREA' || /^(text|search|)$/.test(el.type || '')) && visible(el);
    });
    if (!boxes.length) return false;
    var box = boxes[0];
    if (!box.value) {
      box.value = 'Teste';
      box.dispatchEvent(new Event('input', { bubbles: true }));
      box.dispatchEvent(new Event('change', { bubbles: true }));
    }
    box.otTries = (box.otTries || 0) + 1;
    if (box.otTries % 10 === 0) {
      var area = box.parentElement, button = null;
      while (area && !button) { button = Array.prototype.filter.call(area.querySelectorAll('button, input[type=button], input[type=submit]'), visible)[0]; area = area.parentElement; }
      if (button) button.click();
    } else if (box.otTries % 5 === 0) {
      ['keydown', 'keyup'].forEach(function (type) {
        box.dispatchEvent(new KeyboardEvent(type, { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true }));
      });
    }
    return true;
  }
  function play() {
    if (answerHtmlInput()) { if (typeof Input !== 'undefined' && Input._currentState) Input._currentState.ok = false; return; }
    var scene = SceneManager._scene;
    if (typeof Scene_Name !== 'undefined' && scene instanceof Scene_Name) {
      if (scene._editWindow && scene._editWindow.name && !scene._editWindow.name()) scene._editWindow.add('A');
      if (scene._inputWindow && scene._inputWindow.onNameOk) scene._inputWindow.onNameOk();
      return;
    }
    // A shop, menu or battle that OK does not leave: back to the map.
    if (scene !== stuckScene) { stuckScene = scene; stuckSince = Date.now(); }
    if (!(scene instanceof Scene_Map) && Date.now() - stuckSince > 8000) {
      stuckSince = Date.now();
      if (typeof Scene_Battle !== 'undefined' && scene instanceof Scene_Battle && BattleManager.abort) BattleManager.abort();
      else SceneManager.goto(Scene_Map);
      return;
    }
    if (typeof Input !== 'undefined' && Input._currentState) { pressed = !pressed; Input._currentState.ok = pressed; }
  }
  function eventsRunning() {
    return !(SceneManager._scene instanceof Scene_Map) || $gamePlayer.isTransferring()
      || !!($gameMap.isEventRunning && $gameMap.isEventRunning())
      || !!(typeof $gameMessage !== 'undefined' && $gameMessage.isBusy && $gameMessage.isBusy());
  }
  var openingLimit = Math.max(0, settings.openingSeconds === undefined ? 60 : Number(settings.openingSeconds) || 0) * 1000;
  var openingSince = 0, quietSince = 0;
  function openingOver() {
    if (eventsRunning()) quietSince = 0; else if (!quietSince) quietSince = Date.now();
    var ended = quietSince > 0 && Date.now() - quietSince >= 3000;
    if (!ended && Date.now() - openingSince < openingLimit) return false;
    report.opening = { ended: ended, seconds: Math.round((Date.now() - openingSince) / 1000), mapId: $gameMap.mapId(), messages: report.messages };
    return true;
  }
  // The middle of the map, where there is something to see.
  function standInTheMiddle() {
    if ($gamePlayer.locate && $gameMap.width && $gameMap.height) $gamePlayer.locate(Math.floor($gameMap.width() / 2), Math.floor($gameMap.height() / 2));
  }

  // Technical names only, never a text of the game.
  function whereStuck() {
    var scene = SceneManager._scene, out = [];
    try {
      out.push(scene && scene.constructor ? scene.constructor.name : 'sem cena', 'mapa ' + $gameMap.mapId());
      if ($gamePlayer.isTransferring()) out.push('troca pedida');
      if (SceneManager.isSceneChanging && SceneManager.isSceneChanging()) out.push('cena mudando');
      if (scene && scene.isReady && !scene.isReady()) out.push('cena carregando');
      if (scene && scene.isActive && !scene.isActive()) out.push('cena inativa');
      if (scene && scene.isBusy && scene.isBusy()) out.push('cena ocupada');
      if ($gameMap.isEventRunning && $gameMap.isEventRunning()) out.push('evento rodando');
      if (typeof $gameMessage !== 'undefined' && $gameMessage.isBusy && $gameMessage.isBusy()) out.push('fala aberta');
    } catch (e) { out.push('estado ilegivel'); }
    return out.join(', ');
  }

  // Opens the map right away, as Scene_Map does for a transfer, without
  // waiting for the current map's events to let go.
  function transferTo(id) {
    ownTransfer = true;
    try { $gamePlayer.reserveTransfer(id, 0, 0, 2, 0); } finally { ownTransfer = false; }
    SceneManager.goto(Scene_Map);
  }

  function nextMap() {
    if (mapEntry) report.maps.push(mapEntry);
    var id = queue.shift();
    if (!id) return finish();
    current.mapId = id;
    mapEntry = { id: id, loaded: false, errorsBefore: report.errors.length };
    try {
      if (typeof $gameMessage !== 'undefined' && $gameMessage.clear) $gameMessage.clear();
      if ($gameMap && $gameMap._interpreter && $gameMap._interpreter.clear) $gameMap._interpreter.clear();
      transferTo(id);
    } catch (e) { record('transfer', e); }
    phase = 'loading'; phaseSince = Date.now();
  }

  function tick() {
    try {
      if (phase === 'start') {
        if (!ready()) return;
        patch();
        report.bootMs = Date.now() - report.started;
        queue = mapList();
        report.mapCount = queue.length;
        // A game that opens straight on a map is already playing.
        if (!(SceneManager._scene instanceof Scene_Map && $gameMap && $gameMap.mapId() > 0)) {
          DataManager.setupNewGame();
          SceneManager.goto(Scene_Map);
        }
        phase = 'opening'; openingSince = Date.now();
        return;
      }
      if (allExpectedSeen()) return finish();
      play();
      if (phase === 'opening') { if (openingOver()) nextMap(); return; }
      var scene = SceneManager._scene;
      if (phase === 'loading') {
        if (scene instanceof Scene_Map && $gameMap.mapId() === current.mapId && !$gamePlayer.isTransferring()
            && (!scene.isReady || scene.isReady())) {
          standInTheMiddle();
          mapEntry.loaded = true; mapEntry.loadMs = Date.now() - phaseSince; phase = 'running'; phaseSince = Date.now();
        } else if ((mapEntry.retries || 0) < 3 && Date.now() - phaseSince > 2000 * ((mapEntry.retries || 0) + 1)
            && ($gameMap.mapId() !== current.mapId || Date.now() - phaseSince > 6000)) {
          // An event took the player elsewhere meanwhile: ask again. A map that
          // is already the right one and still loading is left alone.
          mapEntry.retries = (mapEntry.retries || 0) + 1;
          if ($gameMap._interpreter && $gameMap._interpreter.clear) $gameMap._interpreter.clear();
          transferTo(current.mapId);
        } else if (Date.now() - phaseSince > 15000) {
          mapEntry.stuck = whereStuck();
          record('transfer', 'o mapa ' + current.mapId + ' não carregou em 15 s');
          delete mapEntry.errorsBefore;
          nextMap();
        }
        return;
      }
      if (phase === 'running' && Date.now() - phaseSince >= perMap) {
        mapEntry.errors = report.errors.length - mapEntry.errorsBefore;
        delete mapEntry.errorsBefore;
        nextMap();
      }
    } catch (e) { record('smoke', e); }
  }

  setInterval(tick, 100);
  setTimeout(function () { finish('tempo total esgotado'); }, Math.max(60000, Number(settings.totalTimeoutMs) || 0));
  window.OT_SMOKE_TICK = tick;
})();
