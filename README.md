<div align="center">

<img src="resources/OpenTranslator.png" width="100" alt="OpenTranslator logo"/>

# OpenTranslator

**Translates PC games on Windows, keeps a backup, and puts the original back when you ask.**

[![Windows](https://img.shields.io/badge/Windows-10%2F11-blue?logo=windows)](https://github.com/JstEzzo/OpenTranslator/releases)
[![Node.js](https://img.shields.io/badge/Node.js-24-green?logo=node.js)](package.json)
[![Status](https://img.shields.io/badge/Status-In%20validation-yellow)](docs/engines/ENGINE_SUPPORT_MATRIX.md)
[![License](https://img.shields.io/badge/License-Free%2C%20not%20for%20sale-lightgrey)](LICENSE)

</div>

OpenTranslator finds the text inside a game, sends it to an online translation service, checks the answer, and writes the translation into the game's own files. The interface is available in English and Portuguese.

![The library with four sample games](docs/user/images/games.png)

<details>
<summary>More screens</summary>

![Choosing the languages and starting a translation](docs/user/images/translate.png)

![What was proven for each engine](docs/user/images/compatibility.png)

</details>

## Download

1. Download **OpenTranslator-Win64-Portable.zip** from the [Releases page](https://github.com/JstEzzo/OpenTranslator/releases).
2. Extract the whole archive to a folder.
3. Open `OpenTranslator.exe` and keep the other folders beside it.

The downloads are **test versions** (previews). This page follows the source code, so it may describe something newer than the latest download. `SHA256SUMS.txt` on the release page lets you verify the ZIP. **Code → Download ZIP** gives you the source code, not the application.

## Translate a game

1. Close the game. In **Games**, choose **Add game** or drop its main executable into the library.
2. Select **Translate** and choose the source and target languages.
3. Use **Preview text** to see what was found, then **Start translation**.
4. Open the game and check the result.

To undo it, close the game, open **Recovery** and restore the session. See the [user guide](docs/user/USER_GUIDE.md) and [troubleshooting](docs/user/TROUBLESHOOTING.md).

**Privacy:** the game's text is sent to the translation service selected in **Settings** (Google by default). Text that was already translated is reused from a local cache. There is no offline translation.

## Supported games

Support is partial. It depends on the engine version, the game's files and its plugins, and recognizing an engine does not mean every game made with it can be translated.

| Engine | What is translated | Main limits |
|---|---|---|
| RPG Maker MV / MZ | Game data, and text shown while playing | Plugins may need their own support |
| RPG Maker XP / VX / VX Ace | Game data and RGSS archives | Proven on copies of games, but never seen on screen |
| Ren'Py | Scripts, through a translation layer | Differs between Ren'Py 6, 7 and 8 |
| Unity | Resources and text in the code | Fonts and loader vary; encrypted IL2CPP metadata is refused |
| Unreal Engine | Localization files (`.locres`), loose or in `.pak` | Encrypted, signed and Oodle-compressed packages are refused |
| Godot | Localization tables and dialogue; a runtime layer for encrypted packs | Differs between Godot 2, 3 and 4 |
| GameMaker | Language files and sentences in `data.win` | YYC games are refused; single words are left out |
| Wolf RPG Editor | Game data, through archive tools | Mostly not proven by automated tests |
| Electron / HTML5, Construct, Defold, Cocos, GDevelop, Pixel Game Maker MV | Readable text and localization files | Text in compiled code may be missed |
| TyranoScript, Kirikiri (KAG), ChoiceScript, Visual Novel Maker | Scenario and message files | Tested only with invented games |
| SRPG Studio | Projects with an exported `Localization` folder | Published games are encrypted and refused |

The [engine support guide](docs/engines/ENGINE_SUPPORT_MATRIX.md) shows what was proven for each engine: detecting, reading, writing, appearing on screen, and restoring. The same record is in the **Compatibility** tab.

**Protections are not bypassed.** Encrypted or protected games, such as RPG Developer Bakin packages, are reported and left untouched.

**Cheats** exist for some engines, including RPG Maker MV/MZ and Godot 4 (F8 panel) and Unity Mono (walking speed). OpenTranslator is not a universal memory editor.

## Command line

The same translation can run from a terminal, in the project or application folder:

```powershell
.\opentranslator.cmd dry-run --game "C:\Games\MyGame"
.\opentranslator.cmd translate --game "C:\Games\MyGame" --source ja --target pt-BR --allow-partial
.\opentranslator.cmd rollback --game "C:\Games\MyGame"
```

`dry-run` only shows what would be translated. `rollback` with only `--game` undoes every translation of that game. All commands are in the [CLI reference](docs/engines/OPENTRANSLATOR_CLI.md).

## If it does not open

- Close other copies through **Exit OpenTranslator** in the launcher or the Windows tray.
- The application uses the local ports **8080** and **16005**. The launcher checks only 8080 and says so if another program holds it.
- `.\OpenTranslator.exe --safe` turns off graphics acceleration, and `.\OpenTranslator.exe --debug` shows more detail.

## Development

Use Windows x64 with Node 24.

```powershell
npm ci
npm start
npm run verify
```

`verify` runs the code checks and every registered test, using invented games. It does not prove that a translation looks right in a real game.

To build the portable application, give a new folder outside the source tree:

```powershell
npm run package:portable -- --output ..\OpenTranslator-portable
```

More: [documentation index](docs/INDEX.md), [architecture guide](docs/GUIA-DETALHADO.md), [RPC reference](docs/REFERENCIA-RPC.md), [packaging](docs/PRODUCTION_MANIFEST.md).

## License

Free to use, change and share, including at work. It may not be sold. See [LICENSE](LICENSE).
