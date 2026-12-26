# Application architecture

OpenTranslator combines a native C# launcher, a browser interface, a local Node backend, engine adapters, and optional Python/native tools. HTTP/RPC uses session authentication. Default HTTP and hook ports are 8080 and 16005.

`rpcHandlers.js` calls both GameService and legacy gameEngine operations. Treat diagrams as a map, not proof that every request uses one pipeline. Detection, registry resolution, extraction, provider translation, placeholder restoration, QA, application, and recovery must be traced for the specific operation.

Backups, transaction journals, write verification, and partial-result contracts have different responsibilities. An adapter must report failures and actual writes honestly. External tools and legacy flows do not automatically inherit every guarantee of newer transaction code.

Process shutdown should target owned processes and wait for tracked operations/recovery. Plugin try/catch is not process isolation. Read the [detailed guide](../GUIA-DETALHADO.md) for the current layout and known limits.

## Translation flow

The product contains static-file, native-localization, runtime-bridge, DOM, and overlay/OCR-related strategies. Availability depends on the adapter, format, tools, and game version. A fallback name is not proof that a working fallback is selected automatically.

Trace an operation from UI to RPC and its service/pipeline. Extraction identifies source records; preparation/classification must avoid translating machine keys or code. Translation must honor provider choice and placeholder contracts. Application must produce real output, preserve required format metadata, and report partial failures. Recovery must restore originals and account for newly created files.

New and legacy flows coexist. New automatic translation usually needs an online provider; cached text can be reused offline. Separate cache hits, dictionary substitutions, real provider calls, and game-side display when measuring results.

## Translation methods

Static files modify supported game data. Native localization uses the engine translation mechanism. Runtime hooks require a compatible process bridge. DOM observers operate on supported browser nodes. Overlay/OCR paths need capture/rendering integration. None is universally compatible merely because it is listed.

## Runtime translation

Separate game-side bridge installation, text capture, provider translation, replacement/display, and recovery. Installation can write files even if runtime replacement happens in memory. An automatic switch to overlay after a game crash is not a general guarantee.

## Runtime hooks

There is no common hook interface in the code. The native pieces are not verified detours or atomic pointer cleanup for every architecture. Attach, verify, replace, detach, and cleanup need implementation-specific evidence. Resource replacement and memory interception are different operations.

## Overlay

Overlay is a strategy that needs a working capture/input source, translation path, window synchronization, and renderer. Test fullscreen modes, display scaling, OCR language data, and game compatibility. An overlay class or READY label is not proof of a working universal screen translator.

## Translation memory

Translation-memory modules store and reuse text with contextual identity and scope. Legacy and newer memory paths coexist; inspect the caller before assuming an operation uses one hierarchy or database. A module name/version does not establish global migration.

Identity should preserve engine, file/location, speaker/context, and source-text information where available. Game/project/engine/global scope can reduce incorrect cross-game reuse, but ordering and lookup behavior must be verified in the active implementation.

Cache reuse is an offline capability, not a model that translates arbitrary unseen text offline. Glossary ordering reduces some overlapping-term conflicts; it does not guarantee linguistic correctness or perfect placeholder preservation. Validate imports, manual edits, and provider output before application.

## What counts as evidence

Record evidence by engine version, architecture, format, adapter, fixture, and test stage. One successful game does not certify the entire family. DOM observation does not read arbitrary pixels drawn in a canvas; Mono/IL2CPP and imported/compiled resources require separate validation.

The registry selects adapters; format/provider classes can be called through different flows. A class name does not establish full format support, a connected UI feature, or an automatic fallback chain. Link each provider to its caller and tested fixture.

Do not claim immunity to anti-cheat, zero frame drops, or sub-millisecond latency without a specific reproducible experiment. Loader, plugin, architecture, text framework, and engine version matter. Runtime/visual assertions need a real process and observed translated display.

Per-engine limits are in the [engine matrix](../engines/ENGINE_SUPPORT_MATRIX.md).
