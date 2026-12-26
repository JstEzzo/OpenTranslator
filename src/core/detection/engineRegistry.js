/**
 * OpenTranslator — EngineRegistry
 * Registro e resolução de adaptadores de engine.
 * Suporta todas as engines da plataforma:
 * Ren'Py, RPG Maker, Unity, Unreal, Godot, GameMaker, Construct 3,
 * Defold, Cocos Creator, Cocos2d-x, Wolf RPG, GDevelop, Electron e Generic.
 */

class EngineRegistry {
  constructor() {
    this.adapters = new Map();
  }

  register(adapter) {
    if (!adapter || !adapter.id) {
      throw new Error("Adapter inválido ou sem propriedade 'id'.");
    }
    this.adapters.set(adapter.id, adapter);
  }

  get(engineId) {
    return this.adapters.get(engineId) || null;
  }

  getAll() {
    return Array.from(this.adapters.values());
  }

  resolveAdapter(detectionResult) {
    if (!detectionResult) return this.adapters.get("generic") || null;
    const engineId = detectionResult.engine;
    if (this.adapters.has(engineId)) {
      return this.adapters.get(engineId);
    }

    if (engineId === "mz" || engineId === "mv" || engineId === "rgss") {
      if (this.adapters.has("rpgmaker")) return this.adapters.get("rpgmaker");
      if (this.adapters.has("mv")) return this.adapters.get("mv");
      if (this.adapters.has("mz")) return this.adapters.get("mz");
    }

    if (engineId === "renpy" || engineId === "python" || engineId === "REN_PY") {
      if (this.adapters.has("renpy")) return this.adapters.get("renpy");
    }

    if (engineId === "krkrz" && this.adapters.has("krkr")) {
      return this.adapters.get("krkr");
    }

    if (engineId === "cocos" && this.adapters.has("cocos_creator")) {
      return this.adapters.get("cocos_creator");
    }

    return this.adapters.get("generic") || null;
  }

  /**
   * Audit 2026-12-06 (A-09): which adapter really handles a detected engine,
   * and whether that is the generic scanner standing in for an engine that has
   * no adapter of its own.
   */
  describeResolution(detectionResult, adapter = this.resolveAdapter(detectionResult)) {
    const detectedEngine = (detectionResult && detectionResult.engine) || 'unknown';
    const adapterId = (adapter && adapter.id) || null;
    const genericFallback = adapterId === 'generic' && detectedEngine !== 'generic';
    return {
      detectedEngine,
      adapterId,
      genericFallback,
      coverage: genericFallback ? GENERIC_FALLBACK_COVERAGE : (adapterId ? 'engine adapter' : 'none'),
    };
  }
}

const GENERIC_FALLBACK_COVERAGE = 'Generic scan of loose .txt and .json files only. Engine scripts and archives '
  + 'are not read, and the files found are not known to be shown in the game.';

const defaultRegistry = new EngineRegistry();

const RenpyAdapter = require('../../engines/renpy/renpyAdapter');
const RpgMakerAdapter = require('../../engines/rpgmaker/rpgMakerAdapter');
const UnityAdapter = require('../../engines/unity/unityAdapter');
const UnrealAdapter = require('../../engines/unreal/unrealAdapter');
const GodotAdapter = require('../../engines/godot/godotAdapter');
const GameMakerAdapter = require('../../engines/gamemaker/gameMakerAdapter');
const ConstructAdapter = require('../../engines/construct/constructAdapter');
const DefoldAdapter = require('../../engines/defold/defoldAdapter');
const CocosCreatorAdapter = require('../../engines/cocos/cocosCreatorAdapter');
const Cocos2dxAdapter = require('../../engines/cocos/cocos2dxAdapter');
const WolfAdapter = require('../../engines/wolf/wolfAdapter');
const RgssAdapter = require('../../engines/rpgmaker/rgssAdapter');
const GDevelopAdapter = require('../../engines/gdevelop/gdevelopAdapter');
const ElectronAdapter = require('../../engines/electron/electronAdapter');
const GenericAdapter = require('../../engines/generic/genericAdapter');
const { DocumentAdapter } = require('../../engines/script/documentAdapter');
const { visualNovelMaker, srpgStudio } = require('../../engines/script/jsonFormats');

defaultRegistry.register(new RenpyAdapter());
defaultRegistry.register(new RpgMakerAdapter());
defaultRegistry.register(new RgssAdapter());
defaultRegistry.register(new UnityAdapter());
defaultRegistry.register(new UnrealAdapter());
defaultRegistry.register(new GodotAdapter());
defaultRegistry.register(new GameMakerAdapter());
defaultRegistry.register(new ConstructAdapter());
defaultRegistry.register(new DefoldAdapter());
defaultRegistry.register(new CocosCreatorAdapter());
defaultRegistry.register(new Cocos2dxAdapter());
defaultRegistry.register(new WolfAdapter());
defaultRegistry.register(new GDevelopAdapter());
defaultRegistry.register(new ElectronAdapter());
defaultRegistry.register(new DocumentAdapter('tyrano', 'TyranoScript / TyranoBuilder', require('../../engines/script/tyranoFormat'),
  { versions: ['UTF-8 scenarios, loose or in app.asar'], packagedResources: true }));
defaultRegistry.register(new DocumentAdapter('krkr', 'Kirikiri 2 / Z (KAG)', require('../../engines/script/kirikiriFormat'),
  { versions: ['KAG3 with patch.xp3 loading'], packagedResources: true }));
defaultRegistry.register(new DocumentAdapter('choicescript', 'ChoiceScript', require('../../engines/script/choiceScriptFormat'), { versions: ['Scene files (.txt)'] }));
defaultRegistry.register(new DocumentAdapter('flash', 'Adobe Flash', require('../../engines/flash/flashFormat'),
  { versions: ['ActionScript 3 movies (.swf) and projectors (.exe)'], packagedResources: true }));
defaultRegistry.register(new DocumentAdapter('vnmaker', 'Visual Novel Maker', visualNovelMaker, { versions: ['Readable JSON data folder'] }));
defaultRegistry.register(new DocumentAdapter('srpg', 'SRPG Studio', srpgStudio, { versions: ['Project with exported Localization JSON'] }));
defaultRegistry.register(new GenericAdapter());

module.exports = defaultRegistry;
module.exports.EngineRegistry = EngineRegistry;
module.exports.GENERIC_FALLBACK_COVERAGE = GENERIC_FALLBACK_COVERAGE;
