# Adapter isolation limits

There is no plugin SDK. The former helper `src/core/pluginSDK.js` was removed; adapters follow the [engine adapter API](PLUGIN_API.md) and `src/core/baseEngineAdapter.js`.

Adapters run inside the server process: there is no memory sandbox, native-crash containment or protection from an infinite loop. Interface conformance is structural; it does not prove correct extraction, safe writes, hook compatibility, or cleanup. Blocking or native integrations need explicit timeouts, lifecycle and failure handling, with shutdown and recovery tests.
