# Engine support and limits

Current profile descriptions are maintained in [config/engineCompatibility.json](../../config/engineCompatibility.json). Status describes partial implementation, not proof for every game/version. Detection, extraction, application, runtime, visual display, cheats, and rollback are different evidence levels.

| Engine | Versions / scope | Status | Current integration |
|---|---|---|---|
| Generic files | Coverage depends on the file format | PARTIAL | Recognized structured text |
| Adobe Flash | ActionScript 3 movies, alone (.swf) or inside their player (.exe) | PARTIAL | Sentences in the code and text fields; texts the code compares or uses as commands stay |
| ChoiceScript | Readable scene files (.txt) | PARTIAL | Scene text, options, page breaks and titles; commands, variables and indentation stay |
| Cocos Creator / Cocos2d-x | Separate Creator 2/3 and Cocos2d-x profiles | PARTIAL | Readable JSON/JS/Lua resources |
| Construct | Versions 2 and 3; projects and exports differ | PARTIAL | Updates recognized loaded localization JSON tables in place |
| Defold | Loose files and compiled exports differ | PARTIAL | Accessible localization JSON/Lua |
| Electron / HTML5 | Application version and configuration matter | PARTIAL | Accessible files and runtime bridge |
| GameMaker | Language files, and data.win with bytecode; YYC is separate | PARTIAL | Language files, and the sentences inside data.win / game.unx / game.ios |
| GDevelop | Project and export structures vary | PARTIAL | Global and scene TextObject fields in game.json and data.json |
| Godot | Versions 2, 3 and 4 ([per version](GODOT_VERSOES.md)); import formats vary | PARTIAL | Resource bridge, CSV/PO, and compatible packages |
| Kirikiri 2 / Z | Kirikiri 2 and Z games that use KAG and load patch.xp3 | PARTIAL | KAG scenarios in plain XP3 archives; the translation goes to a new patch archive |
| Pixel Game Maker MV | Native projects with `Resources/data/project.json` | PARTIAL | Text tables and menu fields, through the Cocos2d-x adapter ([details](../PIXEL-GAME-MAKER.md)) |
| Ren’Py | 6/7 use Python 2; 8 uses Python 3 | PARTIAL | Scripts and translation layer |
| RPG Developer Bakin | No dedicated adapter implemented | INCOMPLETE | Detection only: game data is inside the signed data.rbpack package |
| RPG Maker MV / MZ | MV and MZ; runtime and plugin versions differ | PARTIAL | JSON data and JavaScript runtime bridge |
| RPG Maker XP / VX / VX Ace | Separate RGSS1, RGSS2, and RGSS3 | PARTIAL | Ruby Marshal bridge and RGSS archives |
| SMILE GAME BUILDER | No dedicated adapter implemented | INCOMPLETE | No verified dedicated coverage |
| SRPG Studio | Editable projects with the exported Localization folder | PARTIAL | JSON files of the official Localization export; event text is not included |
| TyranoBuilder / TyranoScript | UTF-8 scenarios, in a folder or in app.asar | PARTIAL | Scenario text and the tag fields shown on screen; tags and code stay |
| Unity | Mono and IL2CPP are different profiles | PARTIAL | Resources, managed code, sentences in unencrypted IL2CPP metadata (versions 24 to 31), and loader-dependent XUnity integration |
| Unreal Engine | LocRes 0–3; Pak versions 3 to 11; IoStore games when the LocRes is in a .pak | PARTIAL | LocRes with preserved hashes, loose or inside .pak (no compression or Zlib); a new "_P" package is written |
| Visual Novel Maker | Games with a readable JSON data folder | PARTIAL | Messages, choices and phrases of the data folder; other languages stay |
| Wolf RPG Editor | Versions 1, 2, and 3 need separate profiles | PARTIAL | Python bridge and archive tools |

## What was proven

"Invented game": an automated test with a synthetic game. "Copy of a real game": structure and hashes checked on a temporary copy, never the wording. Nothing here says that every game of an engine works. The same record is in the Compatibility tab.

