# Changelog

## 1.0.0 Preview 4 — December 2026

- When a translation ends, the screen estimates what a paid AI would have charged for the same text. No AI is used.
- RPG Maker MV/MZ: descriptions, help and character profiles break their lines and, if still too tall, use smaller letters. Text that already fits is drawn as before.
- A game updated after it was translated is no longer overwritten with the old files: the program asks first. A new version can also take the lines of an older one in the library.
- One line can be undone, or put back in the original language, without undoing the rest.
- New button that makes a ZIP with only the files the translation changed.
- The visual check used to approve everything without looking. It now lists changed files, pending lines, leftovers and, in RPG Maker MV/MZ, text that was cut or squeezed on the screens you visited.
- Godot: a loose `.po` file keeps every entry, comment and plural; only the translated lines change. A failed undo no longer erases the copies.
- Wolf RPG: loose text files keep their encoding, so Japanese lines are no longer lost. A text that changed since it was read is not overwritten. In Shift-JIS files, which have no accented letters, Portuguese loses its accents. Loose `.csv` and `.json` files, which could never be written, are no longer offered.
- Ren'Py: undoing an old translation removes only our files from `game/tl/pt_BR`, and opening the packages never replaces a file the game already had.
- Old-style backups: a copy that was cut short is not used, and the restore button checks the copy before touching the game.

## 1.0.0 Preview 3 — December 2026

- Adobe Flash games written in ActionScript 3 are read and written, as a `.swf` or inside their player. Accented letters missing from an embedded font are added.
- RPG Maker MV/MZ games in English: labels in plugin code and sentences in the plugins' own data files are translated.
- Electron games that already ship a translation in a loose folder are translated in that folder.
- RPG Maker: text drawn by scripts is translated in games without `js/plugins.js`, and so is the "Continue" menu entry.
- New icon.
- One line that lost a game code stays pending instead of stopping the whole game (GameMaker, Unreal packages, RPG Maker XP/VX/VX Ace).
- Unity games are read even when a library prints messages, and files that hold two kinds of text are written.
- Portuguese lines that keep the Japanese middle dot are accepted.
- Written texts that look like a setting or a single word are no longer reported as missing.
- Readmes in more languages and licence folders are not translated.
- The speed test, which showed invented numbers, and the evidence matrix, which showed the wrong fields, were removed.
- The self-test checks the code protection and the provider pause that translations really use, and shows which check failed.
- Native pieces of other authors without a licence no longer come with the program. Unreal containers compressed with Oodle are refused with a message during media extraction.
- Extracting images keeps every version of a file with the same name. The third one used to erase the second.

## 1.0.0 Preview 2 — December 2026

- Writing is undone on the next start if the application dies half way, now also for Ren'Py, Unity, Godot, Wolf RPG, Electron and RPG Maker XP/VX/VX Ace.
- Ren'Py translations have a backup session; undoing one keeps language files that the game already had.
- Wolf RPG no longer writes when the backup fails, nor reports success when texts were not written.
- Spreadsheets are chosen in the file window; an interrupted import keeps the saved translations.
- Interface in English or Portuguese, redesigned, with line review, pending reasons and an update notice.
- More games read: TyranoScript, Kirikiri (KAG), ChoiceScript, Visual Novel Maker, GameMaker `data.win`, Unreal `.pak` and Construct.
- Offline translation was removed.

## Unreleased — English interface and documentation

- Start the application in English even when an older configuration selects Portuguese. (Superseded: the interface now follows the browser language, English or Portuguese.)
- Keep game translation source/target languages independent of the interface language.
- Translate fixed interface text, native launcher controls/diagnostics, and all compatibility profiles into English.
- Rewrite current documentation in English with corrected build commands and qualified engine support.
- Replace outdated historical reports with English status summaries linked to their complete pre-migration originals.
- Make generated catalogue descriptions and labels English; distinguish inference from functional evidence.

## Versioning note

The package manifest carries the number of the download it is built for, such as `1.0.0-preview.3`; the update notice compares it with the GitHub releases. Older phase reports used 2.0/2.1 labels for development stages; those labels must not be treated as published package versions. Consult Git history and dated reports for earlier changes. Test counts are recorded per execution rather than maintained as permanent product guarantees.
