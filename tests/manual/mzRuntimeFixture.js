'use strict';

const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { parseArgs } = require('node:util');

const repo = path.resolve(__dirname, '../..');
const { values } = parseArgs({ options: {
  runtime: { type: 'string' }, output: { type: 'string' }, 'local-config': { type: 'string' }
} });
assert(values.runtime && values.output, 'Pass --runtime NW.js/MZ-folder and --output new-directory.');
const source = fs.realpathSync(values.runtime);
const output = path.resolve(values.output);
const relativeOutput = path.relative(source, output);
assert(relativeOutput === '..' || relativeOutput.startsWith('..' + path.sep) || path.isAbsolute(relativeOutput),
  'Output must be outside the runtime distribution.');
fs.mkdirSync(output);
const game = path.join(output, 'Fixture estação');
fs.mkdirSync(game);
const timingsMs = {};
const writeJson = (file, value) => fs.writeFileSync(file, JSON.stringify(value, null, 2));
const hash = file => crypto.hash('sha256', fs.readFileSync(file));

// Reuse only the local runtime. Never import a project's scripts, art, translations or saves.
for (const file of fs.readdirSync(source, { withFileTypes: true })) {
  if (file.isFile() && /^(?:Game\.exe|nw\.exe|.*\.(?:dll|pak|dat|bin))$/i.test(file.name)) {
    fs.copyFileSync(path.join(source, file.name), path.join(game, file.name), fs.constants.COPYFILE_EXCL);
  }
}
fs.cpSync(path.join(source, 'locales'), path.join(game, 'locales'), { recursive: true, errorOnExist: true });
for (const file of ['js/rmmz_core.js', 'js/libs/pixi.js']) {
  const target = path.join(game, file);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(path.join(source, file), target, fs.constants.COPYFILE_EXCL);
}
const engine = ['nw.exe', 'Game.exe'].map(file => path.join(game, file)).find(file => fs.existsSync(file));
assert(engine, 'Missing NW.js executable.');
writeJson(path.join(game, 'package.json'), { name: 'opentranslator-mz-runtime-fixture', main: 'fixture.html',
  window: { title: 'OpenTranslator MZ Fixture', width: 900, height: 500 } });
fs.copyFileSync(path.join(__dirname, 'mzRuntimeFixture.html'), path.join(game, 'fixture.html'));
const data = path.join(game, 'data');
fs.mkdirSync(data);
writeJson(path.join(data, 'System.json'), { gameTitle: 'The quiet railway station', startMapId: 1, locale: 'en_US',
  terms: { commands: ['Fight', 'Escape', 'Attack'], messages: { alwaysDash: 'Always dash' } } });
writeJson(path.join(data, 'Items.json'), [null, { id: 1, name: 'A silver key', description: 'This key opens the station door.' }]);
const eventLines = ['The station is closed.', 'Please wait here until morning.'];
writeJson(path.join(data, 'Map001.json'), { events: [null, { id: 1, name: 'Station event', pages: [{
  list: [ { code: 101, indent: 0, parameters: ['', 0, 0, 2, ''] },
    ...eventLines.map(line => ({ code: 401, indent: 0, parameters: [line] })),
    { code: 0, indent: 0, parameters: [] } ]
}] }] });
const filenames = ['System.json', 'Items.json', 'Map001.json'];
const hashes = () => Object.fromEntries(filenames.map(name => [name, hash(path.join(data, name))]));
const original = hashes();
const env = { ...process.env, OPENT_DATA_DIR: path.join(output, 'state') };

function cli(label, args, status = [0]) {
  const start = performance.now();
  const result = spawnSync(process.execPath, [path.join(repo, 'src/cli/main.js'), ...args],
    { cwd: output, env, encoding: 'utf8', windowsHide: true, timeout: 180000 });
  timingsMs[label] = Math.round(performance.now() - start);
  fs.writeFileSync(path.join(output, label + '.stderr.log'), result.stderr || '');
  assert.ifError(result.error);
  const evidence = JSON.parse(result.stdout);
  writeJson(path.join(output, label + '.json'), { exitCode: result.status, ...evidence });
  assert(status.includes(result.status), label + ' failed with exit ' + result.status);
  return evidence;
}

