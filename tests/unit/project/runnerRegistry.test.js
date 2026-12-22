'use strict';
// Audit 2026-12-06 (A-17): the runner must notice a new test file nobody
// registered, a suite registered twice, and an exclusion without a reason or
// command. Older suites without a pass=/fail= line are judged by exit code
// and failure markers, never by "it printed something".

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const runner = require('../../index.js');

let passes = 0;
let failures = 0;
function check(name, fn) {
  try { fn(); passes++; console.log('  ok   ' + name); }
  catch (error) { failures++; console.log('  FAIL ' + name + '\n       ' + error.message); }
}
const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'opent-runner-registry-'));
const put = (relative, text) => {
  fs.mkdirSync(path.dirname(path.join(root, relative)), { recursive: true });
  fs.writeFileSync(path.join(root, relative), text);
};
put('tests/unit/a.test.js', "console.log('pass=1 fail=0');");
put('tests/unit/b.test.js', "console.log('pass=1 fail=0');");
put('tests/regression/c.test.js', "console.log('  ✓ c'); console.log('3 PASSED, 0 FAILED');");
put('tests/regression/d.test.js', "console.log('  ✓ first'); console.log('  [FAIL] second');");

check('the real registry has no forgotten, duplicated or stale entry', () => {
  assert.deepEqual(runner.registryProblems(), []);
});

check('a new test file in neither list is reported', () => {
  const problems = runner.registryProblems(root, [{ name: 'a', file: 'tests/unit/a.test.js' }], [
    { file: 'tests/regression/c.test.js', reason: 'x', command: 'y' },
    { file: 'tests/regression/d.test.js', reason: 'x', command: 'y' }]);
  assert.deepEqual(problems, ['test file not registered or excluded: tests/unit/b.test.js']);
});

check('a suite registered twice (same file or same name) is reported', () => {
  const problems = runner.registryProblems(root, [
    { name: 'a', file: 'tests/unit/a.test.js' },
    { name: 'a2', file: 'tests\\unit\\a.test.js' },
    { name: 'b', file: 'tests/unit/b.test.js' },
    { name: 'b', file: 'tests/regression/c.test.js' },
    { name: 'd', file: 'tests/regression/d.test.js' }], []);
  assert.ok(problems.includes('suite file registered 2 times: tests/unit/a.test.js'), problems.join('; '));
  assert.ok(problems.includes('suite name registered 2 times: b'), problems.join('; '));
});

check('an exclusion needs a reason, a command and an existing file', () => {
  const problems = runner.registryProblems(root, [
    { name: 'a', file: 'tests/unit/a.test.js' }, { name: 'b', file: 'tests/unit/b.test.js' },
    { name: 'c', file: 'tests/regression/c.test.js' }], [
    { file: 'tests/regression/d.test.js', reason: '' },
    { file: 'tests/regression/gone.test.js', reason: 'x', command: 'y' }]);
  assert.ok(problems.includes('exclusion without reason or command: tests/regression/d.test.js'));
  assert.ok(problems.includes('excluded file no longer exists: tests/regression/gone.test.js'));
});

check('an exit-code suite passes only with exit 0 and no failure marker', () => {
  const good = runner.runSuite({ name: 'c', file: path.join(root, 'tests/regression/c.test.js'), format: 'exit' });
  assert.equal(good.fail, 0, good.output);
  assert.equal(good.pass, 1);
  const bad = runner.runSuite({ name: 'd', file: path.join(root, 'tests/regression/d.test.js'), format: 'exit' });
  assert.equal(bad.fail, 1, 'a [FAIL] line must fail the suite even with exit 0');
});

const ok = { pass: 1, fail: 0, output: '' }, bad = { pass: 0, fail: 1, output: 'x' };
let running = 0, most = 0;
const tries = {};
runner.runParallel(['a', 'flaky', 'broken', 'b'].map(name => ({ name })), { workers: 2, say: () => {}, run: async suite => {
  most = Math.max(most, ++running);
  await new Promise(resolve => setTimeout(resolve, 10));
  running--;
  tries[suite.name] = (tries[suite.name] || 0) + 1;
  return suite.name === 'broken' || (suite.name === 'flaky' && tries.flaky === 1) ? bad : ok;
} }).then(results => check('several suites run at once; a failure is decided by a second run alone', () => {
  assert.equal(most, 2);
  assert.deepEqual(results.map(r => r.suite.name + r.fail), ['a0', 'flaky0', 'broken1', 'b0']);
  assert.deepEqual(tries, { a: 1, flaky: 2, broken: 2, b: 1 });
})).finally(() => {
fs.rmSync(root, { recursive: true, force: true });
console.log(`pass=${passes} fail=${failures}`);
process.exitCode = failures ? 1 : 0;
});
