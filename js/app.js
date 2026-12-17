(function () {
  'use strict';
  const R = window.Recipe, U = window.CameraUSB, T = window.T;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = {
    get(k, d) { try { return JSON.parse(localStorage.getItem('dialc.' + k) ?? localStorage.getItem('klisza.' + k)) ?? d; } catch (_) { return d; } },
    set(k, v) { try { localStorage.setItem('dialc.' + k, JSON.stringify(v)); return true; } catch (_) { return false; } },
  };
  const toast = (t) => { const e = $('toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('on'), 2600); };
  // PODGLAD: wersja w panelu claude.ai, gdzie przeglądarka blokuje kamerę, USB i zwykłe pobieranie plików.
  const PREVIEW = !!window.PODGLAD;
  const download = (blob, name) => {
    if (PREVIEW) { (async () => { try { const d = await window.claude.use('downloads'); if (!d) throw 0; await d.save({ filename: name, data: blob }); } catch (_) { toast(T('Nie zapisano pliku')); } })(); return; } const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 20000); };
  const stamp = () => new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  const fileName = (s) => s.replace(/ł/g, 'l').replace(/Ł/g, 'L').normalize('NFD').replace(/[^A-Za-z0-9 _-]/g, '').trim().replace(/\s+/g, '-') || 'photo';

  let mine = store.get('receptury', []).map((r) => ({ ...R.clean(r), id: r.id }));
  let cur = { ...R.PRESETS[1] }, ev = 0, peek = false, split = null;

  /* ---------- zdjęcie i kamera ---------- */
  let engine = null, photo = null, stream = null, raf = 0;
  try { engine = new window.Engine($('view')); } catch (e) { $('credit').textContent = T('Ta przeglądarka nie uruchamia WebGL2, więc podgląd zdjęcia nie zadziała.'); }

  const fit = (w, h, max) => { const k = Math.min(1, max / Math.max(w, h)); return [Math.round(w * k), Math.round(h * k)]; };
  function draw() {
    if (!engine || !engine.w) return;
    const box = $('frame'), dpr = Math.min(2, window.devicePixelRatio || 1), pad = matchMedia('(max-width:900px)').matches ? 14 : 24, k = Math.min((box.clientWidth - pad) / engine.w, (box.clientHeight - pad) / engine.h) * dpr;
    const [w, h] = [Math.max(1, Math.round(engine.w * k)), Math.max(1, Math.round(engine.h * k))];
    $('view').style.width = w / dpr + pad + 'px'; $('view').style.height = h / dpr + pad + 'px';
    engine.render(cur, { width: w, height: h, ev, original: peek, split, seed: stream ? Math.random() * 90 : 7 });
    drawSplit(w / dpr, h / dpr, pad / 2);
  }
  function drawSplit(w, h, m) {
    const s = $('split'), v = $('view'); s.hidden = split === null || peek; if (s.hidden) return;
    s.style.cssText = `left:${v.offsetLeft + m}px;top:${v.offsetTop + m}px;width:${w}px;height:${h}px;--at:${split * 100}%`;
    s.setAttribute('aria-valuenow', Math.round(split * 100)); $('splitName').textContent = cur.name;
  }
  let queued = false;
  window.addEventListener('resize', () => redraw());
  const redraw = () => { if (!queued && !stream) { queued = true; requestAnimationFrame(() => { queued = false; draw(); }); } };

  // RAW: najpierw szybki podgląd, potem w tle pełna rozdzielczość. Telefon zostaje przy połowie, bo całość nie mieści się w pamięci.
  let stopRaw = null;
  const note = (t) => { $('rawInfo').textContent = t; $('rawInfo').hidden = !t; };
  async function loadRaw(file) {
    if (stopRaw) stopRaw(); let first = true, done; const ready = new Promise((ok) => { done = ok; }), id = {}; loadRaw.id = id;
    stopCam(); $('credit').hidden = true; note(T('Wywołuję RAW…'));
    const buf = await file.arrayBuffer(); if (loadRaw.id !== id) return;
    const full = !matchMedia('(pointer:coarse)').matches && engine.max >= 6400;
    const fallback = async (e) => { done(); if (loadRaw.id !== id) return; console.warn('RAW', e); if (!first) { note(''); return; } const j = window.Raw.embedded(buf); note(''); if (j) { await loadPhoto(j); toast(T('Nie udało się wywołać RAW. Pokazuję JPG zapisany w tym pliku.')); } else toast(T('Nie mogę otworzyć tego pliku. Użyj JPG, PNG albo RAF z aparatu Fujifilm.')); };
    const stop = window.Raw.develop(buf, full, (s, last) => {
      if (loadRaw.id !== id) return; photo = { c: s, w: s.w, h: s.h, ready };
      if (!stream) { engine.setSource(s, s.w, s.h); draw(); if (first) thumbs(s, s.w, s.h); } first = false;
      note(last ? T('RAW, {0}, {1} × {2}', s.model, s.w, s.h) : T('Podgląd RAW. Pełna rozdzielczość za chwilę…')); if (last) done();
    }, fallback);
    stopRaw = () => { stop(); done(); };
  }

  async function loadPhoto(blob, sample) {
    if (!engine) return;
    if (window.Raw.is(blob)) return loadRaw(blob);
    if (stopRaw) { stopRaw(); stopRaw = null; } loadRaw.id = null; note('');
    const url = URL.createObjectURL(blob), img = new Image();
    try { img.src = url; await img.decode(); } catch (_) { URL.revokeObjectURL(url); toast(T('Nie mogę otworzyć tego pliku. Użyj JPG, PNG albo RAF z aparatu Fujifilm.')); return; }
    stopCam();
    // Safari na iPhonie nie tworzy płócien większych niż ok. 16 mln pikseli
    const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    let [w, h] = fit(img.naturalWidth, img.naturalHeight, engine.max);
    const cap = ios ? 16e6 : 50e6; if (w * h > cap) { const k = Math.sqrt(cap / (w * h)); w = Math.floor(w * k); h = Math.floor(h * k); }
    const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(img, 0, 0, w, h);
    URL.revokeObjectURL(url);
    photo = { c, w, h }; engine.setSource(c, w, h); $('credit').hidden = !sample; draw(); thumbs(c, w, h);
  }

  async function startCam() {
    if (!engine) return;
    if (!navigator.mediaDevices) { toast(T('Kamera działa tylko przez https albo localhost.')); return; }
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1440 } } }); }
    catch (e) { toast(e.name === 'NotAllowedError' ? T('Brak zgody na kamerę. Włącz ją w ustawieniach strony.') : T('Nie znalazłem kamery.')); return; }
    const v = $('video'); v.hidden = false; v.srcObject = stream; await v.play();
    $('camBtn').textContent = T('Wyłącz kamerę'); $('camBtn').classList.add('on'); $('shutter').hidden = false; $('credit').hidden = true; $('saveBtn').disabled = true;
    let last = 0;
    const loop = (now) => { if (!stream) return; if (v.videoWidth) { engine.setSource(v, v.videoWidth, v.videoHeight); draw(); if (now - last > 1500) { last = now; thumbs(v, v.videoWidth, v.videoHeight); } } raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);
  }
  function stopCam() {
    if (!stream) return;
    cancelAnimationFrame(raf); stream.getTracks().forEach((t) => t.stop()); stream = null; $('video').srcObject = null; $('video').hidden = true;
    $('camBtn').textContent = T('Kamera'); $('camBtn').classList.remove('on'); $('shutter').hidden = true; $('saveBtn').disabled = false;
  }
  async function shoot() {
    const v = $('video'), tr = stream.getVideoTracks()[0]; $('shutter').disabled = true;
    let blob = null;
    if (window.ImageCapture) try { blob = await Promise.race([new ImageCapture(tr).takePhoto(), new Promise((_, n) => setTimeout(n, 4000))]); } catch (_) {}
    if (!blob) { const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight; c.getContext('2d').drawImage(v, 0, 0); blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.95)); }
    $('shutter').disabled = false; await loadPhoto(blob);
  }
  async function savePhoto() {
    if (!photo) return;
    if (photo.ready) { let late = true; photo.ready.then(() => { late = false; }); await Promise.resolve(); if (late) { $('saveBtn').disabled = true; toast(T('Kończę wywoływać RAW, zaraz zapiszę.')); await photo.ready; $('saveBtn').disabled = !!stream; if (stream) return; } }
    engine.render(cur, { width: photo.w, height: photo.h, ev });
    const blob = await new Promise((r) => $('view').toBlob(r, 'image/jpeg', 0.94)); draw();
    const name = fileName(cur.name) + '-' + stamp() + '.jpg', f = new File([blob], name, { type: 'image/jpeg' });
    if (matchMedia('(pointer:coarse)').matches && navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f] }); } catch (_) {} } else { download(blob, name); if (!PREVIEW) toast(T('Zapisano zdjęcie {0} × {1}', photo.w, photo.h)); }
  }

  $('openBtn').onclick = () => $('file').click();
  $('file').onchange = (e) => { if (e.target.files[0]) loadPhoto(e.target.files[0]); e.target.value = ''; };
  $('camBtn').onclick = () => { if (stream) { stopCam(); if (photo) { engine.setSource(photo.c, photo.w, photo.h); thumbs(photo.c, photo.w, photo.h); } draw(); } else startCam(); };
  $('shutter').onclick = shoot; $('saveBtn').onclick = savePhoto;
  const setPeek = (on) => { peek = on; $('peekBtn').classList.toggle('on', on); redraw(); };
  $('peekBtn').onpointerdown = (e) => { e.target.setPointerCapture(e.pointerId); setPeek(true); };
  $('peekBtn').onpointerup = $('peekBtn').onpointercancel = () => setPeek(false);
  $('peekBtn').onkeydown = (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); setPeek(true); } };
  $('peekBtn').onkeyup = $('peekBtn').onblur = () => setPeek(false);

  // Podział: ciągnięcie w dowolnym miejscu zdjęcia przesuwa linię. Bez podziału przytrzymanie pokazuje oryginał.
  const setSplit = (v) => { split = v === null ? null : Math.max(0, Math.min(1, v)); redraw(); };
  const splitAt = (e) => { const r = $('split').getBoundingClientRect(); if (r.width) setSplit((e.clientX - r.left) / r.width); };
  let drag = false;
  $('splitBtn').onclick = () => { const on = split === null; $('splitBtn').classList.toggle('on', on); $('splitBtn').setAttribute('aria-pressed', on); $('view').classList.toggle('cut', on); setSplit(on ? 0.5 : null); };
  $('split').onkeydown = (e) => { const d = { ArrowLeft: -0.05, ArrowDown: -0.05, ArrowRight: 0.05, ArrowUp: 0.05, Home: -1, End: 1 }[e.key]; if (d) { e.preventDefault(); setSplit(split + d); } };
  $('view').onpointerdown = (e) => { if (e.button !== 0) return; $('view').setPointerCapture(e.pointerId); if (split === null) setPeek(true); else { drag = true; splitAt(e); } };
  $('view').onpointermove = (e) => { if (drag) splitAt(e); };
  $('view').onpointerup = $('view').onpointercancel = () => { drag = false; setPeek(false); };
  $('view').oncontextmenu = (e) => { if (peek || drag) e.preventDefault(); };
  const dark = (on) => { document.documentElement.toggleAttribute('data-dark', on); $('darkBtn').setAttribute('aria-pressed', on); document.querySelector('meta[name=theme-color]').content = on ? '#13233f' : '#e6edf7'; };
  dark(store.get('ciemno', false)); $('darkBtn').onclick = () => { const on = !document.documentElement.hasAttribute('data-dark'); store.set('ciemno', on); dark(on); };

  const stage = $('stage');
  for (const t of ['dragenter', 'dragover']) stage.addEventListener(t, (e) => { e.preventDefault(); stage.classList.add('over'); });
  for (const t of ['dragleave', 'drop']) stage.addEventListener(t, (e) => { e.preventDefault(); stage.classList.remove('over'); });
  stage.addEventListener('drop', (e) => { const f = e.dataTransfer.files[0]; if (f) loadPhoto(f); });

  /* ---------- pasek filmu ---------- */
  // Pudełko każdego filmu to jeden odcień w czterech jasnościach: [barwa, nasycenie].
  const HUE = { 1: [245, 1], 2: [352, 1.25], 3: [12, 0.85], 4: [168, 0.9], 5: [208, 0.6], 11: [228, 0.95], 16: [188, 0.85], 17: [302, 1.05], 18: [235, 0.22], 19: [48, 1], 20: [274, 1.1], 10: [62, 0.65] };
  const colors = (sim) => {
    const [h, c] = HUE[sim] || [255, 0.06], f = { 7: 95, 13: 95, 8: 18, 14: 18, 9: 155, 15: 155 }[sim], L = sim >= 12 && sim <= 15 ? 0.24 : 0.43;
    const o = (l, ch, hh) => `oklch(${l} ${(ch * c).toFixed(3)} ${hh % 360})`;
    return ['#fff', o(L, 0.115, h), f ? `oklch(0.68 0.17 ${f})` : o(L + 0.15, 0.14, h + 10), o(L + 0.3, 0.12, h + 20), o(0.91, 0.05, h + 30)];
  };
  const vars = (sim) => colors(sim).map((c, i) => `--c${i}:${c}`).join(';');

  const strip = $('strip');
  const all = () => [...R.PRESETS, ...mine];
  const at = () => Math.max(0, all().findIndex((r) => r.id === cur.id));
  const CIRCLE = '<svg viewBox="0 0 166 115" aria-hidden="true"><path pathLength="1" d="M30 9C75 1 140 3 157 22c10 20 4 66-12 80-30 12-104 13-131 3C1 88 2 34 14 17 25 6 62 5 104 7"/></svg>';
  function drawDial() {
    const cell = (r, i) => `<button class="cell" role="option" tabindex="-1" data-i="${i}" aria-selected="${r.id === cur.id}"><canvas width="292" height="194"></canvas>${CIRCLE}<span>${i + 1}&ensp;${esc(r.name)}</span></button>`;
    const n = R.PRESETS.length, a = all();
    strip.innerHTML = a.slice(0, n).map(cell).join('') + (mine.length ? '<div class="sep" aria-hidden="true"></div>' : '') + a.slice(n).map((r, i) => cell(r, i + n)).join('');
    thumbs(); turn(at(), true);
  }
  function turn(i, jump) {
    strip.querySelectorAll('.cell').forEach((b, k) => b.setAttribute('aria-selected', k === i));
    const c = strip.querySelector(`[data-i="${i}"]`); if (c) strip.scrollTo({ left: c.offsetLeft - (strip.clientWidth - c.offsetWidth) / 2, behavior: jump || matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
  }
  function pick(i) { const a = all(); i = Math.max(0, Math.min(a.length - 1, i)); if (a[i].id !== cur.id) { cur = { ...a[i] }; drawRecipe(); redraw(); } turn(i); }

  // Miniatury to prawdziwy podgląd Twojego zdjęcia w każdym stylu.
  let mini = null, miniSrc = null, miniRaw = false;
  function thumbs(src, w, h) {
    if (!engine) return;
    try {
      if (!mini) mini = new window.Engine(document.createElement('canvas'));
      if (src) {
        if (src.data) { miniSrc = null; const s = window.Raw.cover(src, 292, 194); mini.setSource(s, 292, 194); miniRaw = true; } else {
        miniRaw = false; const c = miniSrc || (miniSrc = document.createElement('canvas')); c.width = 292; c.height = 194;
        const k = Math.max(292 / w, 194 / h); c.getContext('2d').drawImage(src, (292 - w * k) / 2, (194 - h * k) / 2, w * k, h * k); mini.setSource(c, 292, 194); }
      }
      if (!miniSrc && !miniRaw) return;
      const a = all(); strip.querySelectorAll('.cell').forEach((b) => { const r = a[b.dataset.i]; mini.render({ ...r, grain: 1 }, { width: 292, height: 194 }); b.querySelector('canvas').getContext('2d').drawImage(mini.cv, 0, 0); });
    } catch (_) {}
  }
  let g = null;
  strip.addEventListener('click', (e) => { const b = e.target.closest('.cell'); if (b && !(g && g.moved)) pick(Number(b.dataset.i)); });
  strip.addEventListener('pointerdown', (e) => { g = e.pointerType === 'mouse' ? { x: e.clientX, s: strip.scrollLeft, moved: false } : null; });
  window.addEventListener('pointermove', (e) => { if (!g || !e.buttons) return; const d = e.clientX - g.x; if (Math.abs(d) > 6) g.moved = true; if (g.moved) strip.scrollLeft = g.s - d; });
  strip.addEventListener('keydown', (e) => { const k = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (k) { e.preventDefault(); pick(at() + k); } });
  strip.addEventListener('wheel', (e) => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { e.preventDefault(); strip.scrollLeft += e.deltaY; } }, { passive: false });

  /* ---------- receptura ---------- */
  const isMine = () => mine.some((r) => r.id === cur.id);
  const short = (k) => ({ color: T('Nasycenie'), nr: T('Odszumianie') }[k] || R.LABELS[k]);
  const A0 = -135, A1 = 135;
  const angle = (k, v) => { const [lo, hi] = R.RANGES[k]; return A0 + ((v - lo) / (hi - lo)) * (A1 - A0); };
  function knobSvg(k) {
    const [lo, hi, st] = R.RANGES[k], v = cur[k], n = Math.round((hi - lo) / st); let t = '';
    for (let i = 0; i <= n; i++) { const x = lo + i * st, a = (angle(k, x) * Math.PI) / 180, zero = x === 0, big = zero || Number.isInteger(x), hit = v > 0 ? x > 0 && x <= v : x < 0 && x >= v; t += `<line class="t${zero ? ' z' : hit ? ' in' : ''}" x1="${50 + Math.sin(a) * 39}" y1="${48 - Math.cos(a) * 39}" x2="${50 + Math.sin(a) * (big ? 46 : 43)}" y2="${48 - Math.cos(a) * (big ? 46 : 43)}"/>`; }
    let rim = ''; for (let i = 0; i < 40; i++) rim += `<rect x="49.1" y="15.6" width="1.8" height="5" transform="rotate(${i * 9} 50 48)" fill="#000" opacity=".55"/>`;
    return `${t}<g class="cap"><circle cx="50" cy="48" r="32" fill="url(#capg)"/></g><g transform="rotate(${angle(k, v)} 50 48)">${rim}<circle cx="50" cy="48" r="25.5" fill="url(#capt)"/><rect x="48.2" y="24.5" width="3.6" height="13" rx="1.8" fill="#fff"/></g>`;
  }
  const knob = (k, off) => { const [lo, hi] = R.RANGES[k]; return `<div class="knob" role="slider" tabindex="${off ? -1 : 0}" data-knob="${k}" aria-label="${short(k)}" aria-valuemin="${lo}" aria-valuemax="${hi}" aria-valuenow="${cur[k]}" aria-valuetext="${R.show(k, cur)}" aria-disabled="${!!off}"><svg viewBox="0 0 100 92" aria-hidden="true">${knobSvg(k)}</svg><b>${R.show(k, cur)}</b><em>${short(k)}</em></div>`; };
  const seg = (k, opts, off) => `<div class="line${off ? ' off' : ''}"><span id="l-${k}">${{ cc: 'Color Chrome', fxb: 'CC FX Blue', dr: T('Dynamika') }[k]}</span><div class="seg" role="group" aria-labelledby="l-${k}">${opts.map(([v, t]) => `<button data-k="${k}" data-v="${v}" aria-pressed="${cur[k] === v}"${off ? ' disabled' : ''}>${t}</button>`).join('')}</div></div>`;
  const opts = (k, map) => Object.entries(map).map(([v, t]) => `<option value="${v}"${Number(v) === cur[k] ? ' selected' : ''}>${t}</option>`).join('');
  const GR = () => ({ 1: T('Brak'), 2: T('Słabe drobne'), 3: T('Mocne drobne'), 4: T('Słabe duże'), 5: T('Mocne duże') });
  function drawRecipe() {
    const m = R.MONO.has(cur.sim), el = $('recipe'), y = el.scrollTop, lv = [[0, T('Brak')], [1, T('Słabo')], [2, T('Mocno')]];
    el.innerHTML = `
      <svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs><linearGradient id="capg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--cap1)"/><stop offset="1" stop-color="var(--cap2)"/></linearGradient><linearGradient id="capt" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="var(--capa)"/><stop offset="1" stop-color="var(--capb)"/></linearGradient></defs></svg>
      <div class="box" id="box" style="${vars(cur.sim)}"><i></i><input class="name" type="text" id="f-name" maxlength="40" aria-label="${T('Nazwa receptury')}" value="${esc(cur.name)}"><label class="sim"><small>${T('Symulacja filmu')}</small><select data-k="sim" id="f-sim">${opts('sim', R.SIMS)}</select></label></div>
      <div class="acts"><button class="btn solid" id="keep">${isMine() ? T('Zapisz zmiany') : T('Zapisz jako moją')}</button><button class="btn" id="copy">${T('Kopiuj tekst')}</button><button class="btn" id="fs">${T('Ściąga do FS')}</button>${isMine() ? `<button class="btn" id="del">${T('Usuń')}</button>` : ''}</div>
      <h2>${T('Tony i faktura')}</h2><div class="knobs">${knob('hi')}${knob('sh')}${knob('color', m)}${knob('clarity')}${knob('sharp')}${knob('nr')}</div>
      <p class="hint" style="margin:14px 0 0">${T('Przeciągnij pokrętło w bok. Podwójne kliknięcie ustawia zero.')}</p>
      <h2>${T('Światło i kolor')}</h2>${seg('dr', [[100, 'DR100'], [200, 'DR200'], [400, 'DR400']])}${seg('cc', lv, m)}${seg('fxb', lv, m)}
      <h2>${T('Balans bieli')}</h2><select class="sel" data-k="wb" id="f-wb" aria-label="${T('Tryb balansu bieli')}">${opts('wb', R.WB)}</select>
      ${cur.wb === 0x8007 ? `<div class="kel"><label for="f-kelvin"><span>${T('Temperatura')}</span><b id="o-kelvin">${R.show('kelvin', cur)}</b></label><input type="range" id="f-kelvin" data-k="kelvin" min="2500" max="10000" step="50" value="${cur.kelvin}"></div>` : ''}
      <div class="wb"><div class="pad" id="pad" aria-hidden="true"><i></i></div><div>${['r', 'b'].map((k) => `<div class="step" role="group" aria-label="${R.LABELS[k]}"><span>${{ r: T('Czerwień'), b: T('Błękit') }[k]}</span><button data-step="${k}" data-d="-1" aria-label="${T('Mniej')}">−</button><b id="o-${k}">${R.show(k, cur)}</b><button data-step="${k}" data-d="1" aria-label="${T('Więcej')}">+</button></div>`).join('')}<button class="btn wide" id="pad0" title="${T('Ustaw przesunięcie barwowe na zero')}">${T('Wyzeruj')}</button></div></div>
      <h2>${T('Ziarno')}</h2><div class="grains">${Object.entries(GR()).map(([v, t]) => `<button data-k="grain" data-v="${v}" aria-pressed="${cur.grain === Number(v)}"><canvas width="96" height="96"></canvas>${t}</button>`).join('')}</div>
      <h2>${T('Ekspozycja podglądu')}</h2><div class="kel" style="margin-top:0"><label for="f-ev"><span class="hint">${T('Nie trafia do aparatu')}</span><b id="o-ev">${R.sgn(ev)}</b></label></div><input type="range" id="f-ev" min="-2" max="2" step="0.1" value="${ev}">
      <details style="margin-top:22px"><summary>${T('Przenoszenie moich receptur')}</summary><div class="acts" style="margin-top:0"><button class="btn" id="exp">${T('Zapisz do pliku')}</button><button class="btn" id="imp">${T('Wczytaj z pliku')}</button><input type="file" id="impf" accept=".json,application/json" hidden></div></details>
      <p class="hint" style="margin-top:14px">${T('Podgląd naśladuje charakter filmu. Dokładne kolory daje dopiero procesor aparatu.')}</p><p class="hint">${T('Projekt niezależny, niepowiązany z FUJIFILM Corporation.')}</p><div class="acts"><button class="btn" data-ui="lang">${T.lang === 'pl' ? 'English' : 'Polski'}</button><button class="btn" data-ui="dark">${T('Jasne lub ciemne tło')}</button></div>`;
    drawGrain(); drawPad(); el.scrollTop = y;
  }
  function drawGrain() {
    const amp = [0, 0, 26, 48, 28, 54];
    $('recipe').querySelectorAll('.grains button').forEach((b) => {
      const v = Number(b.dataset.v), z = v >= 4 ? 3 : 1.6, n = Math.ceil(96 / z), s = document.createElement('canvas'); s.width = s.height = n;
      const x = s.getContext('2d'), d = x.createImageData(n, n); let q = 41 * v;
      for (let i = 0; i < d.data.length; i += 4) { q = (q * 16807) % 2147483647; const base = 196 - 92 * (Math.floor(i / 4 / n) / n), p = base + (q / 2147483647 - 0.5) * 2 * amp[v]; d.data[i] = d.data[i + 1] = d.data[i + 2] = p; d.data[i + 3] = 255; }
      x.putImageData(d, 0, 0); const c = b.querySelector('canvas').getContext('2d'); c.imageSmoothingEnabled = z > 2; c.drawImage(s, 0, 0, 96, 96);
    });
  }
  function drawPad() { const i = $('pad').firstElementChild; i.style.left = ((cur.r + 9.5) / 19) * 100 + '%'; i.style.top = ((9.5 - cur.b) / 19) * 100 + '%'; $('o-r').textContent = R.show('r', cur); $('o-b').textContent = R.show('b', cur); $('pad0').disabled = !cur.r && !cur.b; }
  const padZero = () => { cur.r = cur.b = 0; drawPad(); redraw(); };
  function setKnob(k, v) {
    const [lo, hi, st] = R.RANGES[k]; v = Math.max(lo, Math.min(hi, Math.round(v / st) * st)); if (v === cur[k]) return; cur[k] = v;
    const e = $('recipe').querySelector(`[data-knob="${k}"]`); e.querySelector('svg').innerHTML = knobSvg(k); e.querySelector('b').textContent = R.show(k, cur); e.setAttribute('aria-valuenow', v); e.setAttribute('aria-valuetext', R.show(k, cur)); redraw();
  }
  const pane = $('recipe'); let kd = null, pd = false;
  const padAt = (e) => { const b = $('pad').getBoundingClientRect(), f = (x) => Math.max(-9, Math.min(9, Math.floor(x * 19) - 9)); cur.r = f((e.clientX - b.left) / b.width); cur.b = -f((e.clientY - b.top) / b.height) || 0; drawPad(); redraw(); };
  pane.addEventListener('pointerdown', (e) => {
    const n = e.target.closest('[data-knob]');
    if (n && n.getAttribute('aria-disabled') !== 'true') { kd = { k: n.dataset.knob, x: e.clientX, y: e.clientY, v: cur[n.dataset.knob], mouse: e.pointerType === 'mouse' }; n.setPointerCapture(e.pointerId); n.focus({ preventScroll: true }); }
    const p = e.target.closest('#pad'); if (p) { pd = true; p.setPointerCapture(e.pointerId); padAt(e); }
  });
  pane.addEventListener('pointermove', (e) => { if (pd) padAt(e); if (!kd) return; const [lo, hi] = R.RANGES[kd.k], d = e.clientX - kd.x - (kd.mouse ? e.clientY - kd.y : 0); setKnob(kd.k, kd.v + (d / 150) * (hi - lo)); });
  for (const t of ['pointerup', 'pointercancel']) pane.addEventListener(t, () => { kd = null; pd = false; });
  pane.addEventListener('dblclick', (e) => { const n = e.target.closest('[data-knob]'); if (n && n.getAttribute('aria-disabled') !== 'true') setKnob(n.dataset.knob, 0); if (e.target.closest('#pad')) padZero(); });
  pane.addEventListener('click', (e) => { if (e.target.closest('#pad0')) padZero(); });
  pane.addEventListener('wheel', (e) => { const n = e.target.closest('[data-knob]'); if (n && n === document.activeElement) { e.preventDefault(); setKnob(n.dataset.knob, cur[n.dataset.knob] - Math.sign(e.deltaY) * R.RANGES[n.dataset.knob][2]); } }, { passive: false });
  pane.addEventListener('keydown', (e) => {
    const n = e.target.closest('[data-knob]'); if (!n) return; const k = n.dataset.knob, [lo, hi, st] = R.RANGES[k];
    const v = { ArrowUp: cur[k] + st, ArrowRight: cur[k] + st, ArrowDown: cur[k] - st, ArrowLeft: cur[k] - st, Home: lo, End: hi, Delete: 0 }[e.key]; if (v !== undefined) { e.preventDefault(); setKnob(k, v); }
  });
  pane.addEventListener('input', (e) => {
    const t = e.target;
    if (t.id === 'f-name') { cur.name = t.value; return; }
    if (t.id === 'f-ev') { ev = Number(t.value); $('o-ev').textContent = R.sgn(ev); redraw(); return; }
    const k = t.dataset.k; if (!k) return;
    cur[k] = Number(t.value);
    if (t.tagName === 'SELECT') { drawRecipe(); $('f-' + k).focus({ preventScroll: true }); } else $('o-' + k).textContent = R.show(k, cur);
    redraw();
  });
  pane.addEventListener('click', async (e) => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.k) { cur[t.dataset.k] = Number(t.dataset.v); t.parentNode.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b === t)); redraw(); return; }
    if (t.dataset.step) { const k = t.dataset.step; cur[k] = Math.max(-9, Math.min(9, cur[k] + Number(t.dataset.d))); drawPad(); redraw(); return; }
    if (t.dataset.ui) { $(t.dataset.ui + 'Btn').click(); return; }
    if (t.id === 'keep') keep();
    if (t.id === 'fs') cheat();
    if (t.id === 'copy') { try { await navigator.clipboard.writeText(R.toText(cur)); toast(T('Skopiowano recepturę')); } catch (_) { toast(T('Przeglądarka nie pozwala kopiować')); } }
    if (t.id === 'del') { mine = mine.filter((r) => r.id !== cur.id); store.set('receptury', mine); cur = { ...R.PRESETS[0] }; drawDial(); drawRecipe(); redraw(); toast(T('Usunięto recepturę')); }
    if (t.id === 'exp') download(new Blob([JSON.stringify({ format: 'dialc-recipes', v: 1, recipes: mine }, null, 1)], { type: 'application/json' }), 'dial-c-recipes.json');
    if (t.id === 'imp') $('impf').click();
  });
  pane.addEventListener('change', async (e) => {
    if (e.target.id !== 'impf' || !e.target.files[0]) return;
    try { const j = JSON.parse(await e.target.files[0].text()); if (!Array.isArray(j.recipes)) throw 0; j.recipes.forEach((r) => mine.push({ ...R.clean(r), id: newId() })); store.set('receptury', mine); drawDial(); toast(T('Wczytano receptury: {0}', j.recipes.length)); } catch (_) { toast(T('To nie jest plik z recepturami z tej aplikacji')); }
  });
  // FS1–FS3: żadna znana komenda USB ich nie zapisuje, więc pokazujemy wartości do wpisania w aparacie.
  function cheat() {
    const r = R.clean(cur), d = $('dlg');
    const pl = T.lang === 'pl';
    d.innerHTML = `<h2>${T('„{0}” na pokrętle FS', esc(r.name))}</h2><ol><li>${T('W aparacie: USTAWIENIA JAKOŚCI OBRAZU, potem USTAWIENIE POKRĘTŁA SYMULACJI FILMU.<small>Menu po angielsku: IMAGE QUALITY SETTING, FILM SIMULATION DIAL SETTING</small>')}</li><li>${T('Wybierz FS1, FS2 albo FS3, ustaw film i włącz zapis receptury (po angielsku FS RECIPE).')}</li><li>${T('Przepisz wartości i zapisz przyciskiem DISP/BACK.')}</li></ol>
      <table>${R.menu(r).map(([k, v, kp, vp]) => `<tr><td>${pl ? `${kp}<small class="en">${k}</small>` : k}</td><td>${pl ? vp : v}</td></tr>`).join('')}</table><p class="hint">${T('FS1–FS3 trzeba wpisać ręcznie. Po kablu da się wgrać tylko sloty C.')}</p><div class="acts"><button class="btn solid" id="no">${T('Zamknij')}</button></div>`;
    $('no').onclick = () => d.close(); d.showModal();
  }
  const newId = () => 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  function keep() {
    const r = R.clean(cur);
    if (isMine()) { r.id = cur.id; mine = mine.map((x) => (x.id === r.id ? r : x)); }
    else { const base = R.PRESETS.find((p) => p.id === cur.id); if (base && r.name === base.name) r.name += ' 2'; r.id = newId(); mine.push(r); }
    cur = { ...r };
    toast(store.set('receptury', mine) ? T('Zapisano recepturę') : T('Przeglądarka nie pozwala zapisywać. Użyj „Zapisz do pliku”.'));
    drawDial(); drawRecipe();
  }
  function useRecipe(v, toKeep) { cur = { ...R.clean(v), id: newId() }; if (toKeep) { mine.push({ ...cur }); store.set('receptury', mine); } drawDial(); drawRecipe(); redraw(); }

  /* ---------- zakładki ---------- */
  const tabs = ['recipe', 'import', 'camera'];
  function tab(n) {
    const app = $('app'), was = app.dataset.tab; app.dataset.tab = n;
    tabs.forEach((t) => { $(t).hidden = t !== n; $('t-' + t).setAttribute('aria-selected', t === n); $('t-' + t).tabIndex = t === n ? 0 : -1; }); if (n === 'camera') drawCamera();
    // telefon: nowa zakładka zaczyna się od góry, a zdjęcie wraca razem z recepturą
    if (was !== n && matchMedia('(max-width:900px)').matches) window.scrollTo(0, n === 'recipe' ? 0 : Math.min(window.scrollY, $('stage').offsetHeight));
  }
  tabs.forEach((t, i) => { $('t-' + t).onclick = () => tab(t); $('t-' + t).onkeydown = (e) => { const d = { ArrowRight: 1, ArrowLeft: 2 }[e.key]; if (d) { const n = tabs[(i + d) % 3]; tab(n); $('t-' + n).focus(); } }; });

  /* ---------- screenshot ---------- */
  let worker = null, parsed = null;
  const say = (t) => { $('ocrStatus').textContent = t; };
  const script = (src) => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error('script')); document.head.append(s); });
  async function getWorker() {
    if (worker) return worker;
    // Po otwarciu pliku z dysku przeglądarka nie uruchomi lokalnych workerów, wtedy OCR pobieramy z jsDelivr.
    const local = PREVIEW || location.protocol.startsWith('http'), here = new URL('ocr/', location.href).href, cdn = 'https://cdn.jsdelivr.net/npm/';
    if (!window.Tesseract) await script(local ? here + 'tesseract.min.js' : cdn + 'tesseract.js@7.0.0/dist/tesseract.min.js');
    const opt = local ? { workerPath: here + 'worker.min.js', corePath: here + 'tesseract-core-simd-lstm.wasm.js', langPath: here.replace(/\/$/, '') } : { corePath: cdn + 'tesseract.js-core@7.0.0/tesseract-core-simd-lstm.wasm.js', langPath: cdn + '@tesseract.js-data/eng@1.0.0/4.0.0_best_int' };
    if (PREVIEW) {
      await script(here + 'eng.js');
      const data = Uint8Array.from(atob(window.ENG), (c) => c.charCodeAt(0));
      await new Promise((ok, no) => { const q = indexedDB.open('keyval-store'); q.onupgradeneeded = () => q.result.createObjectStore('keyval'); q.onerror = no; q.onsuccess = () => { const t = q.result.transaction('keyval', 'readwrite'); t.objectStore('keyval').put(data, './eng.traineddata'); t.oncomplete = () => { q.result.close(); ok(); }; t.onerror = no; }; });
    }
    worker = await window.Tesseract.createWorker('eng', 1, { ...opt, logger: (m) => { if (m.status === 'recognizing text') say(T('Czytam tekst: {0}%', Math.round(m.progress * 100))); } });
    await worker.setParameters({ tessedit_pageseg_mode: '6', preserve_interword_spaces: '1' });
    return worker;
  }
  async function prepare(blob) {
    const url = URL.createObjectURL(blob), img = new Image(); img.src = url; await img.decode(); URL.revokeObjectURL(url);
    const k = Math.min(3, Math.max(1, 1800 / img.naturalWidth)), kk = Math.min(k, 4200 / Math.max(img.naturalWidth, img.naturalHeight) || 1);
    const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * kk); c.height = Math.round(img.naturalHeight * kk);
    const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, c.width, c.height);
    const d = x.getImageData(0, 0, c.width, c.height), a = d.data; let sum = 0;
    for (let i = 0; i < a.length; i += 4) { const y = (a[i] * 77 + a[i + 1] * 150 + a[i + 2] * 29) >> 8; a[i] = y; sum += y; }
    const inv = sum / (a.length / 4) < 118; // ciemne tło: odwracamy, OCR lepiej czyta czarne na białym
    for (let i = 0; i < a.length; i += 4) { let y = inv ? 255 - a[i] : a[i]; y = Math.max(0, Math.min(255, (y - 128) * 1.35 + 140)); a[i] = a[i + 1] = a[i + 2] = y; }
    x.putImageData(d, 0, 0); return c;
  }
  async function readShot(blob) {
    tab('import'); say(T('Przygotowuję odczyt. Za pierwszym razem trwa to dłużej.'));
    try {
      const w = await getWorker(), c = await prepare(blob);
      let best = null;
      for (const mode of ['6', '4', '11']) { // różne układy strony; kończymy, gdy odczyt jest pełny
        await w.setParameters({ tessedit_pageseg_mode: mode });
        const { data } = await w.recognize(c), p = R.parse(data.text);
        if (!best || p.found > best.p.found) best = { text: data.text, p };
        if (p.found >= p.total) break;
      }
      $('ocrText').value = best.text.trim().replace(/\n{2,}/g, '\n');
      say(best.p.found ? '' : T('Nie znalazłem tu ustawień receptury. Przytnij zrzut do samej listy albo wklej tekst ręcznie.')); showParsed();
    } catch (e) { console.warn(e); say(T('Odczyt się nie uruchomił. Sprawdź internet albo wklej tekst receptury w pole niżej.')); }
  }
  function showParsed() {
    const p = (parsed = R.parse($('ocrText').value)), el = $('parsed');
    if (!p.found) { el.innerHTML = ''; return; }
    const full = R.clean(p.values), keys = ['sim', 'dr', 'hi', 'sh', 'clarity', 'color', 'cc', 'fxb', 'wb', 'kelvin', 'r', 'b', 'grain', 'sharp', 'nr'];
    const rows = keys.filter((k) => p.values[k] !== undefined || p.missing.includes(k)).map((k) => { const miss = p.values[k] === undefined; return `<tr class="${miss ? 'miss' : ''}"><td>${R.LABELS[k]}${p.notes[k] ? `<small>${p.notes[k]}</small>` : miss ? `<small>${T('Nie znaleziono, wstawię wartość domyślną.')}</small>` : ''}</td><td>${R.show(k, full)}</td></tr>`; }).join('');
    el.innerHTML = `<h2>${T('{0}: odczytano {1} z {2} ustawień', esc(full.name), p.found, p.total)}</h2>${p.general.map((g) => `<p class="note">${esc(g)}</p>`).join('')}<table>${rows}</table><p class="hint">${T('Porównaj znaki plus i minus z oryginałem, zanim zapiszesz.')}</p><button class="btn solid wide" id="use">${T('Dodaj do moich receptur')}</button>`;
    $('use').onclick = () => { useRecipe(parsed.values, true); tab('recipe'); toast(T('Dodano recepturę')); };
  }
  $('ocrText').addEventListener('input', () => { say(''); showParsed(); });
  $('shotBtn').onclick = () => $('shot').click();
  $('shot').onchange = (e) => { if (e.target.files[0]) readShot(e.target.files[0]); e.target.value = ''; };
  const drop = $('drop');
  for (const t of ['dragenter', 'dragover']) drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add('over'); });
  for (const t of ['dragleave', 'drop']) drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.remove('over'); });
  drop.addEventListener('drop', (e) => { if (e.dataTransfer.files[0]) readShot(e.dataTransfer.files[0]); });
  document.addEventListener('paste', (e) => { const f = [...(e.clipboardData?.files || [])].find((x) => x.type.startsWith('image/')); if (f) { e.preventDefault(); readShot(f); } });

  /* ---------- nowości: tylko tytuły i linki, treść zostaje u autora ---------- */
  function drawNews() {
    const N = window.NOWOSCI, list = N && Array.isArray(N.wpisy) ? N.wpisy.filter((x) => /^https:\/\/fujixweekly\.com\//.test(x.link)) : [];
    if (!list.length) return;
    const day = (d) => new Date(d).toLocaleDateString(T.locale(), { day: 'numeric', month: 'long' });
    $('news').innerHTML = `<h2>${T('Nowe receptury na Fuji X Weekly')}</h2><ul class="links">${list.slice(0, 8).map((x) => `<li><a href="${esc(x.link)}" target="_blank" rel="noopener">${esc(x.tytul)}<small>${day(x.data)}</small></a></li>`).join('')}<li><a href="https://fujixweekly.com/tag/most-popular/" target="_blank" rel="noopener">${T('Najpopularniejsze receptury')}<small>${T('Zestawienia autora strony')}</small></a></li></ul>
      <p class="hint">${T('Otwórz wpis, skopiuj ustawienia i wklej je wyżej. Sprawdź, czy receptura pasuje do Twojego aparatu. Lista z {0}.', day(N.pobrano))}</p>`;
  }
  drawNews();

  /* ---------- aparat ---------- */
  const log = []; const addLog = (t) => { log.push(new Date().toLocaleTimeString(T.locale()) + '  ' + t); if (log.length > 400) log.shift(); };
  let cam = null, info = null, snap = null, demo = false, busy = '', err = null, blocked = false;
  const isMac = /Mac/.test(navigator.platform) && navigator.maxTouchPoints < 2, isWin = /Win/.test(navigator.platform);
  const help = () => `
    <details${isMac ? ' open' : ''}><summary>Mac</summary><div><p>${T('macOS sam przejmuje każdy podłączony aparat. Zamknij Zdjęcia, Pobieranie obrazów i X RAW Studio. Jeśli to nie pomoże, uruchom w Terminalu, połącz się tutaj, a potem przerwij skrótem Control + C:')}</p><pre>while true; do pkill -9 -x ptpcamerad; sleep 0.3; done</pre></div></details>
    <details${isWin ? ' open' : ''}><summary>Windows</summary><div><p>${T('Windows nie wpuszcza Chrome do aparatu, dopóki nie zmienisz jego sterownika na WinUSB. Potrzebne są uprawnienia administratora. Bez nich użyj Maca.')}</p><ol><li>${T('Zrób kopię ustawień w Fujifilm Tether App. Po zmianie sterownika ten program może nie zobaczyć aparatu.')}</li><li>${T('Zostaw aparat podłączony i włączony, a inne programy do zdjęć zamknij. Uruchom Zadig (zadig.akeo.ie) i zaznacz Options, List All Devices.')}</li><li>${T('Wybierz z listy aparat. <b>Sprawdź, że pierwsza część USB ID to 04CB.</b> Inny numer to inne urządzenie, na przykład mysz lub klawiatura.')}</li><li>${T('Po prawej ustaw WinUSB i kliknij Replace Driver.')}</li><li>${T('Odłącz i podłącz aparat, potem kliknij tu „Połącz”.')}</li></ol><p class="note">${T('Inne programy mogą przestać widzieć aparat. Żeby to cofnąć, znajdź go w Menedżerze urządzeń, wybierz Odinstaluj urządzenie, zaznacz usunięcie sterownika i podłącz aparat ponownie.')}</p></div></details>`;
  function drawCamera() {
    const el = $('camera');
    const errBox = err ? `<p class="note bad">${esc(err)}</p>` : '';
    const diag = `<details><summary>${T('Dziennik połączenia')}</summary><div><pre id="logbox" style="max-height:180px;overflow:auto">${esc(log.slice(-60).join('\n') || T('Pusto'))}</pre><button class="btn" data-a="log">${T('Kopiuj dziennik')}</button></div></details>`;
    if (!cam || !cam.connected) {
      const usb = 'usb' in navigator && !PREVIEW;
      el.innerHTML = `${errBox}
        ${PREVIEW ? `<p class="note">${T('W tym podglądzie działa tylko aparat testowy. Prawdziwy podłączysz w pełnej wersji otwartej w Chrome na komputerze.')}</p>` : usb ? '' : `<p class="note">${T('Ta przeglądarka nie obsługuje USB. Otwórz stronę w Chrome lub Edge na komputerze. iPhone tego nie potrafi.')}</p>`}
        ${blocked && err ? help() : ''}<h2>${T('Podłącz aparat Fujifilm')}</h2>
        <ol><li>${T('Zacznij bez kabla, bo podłączony aparat może blokować menu. Naciśnij MENU/OK, otwórz zakładkę USTAWIENIA SIECI/USB i w TRYB POŁĄCZENIA wybierz <b>KONW. RAW/PRZYWR. KOPII USB</b>.<small>Menu po angielsku: NETWORK/USB SETTING, CONNECTION MODE, USB RAW CONV./BACKUP RESTORE</small>')}</li><li>${T('Tam też ustaw USTAWIENIA ZASILANIA/KOM. USB na <b>AUTOMATYCZNE</b>.<small>Menu po angielsku: USB POWER SUPPLY/COMM SETTING, AUTO</small>')}</li><li>${T('Wyłącz aparat, podłącz go kablem USB do przesyłania danych i włącz.')}</li><li>${T('Kliknij „Połącz” i wybierz aparat z listy.')}</li></ol>
        <button class="btn solid wide" data-a="connect"${usb && !busy ? '' : ' disabled'}>${busy || T('Połącz')}</button>
        <div class="acts"><button class="btn wide" data-a="demo"${busy ? ' disabled' : ''}>${T('Wypróbuj na aparacie testowym')}</button></div>
        <p class="hint" style="margin-top:8px">${T('Aparat testowy jest udawany. Pozwala przejść cały proces bez sprzętu.')}</p>
        ${blocked && err ? '' : `<h2>${T('Gdy nie chce się połączyć')}</h2>${help()}`}${diag}`;
      return;
    }
    const lvl = info.support;
    const lvlText = { tested: T('Autorzy otwartych projektów sprawdzili zapis na tym modelu. Z tą aplikacją nie był jeszcze testowany.'), likely: T('Ten sam typ aparatu co sprawdzone modele, ale z tą aplikacją nikt go jeszcze nie testował.'), readonly: T('Dla tego modelu działa tylko odczyt. Zapis jest zablokowany.') }[lvl];
    el.innerHTML = `${errBox}<h2><span class="lamp"></span>${esc(info.model)}${demo ? T(' (testowy)') : ''}</h2>
      <p>Firmware ${esc(info.fw)}. ${demo ? T('To symulacja, nic nie trafia do prawdziwego aparatu.') : lvlText}</p>
      ${busy ? `<p class="status" role="status">${esc(busy)}…</p>` : ''}
      ${U.hasFS(info.model) ? `<p class="note">${T('Sloty działają tylko z pokrętłem symulacji ustawionym na <b>C</b>. Pozycje FS1–FS3 są osobne i trzeba je wpisać ręcznie: zakładka Receptura, przycisk „Ściąga do FS”.')}</p>` : ''}${snap ? `<p class="hint">${T('Do wgrania jest wybrana receptura „{0}”.', esc(cur.name))}</p><ul class="slots">${snap.slots.map((s) => { const r = s.empty ? null : U.slotToRecipe(s); return `<li><div class="chip" style="${r ? vars(r.sim) : '--c0:var(--ink);--c1:var(--sunk);--c2:var(--sunk);--c3:var(--sunk);--c4:var(--sunk)'}">C${s.slot}</div><span>${s.empty ? T('Pusty slot') : esc(s.name || T('Bez nazwy'))}<small>${r ? esc(R.SIMS[r.sim]) + ', DR' + r.dr : ''}</small></span><div class="acts"><button class="btn" data-a="write" data-n="${s.slot}"${busy || lvl === 'readonly' ? ' disabled' : ''}>${T('Wgraj tutaj')}</button><button class="btn" data-a="take" data-n="${s.slot}"${busy || s.empty ? ' disabled' : ''}>${T('Pobierz')}</button></div></li>`; }).join('')}</ul>` : ''}
      <div class="acts"><button class="btn" data-a="backup"${snap && !busy ? '' : ' disabled'}>${T('Zapisz kopię slotów')}</button><button class="btn" data-a="restore"${busy || lvl === 'readonly' ? ' disabled' : ''}>${T('Przywróć z kopii')}</button><button class="btn" data-a="off"${busy ? ' disabled' : ''}>${T('Rozłącz')}</button></div>
      <input type="file" id="bakf" accept=".json,application/json" hidden><div style="height:18px"></div>${diag}`;
  }
  const setBusy = (t) => { busy = t; if (!$('camera').hidden) drawCamera(); };
  const explain = (e) => (e.kind === 'busy' && isWin ? T('Chrome widzi aparat, ale Windows nie oddaje mu połączenia. Ustawienia w aparacie są w porządku, został sterownik:') : e.kind === 'busy' ? T('Przeglądarka widzi aparat, ale coś innego trzyma połączenie. Ustawienia w aparacie są w porządku, zostało to:') : e.kind === 'mode' ? e.message + T(' Ustaw TRYB POŁĄCZENIA na KONW. RAW/PRZYWR. KOPII USB (USB RAW CONV./BACKUP RESTORE), potem wyłącz i włącz aparat.') : e.message || String(e));
  const saveBackup = (b) => { store.set('kopia', b); if (!demo) download(new Blob([JSON.stringify(b, null, 1)], { type: 'application/json' }), `dial-c-backup-${fileName(b.model)}-${stamp()}.json`); };

  async function connect(dev, isDemo) {
    err = null; demo = isDemo; cam = new U.FujiUSB(addLog); setBusy(T('Łączę'));
    try { info = await cam.connect(dev); snap = null; setBusy(T('Czytam sloty')); snap = await cam.readAll(); if (!snap.slots.every((s) => s.empty || s.complete)) err = T('Część ustawień nie dała się odczytać. Zapis będzie zablokowany, dopóki kopia nie będzie pełna.'); }
    catch (e) { addLog(T('Błąd: ') + e.message); err = explain(e); blocked = e.kind === 'busy'; if (cam.connected) await cam.disconnect(); }
    setBusy('');
  }
  function confirmWrite(n) {
    const s = snap.slots.find((x) => x.slot === n), r = R.clean(cur), old = s.empty ? null : U.slotToRecipe(s), d = $('dlg');
    const keys = ['sim', 'dr', 'hi', 'sh', 'clarity', 'color', 'cc', 'fxb', 'wb', ...(r.wb === 0x8007 ? ['kelvin'] : []), 'r', 'b', 'grain', 'sharp', 'nr'].filter((k) => !(R.MONO.has(r.sim) && ['color', 'cc', 'fxb', 'r', 'b'].includes(k)));
    const ch = keys.filter((k) => !old || old[k] !== r[k] || (k === 'kelvin' && old.wb !== r.wb));
    d.innerHTML = `<h2>${T('Wgrać „{0}” do C{1}?', esc(r.name), n)}</h2><p>${old ? T('Zastąpi „{0}”.', esc(s.name || T('Bez nazwy'))) : T('Slot jest pusty.')} ${T('W aparacie nazwa będzie brzmiała <b>{0}</b>.', esc(U.ascii(r.name)))}</p>
      ${ch.length ? `<table class="cmp"><thead><tr><th>${T('Co się zmieni')}</th>${old ? `<th>${T('Teraz')}</th>` : ''}<th>${T('Po wgraniu')}</th></tr></thead><tbody>${ch.map((k) => `<tr><td>${R.LABELS[k]}</td>${old ? `<td>${R.show(k, old)}</td>` : ''}<td>${R.show(k, r)}</td></tr>`).join('')}</tbody></table>` : `<p>${T('Ustawienia są już takie same, zmieni się najwyżej nazwa.')}</p>`}
      <p>${demo ? T('Najpierw zapiszę kopię wszystkich slotów. Smooth Skin i D-Range Priority zostaną wyłączone.') : T('Najpierw zapiszę kopię wszystkich slotów do pliku na komputerze. Smooth Skin i D-Range Priority zostaną wyłączone.')}</p>
      ${demo ? '' : `<p class="note">${s.empty ? T('Pustego slotu nie da się później cofnąć do stanu pustego. ') : ''}${T('Zapis korzysta z nieoficjalnego protokołu. Nie odłączaj kabla w trakcie.')}</p><label class="check"><input type="checkbox" id="agree"><span>${T('Rozumiem, że to wersja testowa, i chcę zapisać do aparatu.')}</span></label>`}
      <div class="acts"><button class="btn solid" id="go"${demo ? '' : ' disabled'}>${T('Wgraj do C{0}', n)}</button><button class="btn" id="no">${T('Anuluj')}</button></div>`;
    if ($('agree')) $('agree').onchange = (e) => { $('go').disabled = !e.target.checked; };
    $('no').onclick = () => d.close(); $('go').onclick = () => { d.close(); write(n, r); }; d.showModal();
  }
  async function write(n, r) {
    err = null; setBusy(T('Zapisuję'));
    try {
      const res = await cam.writeRecipe(n, r, { saveBackup, progress: setBusy });
      if (res.ok) { snap = res.after; toast(T('Wgrano do C{0} i sprawdzono', n) + (U.hasFS(info.model) ? T('. Ustaw pokrętło na C') : '')); if (res.changed.length) err = T('Receptura jest w C{0}, ale zmieniły się też: {1}. Przywróć je z kopii.', n, res.changed.join(', ')); }
      else {
        err = res.why + (res.rolled === true ? T(' Przywróciłem poprzednią zawartość C{0}.', n) : res.touched ? T(' Slot C{0} może być zapisany częściowo. Użyj „Przywróć z kopii”.', n) : T(' Nic nie zostało zmienione.'));
        if (cam.connected) try { snap = await cam.readAll(); } catch (_) {}
      }
    } catch (e) { addLog(T('Błąd: ') + e.message); err = explain(e); }
    setBusy('');
  }
  function askRestore(bak) {
    const d = $('dlg'), have = snap ? snap.slots.map((s) => s.slot) : [], ok = bak.slots.filter((s) => have.includes(s.slot) && !s.empty && s.complete);
    if (bak.model !== info.model) { err = T('Ta kopia jest z modelu {0}. Przywracam tylko kopie z tego samego modelu.', bak.model); drawCamera(); return; }
    d.innerHTML = `<h2>${T('Który slot przywrócić?')}</h2><p>${T('Kopia z {0}. Obecna zawartość slotu zostanie zastąpiona.', esc(new Date(bak.date).toLocaleString(T.locale())))}</p><div class="acts">${ok.map((s) => `<button class="btn" data-s="${s.slot}">C${s.slot}: ${esc(s.name || T('Bez nazwy'))}</button>`).join('')}</div><div class="acts"><button class="btn" id="no">${T('Anuluj')}</button></div>`;
    $('no').onclick = () => d.close();
    d.querySelectorAll('[data-s]').forEach((b) => { b.onclick = async () => {
      d.close(); err = null; const s = ok.find((x) => x.slot === Number(b.dataset.s)); setBusy(T('Przywracam C{0}', s.slot));
      try { const r = await cam.restoreSlot(s); snap = r.after; if (r.ok && !r.diff.length) toast(T('Przywrócono C{0}', s.slot)); else err = r.ok ? T('Przywrócono C{0}, ale różni się: {1}.', s.slot, r.diff.join(', ')) : r.why; } catch (e) { err = explain(e); }
      setBusy('');
    }; });
    d.showModal();
  }
  $('camera').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-a]'); if (!b || b.disabled) return; const a = b.dataset.a, n = Number(b.dataset.n);
    if (a === 'connect') {
      let dev; try { dev = await navigator.usb.requestDevice({ filters: [{ vendorId: U.VENDOR }] }); } catch (x) { err = x.name === 'NotFoundError' ? T('Nie wybrano aparatu. Jeśli lista była pusta, sprawdź kabel i tryb USB.') : T('Przeglądarka zablokowała USB. Strona musi działać przez https albo localhost.'); drawCamera(); return; }
      connect(dev, false);
    }
    if (a === 'demo') connect(new U.MockDevice({ model: 'X-T30 III', slots: 7 }), true);
    if (a === 'off') { await cam.disconnect(); snap = null; err = null; drawCamera(); }
    if (a === 'write') confirmWrite(n);
    if (a === 'take') { useRecipe(U.slotToRecipe(snap.slots.find((s) => s.slot === n)), true); drawCamera(); toast(T('Pobrano C{0} do moich receptur', n)); }
    if (a === 'backup') { download(new Blob([JSON.stringify(snap, null, 1)], { type: 'application/json' }), `dial-c-backup-${fileName(snap.model)}-${stamp()}.json`); }
    if (a === 'restore') { const last = store.get('kopia', null); if (last && last.model === info.model && !e.shiftKey) { const d = $('dlg'); d.innerHTML = `<h2>${T('Skąd wziąć kopię?')}</h2><div class="acts"><button class="btn solid" id="lastb">${T('Ostatnia, {0}', esc(new Date(last.date).toLocaleString(T.locale())))}</button><button class="btn" id="fromf">${T('Z pliku')}</button><button class="btn" id="no">${T('Anuluj')}</button></div>`; $('no').onclick = () => d.close(); $('lastb').onclick = () => { d.close(); askRestore(last); }; $('fromf').onclick = () => { d.close(); $('bakf').click(); }; d.showModal(); } else $('bakf').click(); }
    if (a === 'log') { try { await navigator.clipboard.writeText([navigator.userAgent, ...log].join('\n')); toast(T('Skopiowano dziennik')); } catch (_) { toast(T('Przeglądarka nie pozwala kopiować')); } }
  });
  $('camera').addEventListener('change', async (e) => { if (e.target.id !== 'bakf' || !e.target.files[0]) return; try { const j = JSON.parse(await e.target.files[0].text()); if (!['dialc-backup', 'klisza-kopia'].includes(j.format) || !Array.isArray(j.slots)) throw 0; askRestore(j); } catch (_) { err = T('To nie jest plik kopii z tej aplikacji.'); drawCamera(); } });
  if ('usb' in navigator) navigator.usb.addEventListener('disconnect', (e) => { if (cam && cam.dev === e.device) { cam.dev = null; snap = null; busy = ''; err = T('Aparat został odłączony.'); addLog(err); drawCamera(); } });

  /* ---------- język ---------- */
  function applyLang() {
    document.documentElement.lang = T.lang;
    document.querySelectorAll('[data-t]').forEach((e) => { e.innerHTML = T(e.dataset.t); }); // klucze pochodzą z naszego HTML, nie od użytkownika
    document.querySelectorAll('[data-a11y]').forEach((e) => e.setAttribute('aria-label', T(e.dataset.a11y)));
    document.querySelectorAll('[data-title]').forEach((e) => { e.title = T(e.dataset.title); });
    $('langBtn').textContent = T.lang === 'pl' ? 'EN' : 'PL'; $('langBtn').setAttribute('aria-label', T.lang === 'pl' ? 'English' : 'Polski');
    if (stream) $('camBtn').textContent = T('Wyłącz kamerę');
  }
  $('langBtn').onclick = () => {
    const i = R.PRESETS.findIndex((p) => p.id === cur.id), same = i >= 0 && cur.name === R.PRESETS[i].name;
    T.set(T.lang === 'pl' ? 'en' : 'pl'); R.setLang(); if (same) cur.name = R.PRESETS[i].name;
    err = null; applyLang(); drawDial(); drawRecipe(); drawNews(); showParsed(); drawCamera();
  };
  applyLang();

  /* ---------- start ---------- */
  drawDial(); drawRecipe(); drawCamera();
  (async () => { const i = new Image(); i.src = window.SAMPLE; try { await i.decode(); } catch (_) { return; } if (photo || stream || !engine) return;
    const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight; c.getContext('2d').drawImage(i, 0, 0);
    try { engine.setSource(c, c.width, c.height); } catch (_) { $('credit').textContent = T('Otwórz zdjęcie, żeby zacząć.'); return; } photo = { c, w: c.width, h: c.height }; draw(); thumbs(c, c.width, c.height); })();
  if (PREVIEW) $('camBtn').hidden = true;
  if (!PREVIEW && 'serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  window.__dialc = { get cur() { return cur; }, get snap() { return snap; }, connect, MockDevice: U.MockDevice };
})();
