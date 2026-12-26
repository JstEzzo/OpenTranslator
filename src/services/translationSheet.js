'use strict';
/**
 * Reads and writes the translation spreadsheet (.xlsx): one sheet, plain text
 * cells. An .xlsx is a ZIP with XML inside; only what this sheet needs is here.
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const SHEET_NAME = 'Traduções';
const MAX_CELL = 32767; // Excel refuses a file with a longer cell.
const MAX_ENTRY = 512 * 1024 * 1024;
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const PACKAGE = 'http://schemas.openxmlformats.org/package/2006/';
const OFFICE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';

// ---------- text ----------
// XML has no place for control characters: Excel writes them as _x001B_, and a
// text that already looks like that gets its underscore escaped.
const hex = char => '_x' + char.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0') + '_';
const encode = text => text.replace(/_(?=x[0-9A-Fa-f]{4}_)/g, '_x005F_')
  // eslint-disable-next-line no-control-regex
  .replace(/[\x00-\x08\x0B-\x1F\uFFFE\uFFFF]/g, hex)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const decode = text => text.replace(/_x([0-9A-Fa-f]{4})_/g, (all, code) => String.fromCharCode(parseInt(code, 16)));
const ENTITIES = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
const entities = text => !text.includes('&') ? text : text.replace(/&(?:#x([0-9A-Fa-f]+)|#(\d+)|(\w+));/g,
  (all, h, d, name) => h ? String.fromCodePoint(parseInt(h, 16)) : d ? String.fromCodePoint(+d) : ENTITIES[name] ?? all);

// ---------- ZIP ----------
// The two headers of one file: before its content, and in the list at the end.
function zipHeaders({ name, crc, packed, size, offset, method = 8 }) {
  const title = Buffer.from(name), local = Buffer.alloc(30), entry = Buffer.alloc(46);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(0x0800, 6); // names are UTF-8
  local.writeUInt16LE(method, 8);
  local.writeUInt16LE(0x21, 12); // 1980-01-01: the same content gives the same file.
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(packed, 18);
  local.writeUInt32LE(size, 22);
  local.writeUInt16LE(title.length, 26);
  entry.writeUInt32LE(0x02014b50, 0);
  entry.writeUInt16LE(20, 4);
  local.copy(entry, 6, 4, 30);
  entry.writeUInt32LE(offset, 42);
  return { local: Buffer.concat([local, title]), central: Buffer.concat([entry, title]) };
}
function zipEnd({ count, size, offset }) {
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(count, 8);
  end.writeUInt16LE(count, 10);
  end.writeUInt32LE(size, 12);
  end.writeUInt32LE(offset, 16);
  return end;
}
function zip(entries) {
  const parts = [], central = [];
  let offset = 0;
  for (const [name, text] of entries) {
    const data = Buffer.from(text), packed = zlib.deflateRawSync(data);
    const headers = zipHeaders({ name, crc: zlib.crc32(data), packed: packed.length, size: data.length, offset });
    parts.push(headers.local, packed);
    central.push(headers.central);
    offset += headers.local.length + packed.length;
  }
  const directory = Buffer.concat(central);
  return Buffer.concat([...parts, directory, zipEnd({ count: entries.length, size: directory.length, offset })]);
}

function unzip(buffer) {
  if (buffer.length > 4 && buffer.readUInt32BE(0) === 0xD0CF11E0) {
    throw new Error('A planilha está protegida por senha ou é do formato antigo (.xls). Salve como .xlsx sem senha.');
  }
  let end = buffer.length - 22;
  const first = Math.max(0, end - 65535);
  while (end >= first && buffer.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < first) throw new Error('O arquivo não é uma planilha .xlsx válida.');
  const files = new Map();
  try {
    let at = buffer.readUInt32LE(end + 16);
    for (let left = buffer.readUInt16LE(end + 10); left > 0; left--) {
      if (buffer.readUInt32LE(at) !== 0x02014b50) throw new Error('directory');
      const nameLength = buffer.readUInt16LE(at + 28);
      files.set(buffer.toString('utf8', at + 46, at + 46 + nameLength).replace(/\\/g, '/').toLowerCase(), {
        method: buffer.readUInt16LE(at + 10), crc: buffer.readUInt32LE(at + 16),
        size: buffer.readUInt32LE(at + 20), offset: buffer.readUInt32LE(at + 42),
      });
      at += 46 + nameLength + buffer.readUInt16LE(at + 30) + buffer.readUInt16LE(at + 32);
    }
  } catch { throw new Error('A planilha está incompleta ou danificada.'); }
  return name => {
    const file = files.get(name.toLowerCase());
    if (!file) return null;
    let data;
    try {
      const start = file.offset + 30 + buffer.readUInt16LE(file.offset + 26) + buffer.readUInt16LE(file.offset + 28);
      const raw = buffer.subarray(start, start + file.size);
      if (file.method !== 0 && file.method !== 8) throw new Error('method');
      data = file.method === 8 ? zlib.inflateRawSync(raw, { maxOutputLength: MAX_ENTRY }) : raw;
      if (zlib.crc32(data) !== file.crc) throw new Error('crc');
    } catch { throw new Error('A planilha está incompleta ou danificada.'); }
    // XML rule: a line break in the file is one \n. Excel saves them as \r\n;
    // a real \r in the text is written _x000D_.
    return data.toString('utf8').replace(/\r\n?/g, '\n');
  };
}

// ---------- XML ----------
const TOKEN = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<(\/?)(?:[\w.-]+:)?([\w.-]+)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>|([^<]+)/g;
/** Calls open(tag, attributes), close(tag) and text(value); prefixes such as x: are ignored. */
function scan(xml, { open = () => {}, close = () => {}, text = () => {} }) {
  for (const [, cdata, end, tag, attributes, empty, plain] of xml.matchAll(TOKEN)) {
    if (tag) {
      if (!end) open(tag, attributes);
      if (end || empty) close(tag);
    } else if (cdata !== undefined) text(cdata);
    else if (plain !== undefined) text(entities(plain));
  }
}
const attribute = (attributes, name) => {
  const found = attributes.match(new RegExp('(?:^|\\s)' + name + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\')'));
  return found ? entities(found[1] ?? found[2]) : undefined;
};

