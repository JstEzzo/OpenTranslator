'use strict';
// Files shipped next to a game for people or for diagnostics, not text the
// game displays: readmes, manuals, licences, Q&A sheets and runtime logs.
// Mirrored by is_non_game_document in src/engines/unity/unity_asset_bridge.py.
const DOCUMENT_PREFIX = /^(?:read[ _-]?me|l[ée]a?me|leeme|leia[ _-]?me|lisez[ _-]?moi|liesmich|ofl|mit|apache|gpl|lgpl|bsd|license|licence|changelog|changes|credits|instructions|manual|faq|eula|copyright|disclaimer|qa)(?:[._ -]|$)/;
const DOCUMENT_WORDS = ['説明書', '操作方法', '免责声明', '免責', 'お読みください', 'はじめに', '注意事項', '更新履歴', '変更履歴', 'セーブデータの移動方法', '说明文件', '說明文件', '使用说明', '使用說明', '읽어주세요', '사용설명'];
const LOG_NAME = /(?:^|[._ -])(?:log|debug)$|^(?:error|output|player|crash)[._ -]?log$|_log$/;

function isNonGameDocument(fileName) {
  const base = String(fileName).split(/[\/]/).pop();
  const ext = base.includes('.') ? base.slice(base.lastIndexOf('.')).toLowerCase() : '';
  if (!['.txt', '.log', '.md', '.rtf', '.html', '.htm', '.json', '.csv', '.tsv'].includes(ext)) return false;
  const stem = base.slice(0, base.length - ext.length).toLowerCase()
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
  if (ext === '.log') return true;
  return DOCUMENT_PREFIX.test(stem) || LOG_NAME.test(stem) || DOCUMENT_WORDS.some(word => stem.includes(word));
}

module.exports = { isNonGameDocument };
