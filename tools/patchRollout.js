const fs = require('fs');
const NL = String.fromCharCode(10);
const CR = String.fromCharCode(13);

const F = 'tools/rolloutContract.js';
const L = fs.readFileSync(F, 'utf8').split(NL);

// substitui o bloco de require por uma versao linha-a-linha
const iniReq = L.findIndex((l) => /const requires = s\.match/.test(l));
if (iniReq < 0) { console.error('ABORT: bloco de require nao encontrado'); process.exit(1); }
let fimReq = iniReq;
while (!/^\s*\}\s*$/.test(L[fimReq]) || fimReq === iniReq) fimReq++;

const novo = [
  '  // --- 1. require, ancorado em LINHA (o arquivo usa CRLF e o casamento',
  '  // por texto com \\r falha; a versao anterior abortou em todos os 7) ---',
  '  const linhas = s.split(NL);',
  '  let iReq = -1;',
  '  for (let k = 0; k < Math.min(linhas.length, 60); k++) {',
  "    if (/^const .* = require\\(.*\\);$/.test(semCR(linhas[k]).trim()) === false) continue;",
  '    iReq = k;',
  '  }',
  '  if (iReq < 0) { problemas.push(`${rotulo}: sem linhas de require`); continue; }',
  '  const eol = temCR ? CR : \'\';',
  '  linhas.splice(iReq + 1, 0,',
  '    "const { startApplyContract } = require(\'../../core/applyContract\');" + eol);',
  '  s = linhas.join(NL);',
].join(NL);

L.splice(iniReq, fimReq - iniReq + 1, ...novo.split(NL));
fs.writeFileSync(F, L.join(NL));
console.log('bloco de require reescrito em modo linha-a-linha');
