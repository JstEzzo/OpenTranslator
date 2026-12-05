'use strict';

const fs = require('node:fs');
const path = require('node:path');

function acquire(gameDir) {
  const file = path.join(fs.realpathSync(gameDir), '.opentranslator-operation.lock');
  let handle;
  try {
    handle = fs.openSync(file, 'wx');
  } catch (error) {
    if (error.code === 'EEXIST') {
      throw Object.assign(new Error('A game operation is already locked. Check for an interrupted operation before removing its lock.'), { code: 'GAME_BUSY' });
    }
    throw error;
  }
  try {
    fs.writeFileSync(handle, JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() }));
  } catch (error) {
    fs.closeSync(handle);
    fs.unlinkSync(file);
    throw error;
  }
  fs.closeSync(handle);
  return () => fs.unlinkSync(file);
}

module.exports = { acquire };
