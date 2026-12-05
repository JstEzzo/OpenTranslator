const fs = require('fs');
const F = 'ui/app.js';
let s = fs.readFileSync(F, 'utf8');

const alvo = [
  '      // FASE 8 — só chamamos de encerrado quando o servidor confirma.',
  '      if (res && res.ok && res.res && res.res.success) {',
  '        log("success", `Sessão ${alvo.sessionId} encerrada.`);',
  '        showToast("Sessão runtime encerrada.", "success");',
  '        runtimeSessaoAtual = null;',
  '      } else {',
].join('\n');

if (!s.includes(alvo)) {
  console.error('ABORT: bloco de encerramento nao encontrado');
  process.exit(1);
}

const novo = [
  '      // FASE 8 — só chamamos de encerrado quando o servidor confirma.',
  '      if (res && res.ok && res.res && res.res.success) {',
  '        log("success", `Sessão ${alvo.sessionId} encerrada.`);',
  '        showToast("Sessão runtime encerrada.", "success");',
  '',
  '        // ----------------------------------------------------------------',
  '        // FASE 10 / D3 — O STAGING TEM ROTINA DE LIMPEZA',
  '        // ----------------------------------------------------------------',
  '        //',
  '        // A FASE 8 ligou `stagingPrepare` e deixou `stagingCleanup` sem',
  '        // consumidor. Cada sessão de runtime copia o jogo inteiro para um',
  '        // staging isolado, e sem cleanup essa cópia acumula: o usuário',
  '        // inicia sessão, fecha o jogo, e o disco enche de cópias do jogo',
  '        // inteiro das sessões passadas.',
  '        //',
  '        // A limpeza é tentada DEPOIS do encerramento confirmado, nunca no',
  '        // `else`: se a sessão não foi encerrada, o staging pode estar em uso',
  '        // e apagá-lo derrubaria a captura em andamento.',
  '        //',
  '        // E falha de cleanup não pode virar erro de encerramento: a sessão',
  '        // JÁ foi encerrada com sucesso pelo servidor. É aviso, não falha.',
  '        const stagingDir = alvo.stagingDir;',
  '        if (stagingDir) {',
  '          try {',
  '            const st = await rpc("stagingCleanup", {',
  '              gameDir: alvo.gameDir || exePath.replace(/[\\\\/][^\\\\/]+$/, ""),',
  '              stagingDir,',
  '              sessionId: alvo.sessionId,',
  '            });',
  '            if (st && st.ok && st.res && st.res.success) {',
  '              log("success", `Staging removido: ${stagingDir}`);',
  '            } else {',
  '              const m = st?.res?.error || st?.error || "sem confirmação";',
  '              log("warn", `Staging NÃO removido (${stagingDir}): ${m}`);',
  '              log("warn", "A cópia isolada do jogo permanece no disco. "',
  '                + "Ela pode ser removida com segurança depois que o jogo estiver fechado.");',
  '            }',
  '          } catch (stgErr) {',
  '            log("warn", `Falha ao limpar staging: ${stgErr.message}`);',
  '          }',
  '        }',
  '',
  '        runtimeSessaoAtual = null;',
  '      } else {',
].join('\n');

s = s.replace(alvo, novo);
fs.writeFileSync(F, s);
console.log('stagingCleanup ligado ao encerramento de sessao');