| Engine | Detect | Extract | Apply | Appear on screen | Restore |
|---|---|---|---|---|---|
| Generic files | not proven | invented game | invented game | not proven | invented game |
| Adobe Flash | invented game | invented game | invented game | not proven | invented game |
| ChoiceScript | invented game | invented game | invented game | not proven | invented game |
| Cocos Creator / Cocos2d-x | invented game | invented game | invented game | not proven | invented game |
| Construct | not proven | invented game | invented game | not proven | invented game |
| Defold | not proven | invented game | invented game | not proven | invented game |
| Electron / HTML5 | not proven | invented game | invented game | not proven | invented game |
| GameMaker | copy of a real game | copy of a real game | copy of a real game | not proven | copy of a real game |
| GDevelop | invented game | invented game | invented game | not proven | invented game |
| Godot | copy of a real game | copy of a real game | copy of a real game | invented game | copy of a real game |
| Kirikiri 2 / Z | invented game | invented game | invented game | not proven | invented game |
| Pixel Game Maker MV | invented game | invented game | invented game | not proven | invented game |
| Ren’Py | copy of a real game | copy of a real game | copy of a real game | not proven | copy of a real game |
| RPG Developer Bakin | invented game | not proven | not proven | not proven | not proven |
| RPG Maker MV / MZ | copy of a real game | copy of a real game | copy of a real game | not proven | copy of a real game |
| RPG Maker XP / VX / VX Ace | copy of a real game | copy of a real game | copy of a real game | not proven | copy of a real game |
| SMILE GAME BUILDER | not proven | not proven | not proven | not proven | not proven |
| SRPG Studio | invented game | invented game | invented game | not proven | invented game |
| TyranoBuilder / TyranoScript | invented game | invented game | invented game | not proven | invented game |
| Unity | copy of a real game | copy of a real game | copy of a real game | invented game | copy of a real game |
| Unreal Engine | invented game | invented game | invented game | not proven | invented game |
| Visual Novel Maker | invented game | invented game | invented game | not proven | invented game |
| Wolf RPG Editor | not proven | not proven | not proven | not proven | invented game |

A write cut short is also tested by killing the application inside each file it writes ([writeCrash](../../tests/unit/backup/writeCrash.test.js)). On 2026-12-22 the same was done on temporary copies of an MV, an MZ and a GameMaker game: every file came back identical.

On 2026-12-23, temporary copies of 29 real game folders (RPG Maker XP/VX/VX Ace, MV and MZ, Ren’Py, Unity, Godot, GameMaker) were read, written with invented words, checked and undone. 26 were written, and their own files came back identical after undoing. The other three: one folder had no game data, one Godot package is encrypted, and one web game keeps its texts in scrambled packs, so only a loose notice file was read. No game was opened, and translation quality was not judged.

## Known issues and remaining work

### Generic files

Proprietary engine logic is not detected automatically.

**Cheats:** Not implemented.

- Add a parser for each required format.
- Verify round trips and exclude code and machine configuration.

### Adobe Flash

The code uses some texts as commands, so those stay in the original language.

**Cheats:** Not implemented.

- ActionScript 1 and 2, and movies packed with LZMA, are not read.
- Text drawn as shapes or pictures is not translated.
- Check long lines on screen.

