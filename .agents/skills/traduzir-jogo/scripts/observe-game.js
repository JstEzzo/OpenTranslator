'use strict';
const { capture } = require('../../../../src/core/running/gameObservation');
try {
  const [pid, executable, startedUtc, directory] = process.argv.slice(2);
  if (process.argv.length !== 6) throw new Error('Usage: observe-game.js PID EXE START_UTC NEW_DIRECTORY');
  console.log(JSON.stringify(capture({ pid: Number(pid), executable, startedUtc, directory }), null, 2));
} catch (error) { console.error(error.message); process.exitCode = 1; }
