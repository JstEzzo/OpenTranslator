'use strict';
// Text recognized in images is translated by the service chosen in Settings
// (offline translation was removed). Pending or failed texts stay empty.
async function translateRegions(items, sourceLanguage) {
  const translator = require('../../translation/translator');
  const engine = require('../../services/cache').loadCfg().engine || require('../../translation/offlineDisabled').DEFAULT_ENGINE;
  const rows = items.map(item => ({ ...item, clean: item.original }));
  return translator.translateBatch(rows, sourceLanguage, 'pt', engine, [], null, { allowProviderFallback: false });
}

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const execute = promisify(execFile);
const root = path.resolve(__dirname, '../../..');
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const plain = file => { try { return fs.lstatSync(file).isFile(); } catch { return false; } };
const sort = (a, b) => a.name.localeCompare(b.name);

function walk(start, depth, visit) {
  const queue = [[start, 0]];
  for (let index = 0; index < queue.length && index < 2500; index++) {
    const [dir, level] = queue[index];
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }).sort(sort); } catch { continue; }
    if (visit(dir, entries) === false) continue;
    if (level < depth) for (const entry of entries) {
      if (entry.isDirectory() && !/^(\.|node_modules$|save[s]?$|profile.*$|cache$|\.git$)/i.test(entry.name)) {
        queue.push([path.join(dir, entry.name), level + 1]);
      }
    }
  }
}

function gameCandidates(folder) {
  const out = [];
  walk(fs.realpathSync(folder), 7, (dir, entries) => {
    for (const base of [dir, path.join(dir, 'www')]) {
      const mz = plain(path.join(base, 'js/rmmz_core.js'));
      if (!mz && !plain(path.join(base, 'js/rpg_core.js'))) continue;
      if (!plain(path.join(base, 'data/System.json'))) continue;
      const exes = entries.filter(entry => entry.isFile() && /\.exe$/i.test(entry.name) &&
        !/^(unins|crash|updat|setup|redist|notification|nacl)/i.test(entry.name));
      const exe = exes.find(entry => /^game\.exe$/i.test(entry.name)) ||
        (exes.length === 1 ? exes[0] : exes.find(entry => /^nw\.exe$/i.test(entry.name)));
      if (!exe) continue;
      out.push({ gameDir: dir, exePath: path.join(dir, exe.name), engine: mz ? 'mz' : 'mv' });
      return false;
    }
  });
  return out;
}

function candidates(input, game) {
  const target = fs.realpathSync(input);
  // A picture inside a game keeps its game, so it can be applied and, when
  // encrypted, read with the game's key.
  const owner = file => { const found = gameRootOf(file); return found ? { game: found } : {}; };
  if (plain(target)) return [{ file: target, reason: 'Imagem selecionada', ...owner(target) }];
  if (!game) {
    const files = [];
    walk(target, 3, (dir, entries) => {
      for (const entry of entries) if (entry.isFile() && /\.(?:png|png_|rpgmvp)$/i.test(entry.name)) {
        const file = path.join(dir, entry.name);
        if (!/\.png$/i.test(entry.name) && !gameRootOf(file)) continue;
        files.push({ file, reason: 'Pasta selecionada', ...owner(file) });
      }
    });
    return files;
  }
  const base = plain(path.join(target, 'www/data/System.json')) ? path.join(target, 'www') : target;
  const data = path.join(base, 'data');
  if (!plain(path.join(data, 'System.json'))) return [];
  const references = [];
  for (const name of fs.readdirSync(data).filter(name => /^(Map\d+|CommonEvents|System)\.json$/i.test(name))) {
    const file = path.join(data, name);
    if (plain(file) && fs.statSync(file).size < 8e6) references.push({ file: 'data/' + name, content: fs.readFileSync(file, 'utf8') });
  }
  const plugins = path.join(base, 'js/plugins.js');
  if (plain(plugins) && fs.statSync(plugins).size < 8e6) references.unshift({ file: 'js/plugins.js', content: fs.readFileSync(plugins, 'utf8') });
  const observations = readTrace(target);
  const files = [];
  for (const kind of ['parallaxes', 'titles1', 'titles2', 'pictures', 'system']) {
    const dir = path.join(base, 'img', kind);
    if (!fs.existsSync(dir) || fs.realpathSync(dir) !== dir) continue;
    // Games group pictures in sub-folders (img/pictures/UI/...) and load them
    // as "UI/name": those count too, two levels deep.
    const entries = [];
    const visit = (folder, prefix, depth) => {
      for (const entry of fs.readdirSync(folder, { withFileTypes: true }).sort(sort)) {
        if (entry.isDirectory() && depth < 2) visit(path.join(folder, entry.name), prefix + entry.name + '/', depth + 1);
        else if (entry.isFile()) entries.push({ name: entry.name, folder, stem: prefix + path.parse(entry.name).name });
      }
    };
    visit(dir, '', 0);
    for (const entry of entries) {
      if (!/\.(?:png|png_|rpgmvp|webp|jpg)$/i.test(entry.name)) continue;
      const stem = entry.stem;
      const quoted = JSON.stringify(stem);
      const staticSources = references.filter(({ content }) => content.includes(quoted) ||
        content.includes(JSON.stringify(quoted).slice(1, -1))).map(({ file }) => file);
      const loads = observations.events.filter(event => event.folder === kind && event.value === stem);
      const drawing = observations.events.filter(event => event.kind === 'bitmap-text' &&
        loads.some(load => event.scene === load.scene)).slice(0, 20);
      files.push({ file: path.join(entry.folder, entry.name), game: target, staticSources, loads, drawing,
        traceHash: loads.length ? observations.sha256 : null,
        reason: loads.length ? 'Carga registrada em execução' : staticSources.length ? 'Referência estática' : 'Categoria gráfica de interface',
        priority: loads.length ? -1 : staticSources.length ? (kind === 'parallaxes' ? 0 : 1) : 2 });
    }
  }
  return files.sort((a, b) => a.priority - b.priority);
}

