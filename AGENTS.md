# OpenTranslator

OpenTranslator is a Windows desktop application with a native C# launcher, a local Node.js server, a browser UI, and engine adapters that can invoke Python, PowerShell and native tools. Run commands below from the repository root. Treat implemented integration, fixture validation and observed gameplay as different levels of evidence.

## Commands

- Use the Node version selected in `.github/workflows/verify.yml` and the npm lockfile in `package-lock.json`.
- Install a clean dependency tree with `npm ci`; this replaces `node_modules` and can build native dependencies.
- Run the complete registered verification gate with `npm run verify`.
- Run lint alone with `npm run lint` and the success-claim gate with `npm run audit:success`.
- `npm test` runs several suites at once (about 2 min 30 s); `--serial` runs one by one with all the output.
- Run registered suites with `npm test`, `npm run test:unit` or `npm run test:security`.
- Run one standalone suite with `node tests/unit/auditTranslationContracts.test.js`; substitute the required test path.
- Read `tests/index.js` for supported group flags and suite registration; it does not automatically execute every test file on disk.
- Start the server with `npm start` or `node server.js --no-browser`; these commands are long-running and initialize application state.
- Build into a new destination with `node tools/package_release.js --output <new-directory>`; it builds the launcher and assembles a portable runtime.
- Run the Windows launcher smoke test on an isolated portable copy, as shown in `.github/workflows/release.yml`, rather than replacing or probing an unknown executable.
- Do not invent formatter, typecheck, migration or test-name-filter commands; none is declared in `package.json`.

## Project map

- `server.js` initializes application directories, logging, HTTP transport and the game hook server.
- `launcher/OpenTranslatorLauncher.cs` owns desktop startup, existing-instance handling and browser-app lifecycle.
- `ui/app.js` contains DOM templates, state and button handlers; `ui/styles/` supplies styles.
- `src/services/httpServer.js` authenticates RPC transport; `src/services/rpcHandlers.js` exposes application operations.
- `src/core/translationPipeline.js` coordinates extraction, cache, provider output, QA, application and verification.
- `src/core/engineDetector.js` identifies formats; `src/core/engineRegistry.js` resolves adapters in `src/engines/`.
- `src/translation/` implements provider routing and text processing; `src/core/providerGateway.js` controls provider requests.
- `src/core/backupManager.js`, `applyContract.js`, `applyTransaction.js` and `applyVerifier.js` implement recovery and application evidence.
- `src/services/cache.js` and `src/core/translationMemory.js` own persisted translation caches.
- `resources/` contains runtime templates and components; `loaders/`, `Tool/`, `third-party/` and `bin/` include external runtimes or optional tools.
- `config/` holds engine and syntax configuration; `tools/package_release.js` selects distributable files.
- `data/`, `gameLib/`, `scratch/` and `.audit/` are runtime, personal or test state, not distributable source fixtures.

## Conventions and contracts

- Preserve CommonJS exports in Node modules; follow `src/core/engineRegistry.js` for module wiring.
- Derive adapter methods from `src/core/baseEngineAdapter.js`; use `src/engines/cocos/cocos2dxAdapter.js` as a current integration example.
- Keep UI calls behind the RPC helper in `ui/app.js`; match the handler name and parameter schema in `src/services/rpcHandlers.js`.
- Distinguish the HTTP `{ok,data}` transport envelope from a handler's returned domain result; verify both before reporting success.
- Keep application UI language separate from game source and target languages; preserve `sl` and `tl` during startup/configuration changes.
- Route provider traffic through `src/core/providerHttp.js` and `providerGateway.js`; preserve rate-limit and cancellation controls.
- Preserve engine-specific placeholders through `src/core/codeProtector.js`; validate reconstructed output with `qaEngine.js` and `translationQuality.js`.
- Keep unsupported input formats explicit; do not replace structure-aware parsing with line replacement for JSON, CSV, XML or engine scripts.
- Use `src/core/ownedProcessRegistry.js` to verify process ownership; process name or occupied port alone is not ownership.

