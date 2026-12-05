/* Load from the HTML of an isolated MV/MZ test copy only. No desktop input. */
(function () {
  'use strict';
  const fs = require('fs');
  const path = require('path');
  const destination = process.env.OPENT_RPG_OBSERVATION;
  if (!destination) return;
  const events = [];
  const restorations = [];
  const navigation = { status: 'NOT_REQUESTED' };
  const sceneName = () => window.SceneManager?._scene?.constructor.name;
  let navigationTimer;
  if (process.env.OPENT_RPG_NAV_OPTIONS === '1') {
    navigation.status = 'OPTIONS_NOT_FOUND';
    navigationTimer = setInterval(function () {
      const scene = window.SceneManager?._scene;
      if (!scene) return;
      if (navigation.status === 'SENT') {
        if (sceneName() === 'Scene_Options') {
          navigation.status = 'REACHED';
          clearInterval(navigationTimer);
        }
        return;
      }
      const children = scene._customWindowMap instanceof Map ? Array.from(scene._customWindowMap.values())
        : scene._windowLayer?.children || [];
      navigation.scene = sceneName();
      navigation.windows = children.map(child => ({ kind: child.constructor.name,
        active: Boolean(child.active), decision: typeof child.findDecisionEvent === 'function' }));
      const win = children.find(child => child.active && child.isHandled?.('ok') &&
        typeof child.findDecisionEvent === 'function' && child.maxItems() <= 30);
      if (!win) return;
      const initial = win.index();
      for (let index = 0; index < win.maxItems(); index++) {
        win.select(index);
        const event = win.findDecisionEvent();
        if (!event || !/^\s*SceneManager\.push\(Scene_Options\);?\s*$/.test(event.Script) ||
            Number(event.CommandId || 0) || Number(event.SwitchId || 0) || (event.FocusWindowId && event.FocusWindowId !== '0') ||
            !win.isCurrentItemEnabled?.()) continue;
        navigation.from = sceneName();
        navigation.index = index;
        navigation.status = 'SENT';
        win.processOk();
        return;
      }
      win.select(initial);
      clearInterval(navigationTimer);
    }, 250);
  }
  function wrap(object, key, kind) {
    if (!object || typeof object[key] !== 'function') return;
    const original = object[key];
    const wrapped = function (value) {
      if (events.length < 1000 && typeof value === 'string' && value.trim()) {
        events.push({ kind, value: value.slice(0, 300), scene: window.SceneManager?._scene?.constructor.name,
          caller: this?.constructor?.name, stack: new Error().stack?.split('\n').slice(2, 8),
          at: new Date().toISOString() });
      }
      return original.apply(this, arguments);
    };
    object[key] = wrapped;
    restorations.push(() => { if (object[key] === wrapped) object[key] = original; });
  }
  const timer = setInterval(function () {
    if (!window.Bitmap || !window.ImageManager) return;
    clearInterval(timer);
    wrap(Bitmap.prototype, 'drawText', 'bitmap-text');
    wrap(ImageManager, 'loadPicture', 'picture');
    wrap(ImageManager, 'loadTitle1', 'title-image');
    wrap(ImageManager, 'loadTitle2', 'title-overlay');
    wrap(ImageManager, 'loadParallax', 'parallax');
  }, 10);
  setTimeout(function () {
    clearInterval(timer);
    clearInterval(navigationTimer);
    if (navigation.status === 'SENT') navigation.status = sceneName() === 'Scene_Options' ? 'REACHED' : 'NO_RESPONSE';
    restorations.reverse().forEach(restore => restore());
    fs.writeFileSync(path.join(destination, 'rpg-trace.json'), JSON.stringify({
      scene: sceneName(), runtime: process.versions, events, navigation
    }, null, 2), { flag: 'wx' });
    nw.Window.get().capturePage(function (data) {
      try {
        if (typeof data === 'string' && data.startsWith('data:image/png;base64,')) {
          fs.writeFileSync(path.join(destination, 'rpg-window.png'), Buffer.from(data.split(',')[1], 'base64'), { flag: 'wx' });
        }
      } finally { nw.App.quit(); }
    }, { format: 'png', datatype: 'datauri' });
  }, 12500);
})();