function cacheDir() { return path.join(global.DATA_DIR || path.join(root, 'data'), 'image-translation'); }
const runtimeFolders = { parallax: 'parallaxes', picture: 'pictures', 'title-image': 'titles1', 'title-overlay': 'titles2' };
// Files are named after the game and the picture, not after a code:
//   backups/<game>/<picture> <id>-<hash>.backup   the way back; never removed here
//   previews/<picture> <code>[.mask|.difference|.clean].png
//   traces/<game> <code>.json
// Files from before 2026-12-22 (64-digit names, all in one folder) are still
// read, and tidyFiles() moves them.
const label = value => String(value || '').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/[. ]+$/, '').slice(0, 60).trim() || 'imagem';
const pictureName = row => label(path.parse(row.file).name);
const kept = (now, before) => !fs.existsSync(now) && plain(before) ? before : now;
const newBackup = row => path.join(cacheDir(), 'backups', label(path.basename(row.game || 'avulsas')),
  pictureName(row) + ' ' + row.id.slice(0, 8) + '-' + row.sha256.slice(0, 8) + '.backup');
const oldBackup = row => path.join(cacheDir(), row.id + '-' + row.sha256 + '.backup');
const PREVIEW_KINDS = ['', '.mask', '.difference', '.clean'];
const newPreview = (row, preview, kind = '') => path.join(cacheDir(), 'previews', pictureName(row) + ' ' + preview.slice(0, 13) + kind + '.png');
const oldPreview = (preview, kind = '') => path.join(cacheDir(), preview + kind + '.png');
const previewFile = (row, preview, kind) => kept(newPreview(row, preview, kind), oldPreview(preview, kind));
function dropPreview(row, preview) {
  if (!/^[a-f0-9-]{36}$/.test(preview || '')) return;
  for (const kind of PREVIEW_KINDS) for (const file of [newPreview(row, preview, kind), oldPreview(preview, kind)]) fs.rmSync(file, { force: true });
}
const newTrace = game => path.join(cacheDir(), 'traces', label(path.basename(game)) + ' ' + hash(game).slice(0, 8) + '.json');
const oldTrace = game => path.join(cacheDir(), hash(game) + '.trace.json');
function traceFile(game) { return kept(newTrace(game), oldTrace(game)); }
function readTrace(game) {
  const file = traceFile(game);
  return plain(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { events: [] };
}
function importTrace(game, file) {
  const target = fs.realpathSync(game);
  if (!plain(file) || fs.statSync(file).size > 3e6) throw new Error('Rastro inválido ou grande demais.');
  const bytes = fs.readFileSync(file);
  const trace = JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/, ''));
  if (!Array.isArray(trace.events)) throw new Error('Esperado um rastro de observação do RPG Maker.');
  const events = trace.events.slice(0, 1000).flatMap(event => {
    const folder = runtimeFolders[event?.kind];
    if ((!folder && event?.kind !== 'bitmap-text') || typeof event.scene !== 'string' ||
        typeof event.value !== 'string' || event.value.length > 300) return [];
    return [{ kind: event.kind, folder, scene: event.scene.slice(0, 100), value: event.value,
      at: typeof event.at === 'string' ? event.at.slice(0, 32) : undefined,
      stack: Array.isArray(event.stack) ? event.stack.filter(line => typeof line === 'string').slice(0, 3).map(line => line.slice(0, 350)) : [] }];
  });
  fs.mkdirSync(path.dirname(newTrace(target)), { recursive: true });
  fs.rmSync(oldTrace(target), { force: true });
  fs.writeFileSync(newTrace(target), JSON.stringify({ sha256: hash(bytes), events }));
  return { imported: events.length, sha256: hash(bytes) };
}
function records() { return require('./imageRecords').images(path.dirname(cacheDir())); }
function known(id) {
  if (!/^[a-f0-9]{64}$/.test(id)) throw new Error('Identificador de imagem inválido.');
  return records().get(id);
}
function read(id) {
  const row = known(id);
  if (!row) throw new Error('Imagem não encontrada. Atualize a lista.');
  return row;
}
function save(item) { return records().save(item); }
// Audit 2026-12-13 (owner approved): RPG Maker MV/MZ keep pictures as
// .png_/.rpgmvp: a 16-byte header, then the PNG with its first 16 bytes XORed
// with the key the game itself stores in System.json. OCR and preview work on
// a decrypted copy in the cache; apply writes the result encrypted again with
// the same header and key, so the game reads it as before.
const ENCRYPTED = /\.(?:png_|rpgmvp)$/i;
const PNG_SIGNATURE = Buffer.from('89504e470d0a1a0a', 'hex');
// The MV/MZ game a picture belongs to, found from the file itself, so an
// image opened by folder or by file (not from the library) still works.
function gameRootOf(file) {
  let dir = path.dirname(file);
  for (let level = 0; level < 7; level++) {
    for (const base of [dir, path.join(dir, 'www')]) {
      if (plain(path.join(base, 'data', 'System.json')) &&
          (plain(path.join(base, 'js', 'rmmz_core.js')) || plain(path.join(base, 'js', 'rpg_core.js')))) return dir;
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}
function gameKey(row) {
  const game = row.game || gameRootOf(row.file);
  if (!game) return null;
  for (const dir of [path.join(game, 'www', 'data'), path.join(game, 'data')]) {
    const file = path.join(dir, 'System.json');
    if (!plain(file)) continue;
    try {
      const system = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
      if (system.hasEncryptedImages && /^[0-9a-f]{32}$/i.test(system.encryptionKey || '')) return Buffer.from(system.encryptionKey, 'hex');
    } catch { /* unreadable System.json: no key */ }
    return null;
  }
  return null;
}
function xorHead(bytes, key) {
  const out = Buffer.from(bytes);
  for (let i = 0; i < 16; i++) out[i] ^= key[i];
  return out;
}
function decrypt(bytes, key) {
  if (bytes.length <= 32) throw new Error('Imagem criptografada inválida.');
  const png = xorHead(bytes.subarray(16), key);
  if (!png.subarray(0, 8).equals(PNG_SIGNATURE)) throw new Error('Chave de criptografia do jogo não corresponde à imagem.');
  return png;
}
function encrypt(png, header, key) { return Buffer.concat([header.subarray(0, 16), xorHead(png, key)]); }
// The PNG of a row: the file itself or a decrypted copy in the cache.
function pngBytes(row, bytes = source(row)) {
  if (!ENCRYPTED.test(row.file)) return bytes;
  const key = gameKey(row);
  if (!key) throw new Error('Chave de criptografia do jogo indisponível.');
  return decrypt(bytes, key);
}
// The decrypted copy lives only while a worker reads it: doneWith removes it.
function working(row) {
  if (!ENCRYPTED.test(row.file)) return row.file;
  fs.mkdirSync(cacheDir(), { recursive: true });
  const file = path.join(cacheDir(), crypto.randomUUID() + '.source.png');
  fs.writeFileSync(file, pngBytes(row), { flag: 'wx' });
  return file;
}
function doneWith(file, row) { if (file && file !== row.file) fs.rmSync(file, { force: true }); }

function source(row) {
  if (!plain(row.file) || fs.realpathSync(row.file) !== row.file || fs.statSync(row.file).size > 12e6) {
    throw new Error('Imagem indisponível, vinculada ou acima do limite.');
  }
  return fs.readFileSync(row.file);
}
function list(input, game = false) {
  const seen = new Set();
  const found = candidates(input, game).slice(0, 1000);
  return records().together(() => found.flatMap(row => {
    const id = hash(row.file);
    const previous = known(id);
    if (!/\.png$/i.test(row.file) && !(ENCRYPTED.test(row.file) && gameKey(row))) return [{ ...row, id, state: 'UNSUPPORTED' }];
    try {
      const sha256 = hash(source(row));
      if (ENCRYPTED.test(row.file)) pngBytes(row);
      if (seen.has(sha256)) return [{ ...row, id, sha256, state: 'DUPLICATE' }];
      seen.add(sha256);
      if (previous && (previous.sha256 === sha256 || previous.appliedHash === sha256)) {
        return [row.game && (previous.game !== row.game || previous.traceHash !== row.traceHash)
          ? save({ ...previous, ...row }) : row.game ? { ...previous, ...row } : previous];
      }
      return [save({ ...row, id, sha256, state: 'PENDING' })];
    } catch (error) { return [{ ...row, id, state: 'BLOCKED', warning: error.message }]; }
  }));
}

let pythonPromise;
async function pickPython() {
  const configured = process.env.OPENT_IMAGE_PYTHON;
  const choices = configured ? [configured] : [require('../../utils/pythonResolver').resolvePythonBinary(), 'python'];
  for (const binary of new Set(choices)) {
    try {
      await execute(binary, ['-c', 'import cv2, PIL'], { windowsHide: true, timeout: 8000 });
      return binary;
    } catch { /* try next installed runtime */ }
  }
  throw new Error('Python com Pillow e OpenCV indisponível.');
}
function pythonBinary() {
  return pythonPromise ||= pickPython().catch(error => { pythonPromise = null; throw error; });
}
async function python(script, args) {
  const binary = await pythonBinary();
  return execute(binary, [path.join(root, 'resources', script), ...args], { timeout: 45000, windowsHide: true, maxBuffer: 2e6, encoding: 'utf8' });
}

async function modelDirectory() {
  if (process.env.OPENT_IMAGE_OCR_MODELS) return process.env.OPENT_IMAGE_OCR_MODELS;
  return (await execute(await pythonBinary(), ['-c',
    "import pathlib,rapidocr;print(pathlib.Path(rapidocr.__file__).parent/'models')"],
    { windowsHide: true, timeout: 8000, encoding: 'utf8' })).stdout.trim();
}

// Text without CJK or Hangul (a name or label already in Latin letters) that
// came back untranslated stays as it is in the image: it is ignored instead of
// holding back the whole picture.
const SOURCE_SCRIPT = /[\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff\uac00-\ud7af]/u;
function settle(region) {
  if (!region.translation && !SOURCE_SCRIPT.test(region.original)) region.ignore = true;
  return region;
}
function textKey(text) { return text.normalize('NFC').replace(/\s+/gu, ' ').trim(); }
function structuredTexts(game) {
  const index = new Map();
  if (!game) return index;
  try {
    const { texts } = require('../../engines/rpgmaker/nativeTextData').extract(game);
    for (const entry of texts) {
      const key = textKey(entry.clean);
      const entries = index.get(key) || [];
      if (entries.length < 5) entries.push({ file: entry.file, keys: entry.keys, category: entry.category });
      index.set(key, entries);
    }
  } catch { /* Formats the structured adapter cannot parse remain unclassified. */ }
  return index;
}
function recordFindings(row, findings, structured = new Map()) {
  row.regions = findings.map(({ polygon, text, confidence, orientation }) => {
    const xx = polygon.map(point => point[0]), yy = polygon.map(point => point[1]);
    const x = Math.floor(Math.min(...xx)), y = Math.floor(Math.min(...yy));
    const key = textKey(text);
    const candidates = structured.get(key) || [];
    const drawing = (row.drawing || []).filter(event => textKey(event.value) === key);
    return { box: [x, y, Math.ceil(Math.max(...xx)) - x, Math.ceil(Math.max(...yy)) - y],
      original: text, translation: '', confidence, orientation: orientation || 'normal',
      origin: 'BITMAP_OCR',
      structuredCandidates: candidates,
      alternateOrigins: drawing.map(event => ({ scene: event.scene, stack: event.stack, status: 'COINCIDENCE_REVIEW' })),
      preferStructuredReview: candidates.length > 0 && drawing.length > 0 };
  });
  row.state = row.regions.length ? 'REVIEW' : 'NO_TEXT_DETECTED';
  row.warning = row.regions.length ? 'Revise recortes, OCR e fundo antes de aplicar.' : 'OCR vazio. Isso não confirma ausência de texto.';
  const overlap = row.regions.some(({ box: [x,y,w,h] }, i) => row.regions.slice(i+1).some(({ box: [a,b,c,d] }) =>
    Math.max(x,a) < Math.min(x+w,a+c) && Math.max(y,b) < Math.min(y+h,b+d)));
  if (overlap) row.warning += ' Há recortes sobrepostos. Confira fragmentos e letras ocultas.';
}

async function analyze(id, options = {}) {
  const row = read(id);
  if (hash(source(row)) !== row.sha256) throw new Error('Imagem alterada. Atualize a lista.');
  if (row.regions && !options.force) return row;
  let plan, input;
  try {
    const models = await modelDirectory();
    input = working(row);
    const args = [input, models];
    if (options.boxes) {
      if (!Array.isArray(options.boxes) || !options.boxes.length || options.boxes.length > 80 ||
          !options.boxes.every(box => Array.isArray(box) && box.length === 4 && box.every(Number.isSafeInteger))) {
        throw new Error('Recortes inválidos.');
      }
      plan = path.join(cacheDir(), crypto.randomUUID() + '.ocr.json');
      const orientations = options.orientations || [];
      if (!Array.isArray(orientations) || orientations.length > options.boxes.length ||
          orientations.some(value => !['normal', '90', '180', '270', 'mirror'].includes(value))) throw new Error('Orientação inválida.');
      fs.writeFileSync(plan, JSON.stringify({ regions: options.boxes.map((box, i) => ({ box, orientation: orientations[i] })) }), { flag: 'wx' });
      args.push('--plan', plan, '--single-line');
    }
    const findings = JSON.parse((await python('visual_ocr.py', args)).stdout);
    recordFindings(row, findings, structuredTexts(row.game));
    if (row.regions.length) {
      try {
        const items = row.regions.map((region, i) => ({ id: String(i), original: region.original }));
        const translated = await translateRegions(items, options.sl || 'auto');
        row.regions.forEach((region, i) => { region.translation = translated.get(String(i)) || ''; settle(region); });
      } catch { row.warning += ' Serviço de tradução indisponível ou sem resultado aprovado.'; }
    }
  } catch (error) {
    if (options.boxes) throw new Error('Não foi possível reler os recortes. Confira as coordenadas e o OCR local.');
    row.state = 'BLOCKED';
    row.warning = 'OCR local indisponível ou falhou. Confira os modelos RapidOCR e o Python configurado.';
  } finally { if (plan) fs.unlinkSync(plan); doneWith(input, row); }
  dropPreview(row, row.preview);
  row.preview = null;
  row.previewHash = null;
  return save(row);
}

async function preview(id, regions) {
  const row = read(id);
  if (hash(source(row)) !== row.sha256) throw new Error('Imagem alterada. Atualize a lista.');
  if (!Array.isArray(regions) || regions.length > 80) throw new Error('Regiões inválidas.');
  const selected = regions.filter(region => !region.ignore);
  if (!selected.length) return save({ ...row, regions, preview: null, state: 'IGNORED' });
  for (const region of selected) {
    if (!Array.isArray(region.box) || region.box.length !== 4 || !region.box.every(Number.isSafeInteger) ||
        typeof region.translation !== 'string' || !region.translation.trim()) throw new Error('Revise coordenadas e tradução.');
  }
  const font = process.env.OPENT_IMAGE_FONT || path.join(process.env.WINDIR || 'C:/Windows', 'Fonts/arialbd.ttf');
  const suffix = crypto.randomUUID();
  const plan = path.join(cacheDir(), suffix + '.json');
  const output = newPreview(row, suffix);
  fs.mkdirSync(path.dirname(output), { recursive: true });
  // The generator checks the hash of the file it opens: the decrypted copy for encrypted pictures.
  const input = working(row);
  fs.writeFileSync(plan, JSON.stringify({ sha256: input === row.file ? row.sha256 : hash(fs.readFileSync(input)), regions: selected }), { flag: 'wx' });
  try {
    await python('visual_localization.py', [input, plan, font, output, '--diagnostics']);
    if (hash(source(row)) !== row.sha256) throw new Error('A imagem mudou durante a prévia.');
    const saved = save({ ...row, regions, preview: suffix, previewHash: hash(fs.readFileSync(output)),
      hasCleanPreview: fs.existsSync(newPreview(row, suffix, '.clean')),
      previousPreview: row.preview || row.previousPreview, previousPreviewHash: row.previewHash || row.previousPreviewHash,
      state: 'PREVIEW', warning: 'Compare com o original e aprove visualmente antes de aplicar.' });
    // Only the current preview and the one before it can still be opened.
    if (row.preview && row.previousPreview !== row.preview) dropPreview(row, row.previousPreview);
    return saved;
  } catch (error) {
    dropPreview(row, suffix);
    const messages = {
      'Overlapping regions': 'Os recortes se sobrepõem. Separe as regiões ou ignore uma delas.',
      'Region outside the image': 'Um recorte ultrapassa a borda da imagem.',
      'Mask coverage outside bounds; review the crop': 'A máscara não isolou os glifos. Ajuste o recorte e revise o fundo.',
      'Possible text touches crop border': 'Possíveis letras tocam a borda. Ajuste o recorte sem incluir o texto vizinho.',
      'Label does not fit': 'A tradução não cabe no recorte com fonte legível.',
      "G'MIC is unavailable": 'G’MIC indisponível. Confira a pasta resources/gmic da instalação.',
      "G'MIC reconstruction failed": 'O G’MIC não conseguiu reconstruir o fundo deste recorte.',
      "G'MIC requires normal text style": 'Selecione Texto comum para limpar o fundo com G’MIC.',
      'Title may be encoded in the alpha channel': 'O título pode estar no canal de transparência. Revise a camada antes de substituir.'
    };
    const reason = String(error.stderr || '').match(/ValueError: ([^\r\n]+)/)?.[1];
    throw new Error(messages[reason] || (error.stderr ? 'Falha na geração do PNG. Confira a imagem, a fonte e o Python local.' : error.message));
  } finally { fs.unlinkSync(plan); doneWith(input, row); }
}

function artifact(row) {
  if (!/^[a-f0-9-]{36}$/.test(row.preview) || !row.previewHash) throw new Error('Gere a prévia primeiro.');
  const diskHash = hash(source(row));
  if (diskHash !== row.sha256 && diskHash !== row.appliedHash) throw new Error('Imagem alterada. Atualize a lista.');
  const data = fs.readFileSync(previewFile(row, row.preview));
  if (hash(data) !== row.previewHash) throw new Error('Prévia alterada.');
  return data;
}
function image(id, translated) {
  const row = read(id);
  const bytes = translated ? artifact(row) : row.appliedHash ? backup(row) : source(row);
  if (!translated && hash(bytes) !== row.sha256) throw new Error('Imagem alterada. Atualize a lista.');
  return 'data:image/png;base64,' + (translated ? bytes : pngBytes(row, bytes)).toString('base64');
}
function previousImage(id) {
  const row = read(id);
  return 'data:image/png;base64,' + artifact({ ...row, preview: row.previousPreview,
    previewHash: row.previousPreviewHash }).toString('base64');
}
function importPrevious(id, file) {
  const row = read(id);
  if (!plain(file) || fs.statSync(file).size > 12e6) throw new Error('PNG de comparação inválido.');
  const bytes = fs.readFileSync(file), disk = source(row), original = pngBytes(row, disk);
  const png = PNG_SIGNATURE;
  if (hash(disk) !== row.sha256 || bytes.length < 33 || !bytes.subarray(0, 8).equals(png) ||
      !bytes.subarray(16, 24).equals(original.subarray(16, 24))) throw new Error('Use um PNG com as dimensões da origem atual.');
  const previousPreview = crypto.randomUUID();
  const target = newPreview(row, previousPreview);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, bytes, { flag: 'wx' });
  const saved = save({ ...row, previousPreview, previousPreviewHash: hash(bytes) });
  if (row.previousPreview !== row.preview) dropPreview(row, row.previousPreview);
  return saved;
}
function diagnostic(id, kind) {
  if (!['mask', 'difference'].includes(kind)) throw new Error('Diagnóstico inválido.');
  const row = read(id);
  artifact(row);
  return 'data:image/png;base64,' + fs.readFileSync(previewFile(row, row.preview, '.' + kind)).toString('base64');
}
function backup(row) {
  const data = fs.readFileSync(kept(newBackup(row), oldBackup(row)));
  if (hash(data) !== row.sha256) throw new Error('Backup inválido.');
  return data;
}
function apply(id, restore, approvedHash, locked = false) {
  const row = read(id);
  if (!row.game || !path.relative(row.game, row.file).match(/^(?:www[\\/])?img[\\/]/i)) throw new Error('Recurso de jogo inválido.');
  const processes = require('../../cli/inspection').runningProcesses(row.game);
  if (process.platform === 'win32' && (!processes.checked || processes.running.length)) {
    throw new Error('Feche o jogo e confirme que a lista de processos está acessível.');
  }
  const release = locked ? () => {} : require('../backup/gameMutationLock').acquire(row.game);
  let pending;
  try {
    const original = source(row);
    if (hash(original) !== (restore ? row.appliedHash || row.previewHash : row.sha256)) throw new Error('Imagem alterada desde a revisão.');
    if (!restore && approvedHash !== row.previewHash) throw new Error('Confirme a prévia atual.');
    // An encrypted picture goes back encrypted, with its own header and the game's key.
    const bytes = restore ? backup(row) : ENCRYPTED.test(row.file)
      ? encrypt(artifact(row), original, gameKey(row) || (() => { throw new Error('Chave de criptografia do jogo indisponível.'); })())
      : artifact(row);
    if (!restore) {
      const file = kept(newBackup(row), oldBackup(row));
      if (!plain(file)) {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, original, { flag: 'wx' });
      }
      backup(row);
    }
    pending = row.file + '.' + crypto.randomUUID() + '.pending';
    fs.writeFileSync(pending, bytes, { flag: 'wx' });
    fs.renameSync(pending, row.file);
    if (hash(source(row)) !== hash(bytes)) throw new Error('Falha na verificação do recurso gravado.');
    return save({ ...row, state: restore ? 'RESTORED' : 'APPLIED', appliedHash: restore ? null : hash(bytes),
      approvedHash: row.previewHash });
  } finally { if (pending && plain(pending)) fs.unlinkSync(pending); release(); }
}

