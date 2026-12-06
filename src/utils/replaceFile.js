'use strict';
// Audit 2026-12-06: write a game file through a temporary sibling and a
// rename, so the target is either the old bytes or the new bytes. When the
// write or the rename fails, the temporary file is removed before the error
// goes up; it used to stay in the game folder (e.g. data/System.json.opent-<pid>.tmp).
const fs = require('fs');

function replaceFile(target, data, encoding) {
  const temporary = target + '.opent-' + process.pid + '.tmp';
  try {
    if (encoding) fs.writeFileSync(temporary, data, encoding);
    else fs.writeFileSync(temporary, data);
    fs.renameSync(temporary, target);
  } catch (error) {
    try { fs.rmSync(temporary, { force: true }); } catch (_) { /* the original error is the one to report */ }
    throw error;
  }
}

module.exports = { replaceFile };