## Adding an engine integration

1. Add format evidence to `src/core/engineDetector.js`; distinguish detection from actual extraction and application support.
2. Implement the adapter under `src/engines/`, using the base contract and preserving non-display identifiers and code.
3. Register the adapter in `src/core/engineRegistry.js`; inspect aliases before changing existing IDs.
4. Declare affected files and output hashes through `src/core/applyContract.js`; check backup results before writing.
5. Test extraction, stale-source refusal, actual output content and restoration with small synthetic fixtures.
6. Register the new standalone suite in `tests/index.js` and run the relevant suite followed by the verification gate.
7. Update `config/engineCompatibility.json` and the relevant documentation with the scope actually implemented and tested.

## Adding or changing a UI operation

1. Trace the control in `ui/app.js` to its handler in `src/services/rpcHandlers.js` and then to its service or adapter.
2. Verify the game key, engine, path and provider passed across those boundaries; never silently choose an unrelated game or provider.
3. Release timers, overlays and disabled-button state on failure as well as success.
4. Add regression coverage such as `tests/unit/uiControlContracts.test.js` or `runtimeAuditRegression.test.js`.

## Testing and evidence

- Use the standalone assertion-based suites already in `tests/unit/` and `tests/security/`; add runner entries explicitly.
- Use synthetic strings and temporary databases for provider, cache and load tests; do not load-test real translation services.
- Isolate state directories before importing modules that initialize SQLite or runtime state; inspect `server.js` before launching another instance.
- Verify file contents and hashes after apply and after rollback, not only return values; see `tests/unit/auditTranslationContracts.test.js` and `wolfRecoveryIntegrity.test.js`.
- Run a failing regression before a correction when reproducing a new defect, and retain its post-correction result.
- Report commands, exit codes, examined files, known limits and unresolved defects in `docs/skill-audits/` for the sequential audit requested by the owner.
- Separate engine detection, extraction, translation, application, launch, visible translated output, gameplay preservation and verified restoration in real-game evidence.
- Do not convert a synthetic test, engine detection or one successful game into universal compatibility claims.

## Boundaries

- Always preserve unrelated edits in the working tree; inspect `git status` before selecting changes.
- Always identify the exact target and prepare a verified backup and temporary-copy test before modifying any game file.
- Always preserve failed recovery sessions for investigation; use explicit backup/session identity rather than restoring a different session silently.
- Always keep audit stages sequential and finish their evidence report before installing the next requested audit stage.
- Clarify only missing decisions or authorizations; do not request approval again for work already explicitly authorized in the active session.
- Never modify original games, saves or personal files as disposable test fixtures.
- Never remove process-ownership, path-containment, backup or restore checks to make a failed operation appear successful.
- Never use `git reset --hard`, `git clean -fd`, force-push or bulk deletion to clean this working tree.
- Never upload private game files, saves, configuration values or credentials as diagnostic evidence.
- Never replace third-party executables or disable system protections as part of an audit.
- Never hand-edit `OpenTranslator.exe` as source; build a fresh destination with `tools/package_release.js` from `launcher/OpenTranslatorLauncher.cs`.
- Never install services or dependencies blindly; inspect provenance and installation behavior first.
- Never publish a release automatically during the sequential audit.

## Git and review

- Follow the existing conventional commit subjects when a commit is requested; derive scope from the final change.
- Keep manifest and lockfile changes together when updating dependencies.
- Review an explicit diff and include the validation result and limitations with changes; do not stage the entire pre-existing dirty tree.

## Further reading

- [Project structure](docs/PROJECT_STRUCTURE.md)
- [Documentation index](docs/INDEX.md)
- [Distribution policy](docs/PRODUCTION_MANIFEST.md)
- [Sequential audit evidence](docs/skill-audits/00-inventario-inicial.md)