// Puts back the original of every translated picture of this game.
// The caller holds the game's lock.
// Pictures of this game that hold a translation now.
function appliedFiles(gameDir) {
  if (!fs.existsSync(cacheDir())) return [];
  return records().all().filter(row => {
    const inside = row.file && path.relative(gameDir, row.file);
    return row.state === 'APPLIED' && inside && !path.isAbsolute(inside) && inside.split(path.sep)[0] !== '..';
  }).map(row => row.file);
}

function restoreApplied(gameDir) {
  const out = { restored: 0, failed: [] };
  if (!fs.existsSync(cacheDir())) return out;
  for (const row of records().all()) {
    const inside = row.file && path.relative(gameDir, row.file);
    if (row.state !== 'APPLIED' || !inside || path.isAbsolute(inside) || inside.split(path.sep)[0] === '..') continue;
    try { apply(row.id, true, null, true); out.restored++; }
    catch (error) { out.failed.push({ file: inside, error: error.message }); }
  }
  return out;
}

// Moves the files with old names and removes previews no picture points to any
// more. A backup is only ever moved, and only after its content was checked.
function tidyFiles(remove = file => fs.rmSync(file, { force: true })) {
  const out = { moved: 0, removed: 0 };
  if (!fs.existsSync(cacheDir())) return out;
  const move = (from, to) => {
    if (!plain(from) || fs.existsSync(to)) return;
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.renameSync(from, to);
    out.moved++;
  };
  const rows = records().all(), used = new Set(), games = new Set();
  for (const row of rows) {
    if (row.game) games.add(row.game);
    if (row.file && row.sha256 && plain(oldBackup(row)) && hash(fs.readFileSync(oldBackup(row))) === row.sha256) move(oldBackup(row), newBackup(row));
    for (const preview of [row.preview, row.previousPreview]) if (/^[a-f0-9-]{36}$/.test(preview || '')) for (const kind of PREVIEW_KINDS) {
      move(oldPreview(preview, kind), newPreview(row, preview, kind));
      used.add(newPreview(row, preview, kind).toLowerCase());
    }
  }
  for (const game of games) move(oldTrace(game), newTrace(game));
  const old = file => Date.now() - fs.statSync(file).mtimeMs > 24 * 60 * 60 * 1000;
  const code = /^(?:[a-f0-9]{64}-[a-f0-9]{64}\.source|[a-f0-9-]{36}(?:\.source|\.mask|\.difference|\.clean)?)\.png$/;
  for (const name of fs.readdirSync(cacheDir())) {
    const file = path.join(cacheDir(), name);
    if (code.test(name) && old(file)) { remove(file); out.removed++; }
  }
  const previews = path.join(cacheDir(), 'previews');
  if (fs.existsSync(previews)) for (const name of fs.readdirSync(previews)) {
    const file = path.join(previews, name);
    if (!used.has(file.toLowerCase()) && old(file)) { remove(file); out.removed++; }
  }
  return out;
}

