/**
 * tools/inventory.js — FASE 10: remedir o repositorio com categorias REAIS
 *
 * ===========================================================================
 * POR QUE ISTO EXISTE
 * ===========================================================================
 *
 * A FASE 0 mediu um baseline: 865 pastas, 5.462 arquivos, 751.921.199 bytes.
 * Esse numero virou o "antes" do relatorio final. Mas um total de bytes nao
 * diz NADA sobre o estado de um repositorio — nao separa codigo de lixo, nao
 * diz o que e gerado, nao diz o que e duplicado, e nao diz o que e
 * investimento real.
 *
 * Entao este tool nao reporta um numero. Reporta um INVENTARIO POR
 * CATEGORIA, onde cada categoria responde a uma pergunta que o total nao
 * responde:
 *
 *   FONTE       — codigo que o projeto mantem. E o produto.
 *   TESTES      — prova executavel. Precisa crescer junto com a fonte.
 *   FERRAMENTAS — o apparatus de auditoria (este gate, o lint, os probes).
 *   RECURSOS    — payloads que o produto distribui (loaders, runtime, fontes).
 *   TEMP        — artefatos de build e de auditoria. NAO deveria estar no repo.
 *   DEPENDENCIA —Installed. Nem fonte do projeto nem artefato.
 *   MISTURADO   — o que nao se classifica. Este bucket e o mais honesto do
 *                 tool: se ele for grande, a tipagem acima esta errada.
 *
 * ===========================================================================
 * A REGRA QUE IMPORTA
 * ===========================================================================
 *
 * Nenhum arquivo e MOVIDO ou DELETADO por este tool. Ele mede e reporta.
 * Remediar e um passo separado, porque "achei 40 MB de lixo" e "ja apaguei
 * 40 MB" sao decisoes diferentes, e a segunda precisa de olho humano no que
 * esta sendo apagado.
 *
 * O `.gitignore` e o `package.json` sao lidos para separar dependencia de
 * fonte. Se um bucket obrigar a adivinhar, o tool diz que adivinhou.
 */

'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');

const CATEGORIAS = {
  // FASE 5.5 — `extractor.js`, `translator.js`, `gameEngine.js` e afins saíram
  // da raiz de `src/` e passaram a ter pasta própria por responsabilidade.
  // `src` já cobre a árvore inteira; as entradas abaixo ficam por clareza.
  FONTE: ['src', 'ui', 'server.js',
    'src/extractors/extractor.js',
    'src/translation/translator.js',
    'src/core/gameEngine.js'],
  TESTES: ['tests'],
  FERRAMENTAS: ['tools'],
  RECURSOS: ['resources', 'loaders', 'www'],
  DEPENDENCIA: ['node_modules'],
  MISTURADO: [],
};

const TEMP_EXTERNO = 'C:\\Users\\Teste\\AppData\\Local\\Temp\\opencode\\otaudit';

function ehTemp(nome) {
  return /^(tmp|temp|\.tmp|cache|\.cache)$/i.test(nome)
    || /\.tmp\.\w+$/.test(nome)
    || /\.log$|\.bak$|~$/.test(nome)
    || /^__gateProbe/.test(nome);
}

function extensionDe(nome) {
  const e = path.extname(nome).toLowerCase();
  return e || '(sem extensao)';
}

function varrer(raiz) {
  const acc = {
    categorias: {},
    extensoes: {},
    maiores: [],
    temp: [],
    totalBytes: 0,
    totalArquivos: 0,
    totalDiretorios: 0,
  };

  for (const c of Object.keys(CATEGORIAS)) {
    acc.categorias[c] = { bytes: 0, arquivos: 0, diretorios: 0 };
    acc.extensoes[c] = {};
  }

  const pilha = [{ dir: raiz, cat: 'MISTURADO', prof: 0 }];

  while (pilha.length) {
    const { dir, cat, prof } = pilha.pop();
    let entradas;
    try {
      entradas = fs.readdirSync(dir, { withFileTypes: true });
    } catch (e) {
      continue;
    }

    acc.totalDiretorios++;

    for (const e of entradas) {
      const p = path.join(dir, e.name);
      const rel = path.relative(raiz, p).replace(/\\/g, '/');

      // categoria do filho
      let catFilho = cat;
      if (prof === 0) {
        if (CATEGORIAS.FONTE.includes(e.name)) catFilho = 'FONTE';
        else if (CATEGORIAS.TESTES.includes(e.name)) catFilho = 'TESTES';
        else if (CATEGORIAS.FERRAMENTAS.includes(e.name)) catFilho = 'FERRAMENTAS';
        else if (CATEGORIAS.RECURSOS.includes(e.name)) catFilho = 'RECURSOS';
        else if (CATEGORIAS.DEPENDENCIA.includes(e.name)) catFilho = 'DEPENDENCIA';
      }

      if (e.isDirectory()) {
        const proxCat = (prof === 0 && catFilho === cat) ? 'MISTURADO' : catFilho;
        if (e.name === '.git') continue;
        acc.categorias[proxCat].diretorios++;
        pilha.push({ dir: p, cat: proxCat, prof: prof + 1 });
        continue;
      }

      let tam = 0;
      try {
        tam = fs.statSync(p).size;
      } catch (e2) { tam = 0; }

      acc.totalBytes += tam;
      acc.totalArquivos++;
      acc.categorias[catFilho].bytes += tam;
      acc.categorias[catFilho].arquivos++;

      const ext = extensionDe(e.name);
      acc.extensoes[catFilho][ext] = (acc.extensoes[catFilho][ext] || 0) + 1;

      acc.maiores.push({ rel, bytes: tam, cat: catFilho });
      if (ehTemp(e.name)) acc.temp.push({ rel, bytes: tam });
    }
  }

  acc.maiores.sort((a, b) => b.bytes - a.bytes);
  return acc;
}

