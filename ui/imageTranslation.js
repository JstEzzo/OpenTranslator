'use strict';

window.mountImageTranslation = function (panel, rpc, games) {
  if (panel.dataset.ready) {
    const game = panel.querySelector('#imageGame');
    const previous = game.value;
    game.replaceChildren(new Option('Jogos da biblioteca', ''), ...games.map(row => new Option(row.title, row.key)));
    game.value = previous;
    return;
  }
  panel.dataset.ready = '1';
  panel.innerHTML = `
    <h1>Traduzir imagens</h1>
    <div class="image-tools">
      <input id="imagePath" type="text" aria-label="Caminho da imagem ou pasta" placeholder="Caminho de um PNG ou pasta">
      <button class="btn" id="imageOpen">Abrir caminho</button>
      <select id="imageGame" aria-label="Jogo da biblioteca"></select>
      <button class="btn" id="imageScan">Detectar recursos do jogo</button>
      <button class="btn" id="imageQueueRun">Processar / retomar fila</button>
      <button class="btn" id="imageQueuePause">Pausar após o lote</button>
    </div>
    <p id="imageStatus" role="status"></p>
    <p id="imageQueueStatus" role="status"></p>
    <div class="image-tools">
      <input id="imageEvidencePath" type="text" aria-label="Arquivo de evidência" placeholder="Caminho do rastro JSON ou PNG anterior">
      <button class="btn" id="imageImportTrace">Vincular rastro ao jogo</button>
      <button class="btn" id="imageImportPrevious">Comparar PNG anterior</button>
    </div>
    <p id="imageEvidence"></p>
    <div class="image-actions">
      <select id="imageList" class="image-list" aria-label="Fila de imagens"></select>
      <button class="btn" id="imageOcr">Analisar OCR</button>
      <button class="btn" id="imageReRead">Reler recortes</button>
      <label>Zoom <input id="imageZoom" type="range" min="10" max="250" value="45"></label>
      <button class="btn" id="imageFit">Ajustar à largura</button>
      <label>Comparar <select id="imageView"><option value="export">Resultado</option><option value="clean" hidden>Fundo limpo (G’MIC)</option><option value="mask">Máscara</option><option value="difference">Diferenças</option></select></label>
    </div>
    <div class="image-frames">
      <figure><figcaption>Original</figcaption><div class="image-frame"><img id="imageOriginal" alt="Imagem original"></div></figure>
      <figure><figcaption>Prévia traduzida</figcaption><div class="image-frame"><img id="imagePreview" alt="Prévia traduzida"></div></figure>
      <figure id="imagePreviousFigure" hidden><figcaption>Resultado anterior</figcaption><div class="image-frame"><img id="imagePrevious" alt="Resultado anterior"></div></figure>
    </div>
    <div id="imageRegions"></div>
    <div class="image-actions">
      <button class="btn" id="imageAddRegion">Adicionar região</button>
      <button class="btn" id="imageRender">Refazer prévia</button>
      <button class="btn" id="imageExport">Exportar PNG</button>
      <label><input type="checkbox" id="imageApproved"> Conferi a prévia e o fundo</label>
      <button class="btn" id="imageApply">Aplicar no jogo</button>
      <button class="btn" id="imageRestore">Reverter imagem</button>
    </div>`;
  const get = id => panel.querySelector('#' + id);
  const api = (action, params = {}) => rpc('imageTranslation', { action, ...params });
  const status = get('imageStatus');
  const queue = get('imageList');
  const game = get('imageGame');
  game.replaceChildren(new Option('Jogos da biblioteca', ''), ...games.map(row => new Option(row.title, row.key)));
  const original = get('imageOriginal');
  const preview = get('imagePreview');
  const previous = get('imagePrevious');
  const frames = [original, preview, previous];
  const editor = get('imageRegions');
  let rows = [], selected = null, busy = false;
  let activeInput, polling;
  function paintQueue(progress) {
    if (!progress) return;
    const counts = progress.counts || {};
    const analyzed = ['REVIEW', 'PREVIEW', 'NO_TEXT_DETECTED', 'APPLIED', 'RESTORED'].reduce((n, state) => n + (counts[state] || 0), 0);
    get('imageQueueStatus').textContent = [progress.phase, progress.found + ' encontrados', analyzed + ' analisados',
      ...Object.entries(counts).map(([state, n]) => (names[state] || state) + ': ' + n)].join(' · ');
  }
  let highlighted = null;
  const names = { PENDING: 'Pendente', REVIEW: 'Revisão', PREVIEW: 'Prévia', IGNORED: 'Ignorada',
    BLOCKED: 'Bloqueada', UNSUPPORTED: 'Formato sem suporte', NO_TEXT_DETECTED: 'OCR vazio',
    DUPLICATE: 'Duplicada', APPLIED: 'Aplicada', RESTORED: 'Restaurada' };
  const zoom = () => {
    for (const image of frames) if (image.naturalWidth) {
      image.style.width = Math.round(image.naturalWidth * Number(get('imageZoom').value) / 100) + 'px';
    }
    for (const image of frames) {
      let outline = image.nextElementSibling;
      if (!outline) {
        outline = document.createElement('span');
        outline.className = 'image-outline';
        image.after(outline);
      }
      outline.hidden = !highlighted || !image.naturalWidth;
      if (!outline.hidden) {
        const scale = Number(get('imageZoom').value) / 100;
        const [x, y, w, h] = highlighted;
        Object.assign(outline.style, { left: x * scale + 'px', top: y * scale + 'px',
          width: w * scale + 'px', height: h * scale + 'px' });
      }
    }
  };
  original.onload = zoom;
  preview.onload = zoom;
  previous.onload = zoom;
  get('imageZoom').oninput = zoom;
  get('imageFit').onclick = () => {
    if (!original.naturalWidth) return;
    get('imageZoom').value = Math.floor(original.parentElement.clientWidth * 100 / original.naturalWidth);
    zoom();
  };
  for (const first of frames) {
    first.parentElement.onscroll = () => {
      const { scrollLeft, scrollTop } = first.parentElement;
      for (const second of frames.filter(image => image !== first && image.naturalWidth)) {
        const target = second.parentElement;
        if (target.scrollLeft !== scrollLeft) target.scrollLeft = scrollLeft;
        if (target.scrollTop !== scrollTop) target.scrollTop = scrollTop;
      }
    };
  }
  get('imageView').onchange = async () => {
    if (!selected?.preview || busy) return;
    busy = true;
    try { preview.src = await api(get('imageView').value, { id: selected.id }); }
    catch (error) { status.textContent = error.message; }
    finally { busy = false; }
  };
  function region(row = { box: [0, 0, 100, 40] }) {
    const container = document.createElement('div');
    container.className = 'image-region';
    const field = (name, label, value, type = 'text') => {
      const input = document.createElement('input');
      input.name = name;
      input.type = type;
      input.value = value ?? '';
      input.setAttribute('aria-label', label);
      input.placeholder = label;
      container.append(input);
      return input;
    };
    field('box', 'Recorte x, y, largura, altura', row.box.join(', '));
    field('original', 'Texto reconhecido', row.original);
    field('translation', 'Tradução', row.translation);
    const orientation = document.createElement('select');
    orientation.name = 'orientation';
    orientation.setAttribute('aria-label', 'Corrigir orientação');
    for (const [value, label] of [['normal','Sem transformação'], ['90','Girar 90° à esquerda'],
      ['180','Girar 180°'], ['270','Girar 90° à direita'], ['mirror','Desespelhar']]) {
      orientation.add(new Option(label, value));
    }
    orientation.value = row.orientation || 'normal';
    container.append(orientation);
    const reconstruction = document.createElement('select');
    reconstruction.name = 'reconstruction';
    reconstruction.setAttribute('aria-label', 'Reconstrução do fundo');
    reconstruction.add(new Option('Preenchimento padrão', 'telea'));
    reconstruction.add(new Option('Reconstruir contornos do fundo', 'edges'));
    reconstruction.add(new Option('Reconstruir textura (G’MIC)', 'patches'));
    reconstruction.value = row.reconstruction || 'telea';
    container.append(reconstruction);
    const style = document.createElement('select');
    style.name = 'style';
    style.setAttribute('aria-label', 'Estilo da região');
    style.add(new Option('Texto comum', 'text'));
    style.add(new Option('Arte de título (separe linhas com |)', 'title-card'));
    style.value = row.style || 'text';
    container.append(style);
    container.onfocusin = () => {
      const values = container.querySelector('[name=box]').value.split(',').map(Number);
      highlighted = values.length === 4 && values.every(Number.isFinite) ? values : null;
      zoom();
    };
    const ignore = document.createElement('label');
    ignore.append(field('ignore', 'Ignorar região', '', 'checkbox'), ' Ignorar');
    ignore.firstChild.checked = Boolean(row.ignore);
    container.append(ignore);
    const confidence = document.createElement('span');
    confidence.textContent = row.confidence == null ? 'Região manual' : 'OCR ' + Math.round(row.confidence * 100) + '%';
    if (row.alternateOrigins?.length) confidence.textContent += ' · Texto também desenhado na cena. Revise a origem.';
    if (row.structuredCandidates?.length) confidence.textContent += ' · Possível fonte: ' + row.structuredCandidates.map(entry => entry.file + ' ' + entry.category).join(', ');
    if (row.preferStructuredReview) confidence.textContent += ' · Verifique primeiro a origem estruturada.';
    container.append(confidence);
    editor.append(container);
  }
  function drawQueue() {
    queue.replaceChildren(new Option('Selecione uma imagem', ''), ...rows.map(row =>
      new Option(row.file + ' — ' + (names[row.state] || row.state), row.id)));
    queue.value = selected?.id || '';
  }
  async function show(row) {
    selected = row;
    highlighted = null;
    editor.replaceChildren();
    original.removeAttribute('src');
    preview.removeAttribute('src');
    previous.removeAttribute('src');
    get('imagePreviousFigure').hidden = true;
    get('imageEvidence').textContent = '';
    get('imageApproved').checked = false;
    get('imageView').value = 'export';
    if (!row) return;
    drawQueue();
    const detail = row.state === 'APPLIED'
      ? 'PNG gravado. Abra o jogo na pasta deste recurso para conferir.'
      : row.state === 'RESTORED'
        ? 'O PNG original voltou à pasta deste recurso.'
        : row.state === 'PREVIEW'
          ? 'Prévia disponível. Compare com o original, aprove e aplique para alterar o jogo.'
          : row.warning;
    status.textContent = [names[row.state], row.reason, detail].filter(Boolean).join(' · ');
    get('imageEvidence').textContent = [
      row.staticSources?.length ? 'Referências: ' + row.staticSources.join(', ') : '',
      ...(row.loads || []).map(load => 'Cena ' + load.scene + (load.stack?.[0] ? ' · ' + load.stack[0].trim() : '')),
      row.traceHash ? 'SHA-256 do rastro: ' + row.traceHash : ''
    ].filter(Boolean).join(' | ');
    if (['UNSUPPORTED', 'DUPLICATE'].includes(row.state) || !row.sha256) return;
    for (const item of row.regions || []) region(item);
    original.src = await api('original', { id: row.id });
    get('imageView').querySelector('[value=clean]').hidden = !row.hasCleanPreview;
    get('imageView').value = 'export';
    if (row.preview) preview.src = await api('export', { id: row.id });
    if (row.previousPreview) {
      previous.src = await api('previous', { id: row.id });
      get('imagePreviousFigure').hidden = false;
    }
  }
  function run(id, callback) {
    get(id).onclick = async () => {
      if (busy) return;
      busy = true;
      status.textContent = 'Aguarde…';
      try { await callback(); } catch (error) { status.textContent = error.message; }
      finally { busy = false; }
    };
  }
  async function list(params) {
    activeInput = params;
    rows = await api('list', params);
    await show(null);
    drawQueue();
    const counts = Object.groupBy(rows, row => row.state);
    status.textContent = rows.length + ' recursos. ' + Object.entries(counts).map(([state, items]) =>
      (names[state] || state) + ': ' + items.length).join(' · ');
    if (rows.length === 1) await show(rows[0]);
  }
  const requireImage = () => {
    if (!selected || !selected.sha256 || selected.state === 'DUPLICATE') throw new Error('Selecione um PNG disponível.');
    return selected.id;
  };
  async function update(result) {
    rows = rows.map(row => row.id === result.id ? result : row);
    await show(result);
  }
  queue.onchange = async () => {
    if (busy) { queue.value = selected?.id || ''; return; }
    busy = true;
    try { await show(rows.find(row => row.id === queue.value)); }
    catch (error) { status.textContent = error.message; }
    finally { busy = false; }
  };
  run('imageOpen', () => list({ input: get('imagePath').value.trim() }));
  run('imageScan', () => { if (!game.value) throw new Error('Selecione um jogo.'); return list({ gameKey: game.value }); });
  run('imageImportTrace', async () => {
    await api('importTrace', { gameKey: game.value, evidencePath: get('imageEvidencePath').value });
    await list({ gameKey: game.value });
  });
  run('imageImportPrevious', async () => update(await api('importPrevious',
    { id: requireImage(), evidencePath: get('imageEvidencePath').value })));
  run('imageQueueRun', async () => {
    if (!activeInput) throw new Error('Abra uma pasta ou jogo primeiro.');
    const input = activeInput;
    paintQueue(await api('startQueue', input));
    clearInterval(polling);
    polling = setInterval(async () => {
      if (!panel.isConnected || input !== activeInput) { clearInterval(polling); return; }
      const progress = await api('queueStatus', input).catch(() => null);
      paintQueue(progress);
      if (progress && progress.phase !== 'RUNNING') {
        clearInterval(polling);
        await list(input).catch(error => { status.textContent = error.message; });
      }
    }, 1250);
    status.textContent = 'Fila em execução.';
  });
  run('imageQueuePause', async () => {
    if (activeInput) await api('cancelQueue', activeInput);
    status.textContent = 'Pausa solicitada. O lote em andamento será salvo.';
  });
  run('imageOcr', async () => update(await api('analyze', { id: requireImage() })));
  run('imageReRead', async () => {
    const active = Array.from(editor.children).filter(node => !node.querySelector('[name=ignore]').checked);
    const boxes = active.map(node => node.querySelector('[name=box]').value.split(',').map(Number));
    const orientations = active.map(node => node.querySelector('[name=orientation]').value);
    await update(await api('recognizeRegions', { id: requireImage(), boxes, orientations }));
  });
  run('imageAddRegion', async () => { requireImage(); region(); status.textContent = 'Informe as coordenadas em pixels.'; });
  run('imageRender', async () => {
    const regions = Array.from(editor.children, (node, index) => {
      const input = name => node.querySelector('[name=' + name + ']');
      return { box: input('box').value.split(',').map(Number), original: input('original').value,
        translation: input('translation').value, ignore: input('ignore').checked, orientation: input('orientation').value,
        reconstruction: input('reconstruction').value,
        style: input('style').value,
        backgroundPolygon: selected.regions?.[index]?.backgroundPolygon,
        confidence: selected.regions?.[index]?.confidence };
    });
    await update(await api('preview', { id: requireImage(), regions }));
  });
  run('imageExport', async () => {
    const link = document.createElement('a');
    link.href = await api('export', { id: requireImage() });
    link.download = selected.file.split(/[\\/]/).pop().replace(/\.png$/i, '.pt-BR.png');
    link.click();
    status.textContent = 'PNG exportado para os downloads.';
  });
  run('imageApply', async () => {
    if (!get('imageApproved').checked) throw new Error('Confira e aprove a prévia antes de aplicar.');
    await update(await api('apply', { id: requireImage(), previewHash: selected.previewHash }));
  });
  run('imageRestore', async () => update(await api('restore', { id: requireImage() })));
};
