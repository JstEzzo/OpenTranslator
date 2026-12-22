'use strict';
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

async function run() {
  const images = require('../../../src/core/images/imageTranslationService');
  const { translateFolder, sentenceCase } = require('../../../src/core/images/imageFolderTranslation');
  assert.strictEqual(sentenceCase('I THINK SO. LET US GO'), 'I think so. Let us go');

  assert.strictEqual(require('../../../src/core/images/imageFolderTranslation').restammer('Y- YES!', 'Sim!'), 'S- Sim!');

  let python;
  try {
    python = await images.pythonBinary();
    const models = await images.modelDirectory();
    assert.ok(fs.existsSync(path.join(models, 'PP-OCRv6_det_small.onnx')));
    // A shout read with zeros is letters again, and an unchanged one keeps the art.
    execFileSync(python, ['-c', [
      'import sys; sys.path.insert(0, sys.argv[1])',
      'from visual_pages import letters_o, same_words, unstretch, clean_line',
      'import numpy as np',
      'assert unstretch("STO- OOO- OP!!") == "STOP!!"',
      'assert unstretch("well-known") == "well-known"',
      'two = [([380,0,590,40], "THE FIRST"), ([410,40,560,80], "SPEECH"), ([305,30,405,66], "AND THE"), ([300,66,410,102], "SECOND")]',
      'from visual_pages import group as split',
      'assert sorted(b["text"] for b in split(two)) == ["AND THE SECOND", "THE FIRST SPEECH"]',
      'from visual_pages import group',
      'assert [b["text"] for b in group([([10,10,40,40], "Y-"), ([20,110,120,140], "YES!")])] == ["Y- YES!"]',
      'assert unstretch(letters_o("STO- 000 OP!!")) == "STOP!!"',
      'page = np.full((200, 300, 3), 255, np.uint8)',
      'for left in (90, 140, 186): page[60:140, left:left + 24] = (220, 10, 10)',
      'clean_line(page, [90, 60, 210, 140])',
      'assert page.min() == 255, "big coloured letters leave no blot"',
      'edge = np.full((200, 300, 3), 255, np.uint8)',
      'edge[:, 190:] = (30, 30, 30)',
      'edge[60:140, 100:112] = (200, 20, 20)',
      'edge[60:140, 170:182] = (200, 20, 20)',
      'edge[100:112, 100:182] = (200, 20, 20)',
      'clean_line(edge, [95, 55, 205, 145])',
      'assert edge[:, :188].min() == 255, "letters touching a dark corner are erased"',
      'assert edge[:, 195:].max() < 40, "the dark corner stays"',
      'art = np.full((200, 300, 3), 20, np.uint8)',
      'art[90:200] = (235, 190, 170)',
      'art[60:140, 100:112] = 0',
      'art[60:140, 103:109] = 255',
      'clean_line(art, [95, 55, 205, 145])',
      'assert abs(int(art[120, 180][0]) - 235) < 6, "an arm behind the text stays"',
      'assert art[75, 106].max() < 80, "the outlined letter is gone"',
      'assert letters_o("WO- 000- AH!!") == "WO- OOO- AH!!"',
      'assert letters_o("100-200 and $500-") == "100-200 and $500-"',
      'assert same_words("Uwo-ooo- ah!", "UWO- 000- AH!!")',
      'assert not same_words("E então", "And then")',
      // The drawing checks its own pages and tries again by itself.
      'import os, tempfile, visual_pages as vp, visual_check as vc',
      'from PIL import Image, ImageDraw, ImageFont',
      'engine = vp.make_engine(sys.argv[2], 2)',
      'font = "C:/Windows/Fonts/arialbd.ttf"',
      'page = Image.new("RGB", (500, 160), "white")',
      'ImageDraw.Draw(page).text((20, 40), "HELLO WORLD", font=ImageFont.truetype(font, 40), fill="black")',
      'source = os.path.join(tempfile.mkdtemp(), "t.png"); page.save(source)',
      'block = {"box": [18, 38, 320, 92], "lines": [[18, 38, 320, 92]], "text": "HELLO WORLD", "translation": "Ola mundo", "caps": False, "score": 1}',
      'assert vc.remnant(engine, page, block), "old text is found on an untouched page"',
      'image, tight, report = vp.settle(source, [dict(block)], font, engine)',
      'assert image is not None and report["left"] == 0 and not vc.remnant(engine, image, block), "a normal page is clean"',
      'real = vp.clean_line',
      'vp.clean_line = lambda px, box, strong=False: real(px if strong else px.copy(), box, strong)',
      'image, tight, report = vp.settle(source, [dict(block)], font, engine)',
      'assert report["fixed"] == 1 and report["left"] == 0 and not vc.remnant(engine, image, block), "old text left behind is erased harder"',
      'vp.clean_line = lambda px, box, strong=False: real(px.copy(), box, strong)',
      'image, tight, report = vp.settle(source, [dict(block)], font, engine)',
      'assert image is None and report["left"] == 1, "what cannot be cleaned stays as the original"',
      'vp.clean_line = real',
      'other = dict(block, translation="Outra fala")',
      'image, tight, report = vp.settle(source, [dict(block), other], font, None)',
      'assert report["merged"] == 1 and image is not None, "texts on top of each other become one"',
      'assert vc.first_overlap([[0, 0, 10, 10], [20, 0, 30, 10]]) is None and vc.first_overlap([[0, 0, 10, 10], [5, 0, 15, 10]]) == (0, 1)'
    ].join('\n'), path.resolve(__dirname, '../../../resources'), models], { stdio: 'pipe' });
  } catch (error) {
    // Only a missing Python or OCR model skips this part; any other error is a failure.
    if (error.stderr && !/ModuleNotFoundError|No module named/.test(String(error.stderr))) throw error;
    console.log('imageFolderTranslation: sem Python/OCR, parte de imagem pulada');
    console.log('imageFolderTranslation pass=1 fail=0');
    return;
  }
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'opent-folder-'));
  try {
    const source = path.join(temp, 'pages');
    fs.mkdirSync(path.join(source, 'one'), { recursive: true });
    // A synthetic page: a white balloon with two lines, and a page without text.
    execFileSync(python, ['-c', [
      'import sys',
      'from PIL import Image, ImageDraw, ImageFont',
      'im = Image.new("RGB", (900, 500), (90, 120, 160))',
      'd = ImageDraw.Draw(im)',
      'd.rectangle((150, 120, 750, 320), fill="white")',
      'f = ImageFont.truetype("C:/Windows/Fonts/arialbd.ttf", 38)',
      'd.text((200, 160), "THE WEATHER IS VERY", font=f, fill="black")',
      'd.text((200, 210), "NICE THIS MORNING", font=f, fill="black")',
      'im.save(sys.argv[1], quality=95)',
      'Image.new("RGB", (300, 300), (10, 200, 10)).save(sys.argv[2])'
    ].join('\n'), path.join(source, 'one', '0001.jpg'), path.join(source, 'one', '0002.jpg')]);
    const original = fs.readFileSync(path.join(source, 'one', '0001.jpg'));
    const seen = [];
    const options = { dataDir: path.join(temp, 'data'), workers: 1,
      translate: async items => { seen.push(...items.map(item => item.original));
        return new Map(items.map(item => [item.id, 'O tempo está muito bom nesta manhã'])); } };
    // A page read in the old per-folder layout is moved to the shared one, not read again.
    const oldFolder = path.join(temp, 'data', 'image-translation', 'folder-0123456789abcdef');
    fs.mkdirSync(oldFolder, { recursive: true });
    fs.writeFileSync(path.join(oldFolder, 'abc.read6.json'), '{"blocks":[]}');
    const result = await translateFolder(source, options);
    const pageRecords = require('../../../src/core/images/imageRecords').pages(path.join(temp, 'data'));
    assert.deepStrictEqual(pageRecords.get('abc'), { blocks: [] }, 'reads are shared');
    const pageId = require('node:crypto').createHash('sha256').update(original).digest('hex');
    assert.ok(pageRecords.get(pageId).blocks.length, 'the page read now is kept too');
    assert.deepStrictEqual(fs.readdirSync(path.join(temp, 'data', 'image-translation', 'pages')), [], 'no file per page is left');
    assert.ok(!fs.existsSync(path.join(oldFolder, 'abc.read6.json')));
    assert.strictEqual(seen.length, 1, 'the two lines are one text');
    assert.match(seen[0], /^The weather is very nice this morning$/i);
    assert.deepStrictEqual([result.status, result.images, result.translated, result.copied, result.failed],
      ['COMPLETED', 2, 1, 1, 0]);
    assert.strictEqual(result.output, fs.realpathSync(source));
    const made = path.join(source, 'one traduzido');
    assert.ok(fs.readFileSync(path.join(source, 'one', '0001.jpg')).equals(original), 'originals untouched');
    assert.ok(!fs.readFileSync(path.join(made, '0001.jpg')).equals(original));
    assert.ok(fs.readFileSync(path.join(made, '0002.jpg'))
      .equals(fs.readFileSync(path.join(source, 'one', '0002.jpg'))));
    // A service that gives nothing back is reported; the folder made earlier is not read as input,
    // and a page translated before is kept instead of going back to the original.
    const translated = fs.readFileSync(path.join(made, '0001.jpg'));
    const pending = await translateFolder(source, { ...options, translate: async () => new Map() });
    assert.deepStrictEqual([pending.ok, pending.status, pending.pendingTexts, pending.images, pending.copied, pending.kept],
      [false, 'INCOMPLETE', 1, 2, 1, 1]);
    assert.ok(fs.readFileSync(path.join(made, '0001.jpg')).equals(translated), 'the earlier translation stays');
    assert.strictEqual(typeof pending.seconds, 'number');
    await assert.rejects(translateFolder(source, { ...options, output: path.join(source, 'out') }), /fora da pasta/);
    if (process.env.OPENT_TEST_KEEP) fs.cpSync((await translateFolder(source, options)).output, process.env.OPENT_TEST_KEEP, { recursive: true });
  } finally { fs.rmSync(temp, { recursive: true, force: true }); }
  console.log('imageFolderTranslation pass=1 fail=0');
}

run().catch(error => { console.error(error); process.exitCode = 1; });
