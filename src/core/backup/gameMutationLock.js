'use strict';

// One game operation at a time, per game folder.
//
// Audit 2026-12-06 (A-03). The lock file records who holds it: pid, the
// operating system start time of that process and a random token. A lock is
// recovered automatically only when its holder is proven gone:
//   - the pid no longer exists, or
//   - the pid exists but belongs to a process that started at a different
//     time (the pid was reused).
// Anything else stays busy: a live holder, a holder whose start time cannot
// be read, or a lock file that cannot be read (it may be half-written by its
// owner right now). Two processes recovering the same stale lock are
// serialised by a second, short-lived recovery lock, and release() removes
// the lock only while it still carries this holder's token.

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const LOCK_NAME = '.opentranslator-operation.lock';

let ownStart;
function startTimeOf(pid) {
  if (pid === process.pid && ownStart !== undefined) return ownStart;
  const value = module.exports.__readStartTime(pid);
  if (pid === process.pid) ownStart = value;
  return value;
}

function busy(message, extra = {}) {
  return Object.assign(new Error(message), { code: 'GAME_BUSY', ...extra });
}

function readLock(file) {
  try {
    const raw = fs.readFileSync(file, 'utf8');
    const record = JSON.parse(raw);
    // Locks from earlier versions carry no token; their pid is still usable.
    if (!record || !Number.isInteger(record.pid) || record.pid <= 0) return { unreadable: true };
    return { record, raw };
  } catch (error) {
    if (error.code === 'ENOENT') return { missing: true };
    return { unreadable: true };
  }
}

function isAlive(pid) {
  try { process.kill(pid, 0); return true; }
  catch (error) { return error.code === 'EPERM'; }
}

// "abandoned" only with proof; otherwise the reason it is still held.
function holderState(record) {
  if (record.pid === process.pid) return { held: 'this process' };
  if (!isAlive(record.pid)) return { abandoned: 'process ' + record.pid + ' no longer exists' };
  const current = startTimeOf(record.pid);
  if (current && record.processStart && current !== String(record.processStart)) {
    return { abandoned: 'pid ' + record.pid + ' now belongs to another process' };
  }
  return { held: 'process ' + record.pid };
}

function writeNew(file) {
  const record = { pid: process.pid, processStart: startTimeOf(process.pid), token: crypto.randomUUID(), startedAt: new Date().toISOString() };
  const handle = fs.openSync(file, 'wx');
  try {
    fs.writeFileSync(handle, JSON.stringify(record));
  } catch (error) {
    fs.closeSync(handle);
    fs.unlinkSync(file);
    throw error;
  }
  fs.closeSync(handle);
  return record;
}

function releaser(file, record, recovered) {
  const release = () => {
    const current = readLock(file);
    if (current.record && current.record.token === record.token) fs.unlinkSync(file);
  };
  release.token = record.token;
  if (recovered) release.recovered = recovered;
  return release;
}

function recover(file, staleLock, reason) {
  const stale = staleLock.record;
  const guard = file + '.recover';
  let guardRecord;
  try {
    guardRecord = writeNew(guard);
  } catch (error) {
    if (error.code === 'EEXIST') {
      throw busy('Another process is recovering this game lock. Try again in a moment.', { lockPath: file });
    }
    throw error;
  }
  try {
    // Re-read under the guard: the stale lock must still be the one judged.
    const now = readLock(file);
    if (now.raw !== undefined && now.raw === staleLock.raw) fs.unlinkSync(file);
    else if (!now.missing) throw busy('The game lock changed while it was being recovered.', { lockPath: file });
    const record = writeNew(file);
    return releaser(file, record, { previousPid: stale.pid, previousStartedAt: stale.startedAt, reason });
  } catch (error) {
    if (error.code === 'EEXIST') throw busy('Another operation took the game lock first.', { lockPath: file });
    throw error;
  } finally {
    const current = readLock(guard);
    if (current.record && current.record.token === guardRecord.token) fs.unlinkSync(guard);
  }
}

function acquire(gameDir) {
  const file = path.join(fs.realpathSync(gameDir), LOCK_NAME);
  try {
    return releaser(file, writeNew(file));
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  }
  const found = readLock(file);
  if (found.missing) return acquire(gameDir);
  if (found.unreadable) {
    throw busy('A game operation lock exists but cannot be read. If no OpenTranslator operation is running, '
      + 'remove ' + file + ' and try again.', { lockPath: file, lockState: 'UNREADABLE' });
  }
  const state = holderState(found.record);
  if (state.abandoned) return recover(file, found, state.abandoned);
  throw busy('A game operation is already running (' + state.held + ', started ' + found.record.startedAt + ').',
    { lockPath: file, lockState: 'HELD', holderPid: found.record.pid });
}

module.exports = { acquire, LOCK_NAME };
// Replaceable in tests; production reads the operating system start time.
module.exports.__readStartTime = pid => require('../running/ownedProcessRegistry').__readStartTime(pid);
