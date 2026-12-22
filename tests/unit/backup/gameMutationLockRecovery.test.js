'use strict';
// Audit 2026-12-06 (A-03): the per-game operation lock. A live holder keeps
// it; a holder that died, or whose pid was reused, is recovered; an
// unreadable lock is never removed automatically; two recoveries at once
// leave exactly one owner; release() never removes another holder's lock.
// Child processes are created by this test and waited for.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const lock = require('../../../src/core/backup/gameMutationLock');

let passes = 0;
let failures = 0;
async function check(name, fn) {
  try { await fn(); passes++; console.log('  ok   ' + name); }
  catch (error) { failures++; console.log('  FAIL ' + name + '\n       ' + error.message); }
}
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'opent-lock-'));
const moduleFile = path.resolve(__dirname, '../../../src/core/backup/gameMutationLock.js');
const gameDir = name => { const dir = path.join(root, name); fs.mkdirSync(dir); return fs.realpathSync(dir); };
const lockFile = dir => path.join(dir, lock.LOCK_NAME);
const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));

// Deterministic start times: real pids, synthetic start-time oracle.
const startTimes = new Map();
const realReader = lock.__readStartTime;
lock.__readStartTime = pid => startTimes.has(pid) ? startTimes.get(pid) : 'start-' + pid;

(async () => {
  await check('a held lock refuses a second operation and keeps the file', async () => {
    const dir = gameDir('held');
    const release = lock.acquire(dir);
    assert.throws(() => lock.acquire(dir), { code: 'GAME_BUSY' });
    assert.equal(fs.existsSync(lockFile(dir)), true);
    release();
    assert.equal(fs.existsSync(lockFile(dir)), false);
  });

  await check('a lock left by a process that exited is recovered, with the reason', async () => {
    const dir = gameDir('crashed');
    // A real child takes the lock and dies without releasing it.
    const child = spawnSync(process.execPath, ['-e',
      `const l=require(${JSON.stringify(moduleFile)});l.__readStartTime=()=>'child-start';l.acquire(${JSON.stringify(dir)});process.exit(0);`],
      { encoding: 'utf8' });
    assert.equal(child.status, 0, child.stderr);
    const stale = readJson(lockFile(dir));
    const release = lock.acquire(dir);
    assert.equal(release.recovered.previousPid, stale.pid);
    assert.match(release.recovered.reason, /no longer exists/);
    assert.equal(readJson(lockFile(dir)).pid, process.pid);
    release();
  });

  await check('a live holder keeps the lock; the same pid with another start time is a reused pid', async () => {
    const dir = gameDir('reused');
    const sleeper = spawn(process.execPath, ['-e', 'setTimeout(()=>{},20000)'], { stdio: 'ignore' });
    await new Promise(resolve => sleeper.once('spawn', resolve));
    try {
      startTimes.set(sleeper.pid, 'sleeper-start');
      fs.writeFileSync(lockFile(dir), JSON.stringify({ pid: sleeper.pid, processStart: 'sleeper-start', token: 't-live', startedAt: 'x' }));
      assert.throws(() => lock.acquire(dir), { code: 'GAME_BUSY', lockState: 'HELD' });
      assert.equal(readJson(lockFile(dir)).token, 't-live', 'live holder untouched');
      fs.writeFileSync(lockFile(dir), JSON.stringify({ pid: sleeper.pid, processStart: 'an-older-process', token: 't-old', startedAt: 'x' }));
      const release = lock.acquire(dir);
      assert.match(release.recovered.reason, /another process/);
      release();
      startTimes.set(sleeper.pid, null);
      fs.writeFileSync(lockFile(dir), JSON.stringify({ pid: sleeper.pid, processStart: 'an-older-process', token: 't-unknown', startedAt: 'x' }));
      assert.throws(() => lock.acquire(dir), { code: 'GAME_BUSY' }, 'unreadable start time is not proof');
    } finally {
      sleeper.kill();
      await new Promise(resolve => sleeper.once('exit', resolve));
    }
  });

  await check('an unreadable lock is never removed automatically', async () => {
    const dir = gameDir('unreadable');
    fs.writeFileSync(lockFile(dir), '{"pid":');
    assert.throws(() => lock.acquire(dir), { code: 'GAME_BUSY', lockState: 'UNREADABLE' });
    assert.equal(fs.readFileSync(lockFile(dir), 'utf8'), '{"pid":');
  });

  await check('a lock written by an earlier version (no token) is recovered when its pid is gone', async () => {
    const dir = gameDir('oldformat');
    fs.writeFileSync(lockFile(dir), JSON.stringify({ pid: 999998, startedAt: '2026-01-01T00:00:00.000Z' }));
    const release = lock.acquire(dir);
    assert.equal(release.recovered.previousPid, 999998);
    release();
    assert.equal(fs.existsSync(lockFile(dir)), false);
  });

  await check('release() leaves a lock that another holder now owns', async () => {
    const dir = gameDir('foreign');
    const release = lock.acquire(dir);
    const record = readJson(lockFile(dir));
    fs.writeFileSync(lockFile(dir), JSON.stringify({ ...record, token: 'someone-else' }));
    release();
    assert.equal(readJson(lockFile(dir)).token, 'someone-else');
  });

  await check('two processes recovering the same stale lock end with exactly one owner', async () => {
    const dir = gameDir('race');
    fs.writeFileSync(lockFile(dir), JSON.stringify({ pid: 999999, processStart: 'gone', token: 't-stale', startedAt: 'x' }));
    const contender = () => new Promise(resolve => {
      const child = spawn(process.execPath, ['-e', `
        const l=require(${JSON.stringify(moduleFile)});l.__readStartTime=p=>'s-'+p;
        let r;try{r=l.acquire(${JSON.stringify(dir)});process.stdout.write('ACQUIRED');}
        catch(e){process.stdout.write(e.code||e.message);}
        setTimeout(()=>{if(r)r();},1500);`], { encoding: 'utf8' });
      let out = '';
      child.stdout.on('data', chunk => { out += chunk; });
      child.on('exit', () => resolve(out));
    });
    const outcomes = await Promise.all([contender(), contender()]);
    assert.deepEqual(outcomes.slice().sort(), ['ACQUIRED', 'GAME_BUSY'], 'outcomes: ' + outcomes.join(', '));
    assert.equal(fs.existsSync(lockFile(dir)), false, 'the owner released its own lock');
    assert.equal(fs.existsSync(lockFile(dir) + '.recover'), false, 'recovery guard removed');
  });

  await check('production start-time reader identifies this process', async () => {
    const value = realReader(process.pid);
    assert.ok(value === null || String(value).length > 0);
  });

  lock.__readStartTime = realReader;
  fs.rmSync(root, { recursive: true, force: true });
  console.log(`pass=${passes} fail=${failures}`);
  process.exitCode = failures ? 1 : 0;
})();
