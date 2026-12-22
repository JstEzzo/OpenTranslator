'use strict';
// Audit 2026-12-19: after a translation, `verify` and `smoke` were two more
// commands, with the job code copied by hand. `translate --conferir` runs both
// and answers once.

const NOT_FOR_THIS_GAME = new Set(['NOT_RPGMAKER_MV_MZ', 'GAME_EXECUTABLE_NOT_FOUND']);

async function attempt(step) {
  try { return await step(); }
  catch (error) { return { ok: false, status: 'CHECK_FAILED', error: error.message }; }
}

// {verify, smoke} are the CLI's own commands; nothing was written in the game
// when nothing was applied, so there is nothing to check.
async function check(result, { verify, smoke, say = () => {}, stopped = () => false }) {
  if (!(Number(result.counts?.appliedCount) > 0)) return { ok: false, status: 'NOTHING_APPLIED' };
  say('A tradução já está gravada no jogo. Falta só a conferência: ler os textos de volta e, em RPG Maker MV/MZ e Ren\'Py, testar com o motor do jogo.');
  const texts = await attempt(verify);
  if (stopped()) return { ok: false, status: 'CANCELLED', verify: texts };
  const opened = await attempt(smoke);
  const skipped = NOT_FOR_THIS_GAME.has(opened.status);
  return { ok: texts.ok === true && (skipped || opened.ok === true), verify: texts, smoke: opened, smokeSkipped: skipped };
}

// verifyText and smokeText write each part; this only joins them.
function describe(checked, { verifyText, smokeText }) {
  if (checked.status === 'NOTHING_APPLIED') return 'Conferência: não feita, porque nenhum texto foi gravado.';
  const part = (title, text) => [title, ...text.split('\n').map(line => '  ' + line)];
  const lines = ['Conferência: ' + (checked.ok ? 'tudo certo.' : checked.status === 'CANCELLED' ? 'interrompida.' : 'há pontos a olhar.')];
  lines.push(...part(' Textos no jogo', checked.verify.status === 'CHECK_FAILED' ? 'Não deu para conferir: ' + checked.verify.error : verifyText(checked.verify)));
  if (checked.smoke) {
    lines.push(...part(' Abertura do jogo', checked.smoke.status === 'CHECK_FAILED' ? 'Não deu para testar: ' + checked.smoke.error : smokeText(checked.smoke)));
  }
  return lines.join('\n');
}

module.exports = { check, describe };
