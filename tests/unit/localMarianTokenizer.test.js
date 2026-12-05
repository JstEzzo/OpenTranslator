'use strict';

const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { resolvePythonBinary } = require('../../src/utils/pythonResolver');
const result = spawnSync(resolvePythonBinary(), ['-B', path.join(__dirname, 'localMarianTokenizer.test.py')],
  { encoding: 'utf8', windowsHide: true, timeout: 30000 });
process.stdout.write(result.stdout || '');
process.stderr.write(result.stderr || '');
if (result.error) console.error(result.error);
process.exitCode = result.status === 0 ? 0 : 1;
