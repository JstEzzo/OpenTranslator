# User guide

## Start the application

Extract the entire Windows x64 portable ZIP and open `OpenTranslator.exe`. The interface opens in Portuguese when the browser language is Portuguese and in English otherwise; Settings can fix either one. The launcher follows the Windows language in the same way. This does not change the target language selected for game translation.

The launcher checks files, runtime dependencies, permissions, local ports, HTTP, frontend assets, and RPC. A normal start shows only the application; the launcher stays in the Windows tray and shows its own window only when something fails. Use **Exit OpenTranslator** (**Fechar tudo** in Portuguese) in the tray for a clean shutdown.

## Add and translate a game

1. Open **Games**, select **Add game**, or drop the main game executable into the library.
2. Select **Translate** on the game card and choose the source and target languages. The provider is configured in **Settings**.
3. Use **Preview text** to check extraction and **Start translation** to run a background job. The displayed result includes the count applied.
4. Use **Saved jobs** for progress and recovery. A job interrupted before application can restart with its saved language and provider settings and reuse cached translations. If application already began, check the available backup and restore it with the game closed before starting again.
5. Verify the translated text in the game. To restore previous files, close the game, open **Recovery**, expand the desired backup session, review the affected files and select **Restore this session**. The app checks file hashes during restoration. Older backup formats are available through **Legacy recovery** when supported by the adapter.

An extraction preview skips the main application stage, but extractors can create staging files. Do not treat its zero-file counter as a complete filesystem audit. A generated translation file is useful only if the game loads it.

## Reading and library settings

Text size, reduced animations, accent color, title/recency sorting, and optional path display affect this application. They do not repair every game's fonts or layout. Application language can be English or Portuguese and is independent of source/target language selectors.

## Cheats and restoration

Cheats require an active game-side bridge and supported runtime objects. RPG Maker controls and RenPy variable tools are different integrations; other engines do not automatically inherit their capabilities. Restore from a verified backup with the game closed, then check the result. See [troubleshooting](TROUBLESHOOTING.md).
