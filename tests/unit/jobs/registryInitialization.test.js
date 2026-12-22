'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
// Imports must not touch the user's runtime state.
const temporaryRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ot-registry-init-'));
global.ROOT = temporaryRoot;
global.DATA_DIR = path.join(temporaryRoot, 'data');
global.CFG_PATH = path.join(global.DATA_DIR, 'openT.json');
global.log = () => {};
fs.mkdirSync(global.DATA_DIR, { recursive: true });
const registry = require('../../../src/core/detection/engineRegistry');
const registered = registry.getAll();
// A host may configure an adapter before importing its orchestrator.
const unity = registry.get('unity');
unity.hostConfiguration = { purpose: 'retain configured instance' };
const Pipeline = require('../../../src/core/translationPipeline');
assert.strictEqual(registry.get('unity'), unity, 'Loading the pipeline must preserve host-configured adapters');
assert.deepStrictEqual(registry.getAll(), registered, 'Loading the pipeline must not re-register default adapters');
const isolatedRegistry = new registry.EngineRegistry();
const pipeline = new Pipeline({ registry: isolatedRegistry });
assert.strictEqual(pipeline.registry, isolatedRegistry, 'Explicit registry selection must be retained');
console.log('pass=3 fail=0');
