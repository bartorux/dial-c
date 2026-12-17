
// Pracuje w osobnym wątku: najpierw szybki podgląd w połowie rozdzielczości, potem (na komputerze) pełna.
self.onmessage = async (e) => {
  try {
    const m = await LibRawModule(), b = new Uint8Array(e.data.buf), p = m._malloc(b.length); m.HEAPU8.set(b, p);
    const bad = (r) => { if (r) throw new Error(m.UTF8ToString(m._dc_error())); };
    bad(m._dc_open(p, b.length));
    const o = m._dc_meta() >> 2, meta = Array.from(m.HEAPF32.subarray(o, o + 27)), model = m.UTF8ToString(m._dc_model());
    for (const half of e.data.full ? [1, 0] : [1]) {
      bad(m._dc_develop(half));
      const w = m._dc_w(), h = m._dc_h(), q = m._dc_pixels(), data = m.HEAPU8.slice(q, q + w * h * 4).buffer;
      self.postMessage({ data, w, h, meta, model, last: !half || !e.data.full }, [data]);
    }
  } catch (x) { self.postMessage({ error: String((x && x.message) || x) }); }
};