const queues = new Map();
function queueStatus(input) { return queues.get(fs.realpathSync(input))?.status || null; }
function cancelQueue(input) {
  const queue = queues.get(fs.realpathSync(input));
  if (queue?.running) queue.cancelled = true;
  return queue?.status || null;
}
async function runQueue(input, game, options = {}) {
  const key = fs.realpathSync(input);
  if (queues.get(key)?.running) throw new Error('Fila gráfica já em execução.');
  const rows = list(key, game);
  const queue = { running: true, cancelled: false };
  queues.set(key, queue);
  const stopped = () => queue.cancelled || require('../jobs/shutdownCoordinator').isShuttingDown();
  function publish(phase) {
    const counts = rows.reduce((out, row) => ({ ...out, [row.state]: (out[row.state] || 0) + 1 }), {});
    queue.status = { phase, found: rows.length, counts };
    options.onImageProgress?.(queue.status);
    return counts;
  }
  publish('RUNNING');
  try {
  if (options.applyReviewedImages) for (const row of rows.filter(row => row.state === 'RESTORED' && row.approvedHash)) {
    if (stopped()) break;
    try { apply(row.id, false, row.approvedHash, true); } catch { /* leave the restored resource untouched */ }
    Object.assign(row, read(row.id));
  }
  const pending = rows.filter(row => row.state === 'PENDING');
  const structured = structuredTexts(game ? key : null);
  let models;
  if (pending.length) {
    try { models = await modelDirectory(); }
    catch {
      for (const row of pending) {
        row.warning = 'OCR local indisponível. Configure o modelo e retome.';
        save(row);
      }
    }
  }
  for (let index = 0; models && index < pending.length && !stopped(); index += 12) {
    const batch = pending.slice(index, index + 12);
    const request = path.join(cacheDir(), crypto.randomUUID() + '.batch.json');
    // Decrypted copies of this batch; removed as soon as it was read.
    const files = batch.map(row => { try { return working(row); } catch { return row.file; } });
    fs.writeFileSync(request, JSON.stringify(files), { flag: 'wx' });
    let results;
    try { results = JSON.parse((await python('visual_ocr.py', [request, models, '--batch'])).stdout); }
    catch { results = batch.map(() => ({ error: 'Worker OCR indisponível ou excedeu o tempo do lote.' })); }
    finally { fs.unlinkSync(request); batch.forEach((row, n) => doneWith(files[n], row)); }
    const eligible = [];
    for (const [position, row] of batch.entries()) {
      try {
        if (hash(source(row)) !== row.sha256) throw new Error('Origem mudou durante o OCR.');
        if (!results[position]?.findings) throw new Error(results[position]?.error || 'Resposta OCR ausente.');
        recordFindings(row, results[position].findings, structured);
        if (row.regions.length) eligible.push(row);
      } catch (error) { Object.assign(row, { state: 'BLOCKED', warning: error.message }); }
      save(row);
    }
    if (eligible.length) {
      try {
        const items = eligible.flatMap(row => row.regions.map((region, n) => ({ id: row.id + ':' + n, original: region.original })));
        const translated = await translateRegions(items, 'auto');
        for (const row of eligible) {
          row.regions.forEach((region, n) => { region.translation = translated.get(row.id + ':' + n) || ''; settle(region); });
          save(row);
          if (row.regions.some(region => !region.ignore) && row.regions.every(region => region.ignore ||
              (region.translation && region.confidence >= .85 && !region.preferStructuredReview))) {
            try { Object.assign(row, await preview(row.id, row.regions)); }
            catch (error) { row.warning = error.message; save(row); }
          }
        }
      } catch { for (const row of eligible) { row.warning += ' Tradução local indisponível ou rejeitada.'; save(row); } }
    }
    publish('RUNNING');
  }
  return publish(stopped() ? 'PAUSED' : pending.length && !models ? 'BLOCKED' : 'FINISHED');
  } catch (error) {
    publish('FAILED');
    throw error;
  } finally { queue.running = false; }
}

async function recognizeScreenshot(file, language) {
  const args = [file, await modelDirectory()];
  if (['ja', 'en', 'pt'].includes(language)) args.push('--language', language);
  return JSON.parse((await python('visual_ocr.py', args)).stdout);
}

module.exports = { appliedFiles, tidyFiles, pythonBinary, modelDirectory, gameCandidates, restoreApplied, list, analyze, preview, image, diagnostic, apply, runQueue, importTrace, recognizeScreenshot,
  previousImage, importPrevious,
  // {phase, found, counts}: runQueue answers with the counts only.
  runGame: async (game, options) => { await runQueue(game, true, options); return queueStatus(game); }, queueStatus, cancelQueue };
