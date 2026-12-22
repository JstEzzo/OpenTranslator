'use strict';
// Audit 2026-12-14: the user's service keys (DeepL, Azure, LLM) live in
// data/openT.json. A release package must never carry them, or everyone who
// downloads it spends the owner's quota and can copy the keys.
const assert = require('assert'), fs = require('fs'), path = require('path');
const { packageDecision } = require('../../../tools/package_release.js');
const root = path.resolve(__dirname, '../../..');

let pass = 0, fail = 0;
function check(name, fn) { try { fn(); pass++; console.log('  ok   ' + name); } catch (e) { fail++; console.log('  FAIL ' + name + '\n       ' + e.message); } }

check('the settings file with the keys stays out of every package profile', () => {
  for (const profile of ['standard', 'cli', 'complete']) {
    for (const rel of ['data/openT.json', 'data/openT.json.bak', 'data/jobs/job_1.json', 'data']) {
      assert.strictEqual(packageDecision(rel, profile).include, false, `${rel} (${profile})`);
    }
  }
});

check('the program folders still go in', () => {
  assert.strictEqual(packageDecision('src/translation/translator.js').include, true);
  assert.strictEqual(packageDecision('config/engineCompatibility.json').include, true);
});

check('no folder that goes in the package holds a filled-in key', () => {
  const keyLike = /"(?:[A-Za-z]*(?:ApiKey|apiKey|api_key|Token|Secret))"\s*:\s*"[A-Za-z0-9:_\-.]{16,}"/;
  const hits = [];
  const walk = (dir, rel) => {
    for (const name of fs.readdirSync(dir)) {
      const full = path.join(dir, name), r = rel + '/' + name;
      const stat = fs.statSync(full);
      if (stat.isDirectory()) { if (!['node_modules', 'python', '__pycache__'].includes(name)) walk(full, r); }
      else if (/\.(?:json|js|cfg|ini)$/i.test(name) && stat.size < 2e6 && packageDecision(r.slice(1)).include
        && keyLike.test(fs.readFileSync(full, 'utf8'))) hits.push(r);
    }
  };
  for (const dir of ['config', 'src', 'ui']) walk(path.join(root, dir), dir === '' ? '' : '/' + dir);
  assert.deepStrictEqual(hits, []);
});

console.log(`pass=${pass} fail=${fail}`);
process.exitCode = fail ? 1 : 0;
