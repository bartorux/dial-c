/* Połączenie z aparatem Fujifilm po USB (PTP przez WebUSB).
 * Protokół nie jest oficjalnie udokumentowany. Kody i kolejność zapisu pochodzą z otwartych
 * projektów FilmKit i FujiKit (licencja MIT), patrz LICENCJE.txt.
 */
(function (root) {
  'use strict';
  const R = root.Recipe || require('./recipe.js'), T = root.T || require('./i18n.js');

  const OP = { info: 0x1001, open: 0x1002, close: 0x1003, get: 0x1015, set: 0x1016 };
  const OK = 0x2001, ALREADY_OPEN = 0x201e;
  const P = {
    slot: 0xd18c, name: 0xd18d, size: 0xd18e, quality: 0xd18f, dr: 0xd190, drp: 0xd191, sim: 0xd192, wc: 0xd193, mg: 0xd194,
    grain: 0xd195, cc: 0xd196, fxb: 0xd197, skin: 0xd198, wb: 0xd199, r: 0xd19a, b: 0xd19b, kelvin: 0xd19c,
    hi: 0xd19d, sh: 0xd19e, color: 0xd19f, sharp: 0xd1a0, nr: 0xd1a1, clarity: 0xd1a2, lmo: 0xd1a3, space: 0xd1a4,
  };
  const EXTRA = { slot: 'Wybór slotu', name: 'Nazwa', wc: 'Mono ciepło/zimno', mg: 'Mono magenta/zieleń', size: 'Rozmiar', quality: 'Jakość', lmo: 'Optymalizacja obiektywu', space: 'Przestrzeń barw' };
  const pname = (p) => { const k = Object.keys(P).find((x) => P[x] === p); return R.LABELS[k] || (EXTRA[k] ? T(EXTRA[k]) : { drp: 'D-Range Priority', skin: 'Smooth Skin' }[k] || k); };
  const READ = Object.values(P).filter((p) => p !== P.slot && p !== P.name);
  const NR = { '-4': 0x8000, '-3': 0x7000, '-2': 0x4000, '-1': 0x3000, 0: 0x2000, 1: 0x1000, 2: 0x0000, 3: 0x6000, 4: 0x5000 };
  const NR_BACK = Object.fromEntries(Object.entries(NR).map(([k, v]) => [v, Number(k)]));

  // Zapis sprawdzony na sprzęcie przez autorów otwartych projektów / ta sama generacja, niesprawdzony / tylko odczyt
  const TESTED = ['X100VI', 'X-E5', 'X-S20'];
  const LIKELY = ['X-M5', 'X-T30 III', 'X-T50', 'X-T5', 'X-H2', 'X-H2S', 'GFX100 II', 'GFX100S II', 'GFX100RF'];
  // Aparaty przedstawiają się różnie: „X-T30 III”, „FUJIFILM X-T30 III” albo „XT30III”.
  const key = (m) => String(m).toUpperCase().replace(/FUJIFILM/g, '').replace(/[^A-Z0-9]/g, '');
  const support = (model) => {
    const m = key(model);
    return TESTED.some((x) => key(x) === m) ? 'tested' : LIKELY.some((x) => key(x) === m) ? 'likely' : 'readonly';
  };

  const u16 = (v) => new Uint8Array([v & 255, (v >> 8) & 255]);
  const toU = (b) => b[0] | (b[1] << 8);
  const toI = (b) => { const v = toU(b); return v > 32767 ? v - 65536 : v; };
  const hex = (b) => [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  const unhex = (s) => new Uint8Array((s.match(/../g) || []).map((x) => parseInt(x, 16)));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

  function ascii(name) {
    const s = String(name).replace(/ł/g, 'l').replace(/Ł/g, 'L').replace(/×/g, 'x').normalize('NFD').replace(/[^\x20-\x7e]/g, '').trim().slice(0, 14).trim();
    return s || 'RECEPTURA';
  }
  function packStr(s) {
    const b = new Uint8Array(1 + (s.length + 1) * 2);
    b[0] = s.length + 1;
    for (let i = 0; i < s.length; i++) { b[1 + i * 2] = s.charCodeAt(i) & 255; b[2 + i * 2] = s.charCodeAt(i) >> 8; }
    return b;
  }
  function readStr(b, at = 0) {
    const n = b[at] || 0; let s = '';
    for (let i = 0; i < n; i++) { const c = (b[at + 1 + i * 2] || 0) | ((b[at + 2 + i * 2] || 0) << 8); if (c) s += String.fromCharCode(c); }
    return { s, end: at + 1 + n * 2 };
  }

  class CamError extends Error { constructor(kind, msg) { super(msg); this.kind = kind; } }

  class FujiUSB {
    constructor(log) { this.log = log || (() => {}); this.dev = null; this.tid = 0; this.model = ''; this.fw = ''; this.chain = Promise.resolve(); }
    get connected() { return !!this.dev; }
    /** Operacje idą jedna po drugiej, aparat nie przyjmuje równoległych. */
    run(fn) { const p = this.chain.then(fn); this.chain = p.catch(() => {}); return p; }

    async connect(device) {
      this.dev = device;
      try {
        await this._claim();
      } catch (e) {
        this.log(T('Nie udało się przejąć USB: ') + e.name + ' ' + e.message);
        try { await device.close(); } catch (_) {}
        this.dev = null;
        throw new CamError('busy', T('System lub inny program trzyma połączenie z aparatem.'));
      }
      try {
        await this._session();
        await this._info();
      } catch (e) {
        this.log(T('Sesja: ') + e.message);
        await this.disconnect();
        throw e instanceof CamError ? e : new CamError('session', T('Aparat nie odpowiada na polecenia.'));
      }
      if (!this.props.has(P.slot)) {
        const m = this.model; await this.disconnect();
        throw new CamError('mode', T('{0} odpowiada, ale nie udostępnia slotów C1–C7. Najczęściej to zły tryb USB.', m || T('Aparat')));
      }
      return { model: this.model, fw: this.fw, support: support(this.model) };
    }
    async _claim() {
      const d = this.dev;
      if (!d.opened) await d.open();
      if (!d.configuration) await d.selectConfiguration(1);
      const itf = d.configuration.interfaces.find((i) => { const e = i.alternate.endpoints; return e.some((x) => x.type === 'bulk' && x.direction === 'in') && e.some((x) => x.type === 'bulk' && x.direction === 'out'); });
      if (!itf) throw new Error('brak kanałów bulk');
      this.itf = itf.interfaceNumber;
      await d.claimInterface(this.itf);
      for (const e of itf.alternate.endpoints) if (e.type === 'bulk') this[e.direction === 'in' ? 'epIn' : 'epOut'] = e.endpointNumber;
    }
    async _session() {
      this.tid = 0;
      let r = await this.cmd(OP.open, [1]);
      if (r.code === ALREADY_OPEN) {
        this.log(T('Stara sesja w aparacie, zamykam i otwieram od nowa'));
        try { await this.cmd(OP.close); } catch (_) {}
        await this.dev.releaseInterface(this.itf); await this.dev.close(); await this._claim();
        this.tid = 0;
        r = await this.cmd(OP.open, [1]);
      }
      if (r.code !== OK) throw new CamError('session', T('Aparat odrzucił połączenie (kod {0}).', r.code.toString(16)));
      this.tid = Math.max(this.tid, 1);
    }
    async _info() {
      const { code, data: b } = await this.cmd(OP.info);
      if (code !== OK) throw new CamError('session', T('Aparat nie podał informacji o sobie.'));
      let o = 8; const v = (n) => { let x = 0; for (let i = 0; i < n; i++) x += (b[o + i] || 0) * 2 ** (8 * i); o += n; return x; };
      const str = () => { const r = readStr(b, o); o = r.end; return r.s; };
      const arr = () => { const n = v(4); const a = []; for (let i = 0; i < n && o < b.length; i++) a.push(v(2)); return a; };
      str(); v(2); arr(); arr(); this.props = new Set(arr()); arr(); arr(); str();
      this.model = str(); this.fw = str();
      // Numeru seryjnego celowo nie zapisujemy.
      this.log(T('Aparat: {0}, firmware {1}', this.model, this.fw));
    }
    async disconnect() {
      const d = this.dev; if (!d) return;
      try { await this.cmd(OP.close, [], null, 800); } catch (_) {}
      this.dev = null;
      try { await d.releaseInterface(this.itf); } catch (_) {}
      try { await d.close(); } catch (_) {}
      this.log(T('Rozłączono'));
    }

    async _send(type, code, tid, body) {
      const b = new Uint8Array(12 + body.length), v = new DataView(b.buffer);
      v.setUint32(0, b.length, true); v.setUint16(4, type, true); v.setUint16(6, code, true); v.setUint32(8, tid, true); b.set(body, 12);
      const r = await this.dev.transferOut(this.epOut, b);
      if (r.status !== 'ok') throw new CamError('io', T('Błąd wysyłania: ') + r.status);
    }
    async _recv(ms) {
      const read = () => {
        let t; const late = new Promise((_, no) => { t = setTimeout(() => no(new CamError('timeout', T('Aparat nie odpowiedział na czas. Odłącz kabel i połącz ponownie.'))), ms); });
        return Promise.race([this.dev.transferIn(this.epIn, 65536), late]).finally(() => clearTimeout(t));
      };
      let buf = new Uint8Array(0), need = 12;
      while (buf.length < need) {
        const r = await read();
        if (r.status !== 'ok') throw new CamError('io', T('Błąd odczytu: ') + r.status);
        const part = new Uint8Array(r.data.buffer, r.data.byteOffset, r.data.byteLength);
        const n = new Uint8Array(buf.length + part.length); n.set(buf); n.set(part, buf.length); buf = n;
        if (buf.length >= 12) need = new DataView(buf.buffer).getUint32(0, true);
        if (need > 1e6) throw new CamError('io', T('Nieoczekiwana odpowiedź aparatu.'));
      }
      const v = new DataView(buf.buffer);
      return { type: v.getUint16(4, true), code: v.getUint16(6, true), body: buf.slice(12, need) };
    }
    async cmd(op, params = [], data = null, ms = 5000) {
      if (!this.dev) throw new CamError('gone', T('Aparat nie jest połączony.'));
      const tid = this.tid++;
      const pb = new Uint8Array(params.length * 4); params.forEach((p, i) => new DataView(pb.buffer).setUint32(i * 4, p, true));
      await this._send(1, op, tid, pb);
      if (data) await this._send(2, op, tid, data);
      let r = await this._recv(ms), out = new Uint8Array(0);
      if (r.type === 2) { out = r.body; r = await this._recv(ms); }
      if (r.type !== 3) throw new CamError('io', T('Nieoczekiwana kolejność odpowiedzi.'));
      return { code: r.code, data: out };
    }
    async get(p) { const r = await this.cmd(OP.get, [p]); return r.code === OK && r.data.length ? r.data : null; }
    async set(p, bytes) { const r = await this.cmd(OP.set, [p], bytes); if (r.code !== OK) this.log(T('Odmowa: {0} = {1} (kod {2})', pname(p), hex(bytes), r.code.toString(16))); return r.code === OK; }

    async _select(n) {
      if (!(await this.set(P.slot, u16(n)))) return false;
      await sleep(100);
      const b = await this.get(P.slot);
      return !!b && toU(b) === n;
    }
    async _readSlot(n) {
      const name = await this.get(P.name), props = {};
      for (const p of READ) { const b = await this.get(p); if (b && b.length === 2) props[p.toString(16)] = hex(b); }
      const s = { slot: n, nameHex: name ? hex(name) : '', name: name ? readStr(name).s : '', props };
      s.empty = !name || Object.values(props).every((x) => x === 'ffff');
      s.complete = !!name && [P.sim, P.drp, P.grain, P.wb, P.hi, P.sh, P.color, P.sharp, P.nr, P.clarity].every((p) => props[p.toString(16)]);
      return s;
    }
    async _readAll(progress) {
      const cur = await this.get(P.slot), slots = [];
      for (let n = 1; n <= 7; n++) {
        if (!(await this._select(n))) { if (n === 1) throw new CamError('mode', T('Aparat nie pozwala wybrać slotu C1.')); break; } // część modeli ma 4 albo 6 slotów
        slots.push(await this._readSlot(n));
        progress && progress(n);
      }
      if (cur) await this.set(P.slot, cur);
      return { format: 'dialc-backup', v: 1, model: this.model, fw: this.fw, date: new Date().toISOString(), slots };
    }
    readAll(progress) { return this.run(() => this._readAll(progress)); }

    /** Kolejność zapisu jak w FujiKit 2.5; parametry niedostępne w danym trybie są pomijane. */
    static plan(r) {
      const mono = R.MONO.has(r.sim), x10 = (v) => u16(Math.round(v * 10));
      const w = [[P.sim, u16(r.sim)], [P.drp, u16(0)], [P.dr, u16(r.dr)], [P.grain, u16(r.grain)]];
      if (!mono) w.push([P.cc, u16(r.cc + 1)], [P.fxb, u16(r.fxb + 1)]);
      w.push([P.skin, u16(1)], [P.wb, u16(r.wb)]);
      if (r.wb === 0x8007) w.push([P.kelvin, u16(r.kelvin)]);
      if (!mono) w.push([P.r, u16(r.r)], [P.b, u16(r.b)]);
      w.push([P.hi, x10(r.hi)], [P.sh, x10(r.sh)]);
      if (!mono) w.push([P.color, x10(r.color)]);
      w.push([P.sharp, x10(r.sharp)], [P.nr, u16(NR[r.nr])], [P.clarity, x10(r.clarity)]);
      return w;
    }
    /** Odtworzenie slotu z kopii, razem z wartościami koloru ukrytymi pod filmem czarno-białym. */
    static planRestore(s) {
      const g = (p) => (s.props[p.toString(16)] ? unhex(s.props[p.toString(16)]) : null);
      const w = [], put = (p, b = g(p)) => { if (b && toU(b) !== 0xffff) w.push([p, b]); };
      const sim = g(P.sim), mono = sim && R.MONO.has(toU(sim));
      if (mono) { w.push([P.sim, u16(1)]); put(P.color); }
      put(P.sim); w.push([P.drp, u16(0)]);
      put(P.dr); const gr = g(P.grain); if (gr) put(P.grain, toU(gr) > 5 ? u16(1) : gr);
      put(P.cc); put(P.fxb); put(P.skin); put(P.wb);
      const wb = g(P.wb); if (wb && toU(wb) === 0x8007) put(P.kelvin);
      // Przesunięcie o −1 to bajty ffff, więc tu nie filtrujemy „pustych” wartości.
      for (const p of [P.r, P.b]) { const b = g(p); if (b) w.push([p, b]); }
      put(P.hi); put(P.sh); if (!mono) put(P.color); put(P.sharp); put(P.nr); put(P.clarity);
      if (mono) for (const p of [P.wc, P.mg]) { const b = g(p); if (b && toU(b)) w.push([p, b]); }
      const drp = g(P.drp); if (drp && toU(drp)) w.push([P.drp, drp]);
      return w;
    }
    async _apply(n, nameBytes, writes) {
      if (!(await this._select(n))) return { ok: false, why: T('Aparat nie wybrał slotu C{0}.', n), touched: false };
      if (!(await this.set(P.name, nameBytes))) return { ok: false, why: T('Aparat odrzucił nazwę.'), touched: false };
      const last = new Map();
      for (const [p, b] of writes) {
        if (!(await this.set(p, b))) return { ok: false, why: T('Aparat odrzucił ustawienie: {0}.', pname(p)), touched: true };
        last.set(p, b); await sleep(20);
      }
      const nm = await this.get(P.name);
      if (!nm || readStr(nm).s !== readStr(nameBytes).s) return { ok: false, why: T('Nazwa po zapisie się nie zgadza.'), touched: true };
      for (const [p, b] of last) {
        const got = await this.get(p);
        const grainOff = p === P.grain && toU(b) === 1 && got && [1, 6, 7].includes(toU(got)); // aparat oddaje „brak ziarna” jako 6 lub 7
        if (!grainOff && !(got && same(got, b))) return { ok: false, why: T('Po zapisie nie zgadza się: {0}.', pname(p)), touched: true };
      }
      return { ok: true };
    }
    static diffSlot(a, b) {
      const out = a.nameHex === b.nameHex ? [] : [T('Nazwa')];
      for (const p of READ) {
        const k = p.toString(16); let x = a.props[k], y = b.props[k];
        if (p === P.grain) { const n = (h) => (h && [6, 7].includes(toU(unhex(h))) ? '0100' : h); x = n(x); y = n(y); }
        // Kelwiny mają znaczenie tylko przy ręcznej temperaturze.
        if (p === P.kelvin && a.props[P.wb.toString(16)] === b.props[P.wb.toString(16)] && a.props[P.wb.toString(16)] !== '0780') continue;
        if (x !== y) out.push(pname(p));
      }
      return out;
    }

    /**
     * Zapis receptury: świeża kopia wszystkich slotów, zapis, odczyt kontrolny, porównanie pozostałych slotów.
     * Przy błędzie w połowie slot jest przywracany z kopii.
     */
    writeRecipe(n, recipe, { saveBackup, progress } = {}) {
      return this.run(async () => {
        if (support(this.model) === 'readonly') throw new CamError('readonly', T('Dla tego modelu zapis jest zablokowany.'));
        const step = (s) => { this.log(s); progress && progress(s); };
        step(T('Robię kopię wszystkich slotów'));
        const before = await this._readAll();
        const target = before.slots.find((s) => s.slot === n);
        if (!target || before.slots.some((s) => !s.empty && !s.complete)) throw new CamError('backup', T('Nie udało się odczytać pełnej kopii, więc nic nie zapisuję.'));
        if (saveBackup) await saveBackup(before);
        step(T('Zapisuję C{0}', n));
        let res;
        try { res = await this._apply(n, packStr(ascii(recipe.name)), FujiUSB.plan(recipe)); }
        catch (e) { res = { ok: false, why: e.message, touched: true }; }
        if (!res.ok) {
          let rolled = null;
          if (res.touched && !target.empty && this.dev) {
            step(T('Błąd, przywracam poprzednią zawartość C{0}', n));
            try { rolled = (await this._apply(n, unhex(target.nameHex), FujiUSB.planRestore(target))).ok; } catch (_) { rolled = false; }
          }
          return { ok: false, why: res.why, rolled, touched: res.touched, before };
        }
        step(T('Sprawdzam pozostałe sloty'));
        const after = await this._readAll();
        const changed = before.slots.filter((s) => s.slot !== n && FujiUSB.diffSlot(s, after.slots.find((x) => x.slot === s.slot) || { props: {} }).length).map((s) => 'C' + s.slot);
        step(T('Gotowe'));
        return { ok: true, changed, before, after };
      });
    }
    restoreSlot(s, { saveBackup } = {}) {
      return this.run(async () => {
        if (support(this.model) === 'readonly') throw new CamError('readonly', T('Dla tego modelu zapis jest zablokowany.'));
        if (s.empty || !s.complete) throw new CamError('backup', T('Ta kopia slotu jest niepełna.'));
        const before = await this._readAll(); if (saveBackup) await saveBackup(before);
        const res = await this._apply(s.slot, unhex(s.nameHex), FujiUSB.planRestore(s));
        const after = await this._readAll();
        return { ...res, diff: FujiUSB.diffSlot(s, after.slots.find((x) => x.slot === s.slot) || { props: {} }), after };
      });
    }
  }

  function slotToRecipe(s) {
    const g = (k) => { const h = s.props[P[k].toString(16)]; return h ? unhex(h) : null; };
    const u = (k, d) => (g(k) ? toU(g(k)) : d), i = (k) => (g(k) ? toI(g(k)) : 0), t = (k) => { const v = i(k); return v === -32768 ? 0 : v / 10; };
    const gr = u('grain', 1);
    return R.clean({
      name: s.name || 'C' + s.slot, sim: u('sim', 1), dr: u('dr', 100), grain: gr > 5 ? 1 : gr, cc: Math.max(0, u('cc', 1) - 1), fxb: Math.max(0, u('fxb', 1) - 1),
      wb: u('wb', 2), kelvin: u('wb', 2) === 0x8007 ? u('kelvin', 5500) : 5500, r: i('r'), b: i('b'), hi: t('hi'), sh: t('sh'), color: t('color'), sharp: t('sharp'),
      nr: NR_BACK[u('nr', 0x2000)] ?? 0, clarity: t('clarity'),
    });
  }

  /* ---------- aparat testowy: udaje urządzenie USB, odpowiada w tym samym protokole ---------- */
  class MockDevice {
    constructor({ model = 'X-M5', slots = 4, refuse = null } = {}) {
      this.opened = false; this.configuration = null; this.q = []; this.cur = 1; this.refuse = refuse; this.model = model; this.writes = 0;
      const eps = [{ type: 'bulk', direction: 'in', endpointNumber: 1 }, { type: 'bulk', direction: 'out', endpointNumber: 2 }];
      this._cfg = { interfaces: [{ interfaceNumber: 0, alternate: { endpoints: eps } }] };
      this.slots = {};
      const src = [R.PRESETS[1], R.PRESETS[9], R.PRESETS[4], R.PRESETS[7], R.PRESETS[2], R.PRESETS[6], R.PRESETS[10]];
      const nm = ['CODZIENNE', 'CZARNO-BIALE', 'WAKACJE', 'NOC', 'RODZINA', 'PORTRET', 'ULICA'];
      for (let n = 1; n <= slots; n++) {
        const m = new Map([[P.name, packStr(T(nm[n - 1]))], [P.size, u16(7)], [P.quality, u16(4)], [P.lmo, u16(1)], [P.space, u16(1)], [P.wc, u16(0)], [P.mg, u16(0)], [P.kelvin, u16(0)], [P.cc, u16(1)], [P.fxb, u16(1)], [P.r, u16(0)], [P.b, u16(0)], [P.color, u16(30)]]);
        for (const [p, b] of FujiUSB.plan(src[n - 1])) m.set(p, b);
        this.slots[n] = m;
      }
    }
    async open() { this.opened = true; } async close() { this.opened = false; this.configuration = null; }
    async selectConfiguration() { this.configuration = this._cfg; } async claimInterface() {} async releaseInterface() {}
    async transferOut(_, b) {
      const v = new DataView(b.buffer, b.byteOffset), type = v.getUint16(4, true), op = v.getUint16(6, true), tid = v.getUint32(8, true);
      if (type === 1) {
        this.arg = b.length >= 16 ? v.getUint32(12, true) : 0;
        if (op === OP.set) return { status: 'ok' };
        if (op === OP.info) { this._push(2, op, tid, this._info()); this._push(3, OK, tid); }
        else if (op === OP.get) {
          const val = this.arg === P.slot ? u16(this.cur) : this.slots[this.cur].get(this.arg);
          if (val) { this._push(2, op, tid, this.arg === P.grain && toU(val) === 1 ? u16(7) : val); this._push(3, OK, tid); } else this._push(3, 0x200a, tid);
        } else this._push(3, OK, tid);
      } else this._push(3, this._set(this.arg, b.slice(12)), tid);
      return { status: 'ok' };
    }
    _set(p, b) {
      if (p === P.slot) { const n = toU(b); if (!this.slots[n]) return 0x201c; this.cur = n; return OK; }
      const m = this.slots[this.cur], mono = R.MONO.has(toU(m.get(P.sim)));
      if (this.refuse && this.refuse(p, b, this)) return 0x201c;
      if (p === P.color && mono) return 0x201c;
      if (p === P.kelvin && toU(m.get(P.wb)) !== 0x8007) return 0x201c;
      if ([P.dr, P.hi, P.sh].includes(p) && toU(m.get(P.drp)) !== 0) return 0x201c;
      if (p === P.grain && toU(b) > 5) return 0x201c;
      m.set(p, b); this.writes++; return OK;
    }
    _info() {
      const out = []; const n = (v, k) => { for (let i = 0; i < k; i++) out.push((v >>> (8 * i)) & 255); };
      const arr = (a) => { n(a.length, 4); a.forEach((x) => n(x, 2)); }, s = (x) => (x ? out.push(...packStr(x)) : out.push(0));
      n(100, 2); n(6, 4); n(100, 2); s(''); n(0, 2); arr(Object.values(OP)); arr([]); arr([P.slot, P.name, ...READ]); arr([]); arr([]); s('FUJIFILM'); s(this.model); s('1.10'); s('');
      return new Uint8Array(out);
    }
    _push(type, code, tid, body = new Uint8Array(0)) {
      const b = new Uint8Array(12 + body.length), v = new DataView(b.buffer);
      v.setUint32(0, b.length, true); v.setUint16(4, type, true); v.setUint16(6, code, true); v.setUint32(8, tid, true); b.set(body, 12); this.q.push(b);
    }
    async transferIn() { const b = this.q.shift(); if (!b) return new Promise(() => {}); return { status: 'ok', data: new DataView(b.buffer) }; }
  }

  // Modele z pokrętłem symulacji i pozycjami FS1–FS3.
  const hasFS = (model) => ['XT30III', 'XT50', 'XM5', 'XE5'].includes(key(model));

  root.CameraUSB = { FujiUSB, MockDevice, CamError, support, hasFS, slotToRecipe, ascii, P, VENDOR: 0x04cb };
  if (typeof module !== 'undefined') module.exports = root.CameraUSB;
})(typeof window !== 'undefined' ? window : globalThis);
