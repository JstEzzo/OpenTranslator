'use strict';
// Built-in translations of short menu and option words. Online translators
// often get a lone word wrong without context ("普通" became "geralmente"
// instead of "Normal"), and these words appear in every game's options.
// Only a text that is exactly one of these words (after trimming) is
// replaced; sentences that contain them are left to the translator. The
// user's and the game's glossaries take precedence.
const PT = new Map(Object.entries({
  '普通': 'Normal', '標準': 'Padrão', '通常': 'Normal',
  '高': 'Alto', '中': 'Médio', '低': 'Baixo', '最高': 'Máximo', '最低': 'Mínimo', '最大': 'Máximo', '最小': 'Mínimo',
  '高い': 'Alto', '低い': 'Baixo', '速い': 'Rápido', '遅い': 'Lento', '早い': 'Rápido', '高速': 'Rápido', '低速': 'Lento',
  '瞬間': 'Instantâneo', '無効': 'Desativado', '有効': 'Ativado',
  'オン': 'Ligado', 'オフ': 'Desligado', 'ＯＮ': 'Ligado', 'ＯＦＦ': 'Desligado',
  'はい': 'Sim', 'いいえ': 'Não', '決定': 'Confirmar', 'キャンセル': 'Cancelar', '戻る': 'Voltar', '閉じる': 'Fechar',
  '音量': 'Volume', '全画面': 'Tela cheia', 'フルスクリーン': 'Tela cheia', 'ウィンドウ': 'Janela',
  '常時ダッシュ': 'Sempre correr', 'コマンド記憶': 'Lembrar comando',
  '低画質': 'Qualidade baixa', '高画質': 'Qualidade alta', '画質': 'Qualidade',
  // English spelled like a Portuguese verb form: services give it back unchanged.
  'Continue': 'Continuar',
  // Alone, "Back" came as the part of the body, and ON/OFF came unchanged.
  'Back': 'Voltar', 'BACK': 'VOLTAR', 'ON': 'LIGADO', 'OFF': 'DESLIGADO', 'On': 'Ligado', 'Off': 'Desligado',
  'Save': 'Salvar', 'Load': 'Carregar', 'Close': 'Fechar', 'Always Dash': 'Sempre Correr',
  // Came back unchanged, or "straight" as the shape of a line.
  'Presets': 'Predefinições', 'Jingles': 'Vinhetas', 'Straight only': 'Somente hétero',
  // Simplified and traditional Chinese.
  '一般': 'Normal', '默认': 'Padrão', '預設': 'Padrão', '开': 'Ligado', '关': 'Desligado', '開': 'Ligado', '關': 'Desligado',
  '是': 'Sim', '否': 'Não', '确定': 'Confirmar', '確定': 'Confirmar', '取消': 'Cancelar', '返回': 'Voltar', '关闭': 'Fechar',
  '關閉': 'Fechar', '全屏': 'Tela cheia', '窗口': 'Janela', '快': 'Rápido', '慢': 'Lento'
}));

// "Left" beside a count ("Left 17 Week") came as the side. It is the side only
// where the same file also has a "Right". The singular is short: "Faltam" ran into the number.
const REMAINING = { Left: 'Falta', left: 'falta', LEFT: 'FALTA' };
function remaining(entry, texts, targetLanguage) {
  const word = String(entry.clean || entry.original || '').trim();
  if (!/^pt\b/i.test(String(targetLanguage || '')) || !Object.hasOwn(REMAINING, word)) return null;
  const labels = new Set(texts.filter(text => text.file === entry.file).map(text => String(text.clean || text.original || '').trim().toLowerCase()));
  return !labels.has('right') && [...labels].some(label => /^(?:days?|weeks?|months?|hours?|minutes?|turns?|times?)$/.test(label)) ? REMAINING[word] : null;
}

function lookup(text, targetLanguage) {
  if (!/^pt\b/i.test(String(targetLanguage || ''))) return null;
  const key = String(text || '').trim();
  return key && PT.has(key) ? PT.get(key) : null;
}

// The Latin-script ones: a running game draws them where no file has them.
const latin = targetLanguage => [...PT].filter(([key]) => /^[A-Za-z ]+$/.test(key) && lookup(key, targetLanguage));

module.exports = { lookup, remaining, latin, PT };
