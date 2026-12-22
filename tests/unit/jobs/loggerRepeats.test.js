'use strict';
// Audit 2026-12-06: the log file dropped consecutive repeats of a line and
// only wrote the 50th; the rest of the run vanished with no count. Each run
// of repeats now ends with how many were not written.
const fs = require('fs'), path = require('path'), os = require('os'), assert = require('assert');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ot-logger-'));
const LoggerManager = require('../../../src/utils/loggerManager').constructor;
const logger = new LoggerManager();
logger.setLogPath(path.join(dir, 'test.log'));
const realOut = process.stdout.write.bind(process.stdout), realErr = process.stderr.write.bind(process.stderr);
let pass = 0, fail = 0;
process.stdout.write = () => true; process.stderr.write = () => true;
for (let i = 0; i < 7; i++) logger.log('warn', 'same line');
logger.log('info', 'other line');
for (let i = 0; i < 53; i++) logger.log('info', 'loop line');
logger.log('info', 'last line');
logger.logStream.end(() => {
  process.stdout.write = realOut; process.stderr.write = realErr;
  const lines = fs.readFileSync(path.join(dir, 'test.log'), 'utf8').trim().split('\n');
  const check = (name, fn) => { try { fn(); pass++; } catch (error) { fail++; console.error('FAIL', name, error.message); } };
  check('a short run of repeats is counted', () => {
    assert.strictEqual(lines.filter(line => line.includes('same line')).length, 1);
    assert.ok(lines.some(line => line.includes('se repetiu mais 6 vez(es)')), lines.join('\n'));
  });
  check('a long run writes every 50th line and counts the rest', () => {
    assert.ok(lines.some(line => line.includes('loop line (x51)')), lines.join('\n'));
    assert.ok(lines.some(line => line.includes('se repetiu mais 2 vez(es)')), lines.join('\n'));
  });
  check('the panel buffer keeps every line', () => {
    assert.strictEqual(logger.logs.length, 7 + 1 + 53 + 1);
  });
  fs.rmSync(dir, { recursive: true, force: true });
  console.log(`pass=${pass} fail=${fail}`);
  if (fail) process.exitCode = 1;
});
