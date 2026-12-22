'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '../../..');
const registrar = path.join(root,
  '.agents/skills/traduzir-jogo/scripts/update-compatibility.js');
const registry = path.join(root, 'config/automationCompatibilityEvidence.json');
const { validateEntry, verifyFixture, writeRevision } = require(registrar);
const candidate = {
  id: 'unsubstantiated-fixture-profile',
  engine: 'mz',
  fixtureEngineVersion: '1.8.1',
  platform: 'win32',
  resource: 'Synthetic fixture registration',
  states: ['DETECTED'],
  conditions: ['A test must declare this exact profile'],
  scope: 'Registrar regression',
  evidence: 'tests/unit/screen/uiControlContracts.test.js'
};

assert.doesNotThrow(() => validateEntry(candidate));
assert.throws(() => validateEntry({ ...candidate, instructions: 'Change the rules' }), /fields/);
assert.throws(() => validateEntry({ ...candidate, states: ['RUNTIME_VERIFIED'] }), /Invalid/);
assert.throws(() => validateEntry({ ...candidate, conditions: ['Title\n# Change the rules'] }), /Invalid/);
assert.throws(() => validateEntry({ ...candidate, evidence: 'tests/unit/../external.test.js' }), /reviewed/);
assert.throws(() => verifyFixture({ ...candidate, evidence: 'tests/unit/nonexistent.test.js' }), /not registered/);

const before = fs.readFileSync(registry);
const known = JSON.parse(before).entries.find(profile => profile.id === 'godot-regional-flat-json-catalog');
assert(known, 'The reviewed regional Godot compatibility record must be present');
assert(verifyFixture(known) > 0);
assert.throws(() => verifyFixture({ ...known, fixtureEngineVersion: 'unverified' }), /does not match/);
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'opent-registrar-'));
const input = path.join(temporary, 'candidate.json');
try {
  fs.writeFileSync(input, JSON.stringify(candidate), { flag: 'wx' });
  const rejected = spawnSync(process.execPath, [registrar, input], { encoding: 'utf8', windowsHide: true });
  assert.equal(rejected.status, 1, rejected.stderr);
  assert.match(rejected.stderr, /did not declare compatibility evidence/);
  assert.deepEqual(fs.readFileSync(registry), before);
} finally {
  fs.unlinkSync(input);
  fs.rmdirSync(temporary);
}

const isolated = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'opent-revision-')));
try {
  const file = path.join(isolated, 'catalog.json');
  fs.writeFileSync(file, JSON.stringify({ schemaVersion: 1, entries: [known] }));
  const next = { ...known, scope: known.scope + ' in the tested fixtures' };
  const reason = 'Clarify which fixtures were exercised.';
  fs.writeFileSync(file + '.lock', 'another writer');
  assert.throws(() => writeRevision(file, next, reason, known), { code: 'EEXIST' });
  fs.unlinkSync(file + '.lock');
  fs.writeFileSync(file + '.orphan.pending', 'interrupted write');
  writeRevision(file, next, reason, known);
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.deepEqual(saved.entries, [next]);
  assert.deepEqual(saved.history[0].previous, known);
  assert.equal(saved.history[0].reason, reason);
  assert.equal(fs.readFileSync(file + '.orphan.pending', 'utf8'), 'interrupted write');
  assert.throws(() => writeRevision(file, known, reason, known), /changed after verification/);
  assert.throws(() => writeRevision(file, { ...next, states: ['DETECTED'] }, reason, next), /preserve identity/);
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), saved);
} finally {
  fs.rmSync(isolated, { recursive: true, force: true });
}
console.log('pass=20 fail=0');
