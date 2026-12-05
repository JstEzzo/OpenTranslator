# Offline translation (disabled)

Offline translation with local Marian models was removed from OpenTranslator on 2026-12-05 at the owner's request. Game text is translated by the online service chosen in Settings (Google by default). Saved settings that still choose the old offline provider are read as Google. The CLI options `--offline`, `--local-config` and `--provider local_marian` answer `OFFLINE_TRANSLATION_DISABLED`, and `data/local-translation.json` is no longer read.

Text sent to an online service leaves the computer. Google can block a connection that sends too much (HTTP 429 or a CAPTCHA page); the job then pauses and can be resumed later, and translations already received stay in the cache.

## RPG Maker MV/MZ dialogue

The structured extractor joins consecutive dialogue commands into one message for translation. Application preserves the original command count, positions and event logic. A backed-up plugin measures rendered words and wraps dialogue within the message window. It applies only to the standard message window; custom plugin windows, image text and dynamically generated dialogue require separate verification.

Quality checks reject leaked markers, repeated model output and damaged placeholders before application. A translated file count is not proof that an entire game is translated or playable.

## Experimental Unity native table worker

`resources/unity/native_localization_worker.py` supports an explicit schema: English columns in `StringData`, `Random000` and `Topic000`, plus native `m_text`/`m_Text` UI values. The three table columns use canonical UTF-8 Base64 storage; they are decoded before translation and encoded again before writing. Plain-text tables with those names are rejected rather than guessed. This worker is not the default Unity UI path. It requires UnityPy and its optional TypeTreeGeneratorAPI dependency, the game assemblies, and a separately prepared translation payload.

Always create a verified backup before invoking apply. The worker reconstructs type trees without executing game code, stages the modified bundle, reopens it, compares complete changed objects and verifies raw bytes of every unrelated object. Native gameplay, language selection and font coverage require later testing. Unreadable objects remain outside its coverage.

## Cocos Creator web builds inside Electron

OpenTranslator detects a Cocos web build under `resources/app/game` before treating the application as a generic Electron wrapper. It reads explicit `Glanguage`/`Gwords` localization maps and visible label/confirmation literals from compiled JavaScript without executing game code. It also reads `cc.Label` and `cc.RichText` fields from standard JSON and Cocos 2.4 compiled files and packs. Asset names, UUIDs, masks and object references are preserved.

When the build declares the supported signature/XOR resource encoding through its local downloader configuration, resources are decoded for translation and saved with the same encoding. Other encodings and serialization layouts require additional adapters. Text baked into pictures is outside this extraction. Backups are verified before the application writes files. Localization-map translations populate existing language columns so the translated text is active even if an older language preference is selected.


Cutscene JsonAssets with the explicit `cgList[].chips[].words[].str` schema are also extracted. A four-string language array uses its English entry as the translation source, falling back to Chinese when the English entry contains only punctuation. Application checks every original language slot and updates all four slots together. Animation paths, speaker identifiers, voice files and other metadata are preserved. This schema is separate from UI labels: complete UI-label coverage does not prove that story scenes have been translated.

The packed-field interpretation follows the [Cocos 2.x deserializer](https://github.com/cocos/cocos-engine/blob/0a3c0330bb4e432b5923c39793a7bfdf23691923/cocos2d/core/platform/deserialize-compiled.ts). This does not imply compatibility with every Cocos version or every custom game loader.
