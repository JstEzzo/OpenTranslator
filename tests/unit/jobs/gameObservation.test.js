'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { compare, diagnose, capture } = require('../../../src/core/running/gameObservation');
const { inspect } = require('../../../.agents/skills/traduzir-jogo/scripts/inspect-rpgmaker-runtime');

const sample = { id: 'begin', scene: 'Title', file: 'data/System.json', original: 'Start', translation: 'Início' };
const source = { id: sample.id, scene: sample.scene, text: 'Start', method: 'ocr', confidence: 0.8 };
assert.equal(compare([sample], [source])[0].result, 'SOURCE_VISIBLE');
assert.equal(compare([sample], [{ ...source, text: 'Ini\u0301cio' }])[0].result, 'MATCH');
assert.equal(compare([sample], [{ ...source, scene: 'Options' }])[0].result, 'UNOBSERVED');
assert.equal(compare([sample], [source, source])[0].result, 'AMBIGUOUS');
assert.equal(compare([{ ...sample, translation: 'Start' }], [source])[0].result, 'IDENTITY');
assert.equal(diagnose(compare([sample], [source]))[0].id, sample.id);
const bitmap = compare([{ ...sample, sourceKind: 'IMAGE', diskEvidence: 'png hash' }],
  [{ ...source, capture: 'frame.png', loadEvidence: 'renderer trace' }])[0];
assert.equal(bitmap.capture, 'frame.png');
assert.equal(bitmap.loadEvidence, 'renderer trace');
assert.match(diagnose([bitmap])[0].next, /localized PNG/);
assert.throws(() => capture({ pid: -1 }), /PID|Windows/);

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'opent-observation-'));
try {
  fs.mkdirSync(path.join(root, 'js'));
  const file = path.join(root, 'js/plugins.js');
  const parameters = { Scene2: JSON.stringify({ Id: 'Title', Panorama: JSON.stringify({ Image: 'PixelMenu' }) }) };
  fs.writeFileSync(file, 'var $plugins = ' + JSON.stringify([
    { status: true, name: 'CustomTitle', parameters }, { status: false, name: 'Disabled', parameters }
  ]) + ';');
  assert.deepEqual(inspect(root, 'Title').candidates, [
    { plugin: 'CustomTitle', parameter: 'Scene2', exactSceneId: true, panorama: 'PixelMenu' }
  ]);
  fs.appendFileSync(file, '\nthrow new Error("game code must never run");');
  assert.throws(() => inspect(root, 'Title'), /generated JSON/);
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}

const timers = new Map();
let finish;
let trace;
let selected = 0;
const sceneManager = {};
class CustomTitle {}
class Scene_Options {}
const scene = new CustomTitle();
scene._customWindowMap = new Map([['menu', {
  active: true, isHandled: () => true, maxItems: () => 2, index: () => selected,
  select: index => { selected = index; },
  findDecisionEvent: () => ({ Script: selected ? 'SceneManager.push(Scene_Options);' : 'SceneManager.exit();' }),
  isCurrentItemEnabled: () => true,
  processOk: () => {
    assert.equal(selected, 1);
    sceneManager._scene = new Scene_Options();
  }
}]]);
sceneManager._scene = scene;
const Bitmap = class Bitmap {};
const images = {};
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../../../resources/rpgMakerObservationProbe.js'), 'utf8'), {
  Map, window: { SceneManager: sceneManager, Bitmap, ImageManager: images }, Bitmap, ImageManager: images,
  process: { env: { OPENT_RPG_OBSERVATION: '.', OPENT_RPG_NAV_OPTIONS: '1' }, versions: {} },
  require: name => name === 'fs' ? { writeFileSync: (_file, value) => { trace = JSON.parse(value); } } : path,
  setInterval: (callback, milliseconds) => { timers.set(milliseconds, callback); return milliseconds; },
  clearInterval: id => timers.delete(id), setTimeout: callback => { finish = callback; },
  nw: { Window: { get: () => ({ capturePage: callback => callback(null) }) }, App: { quit() {} } }
});
timers.get(10)();
assert(timers.has(250), 'Installing draw hooks must leave the navigation timer running');
timers.get(250)();
timers.get(250)();
finish();
assert.equal(trace.navigation.status, 'REACHED');
assert.equal(trace.scene, 'Scene_Options');
async function checkScreenshotDeduplication() {
  const images = require('../../../src/core/images/imageTranslationService');
  const local = require('../../../src/translation/translator');
  const recognize = images.recognizeScreenshot;
  const translate = local.translateBatch;
  try {
    images.recognizeScreenshot = async () => [{ text: 'New Game' }, { text: 'New  Game' }, { text: '42%' }];
    local.translateBatch = async (rows, source, target, engine) => {
      assert.equal(engine, 'google', 'captured text goes to the online service');
      assert.deepEqual(rows.map(row => row.clean), ['New Game', '42%']);
      assert.equal(source, 'en');
      assert.equal(target, 'pt-BR');
      return new Map([[rows[0].id, 'Novo jogo']]);
    };
    const result = await require('../../../src/core/running/gameObservation').translateCapture({ screenshot: 'fixture.png' }, 'en', 'pt-BR');
    assert.equal(result.coverage, 'CAPTURE_ONLY');
    assert.deepEqual(result.counts, { observed: 3, unique: 2, translated: 2 });
    assert.deepEqual(result.entries.map(entry => entry.translation), ['Novo jogo', 'Novo jogo', null]);
  } finally {
    images.recognizeScreenshot = recognize;
    local.translateBatch = translate;
  }
}
checkScreenshotDeduplication().then(() => console.log('pass=17 fail=0')).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
