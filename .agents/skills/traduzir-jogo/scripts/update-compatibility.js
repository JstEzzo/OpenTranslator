'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { isDeepStrictEqual } = require('node:util');
const { randomUUID } = require('node:crypto');

const root = path.resolve(__dirname, '../../../..');
const registry = path.join(root, 'config', 'automationCompatibilityEvidence.json');
const validStates = new Set(['DETECTED', 'EXTRACTABLE', 'TRANSLATABLE', 'APPLICABLE',
  'DISK_VERIFIED', 'PARTIAL', 'BLOCKED', 'UNSUPPORTED']);
const fields = ['id', 'engine', 'fixtureEngineVersion', 'platform', 'resource',
  'states', 'conditions', 'scope', 'evidence'];

function validateEntry(entry) {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry) ||
      Object.keys(entry).length !== fields.length || fields.some(field => !Object.hasOwn(entry, field))) {
    throw new Error('Unexpected compatibility entry fields.');
  }
  for (const key of ['id', 'engine', 'fixtureEngineVersion', 'platform', 'resource', 'scope']) {
    if (typeof entry[key] !== 'string' || !entry[key].trim() || entry[key].length > 500 || /[\x00-\x1f]/.test(entry[key])) {
      throw new Error('Invalid field: ' + key);
    }
  }
  if (!/^[a-z0-9-]+$/.test(entry.id) || !/^[a-z0-9_-]+$/.test(entry.engine) ||
      !['win32', 'linux', 'darwin'].includes(entry.platform) ||
      !Array.isArray(entry.states) || !entry.states.length ||
      new Set(entry.states).size !== entry.states.length ||
      !entry.states.every(state => validStates.has(state)) || !Array.isArray(entry.conditions) ||
      !entry.conditions.length || entry.conditions.length > 20 ||
      !entry.conditions.every(condition => typeof condition === 'string' &&
        condition.trim() && condition.length <= 500 && !/[\x00-\x1f]/.test(condition))) {
    throw new Error('Invalid compatibility entry.');
  }
  if (typeof entry.evidence !== 'string' || !/^tests\/unit\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.test\.(?:js|py)$/.test(entry.evidence)) {
    throw new Error('Evidence must be a reviewed project unit fixture.');
  }
}

function verifyFixture(entry) {
  validateEntry(entry);
  const checkout = fs.realpathSync(root);
  const runnerPath = path.join(root, 'tests', 'index.js');
  if (path.relative(checkout, fs.realpathSync(runnerPath)) !== path.join('tests', 'index.js')) {
    throw new Error('The test runner must be contained in the checkout.');
  }
  const { SUITES, runSuite } = require(runnerPath);
  const suite = SUITES.find(item => item.group === 'unit' && item.file === entry.evidence);
  if (!suite) throw new Error('Evidence fixture is not registered.');
  const fixture = path.join(root, entry.evidence);
  const relative = path.relative(checkout, fs.realpathSync(fixture));
  if (relative !== path.normalize(entry.evidence) || !fs.lstatSync(fixture).isFile()) {
    throw new Error('Evidence fixture must be a regular file in tests/unit.');
  }
  const previous = process.env.OPENT_COMPATIBILITY_EVIDENCE;
  let result;
  try {
    process.env.OPENT_COMPATIBILITY_EVIDENCE = '1';
    result = runSuite(suite);
  } finally {
    if (previous === undefined) delete process.env.OPENT_COMPATIBILITY_EVIDENCE;
    else process.env.OPENT_COMPATIBILITY_EVIDENCE = previous;
  }
  if (result.fail !== 0 || result.pass < 1) throw new Error('Compatibility fixture failed.');
  const emitted = result.output.split(/\r?\n/).filter(line => line.startsWith('OPENT_COMPATIBILITY '));
  const { evidence, ...profile } = entry;
  if (emitted.length !== 1) throw new Error('Fixture did not declare compatibility evidence.');
  const profiles = JSON.parse(emitted[0].slice('OPENT_COMPATIBILITY '.length));
  if (!Array.isArray(profiles) || !profiles.some(item => isDeepStrictEqual(item, profile))) {
    throw new Error('The requested profile does not match the fixture evidence.');
  }
  return result.pass;
}

