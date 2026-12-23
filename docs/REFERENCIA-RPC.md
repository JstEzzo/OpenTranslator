# Static RPC reference

Operations exported by `src/services/rpcHandlers.js`. Signatures describe source parameters, not complete implementation or verified runtime results. Check each operation body and the session/transport policies in `src/services/httpServer.js` and `src/security/sessionGuard.js`. `tests/unit/project/docsMatchCode.test.js` fails when an operation is missing here.

| Method | Source parameters | Async |
| --- | --- | --- |
| `addGameByPath` | `{ exePath, title }` | yes |
| `analyzeGame` | `params = {}` | yes |
| `calculateVersionDiff` | `params = {}` | no |
| `cheatPanel` | `params = {}` | yes |
| `checkGame` | ` ` | no |
| `checkUpdate` | `params = {}` | yes |
| `clearGlobalCache` | ` ` | no |
| `decompileRpyc` | `{ filePath, outputDir }` | yes |
| `decryptImages` | `{ gameKey, gamePath, gameDir, destDir, type }` | yes |
| `deleteGameCache` | `{ gameKey }` | no |
| `deleteSave` | `{ gameKey, file }` | no |
| `delGame` | `{ key }` | no |
| `detectEngine` | `{ exePath, exeDir }` | no |
| `detectUntranslated` | `params = {}` | yes |
| `dryRunGame` | `params = {}` | yes |
| `engineInfo` | `{ eng } = {}` | no |
| `evidenceList` | ` ` | yes |
| `exportDiagnosticBundle` | ` ` | no |
| `exportExcel` | `{ gameKey }` | yes |
| `exportGameTexts` | `{ gameKey }` | no |
| `extractAudio` | `params` | yes |
| `extractImages` | `params` | yes |
| `extractRpa` | `{ rpaPath, outputDir }` | yes |
| `extractWolf` | `{ gamePath }` | yes |
| `findGame` | `{ name, size, mtime, isFolder }` | yes |
| `getCapabilityMatrix` | ` ` | no |
| `getGameState` | ` ` | no |
| `getHierarchicalGlossary` | `params = {}` | no |
| `getJobStatus` | `{ jobId }` | no |
| `getJobTelemetry` | `params = {}` | no |
| `getLogs` | `{ afterId }` | no |
| `getProviderHealth` | `{ provider } = {}` | yes |
| `getRenpyAppDataStatus` | `{ gameDir, gameTitle, engine }` | yes |
| `getRuntimeTexts` | `params = {}` | no |
| `getStartupRecovery` | ` ` | no |
| `getTriadInfo` | `params = {}` | no |
| `heartbeat` | ` ` | no |
| `imageTranslation` | `{ action, input, gameKey, id, regions, boxes, orientations, previewHash, evidencePath }` | no |
| `importExcel` | `{ gameKey, excelPath, data }` | yes |
| `installOverlay` | `{ gameKey }` | no |
| `installUnity` | `{ gameKey }` | no |
| `launchGame` | `{ key }` | yes |
| `lineReview` | `params = {}` | yes |
| `listRecoveryBackups` | `params = {}` | yes |
| `listSaves` | `{ gameKey }` | no |
| `listTranslationJobs` | `params = {}` | no |
| `loadCfg` | ` ` | no |
| `loadGames` | ` ` | no |
| `loadGlossary` | ` ` | no |
| `log` | `{ level, message }` | no |
| `openSave` | `{ gameKey, file }` | no |
| `openSaveFolder` | `{ gameKey }` | no |
| `packRpa` | `{ inputDir, outputPath }` | yes |
| `packWolf` | `{ inputDir, versionIndex }` | yes |
| `patchGameFont` | `{ gameKey }` | no |
| `ping` | ` ` | no |
| `promoteRuntimeText` | `params = {}` | no |
| `resolveShortcut` | `{ shortcutPath }` | no |
| `restoreOriginalData` | `{ gameKey }` | yes |
| `cancelTranslationJob` | `params = {}` | no |
| `resumeTranslationJob` | `params = {}` | no |
| `rollbackGame` | `params = {}` | yes |
| `routerRecommend` | `params = {}` | yes |
| `runSelfTest` | ` ` | no |
| `runSpeedBenchmark` | `params = {}` | yes |
| `runtimeCaptureScreen` | `params = {}` | yes |
| `runtimeProbe` | `params = {}` | yes |
| `runtimeStartSession` | `params = {}` | yes |
| `runtimeStopSession` | `params = {}` | yes |
| `runVisualQA` | `params = {}` | yes |
| `saveCfg` | `cfg` | no |
| `saveGame` | `{ key, data }` | no |
| `saveGlossary` | `params = {}` | no |
| `scanGameVariables` | `params = {}` | yes |
| `sendCheatCommand` | `params = {}` | no |
| `setGameVar` | `{ id, value } = {}` | yes |
| `stagingCleanup` | `params = {}` | yes |
| `stagingPrepare` | `params = {}` | yes |
| `startTranslationJob` | `params = {}` | yes |
| `testRenpyCompatibility` | `{ exePath, gameDir, gameKey }` | yes |
| `translate` | `{ text, sl, tl }` | yes |
| `translateRpgMaker` | `{ gameKey, overlay }` | yes |
| `translateWithEngine` | `{ text, sl, tl, engine }` | yes |
| `unpackAll` | `{ key, gameKey, gameDir, gamePath, targetDir, destDir }` | yes |
| `unpackEvb` | `{ exePath, destDir }` | yes |
| `unpackRenpyFull` | `params` | yes |
