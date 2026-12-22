/* OpenTranslator: runtime text layer for RPG Maker MV/MZ. Generated file; removed by rollback. */
/*:
 * @target MV MZ
 * @plugindesc OpenTranslator runtime text layer (shows translations of text built while the game runs).
 * @author OpenTranslator
 *
 * @help
 * Text that is not in the game's data files (built by plugins or scripts while
 * the game runs) is recorded in opentranslator/captured.json. The next
 * OpenTranslator run translates it into opentranslator/runtime.json, which this
 * plugin shows in place of the original. The table is re-read while the game
 * runs. No game file is changed by this plugin.
 */
(function () {
  'use strict';
  var nodeRequire = typeof require === 'function' ? require : null;
  var fs = null, path = null, base = '';
  try {
    if (nodeRequire && typeof process === 'object' && process.mainModule) {
      fs = nodeRequire('fs');
      path = nodeRequire('path');
      base = path.join(path.dirname(process.mainModule.filename), 'opentranslator');
    }
  } catch (e) { fs = null; }

  var table = {};
  var tableStamp = 0;
  var captured = {};
  var capturedCount = 0;
  var dirty = false;
  var LIMIT = 20000;
  var DIGIT = /\d/;
  var LETTER = /[A-Za-zÀ-ɏͰ-ϿЀ-ӿ぀-ヿ㐀-鿿가-힯ｦ-ﾟ]/;

  function readJson(name) {
    try {
      if (fs) {
        var file = path.join(base, name);
        if (!fs.existsSync(file)) return null;
        return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, ''));
      }
      var request = new XMLHttpRequest();
      request.open('GET', 'opentranslator/' + name, false);
      request.overrideMimeType('application/json');
      request.send();
      return request.status < 400 && request.responseText ? JSON.parse(request.responseText) : null;
    } catch (e) { return null; }
  }

  function loadTable() {
    if (fs) {
      try {
        var file = path.join(base, 'runtime.json');
        var stamp = fs.existsSync(file) ? fs.statSync(file).mtimeMs : 0;
        if (stamp === tableStamp) return;
        tableStamp = stamp;
      } catch (e) { return; }
    } else if (tableStamp) {
      return;
    } else {
      tableStamp = 1;
    }
    var data = readJson('runtime.json');
    table = data && typeof data === 'object' && !Array.isArray(data) ? data : {};
  }

  function loadCaptured() {
    var data = readJson('captured.json');
    if (Array.isArray(data)) {
      for (var i = 0; i < data.length; i++) {
        if (typeof data[i] === 'string' && !captured[data[i]]) { captured[data[i]] = true; capturedCount++; }
      }
    }
  }

  // The name the player typed is not a word of the game: "jst" was sent to the
  // translator and the name box showed the answer. Names in other scripts stay
  // translatable (an old save keeps the original name of a character).
  function isTypedName(text) {
    try {
      var actors = typeof $gameActors === 'object' && $gameActors && $gameActors._data;
      if (!actors || !/^[\x20-\u024f]+$/.test(text)) return false;
      for (var i = 0; i < actors.length; i++) {
        var actor = actors[i];
        if (!actor || (actor._name !== text && actor._nickname !== text)) continue;
        var original = typeof $dataActors === 'object' && $dataActors && $dataActors[i];
        if (!original || (original.name !== text && original.nickname !== text)) return true;
      }
    } catch (e) { /* the game is still loading */ }
    return false;
  }

  function note(text) {
    if (!fs || capturedCount >= LIMIT || captured[text] || table[text]) return;
    var value = text.trim();
    if (value.length < 2 || value.length > 2000 || DIGIT.test(value) || !LETTER.test(value)) return;
    captured[text] = true;
    capturedCount++;
    dirty = true;
  }

  function save() {
    if (!fs || !dirty) return;
    dirty = false;
    try {
      if (!fs.existsSync(base)) fs.mkdirSync(base);
      fs.writeFileSync(path.join(base, 'captured.json'), JSON.stringify(Object.keys(captured), null, 1), 'utf8');
    } catch (e) { dirty = true; }
  }

  function translate(text) {
    if (typeof text !== 'string' || text === '' || isTypedName(text)) return text;
    var value = table[text];
    if (typeof value === 'string' && value !== '') return value;
    note(text);
    return text;
  }

  loadTable();
  loadCaptured();
  setInterval(function () { loadTable(); save(); }, 5000);
  if (typeof window === 'object') window.addEventListener('beforeunload', save);

  // Text drawn through the escape-code path (messages, help, most windows).
  var convert = Window_Base.prototype.convertEscapeCharacters;
  Window_Base.prototype.convertEscapeCharacters = function (text) {
    return convert.call(this, translate(String(text === undefined || text === null ? '' : text)));
  };

  // Text drawn directly on a bitmap (menus, gauges, plugin windows). Single
  // characters come from the message window drawing letter by letter.
  var drawText = Bitmap.prototype.drawText;
  Bitmap.prototype.drawText = function (text, x, y, maxWidth, lineHeight, align) {
    if (typeof text === 'string' && text.length > 1) text = translate(text);
    return drawText.call(this, text, x, y, maxWidth, lineHeight, align);
  };
})();
