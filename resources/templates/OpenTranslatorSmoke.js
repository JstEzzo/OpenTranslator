/*
 * OpenTranslator smoke test for RPG Maker MV/MZ.
 *
 * Loaded only by `opentranslator smoke`, from a temporary copy of the game's
 * index.html (the game's own files are never changed). It starts a new game,
 * visits every map for a few seconds and records script errors, so a
 * translation that breaks a plugin is seen before the player opens the game.
 * Saving is switched off: nothing is written to the game's save folder.
 *
 * Settings come from window.OT_SMOKE ({ secondsPerMap, maps, reportFile }).
 * The result is written as JSON to reportFile, then the window closes.
 */
(function () {
  'use strict';
  var settings = window.OT_SMOKE || {};
  var report = { started: Date.now(), engine: null, maps: [], errors: [], finished: false, note: null };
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

  var queue = [], phase = 'start', phaseSince = 0, mapEntry = null;
  var perMap = Math.max(0.5, Number(settings.secondsPerMap) || 2) * 1000;

  function nextMap() {
    if (mapEntry) report.maps.push(mapEntry);
    var id = queue.shift();
    if (!id) return finish();
    current.mapId = id;
    mapEntry = { id: id, loaded: false, errorsBefore: report.errors.length };
    try {
      if (typeof $gameMessage !== 'undefined' && $gameMessage.clear) $gameMessage.clear();
      if ($gameMap && $gameMap._interpreter && $gameMap._interpreter.clear) $gameMap._interpreter.clear();
      $gamePlayer.reserveTransfer(id, 0, 0, 2, 0);
      if (!(SceneManager._scene instanceof Scene_Map)) SceneManager.goto(Scene_Map);
    } catch (e) { record('transfer', e); }
    phase = 'loading'; phaseSince = Date.now();
  }

  function tick() {
    try {
      if (phase === 'start') {
        if (!ready()) return;
        patch();
        DataManager.setupNewGame();
        queue = mapList();
        report.mapCount = queue.length;
        nextMap();
        return;
      }
      var scene = SceneManager._scene;
      if (phase === 'loading') {
        if (scene instanceof Scene_Map && $gameMap.mapId() === current.mapId && !$gamePlayer.isTransferring()
            && (!scene.isReady || scene.isReady())) {
          mapEntry.loaded = true; phase = 'running'; phaseSince = Date.now();
        } else if (Date.now() - phaseSince > 15000) {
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