function runGame(label) {
  const startedAt = Date.now();
  const run = spawnSync(engine, ['--lang=en-US', '--enable-logging=stderr', '--disable-background-networking',
    '--user-data-dir=' + path.join(output, 'nw-profile-' + label)],
  { cwd: game, env: { ...env, OPENT_FIXTURE_EVIDENCE: output, OPENT_FIXTURE_STAGE: label,
    OPENT_FIXTURE_LAUNCHED_AT: String(startedAt) }, encoding: 'utf8', timeout: 15000, windowsHide: true });
  timingsMs['runtime-' + label] = Date.now() - startedAt;
  fs.writeFileSync(path.join(output, label + '.nw.stderr.log'), run.stderr || '');
  assert.ifError(run.error);
  assert.equal(run.status, 0, label + ' NW.js exit');
  const observed = JSON.parse(fs.readFileSync(path.join(output, label + '.runtime.json'), 'utf8'));
  assert.equal(observed.engine, 'MZ');
  assert.equal(observed.image, label + '.png');
  assert(fs.statSync(path.join(output, observed.image)).size > 1000);
  return observed;
}

const targetArgs = ['--game', game, '--json'];
const detected = cli('detect', ['detect', ...targetArgs]);
assert.equal(detected.engine, 'mz');
cli('inventory', ['analyze', ...targetArgs, '--diagnostics']);
cli('compatibility', ['compatibility', '--json']);
const config = values['local-config'] ? ['--local-config', path.resolve(values['local-config'])] : [];
cli('doctor', ['doctor', '--source', 'en', '--diagnostics', '--json', ...config]);
const extraction = cli('extract', ['dry-run', ...targetArgs, '--source', 'en', '--target', 'pt-BR']);
assert(extraction.totalStrings > 0);
const before = runGame('before');
const translated = cli('translate', ['translate', ...targetArgs, '--source', 'en', '--target', 'pt-BR',
  '--provider', 'local_marian', '--offline', '--strict', ...config], [0, 3]);
assert.equal(translated.counts.pendingCount, 0);
assert(translated.counts.appliedCount > 0);
assert(cli('verify', ['verify', ...targetArgs, '--job', translated.jobId]).ok);
cli('report', ['report', ...targetArgs, '--job', translated.jobId]);
const after = runGame('after');
assert.equal(after.observed.length, before.observed.length);
assert(after.observed.every((value, index) => value !== before.observed[index]),
  'One or more sampled resource values were unchanged.');
assert.equal(after.observed[1], 'Lutar');
assert.equal(after.visibleDialogueLines, 2);
assert.equal(after.hasFont, true);
assert.equal(after.textFits, true);
const surfaces = ['menu.title', 'menu.button', 'menu.button', 'menu.button', 'settings.option',
  'item.name', 'item.description', 'event.dialogue', 'event.dialogue'];
const comparison = after.observed.map((translatedText, index) => ({
  file: index < 5 ? 'System.json' : index < 7 ? 'Items.json' : 'Map001.json',
  surface: surfaces[index], original: before.observed[index], observed: translatedText
}));
assert(comparison.every(entry => entry.surface && after.resourcesLoaded.includes(entry.file)));
const backups = cli('backups', ['backups', ...targetArgs]);
const matchingBackups = backups.backups.filter(entry => entry.sessionId === translated.jobId);
assert.equal(matchingBackups.length, 1, 'Expected a single backup for the translated job.');
const [backup] = matchingBackups;
assert(cli('rollback', ['rollback', ...targetArgs, '--session', backup.sessionId, '--store', backup.store]).isPerfectRestore);
assert.deepEqual(hashes(), original);
const restored = runGame('restored');
assert.deepEqual(restored.observed, before.observed);
assert(!fs.existsSync(path.join(game, 'save')), 'The fixture created a game save directory.');
writeJson(path.join(output, 'summary.json'), { game, timingsMs, pipeline: translated.performance, runtime: { before, after, restored },
  applied: translated.counts, resourceCoverage: translated.resources, comparison, restoredHashes: hashes(), gameSaveDirectory: false });
console.log(path.join(output, 'summary.json'));