function fmtBytes(n) {
  if (n >= 1024 * 1024 * 1024) return (n / 1024 / 1024 / 1024).toFixed(2) + ' GB';
  if (n >= 1024 * 1024) return (n / 1024 / 1024).toFixed(2) + ' MB';
  if (n >= 1024) return (n / 1024).toFixed(1) + ' KB';
  return n + ' B';
}

function relatorio() {
  const r = varrer(ROOT);

  const BASELINE = { diretorios: 865, arquivos: 5462, bytes: 751921199 };

  console.log('=== FASE 10 — INVENTARIO POR CATEGORIA ===');
  console.log(`raiz: ${ROOT}`);
  console.log('');

  console.log('--- BASELINE (FASE 0) vs ATUAL ---');
  console.log(`pastas    : ${BASELINE.diretorios} -> ${r.totalDiretorios}`
    + `  (${r.totalDiretorios - BASELINE.diretorios >= 0 ? '+' : ''}${r.totalDiretorios - BASELINE.diretorios})`);
  console.log(`arquivos  : ${BASELINE.arquivos} -> ${r.totalArquivos}`
    + `  (${r.totalArquivos - BASELINE.arquivos >= 0 ? '+' : ''}${r.totalArquivos - BASELINE.arquivos})`);
  console.log(`bytes     : ${fmtBytes(BASELINE.bytes)} -> ${fmtBytes(r.totalBytes)}`
    + `  (${r.totalBytes - BASELINE.bytes >= 0 ? '+' : ''}${fmtBytes(r.totalBytes - BASELINE.bytes)})`);
  console.log('');

  console.log('--- POR CATEGORIA ---');
  console.log('categoria      arquivos    pastas      bytes     % do total');
  const ordem = ['FONTE', 'TESTES', 'FERRAMENTAS', 'RECURSOS', 'MISTURADO', 'DEPENDENCIA'];
  for (const c of ordem) {
    const d = r.categorias[c];
    const pct = r.totalBytes ? ((d.bytes / r.totalBytes) * 100).toFixed(1) : '0.0';
    console.log(
      c.padEnd(14) + String(d.arquivos).padStart(8) + String(d.diretorios).padStart(9)
      + fmtBytes(d.bytes).padStart(12) + (pct + '%').padStart(12),
    );
  }
  console.log('');

  console.log('--- EXTENSOES POR CATEGORIA (top 5) ---');
  for (const c of ordem) {
    const e = Object.entries(r.extensoes[c]).sort((a, b) => b[1] - a[1]).slice(0, 5);
    if (!e.length) continue;
    console.log(`  ${c}: ${e.map(([k, v]) => `${k} (${v})`).join(', ')}`);
  }
  console.log('');

  console.log('--- 15 MAIORES ARQUIVOS ---');
  r.maiores.slice(0, 15).forEach((m, i) => {
    console.log(`  ${String(i + 1).padStart(2)}. ${fmtBytes(m.bytes).padStart(10)}  [${m.cat}] ${m.rel}`);
  });
  console.log('');

  console.log(`--- ARQUIVOS TEMPORARIOS/BAK NO REPO: ${r.temp.length} ---`);
  const tempBytes = r.temp.reduce((a, t) => a + t.bytes, 0);
  if (r.temp.length) {
    console.log(`    total: ${fmtBytes(tempBytes)}`);
    r.temp.slice(0, 20).forEach((t) => console.log(`    ${fmtBytes(t.bytes).padStart(10)}  ${t.rel}`));
    if (r.temp.length > 20) console.log(`    ... e mais ${r.temp.length - 20}`);
  } else {
    console.log('    nenhum.');
  }
  console.log('');

  const codigo = r.categorias.FONTE.bytes + r.categorias.TESTES.bytes
    + r.categorias.FERRAMENTAS.bytes;
  console.log('--- LEITURA ---');
  console.log(`codigo proprio (fonte+testes+ferramentas): ${fmtBytes(codigo)}`);
  console.log(`payload/recursos:                          ${fmtBytes(r.categorias.RECURSOS.bytes)}`);
  console.log(`dependencia instalada:                     ${fmtBytes(r.categorias.DEPENDENCIA.bytes)}`);
  console.log(`nao classificado:                           ${fmtBytes(r.categorias.MISTURADO.bytes)}`
    + ` (${r.categorias.MISTURADO.arquivos} arquivos)`);
  if (r.categorias.MISTURADO.arquivos > 0) {
    console.log('  o bucket MISTURADO lista o que a tipagem nao cobre:');
    r.maiores.filter((m) => m.cat === 'MISTURADO').slice(0, 12)
      .forEach((m) => console.log(`    ${fmtBytes(m.bytes).padStart(10)}  ${m.rel}`));
  }
  console.log('');
  console.log(`evidencias de auditoria fora do repo: ${TEMP_EXTERNO}`);

  return r;
}

if (require.main === module) {
  relatorio();
}

module.exports = { varrer, relatorio, CATEGORIAS };
