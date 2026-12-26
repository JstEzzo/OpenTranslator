/**
 * OpenTranslator — GodotLocalizationProvider
 * 
 * Suporte completo à localização nativa da Godot Engine:
 * - Parsing e geração de tabelas CSV de tradução (keys,en,pt_BR,ja...)
 * - Suporte a arquivos gettext PO/MO (msgid, msgstr, msgctxt)
 * - Identificação e registro em project.godot
 * - Preservação de quebras de linha, aspas escapadas e BOM
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

class GodotLocalizationProvider {
  constructor(options = {}) {
    this.options = options;
  }

  /**
   * Analisa um projeto Godot e descobre arquivos de localização
   */
  static discover(gameDir) {
    const findings = {
      projectGodot: false,
      csvFiles: [],
      poFiles: [],
      translationResources: [],
      locales: new Set()
    };

    if (!gameDir || !fs.existsSync(gameDir)) return findings;

    const projPath = path.join(gameDir, 'project.godot');
    if (fs.existsSync(projPath)) {
      findings.projectGodot = true;
    }

    const scan = (dir, depth = 0) => {
      if (depth > 4) return;
      try {
        const entries = fs.readdirSync(dir, { withFileTypes: true });
        for (const ent of entries) {
          const full = path.join(dir, ent.name);
          if (ent.isDirectory() && !ent.name.startsWith('.') && ent.name !== 'node_modules') {
            scan(full, depth + 1);
          } else if (ent.isFile()) {
            const ext = path.extname(ent.name).toLowerCase();
            if (ext === '.csv') {
              // Verifica se tem formato de tabela de tradução Godot
              try {
                const head = fs.readFileSync(full, 'utf8').slice(0, 300);
                if (/^(keys?|id|msgid|identifier)\s*[,;\t]/im.test(head)) {
                  findings.csvFiles.push(full);
                }
              } catch (e) {}
            } else if (ext === '.po') {
              findings.poFiles.push(full);
            } else if (ext === '.translation') {
              findings.translationResources.push(full);
            }
          }
        }
      } catch (e) {}
    };

    scan(gameDir);
    return findings;
  }

  /**
   * Parser robusto para CSV de localização Godot (RFC 4180 + variantes Godot)
   * Suporta campos entre aspas com quebras de linha e vírgulas internas.
   */
  static parseGodotCsv(content) {
    // Remove BOM se presente
    if (content.charCodeAt(0) === 0xFEFF) {
      content = content.slice(1);
    }

    const rows = [];
    let currentRow = [];
    let currentField = '';
    let inQuotes = false;

    for (let i = 0; i < content.length; i++) {
      const char = content[i];
      const nextChar = content[i + 1];

      if (inQuotes) {
        if (char === '"') {
          if (nextChar === '"') {
            currentField += '"';
            i++; // pular próxima aspa escapada
          } else {
            inQuotes = false;
          }
        } else {
          currentField += char;
        }
      } else {
        if (char === '"') {
          inQuotes = true;
        } else if (char === ',' || char === ';') {
          currentRow.push(currentField);
          currentField = '';
        } else if (char === '\r') {
          if (nextChar === '\n') i++;
          currentRow.push(currentField);
          currentField = '';
          if (currentRow.some(f => f.trim().length > 0)) {
            rows.push(currentRow);
          }
          currentRow = [];
        } else if (char === '\n') {
          currentRow.push(currentField);
          currentField = '';
          if (currentRow.some(f => f.trim().length > 0)) {
            rows.push(currentRow);
          }
          currentRow = [];
        } else {
          currentField += char;
        }
      }
    }

    if (currentField.length > 0 || currentRow.length > 0) {
      currentRow.push(currentField);
      if (currentRow.some(f => f.trim().length > 0)) {
        rows.push(currentRow);
      }
    }

    if (rows.length === 0) return { header: [], entries: [] };

    const header = rows[0].map(h => h.trim());
    const entries = [];

    for (let r = 1; r < rows.length; r++) {
      const row = rows[r];
      const key = row[0] || '';
      if (!key) continue;

      const record = { key, rowIdx: r, translations: {} };
      for (let c = 1; c < header.length; c++) {
        const lang = header[c];
        record.translations[lang] = row[c] !== undefined ? row[c] : '';
      }
      entries.push(record);
    }

    return { header, entries };
  }

  /**
   * Converte entradas e cabeçalho de volta para CSV formato canônico Godot
   */
  static serializeGodotCsv(header, entries) {
    const escapeCsvField = (field) => {
      const str = String(field || '');
      if (str.includes(',') || str.includes(';') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };

    const lines = [];
    lines.push(header.map(escapeCsvField).join(','));

    for (const ent of entries) {
      const row = [escapeCsvField(ent.key)];
      for (let c = 1; c < header.length; c++) {
        const lang = header[c];
        const val = ent.translations[lang] !== undefined ? ent.translations[lang] : '';
        row.push(escapeCsvField(val));
      }
      lines.push(row.join(','));
    }

    return lines.join('\n') + '\n';
  }

  /**
   * Reads a gettext .po. `from` and `to` are the lines of the entry's msgstr, so that
   * writePo can change one translation and leave the rest of the file alone.
   * An entry starts at msgctxt, or at a msgid when the entry before already has one.
   */
  static parsePo(content) {
    const entries = [];
    let current = null, field = null;
    content.split(/\r?\n/).forEach((raw, index) => {
      const line = raw.replace(/^\uFEFF/, '').trim();
      const start = line.match(/^(msgctxt|msgid_plural|msgid|msgstr(?:\[\d+\])?)\s*(".*")$/);
      if (start) {
        field = start[1];
        if (!current || field === 'msgctxt' || (field === 'msgid' && current.msgid !== undefined)) entries.push(current = {});
        current[field] = unquotePo(start[2]);
        if (field === 'msgid_plural') current.plural = true;
        if (field === 'msgstr') { current.from = index; current.to = index; }
      } else if (/^".*"$/.test(line) && current && field) {
        current[field] += unquotePo(line);
        if (field === 'msgstr') current.to = index;
      } else field = null;
    });
    return entries.filter(entry => entry.msgid !== undefined);
  }

  /**
   * The same .po with some translations changed. `changes` maps an entry of parsePo(content)
   * to its new text; comments, plurals and the other entries stay as they were.
   */
  static writePo(content, changes, targetLocale) {
    const eol = content.includes('\r\n') ? '\r\n' : '\n', lines = content.split(/\r?\n/);
    for (const [entry, text] of [...changes].sort((a, b) => b[0].from - a[0].from)) {
      lines.splice(entry.from, entry.to - entry.from + 1, `msgstr "${escapePo(text)}"`);
    }
    // Godot takes the language of the file from its header, the entry with an empty msgid.
    const language = `"Language: ${targetLocale}\\n"`;
    const header = this.parsePo(lines.join('\n')).find(entry => entry.msgid === '' && entry.from !== undefined);
    if (!header) lines.unshift('msgid ""', 'msgstr ""', '"Content-Type: text/plain; charset=UTF-8\\n"', language, '');
    else {
      const at = lines.findIndex((line, i) => i >= header.from && i <= header.to && /^\s*"Language:/i.test(line));
      if (at >= 0) lines[at] = language;
      else lines.splice(header.from + 1, 0, language);
    }
    return lines.join(eol);
  }
}

const ESCAPES = { n: '\n', t: '\t', r: '\r', '"': '"', '\\': '\\' };
function unquotePo(text) {
  return text.slice(1, -1).replace(/\\(.)/g, (all, char) => ESCAPES[char] ?? all);
}
function escapePo(text) {
  return String(text).replace(/[\\"\n\t\r]/g, char => '\\' + ({ '\n': 'n', '\t': 't', '\r': 'r' }[char] || char));
}

module.exports = GodotLocalizationProvider;