function readRegistry(file) {
  if (!fs.lstatSync(file).isFile() || fs.realpathSync(file) !== file) {
    throw new Error('Catalog must be a regular file without links.');
  }
  const value = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (value.schemaVersion !== 1 || !Array.isArray(value.entries) ||
      new Set(value.entries.map(entry => entry.id)).size !== value.entries.length ||
      (value.history !== undefined && !Array.isArray(value.history))) throw new Error('Invalid compatibility catalog.');
  value.entries.forEach(validateEntry);
  return value;
}

function writeRevision(file, entry, reason, verifiedPrevious) {
  validateEntry(entry);
  const lockPath = file + '.lock';
  const lock = fs.openSync(lockPath, 'wx');
  const output = file + '.' + randomUUID() + '.pending';
  let created = false;
  try {
    fs.writeFileSync(lock, JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() }));
    const current = readRegistry(file);
    const index = current.entries.findIndex(item => item.id === entry.id);
    if (index >= 0) {
      if (typeof reason !== 'string' || reason.trim().length < 12 || reason.length > 500 || /[\x00-\x1f]/.test(reason)) {
        throw new Error('Evidence ID already exists. A revision requires a justification.');
      }
      const previous = current.entries[index];
      if (!isDeepStrictEqual(previous, verifiedPrevious)) throw new Error('The profile changed after verification. Rerun the review.');
      if (isDeepStrictEqual(previous, entry)) throw new Error('Revision does not change the profile.');
      if (previous.engine !== entry.engine || previous.platform !== entry.platform ||
          previous.fixtureEngineVersion !== entry.fixtureEngineVersion || previous.resource !== entry.resource ||
          !previous.states.every(state => entry.states.includes(state))) {
        throw new Error('A revision must preserve identity and evidence states. Use a different profile for a different scope of support.');
      }
      (current.history ||= []).push({ previous, reason, revisedAt: new Date().toISOString() });
      current.entries[index] = entry;
    } else {
      if (reason !== undefined) throw new Error('Cannot revise an absent profile.');
      current.entries.push(entry);
    }
    const handle = fs.openSync(output, 'wx');
    created = true;
    try {
      fs.writeFileSync(handle, JSON.stringify(current, null, 2) + '\n');
      fs.fsyncSync(handle);
    } finally { fs.closeSync(handle); }
    fs.renameSync(output, file);
    created = false;
  } finally {
    try { if (created) fs.unlinkSync(output); }
    finally { fs.closeSync(lock); fs.unlinkSync(lockPath); }
  }
}

function main(entryPath, mode, reason) {
  if (!entryPath) throw new Error('Pass a reviewed compatibility entry JSON file.');
  const entry = JSON.parse(fs.readFileSync(entryPath, 'utf8').replace(/^\uFEFF/, ''));
  validateEntry(entry);
  if (mode !== undefined && (mode !== '--revise' || !reason)) throw new Error('Use --revise JUSTIFICATION.');
  const existing = readRegistry(registry);
  const previous = existing.entries.find(item => item.id === entry.id);
  if (previous && !mode) throw new Error('Evidence ID already exists.');
  if (previous && mode) verifyFixture(previous);
  const passed = verifyFixture(entry);
  writeRevision(registry, entry, mode ? reason : undefined, previous);
  console.log('Recorded compatibility evidence for ' + entry.id + ' (' + passed + ' fixture checks passed).');
}

if (require.main === module) {
  try { main(...process.argv.slice(2)); }
  catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { validateEntry, verifyFixture, writeRevision };