/** What a part points to; '' is the package itself (_rels/.rels). */
function relations(read, file) {
  const base = path.posix.dirname(file), list = [];
  scan(read(path.posix.join(base, '_rels', path.posix.basename(file) + '.rels')) || '', { open(tag, attributes) {
    if (tag !== 'Relationship') return;
    const target = attribute(attributes, 'Target') || '';
    list.push({ id: attribute(attributes, 'Id'), kind: (attribute(attributes, 'Type') || '').split('/').pop(),
      file: target.startsWith('/') ? target.slice(1) : path.posix.join(base, target) });
  } });
  return list;
}

/** Joins the <t> pieces of each item (bold parts split a text); <rPh> is only the kanji reading. */
function sharedStrings(xml) {
  const list = [];
  let current = '', inside = false, reading = false;
  scan(xml, {
    open(tag) { if (tag === 'si') current = ''; else if (tag === 't') inside = true; else if (tag === 'rPh') reading = true; },
    close(tag) { if (tag === 'si') list.push(decode(current)); else if (tag === 't') inside = false; else if (tag === 'rPh') reading = false; },
    text(value) { if (inside && !reading) current += value; },
  });
  return list;
}

const columnIndex = reference => [...reference.match(/^[A-Z]*/i)[0].toUpperCase()].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;

/**
 * @param {string|Buffer} source a file path or the bytes of the file
 * @returns {string[][]} every row of the translation sheet, header included; an empty cell is ''.
 */
