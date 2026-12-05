'use strict';
// Loaded before each suite so import-time SQLite/process state stays outside product data.
const fs = require('fs');
const os = require('os');
const path = require('path');
const state = fs.mkdtempSync(path.join(os.tmpdir(), 'opent-suite-state-'));
global.ROOT = path.resolve(__dirname, '..');
global.DATA_DIR = state;
global.GL_DIR = path.join(state, 'games');
global.CFG_PATH = path.join(state, 'openT.json');
global.LOG_PATH = path.join(state, 'openT.log');
fs.mkdirSync(global.GL_DIR);
