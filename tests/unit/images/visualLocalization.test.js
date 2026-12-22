'use strict';
// Runs tests/manual/visualLocalizationFixture.py (synthetic images only) with the
// Python the image translator uses: glyph erasing, outlines, coloured and dark text.
const { execFileSync } = require('child_process');
const path = require('path');
global.ROOT = path.resolve(__dirname, '../../..');
const { resolvePythonBinary } = require('../../../src/utils/pythonResolver');

const fixture = path.join(__dirname, '..', '..', 'manual', 'visualLocalizationFixture.py');
let python = null;
for (const binary of new Set([process.env.OPENT_IMAGE_PYTHON, resolvePythonBinary(), 'python'].filter(Boolean))) {
  try { execFileSync(binary, ['-c', 'import cv2, PIL'], { stdio: 'ignore', windowsHide: true, timeout: 15000 }); python = binary; break; } catch { /* next */ }
}
if (!python) {
  console.log('  FAIL Python with Pillow and OpenCV is unavailable');
  console.log('pass=0 fail=1');
  process.exitCode = 1;
} else {
  try {
    const out = execFileSync(python, [fixture], { encoding: 'utf8', windowsHide: true, timeout: 180000 });
    const result = out.trim().split(/\r?\n/).pop();
    console.log('  ok   synthetic images: ' + result);
    console.log(/fail=0$/.test(result) ? 'pass=1 fail=0' : 'pass=0 fail=1');
    if (!/fail=0$/.test(result)) process.exitCode = 1;
  } catch (error) {
    console.log('  FAIL ' + String(error.stderr || error.message).trim().split(/\r?\n/).slice(-2).join(' | '));
    console.log('pass=0 fail=1');
    process.exitCode = 1;
  }
}
