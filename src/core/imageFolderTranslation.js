'use strict';
// Translates a plain folder of pictures (scanned pages, screenshots) into a new
// folder. The originals are only read. Reading and drawing happen in
// resources/visual_pages.py; only counts are reported, never the texts.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const os = require('node:os');
const { spawn } = require('node:child_process');
const readline = require('node:readline');

const ROOT = path.resolve(__dirname, '../..');
const PICTURE = /\.(?:jpe?g|png|webp|bmp)$/i;
const BATCH = 400;
const hash = data => crypto.createHash('sha256').update(data).digest('hex');
const inside = (parent, child) => {
  const relative = path.relative(parent, child);
  return !relative || (!relative.startsWith('..') && !path.isAbsolute(relative));
};

function pictures(dir, depth = 0, skipDone = false) {
  return fs.readdirSync(dir, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
    .flatMap(entry => {
      const full = path.join(dir, entry.name);
      // Folders this command made earlier ("cap1 traduzido") are results, never input.
      if (entry.isDirectory()) return depth < 5 && !(skipDone && /(^|\s)traduzido$/i.test(entry.name)) ? pictures(full, depth + 1, skipDone) : [];
      return entry.isFile() && PICTURE.test(entry.name) ? [full] : [];
    });
}

// Runs one Python worker; every stdout line is one finished picture.
function worker(python, args, onLine, stopped) {
  return new Promise((resolve, reject) => {
    const child = spawn(python, ['-X', 'utf8', path.join(ROOT, 'resources', 'visual_pages.py'), ...args],
      { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'],
        env: { ...process.env, OMP_NUM_THREADS: '2', OPENBLAS_NUM_THREADS: '2' } });
    // The computer stays usable while a long folder is read.
    try { os.setPriority(child.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* already gone */ }
    const timer = setInterval(() => { if (stopped()) child.kill(); }, 500);
    readline.createInterface({ input: child.stdout }).on('line', onLine);
    child.on('error', error => { clearInterval(timer); reject(error); });
    child.on('close', code => {
      clearInterval(timer);
      if (code !== 0 && !stopped()) reject(new Error('O leitor de imagens parou com código ' + code + '.'));
      else resolve();
    });
  });
}

// ALL CAPS pages translate badly as they are; the drawing puts the capitals back.
function sentenceCase(text) {
  return text.toLowerCase().replace(/(^|[.!?]\s+)(\p{L})/gu, (_, head, letter) => head + letter.toUpperCase())
    .replace(/\bi\b/g, 'I');
}

// "Y- YES!": the service gets "YES!" and the stammer is put back on its answer.
const STUTTER = /^(\p{L}{1,2})-\s*(?=\1)/iu;
const restammer = (source, translated) => {
  const found = STUTTER.exec(source);
  return found ? translated.slice(0, found[1].length) + '- ' + translated : translated;
};

async function defaultTranslate(items, sl, tl) {
  const translator = require('../translation/translator');
  const engine = require('../services/cache').loadCfg().engine || require('../translation/offlineDisabled').DEFAULT_ENGINE;
  return translator.translateBatch(items, sl, tl, engine, [], null, { allowProviderFallback: false });
}

async function translateFolder(input, options = {}) {
  const source = fs.realpathSync(input);
  if (!fs.statSync(source).isDirectory()) throw new Error('--input precisa ser uma pasta de imagens.');
  const started = Date.now();
  // Without --output-dir the results go next to the originals: "cap1" -> "cap1 traduzido" inside the folder.
  const explicit = options.output ? path.resolve(options.output) : null;
  if (explicit && (inside(source, explicit) || inside(explicit, source))) throw new Error('A pasta de saída precisa ficar fora da pasta original.');
  const output = explicit || source;
  const outputFor = file => {
    const relative = path.relative(source, file);
    if (explicit) return path.join(explicit, relative);
    const [first, ...rest] = relative.split(path.sep);
    return rest.length ? path.join(source, first + ' traduzido', ...rest) : path.join(source, 'traduzido', first);
  };
  const files = pictures(source, 0, !explicit);
  if (!files.length) throw new Error('Nenhuma imagem encontrada na pasta.');
  const stopped = options.stopped || (() => false);
  const say = options.say || (() => {});
  const images = require('./imageTranslationService');
  const python = await images.pythonBinary();
  const data = options.dataDir || global.DATA_DIR || path.join(ROOT, 'data');
  // What was read from a picture is kept by the picture's content, not by the folder it was in:
  // the same page is never read twice, whatever folder or chapter it comes from.
  const base = path.join(data, 'image-translation');
  const work = path.join(base, 'pages');
  fs.mkdirSync(work, { recursive: true });
  for (const old of fs.readdirSync(base, { withFileTypes: true }).filter(e => e.isDirectory() && e.name.startsWith('folder-'))) {
    for (const name of fs.readdirSync(path.join(base, old.name)).filter(n => n.endsWith('.read6.json'))) {
      const target = path.join(work, name);
      if (fs.existsSync(target)) fs.rmSync(path.join(base, old.name, name), { force: true });
      else fs.renameSync(path.join(base, old.name, name), target);
    }
  }
  const rows = files.map(file => ({ source: file, output: outputFor(file),
    read: path.join(work, hash(fs.readFileSync(file)) + '.read6.json') }));
  const run = async (action, jobs, resource, extra, onLine) => {
    const list = path.join(work, crypto.randomUUID() + '.jobs');
    fs.writeFileSync(list, JSON.stringify(jobs));
    try { await worker(python, [action, list, resource, ...extra], onLine, stopped); }
    finally { fs.rmSync(list, { force: true }); }
  };

  // 1. Read (pages already read in an earlier run are kept).
  const unread = [...new Map(rows.filter(row => !fs.existsSync(row.read)).map(row => [row.read, row])).values()];
  if (unread.length) {
    const models = await images.modelDirectory();
    // Half of the processor at most.
    const count = Math.min(options.workers || 3, unread.length);
    const threads = Math.max(1, Math.floor(os.cpus().length / 2 / count));
    let done = 0;
    await Promise.all(Array.from({ length: count }, (_, n) => run('read', unread.filter((_, i) => i % count === n),
      models, ['--threads', String(threads)], () => say('lendo', ++done, unread.length))));
  }
  const pages = rows.map(row => {
    try { return { ...row, blocks: JSON.parse(fs.readFileSync(row.read, 'utf8')).blocks }; }
    catch { return { ...row, blocks: null }; }
  });

  // 2. Translate each different text once, a batch at a time.
  const texts = [...new Set(pages.flatMap(page => (page.blocks || []).map(block => block.text)))];
  const translations = new Map();
  let translationError = null;
  const pendingByReason = {};
  const translate = options.translate || defaultTranslate;
  for (let start = 0; start < texts.length && !stopped() && !translationError; start += BATCH) {
    const items = texts.slice(start, start + BATCH).map((text, i) => {
      const plain = text.replace(STUTTER, '');
      const value = plain === plain.toUpperCase() ? sentenceCase(plain) : plain;
      return { id: String(start + i), original: value, clean: value };
    });
    try {
      const found = await translate(items, options.sl || 'en', options.tl || 'pt-BR');
      for (const item of items) {
        const source = texts[Number(item.id)];
        if (found.get(item.id)) translations.set(source, restammer(source, found.get(item.id)));
      }
      // Counts only: why the service left texts out.
      for (const row of found.pendingTranslations || []) pendingByReason[row.reason] = (pendingByReason[row.reason] || 0) + 1;
    } catch (error) { translationError = error.code || 'TRANSLATION_FAILED'; }
    say('traduzindo', Math.min(start + BATCH, texts.length), texts.length);
  }

  // 3. Draw into the new folder; a page without translation is copied as it is.
  const counts = { images: rows.length, translated: 0, copied: 0, kept: 0, failed: 0, unread: 0, tightBlocks: 0,
    selfFixed: 0, selfLeft: 0, merged: 0, review: [],
    texts: texts.length, translatedTexts: translations.size, pendingTexts: texts.length - translations.size,
    pendingShort: texts.filter(text => !translations.has(text) && text.split(/\s+/).length <= 2).length, pendingByReason };
  if (!stopped()) {
    const jobs = pages.map((page, n) => ({ n, source: page.source, output: page.output,
      blocks: (page.blocks || []).map(block => ({ ...block, translation: translations.get(block.text) || '' })) }));
    counts.unread = pages.filter(page => !page.blocks).length;
    const font = options.font || process.env.OPENT_IMAGE_FONT || path.join(process.env.WINDIR || 'C:/Windows', 'Fonts/arialbd.ttf');
    let done = 0;
    const models = await images.modelDirectory();
    // Pages are drawn by a few workers at once, never more than half of the processor.
    const count = Math.min(options.workers || 3, jobs.length);
    const threads = Math.max(1, Math.floor(os.cpus().length / 2 / count));
    // The drawing checks its own pages: old text still readable, texts drawn on top of each other.
    const onLine = line => {
      const [state, tight, fixed, left, merged, n] = line.split(' ');
      if (state === 'traduzida') { counts.translated++; counts.tightBlocks += Number(tight) || 0; }
      else if (state === 'copiada') counts.copied++;
      else if (state === 'mantida') counts.kept++;
      else if (state === 'erro') counts.failed++;
      counts.selfFixed += Number(fixed) || 0;
      counts.selfLeft += Number(left) || 0;
      counts.merged += Number(merged) || 0;
      // Pages worth a look: something stayed in the original or a text is too tight.
      if ((Number(left) || 0) > 0 || (Number(tight) || 0) > 0 || state === 'erro')
        counts.review.push(path.relative(output, jobs[Number(n)].output));
      say('gravando', ++done, jobs.length);
    };
    await Promise.all(Array.from({ length: count }, (_, k) => run('render', jobs.filter((_, i) => i % count === k),
      font, ['--models', models, '--threads', String(threads)], onLine)));
    counts.review.sort();
  }
  return { ok: !stopped() && !counts.failed && !counts.unread && !counts.pendingTexts,
    status: stopped() ? 'CANCELLED' : counts.failed || counts.unread || counts.pendingTexts ? 'INCOMPLETE' : 'COMPLETED',
    output, seconds: Math.round((Date.now() - started) / 1000), ...counts, ...(translationError ? { translationError } : {}) };
}

module.exports = { translateFolder, sentenceCase, restammer };
