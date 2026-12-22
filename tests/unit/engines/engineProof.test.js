'use strict';
// config/engineCompatibility.json says, per engine, what was proven. A claim
// must name a registered suite that does that step for that engine.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../../..');
const { profiles } = require('../../../config/engineCompatibility.json');
const registry = require('../../../src/core/detection/engineRegistry');
const index = fs.readFileSync(path.join(root, 'tests/index.js'), 'utf8');
const STEP = { extract: /extract/, apply: /apply|roundTrip/, restore: /rollback|restore|roundTrip|recover/i };
let pass = 0;
for (const { id, name, status, proof } of profiles) {
  assert.deepEqual(Object.keys(proof), ['detect', 'extract', 'apply', 'screen', 'restore', 'tests'], id);
  const { tests, ...stages } = proof;
  for (const level of Object.values(stages)) assert.ok(['NO', 'TEST', 'REAL_COPY'].includes(level), id);
  const sources = tests.map(file => {
    assert.ok(index.includes(file), `${id}: ${file} is not registered`);
    return fs.readFileSync(path.join(root, file), 'utf8');
  });
  if (Object.values(stages).some(level => level !== 'NO')) assert.ok(tests.length, `${id}: a claim without a suite`);
  for (const [stage, pattern] of Object.entries(STEP)) if (stages[stage] !== 'NO') assert.ok(sources.some(source => pattern.test(source)), `${id}: no suite does "${stage}"`);
  // Nothing appears on screen without being written, and nothing is written unread.
  if (stages.screen !== 'NO') assert.notEqual(stages.apply, 'NO', id);
  if (stages.apply !== 'NO') assert.notEqual(stages.extract, 'NO', id);
  if (status === 'INCOMPLETE') assert.equal(stages.apply, 'NO', `${name} is applied by a suite but shown as pending`);
  pass++;
}
const known = new Set(profiles.map(profile => profile.id));
const same = { cocos_creator: 'cocos', cocos2dx: 'cocos' };
for (const id of registry.adapters.keys()) assert.ok(known.has(same[id] || id), `the adapter ${id} has no profile`);
pass++;
console.log(`pass=${pass} fail=0`);
process.exit(0);
