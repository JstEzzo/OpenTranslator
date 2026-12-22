'use strict';
const fs = require('node:fs');
const { compare } = require('../../../../src/core/running/gameObservation');
try {
  const read = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  if (process.argv.length !== 4) throw new Error('Usage: compare-runtime-text.js EXPECTED_JSON OBSERVED_JSON');
  console.log(JSON.stringify(compare(read(process.argv[2]), read(process.argv[3])), null, 2));
} catch (error) { console.error(error.message); process.exitCode = 1; }