Sources: [Reference 1](https://open-flash.github.io/mirrors/swf-spec-19.pdf), [Reference 2](https://open-flash.github.io/mirrors/avm2-spec-2007-05.pdf).

### ChoiceScript

Commands and indentation control choices and flow.

**Cheats:** Not implemented.

- Games compiled into a single HTML page are not read.
- Test choices after translation.

Sources: [Reference 1](https://www.choiceofgames.com/make-your-own-games/choicescript-intro/).

### Cocos Creator / Cocos2d-x

Scripts may be compiled or distributed as .jsc.

**Cheats:** Not implemented.

- Validate versions and resource references.
- Do not claim encrypted script coverage without verified extraction.

Sources: [Reference 1](https://docs.cocos.com/creator/3.8/manual/en/editor/publish/native-options).

#### Cocos Creator web builds inside Electron

OpenTranslator detects a Cocos web build under `resources/app/game` before treating the application as a generic Electron wrapper. It reads explicit `Glanguage`/`Gwords` localization maps and visible label/confirmation literals from compiled JavaScript without executing game code. It also reads `cc.Label` and `cc.RichText` fields from standard JSON and Cocos 2.4 compiled files and packs. Asset names, UUIDs, masks and object references are preserved.

When the build declares the supported signature/XOR resource encoding through its local downloader configuration, resources are decoded for translation and saved with the same encoding. Other encodings and serialization layouts require additional adapters. Text baked into pictures is outside this extraction. Backups are verified before the application writes files. Localization-map translations populate existing language columns so the translated text is active even if an older language preference is selected.

Cutscene JsonAssets with the explicit `cgList[].chips[].words[].str` schema are also extracted. A four-string language array uses its English entry as the translation source, falling back to Chinese when the English entry contains only punctuation. Application checks every original language slot and updates all four slots together. Animation paths, speaker identifiers, voice files and other metadata are preserved. This schema is separate from UI labels: complete UI-label coverage does not prove that story scenes have been translated.

The packed-field interpretation follows the [Cocos 2.x deserializer](https://github.com/cocos/cocos-engine/blob/0a3c0330bb4e432b5923c39793a7bfdf23691923/cocos2d/core/platform/deserialize-compiled.ts). This does not imply compatibility with every Cocos version or every custom game loader.

### Construct

Compiled exports and game loading logic outside recognized localization tables remain format-specific.

**Cheats:** Not implemented.

- Validate real Construct 2/3 exports and runtime locale/plural loading.
- Cover text stored in proprietary exported event data.

Sources: [Reference 1](https://www.construct.net/en/make-games/manuals/construct-3/plugin-reference/internationalization).

### Defold

Fonts need the required glyphs; compiled data needs specific handling.

**Cheats:** Not implemented.

- Support compiled files and collections.
- Validate placeholders and fonts in runtime.

Sources: [Reference 1](https://defold.com/examples/gui/localization/), [Reference 2](https://forum.defold.com/t/how-does-one-use-non-latin-characters-in-text-solved/70987).

### Electron / HTML5

Context isolation and missing Node integration prevent older hooks.

**Cheats:** Depends on the game bridge; no universal editor.

- Test ASAR, preload, and DOM without disabling global isolation.
- Validate current versions as well as legacy versions.

Sources: [Reference 1](https://www.electronjs.org/docs/latest/tutorial/context-isolation).

### GameMaker

Bytecode and YYC are not interchangeable formats.

**Cheats:** No universal editor implemented.

- YYC games keep their text in the executable and are refused.
- Single words in data.win are left out: they may be keys of the game code.
- Validate a translated game in runtime.

Sources: [Reference 1](https://github.com/UnderminersTeam/UndertaleModTool/issues), [Reference 2](https://underminersteam.github.io/usage/getting-started/).

### GDevelop

The adapter recognizes legacy `TextObject::Text.string` in project and export JSON, with precedence for the modern `content.text` field. Synthetic fixtures cover a global project object and a scene object in an export.

Texts in events and extensions may be outside scene objects.

**Cheats:** Not implemented.

- Cover text expressions in events and extensions.
- Support JavaScript exports without project JSON.

Sources: [Reference 1](https://forum.gdevelop.io/t/translate-extension/72249).

### Godot

Flat dictionaries support exact regional locale selection and unambiguous fallback to a matching region. A single recognized catalog can be selected automatically. Multiple possible regions require an explicit choice. Synthetic PCK v3 and v4 fixtures exercise application and restoration.

Packed CSV and TSV tables now follow the same explicit regional selection rule. Fixtures cover an ambiguous regional header, an exact regional match, and a regional request that resolves to a base-language column. The unchanged neighboring columns and original file hashes were verified.

The adapter detects embedded PCKs by their footer and header. It can extract and apply recognized CSV and TSV localization tables and flat JSON dictionaries named for their locale under `i18n`, `l10n`, `locales`, or `localization` in unencrypted PCK v2 through v4 packages. This works for standalone packs and packs embedded in an executable. The selected source language identifies the column or dictionary to replace. In automatic mode, the adapter prefers English, then Japanese, when available. The [automation evidence](../../config/automationCompatibilityEvidence.json) lists the fixture scope.

Translations must be loaded or registered; fonts and locale affect display.

Loose localization CSVs preserve the source and neighboring languages and verify the selected destination column. A Godot 4.7.2 fixture displayed the Brazilian Portuguese column by reading the CSV directly and restored the original hash. Projects that load imported `.translation` resources need a separate runtime check.

**Cheats:** Optional F8 panel on Godot 4 only.

- Encrypted packs are not read; a runtime layer translates what the game shows ([per version](GODOT_VERSOES.md)). Custom text formats still require separate support.
- Verify PO/plural loading and font fallback.

Sources: [Reference 1](https://docs.godotengine.org/en/stable/tutorials/i18n/internationalizing_games.html).

### Kirikiri 2 / Z

UTF-8/Shift-JIS and script variants need correct decoding.

**Cheats:** Requires a compatible hook; not verified in this review.

- Encrypted or protected archives are refused; protections are not bypassed.
- Text written in TJS scripts is not read.
- Test fonts and variables in a real game.

Sources: [Reference 1](https://wamsoft.github.io/krkrz_dev/en/guide/CommandLine/).

### Pixel Game Maker MV

The name MV does not mean the RPG Maker MV pipeline is compatible.

**Cheats:** Not implemented.

- Validate other package variants, fonts and plugins.
- Validate a translated game in runtime.

### Ren’Py

Updates may change identifiers, compilation, GUI, and Python APIs.

**Cheats:** Variables require the RenPy bridge; RPG Maker commands do not apply.

- Validate RPYC/RPA extraction by version.
- Test interpolation, tags, fonts, and variable persistence.

Sources: [Reference 1](https://www.renpy.org/doc/html/translation.html), [Reference 2](https://www.renpy.org/doc/html/incompatible.html).

### RPG Developer Bakin

The game data is signed and is not read.

**Cheats:** Not implemented.

- Detection reports the signed `data/data.rbpack` (BKNPAK) as `BLOCKED_PROTECTED_ARCHIVE`; protections are not bypassed.
- A resource parser would require an editable project or a developer localization export.
- Validate translation loading, fonts, and save/load.

Sources: [Reference 1](https://mtool.app/).

### RPG Maker MV / MZ

Native event extraction includes command 325 (Change Profile) while preserving its actor ID. This was tested with an MV map event and an MZ common event.

Plugins, escape codes, and NW.js versions can change runtime behavior.

**Cheats:** Gold, variables, HP/MP, and inventory depend on the active bridge.

- Test MV/MZ versions and plugin combinations separately.
- Validate escape codes, fonts, save/load, and gameplay cheats.

Sources: [Reference 1](https://rpgmakerofficial.com/product/MZ_help-en/01_10_01.html), [Reference 2](https://www.caspergaming.com/cgmz/).

### RPG Maker XP / VX / VX Ace

RTP, DLLs, and encoding must match the game engine.

**Cheats:** Native hooks depend on architecture; separate from the MV/MZ overlay.

- Validate Marshal and archives by generation.
- Check RTP and fonts without replacing arbitrary DLLs.

Sources: [Reference 1](https://rpgmakerofficial.com/support/rtp/).

### SMILE GAME BUILDER

A feature listed by MTool is not evidence of OpenTranslator support.

**Cheats:** Not implemented.

- The game format has no public documentation, and there was no game to test.
- Implement a dedicated detector and parser.
- Validate resources, translations, and saves.

Sources: [Reference 1](https://mtool.app/).

### SRPG Studio

A published game keeps its data in the encrypted data.dts and is refused.

**Cheats:** Not verified.

- Event text (_EventText) is not translated.
- Validate the translated project in SRPG Studio.

### TyranoBuilder / TyranoScript

Scenario tags and fonts must not be treated as plain text.

**Cheats:** Not verified.

- Games packed inside the .exe or in a package.nw file are not read.
- Test exports and multilingual display.

Sources: [Reference 1](https://tyranobuilder.com/faq/).

### Unity

IL2CPP, TMP, and fonts require a compatible loader/plugin combination.

**Cheats:** Adjustable walking speed on Unity Mono; no attribute editor.

- Check BepInEx/IL2CPP and architecture before installation.
- Test TMP, rich text, and text created after scene loading.

Sources: [Reference 1](https://github.com/bbepis/XUnity.AutoTranslator/blob/master/README.md), [Reference 2](https://github.com/bbepis/XUnity.AutoTranslator/issues/856).

### Unreal Engine

Loaded locale, hashes, and package priority affect translations.

**Cheats:** No universal gameplay cheats.

- Encrypted, signed and Oodle-compressed packages are refused.
- Validate fonts, text in images, and strings outside LocRes.

Sources: [Reference 1](https://dev.epicgames.com/documentation/en-us/unreal-engine/localization-overview?application_version=4.27).

### Visual Novel Maker

Encrypted or packed data folders are not read.

**Cheats:** Not implemented.

- Validate a translated game in runtime.

Sources: [Reference 1](https://mtool.app/).

### Wolf RPG Editor

Legacy encodings and different archive formats can corrupt text.

**Cheats:** Automatic hook disabled without a reliable version signature.

- Detect the actual archive version and encoding.
- Test repacking and fonts without selecting DLLs by executable size.

Sources: [Reference 1](https://dreamsavior.net/translator-ver-5-10-31-automatic-character-encoding-for-wolf-rpg-engine/).
