'use strict';
const fs = require('node:fs');
const { diagnose } = require('../../../../src/core/running/gameObservation');
try {
  if (process.argv.length !== 3) throw new Error('Usage: diagnose-untranslated-ui.js COMPARISON_JSON');
  console.log(JSON.stringify(diagnose(JSON.parse(fs.readFileSync(process.argv[2], 'utf8').replace(/^\uFEFF/, ''))), null, 2));
} catch (error) { console.error(error.message); process.exitCode = 1; }
