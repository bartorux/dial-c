/* Wywoływanie plików RAF w przeglądarce. Dekoder (1,4 MB) pobiera się dopiero przy pierwszym RAW. */
(function (root) {
  'use strict';
  const here = document.currentScript.src.replace(/raw\.js.*$/, '');
  const WB = [4, 0x8006, 0x8001, 0x8002, 0x8003, 6, 8]; // kolejność jak w tools/raw/wrap.cpp
  const is = (f) => /\.raf$/i.test(f.name || '');
  let lib = null;
  const load = () => lib || (lib = new Promise((ok, no) => {
    const s = document.createElement('script'); s.src = here + 'raw-decoder.js';
    s.onload = () => ok(URL.createObjectURL(new Blob([root.RAW_LIB], { type: 'text/javascript' }))); s.onerror = () => { lib = null; no(new Error('raw-decoder.js')); };
    document.head.append(s);
  }));
  // Każdy RAF ma w środku gotowy JPG z aparatu. Używamy go, gdy dekoder zawiedzie.
  function embedded(buf) {
    const v = new DataView(buf); if (buf.byteLength < 160 || String.fromCharCode(...new Uint8Array(buf, 0, 8)) !== 'FUJIFILM') return null;
    const o = v.getUint32(84), n = v.getUint32(88); return n && o + n <= buf.byteLength ? new Blob([new Uint8Array(buf, o, n)], { type: 'image/jpeg' }) : null;
  }
  // step({data,w,h,gain,wb,model}, last) dostaje kolejne wersje zdjęcia. Zwraca funkcję przerywającą.
  function develop(buf, full, step, fail) {
    let w = null, off = false;
    load().then((url) => {
      if (off) return; w = new Worker(url);
      w.onerror = (e) => { stop(); fail(new Error(e.message || 'worker')); };
      w.onmessage = ({ data: d }) => {
        if (off) return; if (d.error) { stop(); fail(new Error(d.error)); return; }
        const wb = {}; WB.forEach((k, i) => { const g = d.meta.slice(3 + i * 3, 6 + i * 3), n = 0.2126 * g[0] + 0.7152 * g[1] + 0.0722 * g[2]; if (n > 0) wb[k] = g.map((x) => Math.max(0.02, x / n)); });
        const bias = d.meta[0] || -0.72; // Fuji celowo niedoświetla RAW i zapisuje w pliku, o ile go rozjaśnić
        step({ data: new Uint32Array(d.data), w: d.w, h: d.h, gain: Math.pow(2, -bias), wb, model: d.model }, d.last); if (d.last) stop();
      };
      w.postMessage({ buf, full });
    }).catch((e) => { if (!off) fail(e); });
    const stop = () => { off = true; if (w) w.terminate(); };
    return stop;
  }
  // Mały wycinek na miniatury, uśredniony z 4 x 4 próbek.
  function cover(s, W, H) {
    const k = Math.min(s.w / W, s.h / H), x0 = (s.w - W * k) / 2, y0 = (s.h - H * k) / 2, data = new Uint32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let r = 0, g = 0, b = 0;
      for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const v = s.data[Math.floor(y0 + (y + (j + 0.5) / 4) * k) * s.w + Math.floor(x0 + (x + (i + 0.5) / 4) * k)]; r += v & 1023; g += (v >>> 10) & 1023; b += (v >>> 20) & 1023; }
      data[y * W + x] = ((r >> 4) | ((g >> 4) << 10) | ((b >> 4) << 20) | (3 << 30)) >>> 0;
    }
    return { ...s, data, w: W, h: H };
  }
  root.Raw = { is, develop, embedded, cover };
})(window);