function readSheet(source) {
  const read = unzip(Buffer.isBuffer(source) ? source : fs.readFileSync(source));
  const main = relations(read, '').find(r => r.kind === 'officeDocument')?.file || 'xl/workbook.xml';
  const links = relations(read, main), sheets = [];
  scan(read(main) || '', { open(tag, attributes) {
    if (tag !== 'sheet') return;
    const id = attribute(attributes, '[\\w.-]+:id'), link = links.find(r => r.id === id && r.kind === 'worksheet');
    if (link) sheets.push({ name: attribute(attributes, 'name'), file: link.file });
  } });
  const sheet = sheets.find(s => s.name === SHEET_NAME) || sheets[0];
  const xml = sheet && read(sheet.file);
  if (!xml) throw new Error('O arquivo não tem uma planilha para ler.');
  const strings = links.find(r => r.kind === 'sharedStrings');
  const shared = strings ? sharedStrings(read(strings.file) || '') : [];

  const rows = [];
  let row, column = -1, type = '', value = '', inside = false, reading = false;
  scan(xml, {
    open(tag, attributes) {
      if (tag === 'row') { row = []; column = -1; rows.push(row); }
      else if (tag === 'c' && row) {
        const reference = attribute(attributes, 'r');
        column = reference ? columnIndex(reference) : column + 1;
        type = attribute(attributes, 't') || 'n';
        value = '';
      } else if (tag === 'v' || tag === 't') inside = true;
      else if (tag === 'rPh') reading = true;
    },
    close(tag) {
      if (tag === 'v' || tag === 't') inside = false;
      else if (tag === 'rPh') reading = false;
      else if (tag === 'c' && row) {
        while (row.length < column) row.push('');
        row[column] = type === 's' ? shared[Number(value)] ?? '' : type === 'e' ? ''
          : type === 'b' ? (value === '1' ? 'TRUE' : 'FALSE') : type === 'n' ? value : decode(value);
      }
    },
    text(piece) { if (inside && !reading) value += piece; },
  });
  return rows;
}

/**
 * Writes the sheet. Rows with a text too long for a cell are left out, since
 * Excel would call the whole file damaged.
 * @param {{header:string, width:number}[]} columns
 * @param {string[][]} rows
 * @returns {{written:number, skipped:number}}
 */
function writeSheet(file, columns, rows) {
  const kept = rows.filter(row => row.every(text => String(text ?? '').length <= MAX_CELL));
  const line = (cells, number, style) => `<row r="${number}">` + cells.map((text, i) => text === '' || text == null ? ''
    : `<c r="${String.fromCharCode(65 + i)}${number}"${style} t="inlineStr"><is><t xml:space="preserve">${encode(String(text))}</t></is></c>`).join('') + '</row>';
  const sheet = [line(columns.map(c => c.header), 1, ' s="1"')];
  kept.forEach((row, i) => sheet.push(line(row, i + 2, '')));
  fs.writeFileSync(file, zip([
    ['[Content_Types].xml', HEAD + `<Types xmlns="${PACKAGE}content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${MIME}sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${MIME}worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${MIME}styles+xml"/></Types>`],
    ['_rels/.rels', HEAD + `<Relationships xmlns="${PACKAGE}relationships"><Relationship Id="rId1" Type="${OFFICE}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', HEAD + `<workbook xmlns="${MAIN}" xmlns:r="${OFFICE}"><sheets><sheet name="${SHEET_NAME}" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', HEAD + `<Relationships xmlns="${PACKAGE}relationships"><Relationship Id="rId1" Type="${OFFICE}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${OFFICE}/styles" Target="styles.xml"/></Relationships>`],
    // Style 1 is the header: bold on grey.
    ['xl/styles.xml', HEAD + `<styleSheet xmlns="${MAIN}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE0E0E0"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`],
    ['xl/worksheets/sheet1.xml', HEAD + `<worksheet xmlns="${MAIN}"><cols>${columns.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.width}" customWidth="1"/>`).join('')}</cols><sheetData>${sheet.join('')}</sheetData></worksheet>`],
  ]));
  return { written: kept.length, skipped: rows.length - kept.length };
}

module.exports = { readSheet, writeSheet, zip, zipHeaders, zipEnd };
