'use strict';

window.mountImageTranslation = function (panel, rpc, games) {
  // Interface text is English here; ui/i18n.js shows it in Portuguese when
  // that language is selected. Game titles and file names are never translated.
  const tr = text => window.OT_I18N?.tr(text) ?? text;
  const gameOptions = () => [new Option(tr('Choose a library game'), ''),
    ...games.map(row => Object.assign(new Option(row.title, row.key), { translate: false }))];
  if (panel.dataset.ready) {
    const game = panel.querySelector('#imageGame');
    const previous = game.value;
    game.replaceChildren(...gameOptions());
    game.value = previous;
    return;
  }
  panel.dataset.ready = '1';
  panel.innerHTML = `
    <header class="page-heading"><div><h1>Translate images</h1>
      <p>Find text drawn in PNG images, review a translated preview, and apply it to the game with a backup.</p></div></header>
    <section class="image-card">
      <h2>1. Choose the images</h2>
      <div class="image-row">
        <input id="imagePath" type="text" aria-label="Path to a PNG file or folder" placeholder="Path to a PNG file or folder">
        <button class="btn" id="imageOpen">Open path</button>
      </div>
      <div class="image-row">
        <select id="imageGame" aria-label="${tr('Library game')}" data-no-i18n></select>
        <button class="btn" id="imageScan">Find game images</button>
        <button class="btn" id="imageQueueRun">Process / resume queue</button>
        <button class="btn" id="imageQueuePause" title="The batch in progress is saved before stopping.">Pause after this batch</button>
      </div>
      <p id="imageStatus" class="image-status" role="status"></p>
      <p id="imageQueueStatus" class="image-status" role="status"></p>
    </section>
    <section class="image-card">
      <h2>2. Review</h2>
      <div class="image-row">
        <label class="image-field">Image <select id="imageList" class="image-list" aria-label="${tr('Image queue')}" data-no-i18n></select></label>
        <button class="btn" id="imageOcr">Read text (OCR)</button>
        <button class="btn" id="imageReRead">Re-read regions</button>
      </div>
      <div class="image-row">
        <label class="image-field">Zoom <input id="imageZoom" type="range" min="10" max="250" value="45"></label>
        <button class="btn" id="imageFit">Fit to width</button>
        <label class="image-field">Compare <select id="imageView"><option value="export">Result</option><option value="clean" hidden>Clean background (G’MIC)</option><option value="mask">Mask</option><option value="difference">Differences</option></select></label>
      </div>
      <div class="image-frames">
        <figure><figcaption>Original</figcaption><div class="image-frame"><span class="image-empty">No image selected</span><img id="imageOriginal" alt="Original image"></div></figure>
        <figure><figcaption>Translated preview</figcaption><div class="image-frame"><span class="image-empty">No preview yet</span><img id="imagePreview" alt="Translated preview"></div></figure>
        <figure id="imagePreviousFigure" hidden><figcaption>Previous result</figcaption><div class="image-frame"><span class="image-empty">No previous result</span><img id="imagePrevious" alt="Previous result"></div></figure>
      </div>
      <div id="imageRegions"></div>
      <div class="image-row">
        <button class="btn" id="imageAddRegion">Add region</button>
        <button class="btn" id="imageRender">Redo preview</button>
        <button class="btn" id="imageExport">Export PNG</button>
      </div>
    </section>
    <section class="image-card">
      <h2>3. Apply to the game</h2>
      <label class="image-check"><input type="checkbox" id="imageApproved"> I checked the preview and the background</label>
      <div class="image-row">
        <button class="btn pri" id="imageApply">Apply to game</button>
        <button class="btn" id="imageRestore">Revert image</button>
      </div>
    </section>
    <details class="image-card">
      <summary>Evidence (optional)</summary>
      <div class="image-row">
        <input id="imageEvidencePath" type="text" aria-label="Evidence file" placeholder="Path to a JSON trace or a previous PNG">
        <button class="btn" id="imageImportTrace">Link trace to game</button>
        <button class="btn" id="imageImportPrevious">Compare previous PNG</button>
      </div>
      <p id="imageEvidence" class="image-status" data-no-i18n></p>
    </details>`;
  const get = id => panel.querySelector('#' + id);
  const api = (action, params = {}) => rpc('imageTranslation', { action, ...params });
  const status = get('imageStatus');
  const queue = get('imageList');
  const game = get('imageGame');
  game.replaceChildren(...gameOptions());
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
    get('imageQueueStatus').textContent = [tr(progress.phase), progress.found + ' ' + tr('found'), analyzed + ' ' + tr('analyzed'),
      ...Object.entries(counts).map(([state, n]) => (names[state] || state) + ': ' + n)].join(' · ');
  }
  let highlighted = null;
  const names = Object.fromEntries(Object.entries({ PENDING: 'Pending', REVIEW: 'Review', PREVIEW: 'Preview', IGNORED: 'Ignored',
    BLOCKED: 'Blocked', UNSUPPORTED: 'Unsupported format', NO_TEXT_DETECTED: 'No text found',
    DUPLICATE: 'Duplicate', APPLIED: 'Applied', RESTORED: 'Restored' }).map(([state, label]) => [state, tr(label)]));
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
    field('box', tr('Region x, y, width, height'), row.box.join(', '));
    field('original', tr('Recognized text'), row.original);
    field('translation', tr('Translation'), row.translation);
    const orientation = document.createElement('select');
    orientation.name = 'orientation';
    orientation.setAttribute('aria-label', tr('Fix orientation'));
    for (const [value, label] of [['normal','No transformation'], ['90','Rotate 90° left'],
      ['180','Rotate 180°'], ['270','Rotate 90° right'], ['mirror','Unmirror']]) {
      orientation.add(new Option(tr(label), value));
    }
    orientation.value = row.orientation || 'normal';
    container.append(orientation);
    const reconstruction = document.createElement('select');
    reconstruction.name = 'reconstruction';
    reconstruction.setAttribute('aria-label', tr('Background reconstruction'));
    reconstruction.add(new Option(tr('Standard fill'), 'telea'));
    reconstruction.add(new Option(tr('Rebuild background edges'), 'edges'));
    reconstruction.add(new Option(tr('Rebuild texture (G’MIC)'), 'patches'));
    reconstruction.value = row.reconstruction || 'telea';
    container.append(reconstruction);
    const style = document.createElement('select');
    style.name = 'style';
    style.setAttribute('aria-label', tr('Region style'));
    style.add(new Option(tr('Plain text'), 'text'));
    style.add(new Option(tr('Title art (separate lines with |)'), 'title-card'));
    style.value = row.style || 'text';
    container.append(style);
    container.onfocusin = () => {
      const values = container.querySelector('[name=box]').value.split(',').map(Number);
      highlighted = values.length === 4 && values.every(Number.isFinite) ? values : null;
      zoom();
    };
    const ignore = document.createElement('label');
    ignore.append(field('ignore', tr('Ignore region'), '', 'checkbox'), ' ' + tr('Ignore'));
    ignore.firstChild.checked = Boolean(row.ignore);
    container.append(ignore);
    const confidence = document.createElement('span');
    confidence.textContent = row.confidence == null ? tr('Manual region') : 'OCR ' + Math.round(row.confidence * 100) + '%';
    if (row.alternateOrigins?.length) confidence.textContent += ' · ' + tr('This text is also drawn in the scene. Review its origin.');
    if (row.structuredCandidates?.length) confidence.textContent += ' · ' + tr('Possible source:') + ' ' + row.structuredCandidates.map(entry => entry.file + ' ' + entry.category).join(', ');
    if (row.preferStructuredReview) confidence.textContent += ' · ' + tr('Check the structured source first.');
    container.append(confidence);
    editor.append(container);
  }
  function drawQueue() {
    queue.replaceChildren(new Option(rows.length ? tr('Select an image') : tr('Open a folder or game first'), ''), ...rows.map(row =>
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
      ? tr('PNG written. Open the game from this folder to check it.')
      : row.state === 'RESTORED'
        ? tr('The original PNG is back in this folder.')
        : row.state === 'PREVIEW'
          ? tr('Preview ready. Compare it with the original, approve it, and apply it to change the game.')
          : row.warning;
    status.textContent = [names[row.state], row.reason, detail].filter(Boolean).join(' · ');
    get('imageEvidence').textContent = [
      row.staticSources?.length ? tr('References:') + ' ' + row.staticSources.join(', ') : '',
      ...(row.loads || []).map(load => tr('Scene') + ' ' + load.scene + (load.stack?.[0] ? ' · ' + load.stack[0].trim() : '')),
      row.traceHash ? tr('Trace SHA-256:') + ' ' + row.traceHash : ''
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
      status.textContent = tr('Please wait…');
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
    status.textContent = rows.length + ' ' + tr('images.') + ' ' + Object.entries(counts).map(([state, items]) =>
      (names[state] || state) + ': ' + items.length).join(' · ');
    if (rows.length === 1) await show(rows[0]);
  }
  const requireImage = () => {
    if (!selected || !selected.sha256 || selected.state === 'DUPLICATE') throw new Error(tr('Select an available PNG.'));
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
  run('imageScan', () => { if (!game.value) throw new Error(tr('Choose a game.')); return list({ gameKey: game.value }); });
  run('imageImportTrace', async () => {
    await api('importTrace', { gameKey: game.value, evidencePath: get('imageEvidencePath').value });
    await list({ gameKey: game.value });
  });
  run('imageImportPrevious', async () => update(await api('importPrevious',
    { id: requireImage(), evidencePath: get('imageEvidencePath').value })));
  run('imageQueueRun', async () => {
    if (!activeInput) throw new Error(tr('Open a folder or game first.'));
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
    status.textContent = tr('Queue running.');
  });
  run('imageQueuePause', async () => {
    if (activeInput) await api('cancelQueue', activeInput);
    status.textContent = tr('Pause requested. The batch in progress will be saved.');
  });
  run('imageOcr', async () => update(await api('analyze', { id: requireImage() })));
  run('imageReRead', async () => {
    const active = Array.from(editor.children).filter(node => !node.querySelector('[name=ignore]').checked);
    const boxes = active.map(node => node.querySelector('[name=box]').value.split(',').map(Number));
    const orientations = active.map(node => node.querySelector('[name=orientation]').value);
    await update(await api('recognizeRegions', { id: requireImage(), boxes, orientations }));
  });
  run('imageAddRegion', async () => { requireImage(); region(); status.textContent = tr('Enter the coordinates in pixels.'); });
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
    status.textContent = tr('PNG exported to your downloads.');
  });
  run('imageApply', async () => {
    if (!get('imageApproved').checked) throw new Error(tr('Check and approve the preview before applying it.'));
    await update(await api('apply', { id: requireImage(), previewHash: selected.previewHash }));
  });
  run('imageRestore', async () => update(await api('restore', { id: requireImage() })));
};
