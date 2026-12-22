'use strict';
// This gate covers one measured validator, not the whole repository.
const path = require('path');
const { spawnSync } = require('child_process');
const root = path.resolve(__dirname, '..');
const args = [
  '--require', path.join(root, 'tests', 'stateBootstrap.js'),
  '--test', '--test-concurrency=1', '--experimental-test-coverage',
  '--test-coverage-include=src/core/quality/placeholderIntegrityValidator.js',
  '--test-coverage-lines=100', '--test-coverage-branches=100', '--test-coverage-functions=100',
  'tests/unit/quality/placeholderMultiplicity.test.js', 'tests/unit/quality/placeholderInputTypes.test.js',
];
const result = spawnSync(process.execPath, args, { cwd: root, stdio: 'inherit', windowsHide: true, timeout: 300000 });
if (result.error) console.error(result.error.message);
process.exitCode = result.error || result.status === null ? 1 : result.status;
