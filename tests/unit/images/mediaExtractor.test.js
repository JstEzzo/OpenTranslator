'use strict';
// Copying images and sounds out of an invented game.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { extractMedia, getExtractor } = require('../../../src/mediaExtractor');
const Base = require('../../../src/mediaExtractor/BaseMediaExtractor');
const kinds = { renpy: 'RenPyMediaExtractor', mv: 'RPGMakerMediaExtractor', MZ: 'RPGMakerMediaExtractor', rgss: 'RPGMakerMediaExtractor', unity: 'UnityMediaExtractor', wolf: 'WolfRPGMediaExtractor', unreal: 'UnrealMediaExtractor', other: 'GenericMediaExtractor' };

(async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ot-media-'));
  try {
    for (const [engine, file] of Object.entries(kinds)) assert(getExtractor(engine) instanceof require('../../../src/mediaExtractor/' + file), engine);
    console.log('  ok each engine gets its own extractor');

    const gameDir = path.join(root, 'game'), destDir = path.join(root, 'out');
    const write = (file, data) => { fs.mkdirSync(path.dirname(path.join(gameDir, file)), { recursive: true }); fs.writeFileSync(path.join(gameDir, file), data); };
    write('art/a.png', 'image'); write('art/b.JPG', 'photo'); write('snd/c.ogg', 'sound'); write('notes.txt', 'text');
    const first = await extractMedia({ gameDir, destDir, explicitEngine: 'other' });
    assert.deepStrictEqual([first.ok, first.extracted], [true, 2]);
    assert.strictEqual(fs.readFileSync(path.join(destDir, 'art/a.png'), 'utf8'), 'image');
    assert(!fs.existsSync(path.join(destDir, 'notes.txt')) && !fs.existsSync(path.join(destDir, 'snd')));
    const again = await extractMedia({ gameDir, destDir, explicitEngine: 'other' });
    assert.deepStrictEqual([again.ok, again.extracted, again.duplicates], [true, 0, 2]);
    const sound = await extractMedia({ gameDir, destDir: path.join(root, 'sound'), type: 'audio', explicitEngine: 'other' });
    assert.strictEqual(sound.extracted, 1);
    console.log('  ok only the asked kind is copied, and a second run copies nothing');

    const base = new Base(), target = path.join(root, 'same', 'x.png'), source = path.join(root, 'source.png');
    for (const version of ['one', 'two', 'three', 'three']) { fs.writeFileSync(source, version); assert(!base.copyFileSafe(source, target).error); }
    const kept = fs.readdirSync(path.dirname(target)).map(name => fs.readFileSync(path.join(path.dirname(target), name), 'utf8')).sort();
    assert.deepStrictEqual(kept, ['one', 'three', 'two'], 'a new version must not erase an earlier one');
    console.log('  ok versions with the same name are all kept');

    assert.strictEqual((await extractMedia({ gameDir: path.join(root, 'none'), destDir })).ok, false);
    assert.strictEqual((await extractMedia({ gameDir })).ok, false);
    fs.mkdirSync(path.join(root, 'empty'));
    assert.strictEqual((await extractMedia({ gameDir: path.join(root, 'empty'), destDir: path.join(root, 'e'), explicitEngine: 'other' })).ok, false);
    console.log('  ok nothing found is not a success');
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
  console.log('pass=4 fail=0');
})().catch(error => { console.error(error); process.exit(1); });
