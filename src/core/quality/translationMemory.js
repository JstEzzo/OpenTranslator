/**
 * OpenTranslator — Translation Memory 2.0
 * Suporte a memória hierárquica (Game -> Project -> Engine -> Global),
 * StringIdentity estável, Delta Translation e Glossário Inteligente com prioridades.
 */

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const TranslationQuality = require("./translationQuality");

function canonicalLanguage(value, fallback) {
  return String(value || fallback).trim().replace(/_/g, '-').toLowerCase();
}
function memoryKey(hash, source, target, scope, scopeId, exactSource) {
  return JSON.stringify([hash, source, target, scope, scopeId, exactSource]);
}

class TranslationMemory2 {
  constructor(dbPath) {
    this.dbPath = dbPath || path.join(global.DATA_DIR || path.join(__dirname, "../../../data"), "translation_memory.sqlite");
    this.inMemoryStore = new Map();
    this.glossary = [];
    this.cacheStats = { hits: 0, misses: 0 };
    this.init();
  }

  init() {
    try {
      const Database = require("better-sqlite3");
      const dir = path.dirname(this.dbPath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

      this.db = new Database(this.dbPath);
      this.db.pragma("journal_mode = WAL");
      this.db.pragma("synchronous = NORMAL");

      this.db.exec(`
        CREATE TABLE IF NOT EXISTS translations (
          id TEXT PRIMARY KEY,
          engine TEXT,
          scope TEXT,
          game_id TEXT,
          file_path TEXT,
          speaker TEXT,
          source_text TEXT,
          normalized_source TEXT,
          translated_text TEXT,
          source_hash TEXT,
          lang_source TEXT,
          lang_target TEXT,
          created_at TEXT,
          updated_at TEXT
        );
        CREATE INDEX IF NOT EXISTS idx_tm_hash ON translations(source_hash);
        CREATE INDEX IF NOT EXISTS idx_tm_scope ON translations(scope, engine);
      `);
      this.hasSqlite = true;
    } catch (e) {
      this.hasSqlite = false;
    }
  }

  /**
   * Gera um StringIdentity único e estável.
   */
  generateIdentity(engine, filePath, label, speaker, sourceText) {
    const norm = (sourceText || "").trim();
    const hash = crypto.createHash("sha256").update(norm).digest("hex").substring(0, 16);
    return [
      engine || "generic",
      filePath ? path.basename(filePath) : "unknown",
      label || "root",
      speaker || "none",
      hash
    ].join("|");
  }

  /**
   * Consulta hierárquica com prioridade: Game -> Project -> Engine -> Global
   */
  lookup(sourceText, options = {}) {
    if (!sourceText) return null;
    const norm = sourceText.trim().toLowerCase();
    const hash = crypto.createHash("sha256").update(norm).digest("hex");
    const engine = options.engine || "generic";
    const gameId = options.gameId || "default";
    const langSource = canonicalLanguage(options.langSource, 'auto');
    const langTarget = canonicalLanguage(options.langTarget, 'pt-BR');

    if (this.hasSqlite) {
      try {
        const stmt = this.db.prepare(`
          SELECT translated_text, scope FROM translations
          WHERE source_hash = ?
            AND trim(source_text) = ? COLLATE BINARY
            AND lower(replace(lang_source, '_', '-')) = ?
            AND lower(replace(lang_target, '_', '-')) = ? AND (
            (scope = 'game' AND game_id = ?) OR
            (? = 0 AND scope = 'engine' AND engine = ?) OR
            (? = 0 AND scope = 'global')
          )
          ORDER BY CASE scope
            WHEN 'game' THEN 1
            WHEN 'engine' THEN 2
            WHEN 'global' THEN 3
            ELSE 4
          END ASC
          LIMIT 1
        `);
        const shared = options.exclusiveGameScope === true ? 1 : 0;
        const row = stmt.get(hash, sourceText.trim(), langSource, langTarget, gameId, shared, engine, shared);
        if (row && row.translated_text && typeof row.translated_text === "string" && row.translated_text.trim().length > 0 && row.translated_text.trim() !== sourceText.trim() && TranslationQuality.inspect(sourceText, row.translated_text).valid) {
          this.cacheStats.hits++;
          return row.translated_text;
        }
      } catch (e) {}
    }

    // Audit 2026-12-06 (A-18): exclusiveGameScope keeps a glossary-shaped
    // entry from being answered by the shared engine/global memory.
    const scopes = options.exclusiveGameScope === true ? [['game', gameId]] : [['game', gameId], ['engine', engine], ['global', '']];
    for (const [scope, scopeId] of scopes) {
      const entry = this.inMemoryStore.get(memoryKey(hash, langSource, langTarget, scope, scopeId, sourceText.trim()));
      if (entry && entry.translated_text && entry.translated_text.trim() !== sourceText.trim() && TranslationQuality.inspect(sourceText, entry.translated_text).valid) {
        this.cacheStats.hits++;
        return entry.translated_text;
      }
    }

    this.cacheStats.misses++;
    return null;
  }

  /**
   * Every saved translation of `sourceText` into the base language of
   * `langTarget` (pt and pt-BR alike), from any source language. Only for
   * recognising a text the game already holds, which the caller must still
   * compare with the game's current text; never for choosing a translation.
   */
  knownTranslations(sourceText, options = {}) {
    if (!sourceText || typeof sourceText !== 'string') return [];
    const trimmed = sourceText.trim();
    const hash = crypto.createHash("sha256").update(trimmed.toLowerCase()).digest("hex");
    const gameId = options.gameId || "default";
    const base = canonicalLanguage(options.langTarget, 'pt-BR').split('-')[0];
    const sameBase = target => canonicalLanguage(target, '').split('-')[0] === base;
    const found = [];
    if (this.hasSqlite) {
      try {
        const rows = this.db.prepare(`
          SELECT translated_text, lang_target FROM translations
          WHERE source_hash = ? AND trim(source_text) = ? COLLATE BINARY
            AND ((scope = 'game' AND game_id = ?) OR scope <> 'game')
        `).all(hash, trimmed, gameId);
        for (const row of rows) if (sameBase(row.lang_target)) found.push(row.translated_text);
      } catch (e) {}
    }
    for (const [key, entry] of this.inMemoryStore) {
      const [entryHash, , target, scope, scopeId, exact] = JSON.parse(key);
      if (entryHash === hash && exact === trimmed && sameBase(target) && (scope !== 'game' || scopeId === gameId)) {
        found.push(entry.translated_text);
      }
    }
    return [...new Set(found.filter(text => typeof text === 'string' && text.trim()))];
  }

  store(sourceText, translatedText, options = {}) {
    if (!sourceText || !translatedText) return;
    if (typeof sourceText !== "string" || typeof translatedText !== "string") return;
    if (sourceText.trim() === translatedText.trim()) return; // Nunca armazena texto idêntico ao original como tradução válida
    if (!TranslationQuality.inspect(sourceText, translatedText).valid) return false;
    const norm = sourceText.trim().toLowerCase();
    const hash = crypto.createHash("sha256").update(norm).digest("hex");
    const engine = options.engine || "generic";
    const scope = options.scope || "global";
    const gameId = options.gameId || "default";
    const langSource = canonicalLanguage(options.langSource, 'auto');
    const langTarget = canonicalLanguage(options.langTarget, 'pt-BR');
    const scopeId = scope === 'game' ? gameId : scope === 'engine' ? engine : '';
    const id = JSON.stringify([this.generateIdentity(engine, options.filePath, options.label, options.speaker, sourceText), langSource, langTarget, scope, scopeId]);
    const now = new Date().toISOString();

    if (this.hasSqlite) {
      try {
        const stmt = this.db.prepare(`
          INSERT INTO translations (id, engine, scope, game_id, file_path, speaker, source_text, normalized_source, translated_text, source_hash, lang_source, lang_target, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            translated_text = excluded.translated_text,
            source_text = excluded.source_text,
            updated_at = excluded.updated_at
        `);
        stmt.run(
          id, engine, scope, gameId, options.filePath || "", options.speaker || "",
          sourceText, norm, translatedText, hash,
          langSource, langTarget,
          now, now
        );
      } catch (e) {
        // A batch must fail atomically, including its in-memory mirror.
        if (this.batchActive) throw e;
      }
    }

    this.inMemoryStore.set(memoryKey(hash, langSource, langTarget, scope, scopeId, sourceText.trim()), {
      id, engine, scope, sourceText, translated_text: translatedText
    });
  }

  storeMany(entries) {
    if (!Array.isArray(entries)) throw new TypeError('Translation batch must be an array');
    if (!entries.length) return;
    const previous = this.inMemoryStore;
    this.inMemoryStore = new Map(previous);
    this.batchActive = true;
    try {
      const write = () => {
        for (const entry of entries) this.store(entry.source, entry.translated, entry.options);
      };
      if (this.hasSqlite) this.db.transaction(write)();
      else write();
    } catch (error) {
      this.inMemoryStore = previous;
      throw error;
    } finally {
      this.batchActive = false;
    }
  }

  setGlossary(terms = []) {
    // Ordena termos de maior comprimento para menor comprimento
    // Evita substituições parciais ("Skills" antes de "Skill")
    this.glossary = [...terms].sort((a, b) => (b.source || "").length - (a.source || "").length);
  }

  applyGlossary(text) {
    if (!text || !this.glossary.length) return text;
    let res = text;
    for (const term of this.glossary) {
      if (!term.source || !term.target) continue;
      const flags = term.caseSensitive ? "g" : "gi";
      const escaped = term.source.replace(/[-\/\\^$*+?.()|[\]{}]/g, "\\$&");
      const reg = new RegExp("\\b" + escaped + "\\b", flags);
      res = res.replace(reg, term.target);
    }
    return res;
  }

  computeDelta(oldStrings = [], newStrings = []) {
    const oldMap = new Map();
    for (const item of oldStrings) {
      const id = typeof item === "string" ? item : item.id || item.text;
      oldMap.set(id, item);
    }

    const delta = {
      unchanged: [],
      newItems: [],
      changed: [],
      removed: []
    };

    const visitedOld = new Set();

    for (const newItem of newStrings) {
      const id = typeof newItem === "string" ? newItem : newItem.id || newItem.text;
      const oldItem = oldMap.get(id);

      if (!oldItem) {
        delta.newItems.push(newItem);
      } else {
        visitedOld.add(id);
        const oldText = typeof oldItem === "string" ? oldItem : oldItem.text;
        const newText = typeof newItem === "string" ? newItem : newItem.text;
        if (oldText === newText) {
          delta.unchanged.push(newItem);
        } else {
          delta.changed.push({ oldItem, newItem });
        }
      }
    }

    for (const [id, oldItem] of oldMap.entries()) {
      if (!visitedOld.has(id)) {
        delta.removed.push(oldItem);
      }
    }

    return delta;
  }

  getHitRate() {
    const total = this.cacheStats.hits + this.cacheStats.misses;
    if (total === 0) return 0;
    return Math.round((this.cacheStats.hits / total) * 100);
  }
}

const tmInstance = new TranslationMemory2();
module.exports = tmInstance;
module.exports.TranslationMemory2 = TranslationMemory2;
