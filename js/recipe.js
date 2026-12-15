/* Model receptury, style startowe i odczyt receptury z tekstu. */
(function (root) {
  'use strict';
  const T = root.T || require('./i18n.js');

  const SIMS = {
    1: 'Provia', 2: 'Velvia', 3: 'Astia', 4: 'Pro Neg. Hi', 5: 'Pro Neg. Std',
    6: 'Monochrome', 7: 'Monochrome + Ye', 8: 'Monochrome + R', 9: 'Monochrome + G', 10: 'Sepia',
    11: 'Classic Chrome', 12: 'Acros', 13: 'Acros + Ye', 14: 'Acros + R', 15: 'Acros + G',
    16: 'Eterna', 17: 'Classic Neg.', 18: 'Eterna Bleach Bypass', 19: 'Nostalgic Neg.', 20: 'Reala Ace',
  };
  const MONO = new Set([6, 7, 8, 9, 10, 12, 13, 14, 15]);
  const WB = {
    0x0002: 'Auto', 0x8020: 'Auto, priorytet bieli', 0x8021: 'Auto, priorytet nastroju',
    0x0004: 'Słońce', 0x8006: 'Cień', 0x8001: 'Świetlówka 1', 0x8002: 'Świetlówka 2', 0x8003: 'Świetlówka 3',
    0x0006: 'Żarówka', 0x0008: 'Pod wodą', 0x8007: 'Kelwiny',
  };
  const GRAIN = { 1: 'Brak', 2: 'Słabe, drobne', 3: 'Mocne, drobne', 4: 'Słabe, duże', 5: 'Mocne, duże' };
  const LEVEL = ['Brak', 'Słabo', 'Mocno'];

  const DEFAULTS = {
    name: 'Nowa receptura', sim: 1, dr: 100, grain: 1, cc: 0, fxb: 0, wb: 2, kelvin: 5500,
    r: 0, b: 0, hi: 0, sh: 0, color: 0, sharp: 0, nr: 0, clarity: 0,
  };
  const RANGES = {
    hi: [-2, 4, 0.5], sh: [-2, 4, 0.5], color: [-4, 4, 1], sharp: [-4, 4, 1], nr: [-4, 4, 1],
    clarity: [-5, 5, 1], r: [-9, 9, 1], b: [-9, 9, 1], kelvin: [2500, 10000, 10],
  };
  const LABELS = {
    sim: 'Film', dr: 'Zakres dynamiki', grain: 'Ziarno', cc: 'Color Chrome', fxb: 'Color Chrome FX Blue',
    wb: 'Balans bieli', kelvin: 'Temperatura', r: 'Przesunięcie czerwieni', b: 'Przesunięcie błękitu',
    hi: 'Światła', sh: 'Cienie', color: 'Kolor', sharp: 'Ostrość', nr: 'Redukcja szumu', clarity: 'Klarowność',
  };
  const mk = (id, name, o) => ({ ...DEFAULTS, id, name, ...o });

  // Własne zestawienia, nie kopie cudzych receptur.
  const PRESETS = [
    mk('p-neutral', 'Neutralny', { sim: 1 }),
    mk('p-kronika', 'Kronika', { sim: 11, dr: 200, grain: 2, cc: 1, fxb: 1, wb: 4, r: 2, b: -3, hi: -0.5, sh: 0.5, color: 1, sharp: -1, nr: -4 }),
    mk('p-negatyw', 'Negatyw 90', { sim: 17, dr: 200, grain: 4, cc: 1, fxb: 0, r: 1, b: -2, hi: -1, sh: 0, color: 2, sharp: -2, nr: -4, clarity: -2 }),
    mk('p-album', 'Album', { sim: 19, dr: 200, grain: 2, wb: 4, r: 3, b: -5, hi: -1, sh: -1, color: 1, sharp: -2, nr: -4, clarity: -2 }),
    mk('p-slajd', 'Slajd', { sim: 2, cc: 1, fxb: 1, hi: 0, sh: -0.5, color: 1, sharp: 1, nr: -2 }),
    mk('p-wywolanie', 'Odbitka 10×15', { sim: 20, dr: 200, grain: 2, cc: 1, r: 1, b: -1, hi: -0.5, sh: 0.5, color: 2, nr: -4 }),
    mk('p-portret', 'Portret', { sim: 3, dr: 200, r: 2, b: -2, hi: -1, sh: -1, color: 0, sharp: -2, nr: -2, clarity: -2 }),
    mk('p-kino', 'Nocne kino', { sim: 16, dr: 400, grain: 2, fxb: 2, wb: 0x8007, kelvin: 4300, r: -1, b: 1, hi: 0.5, sh: 1, color: 2, sharp: -2, nr: -4 }),
    mk('p-wybielanie', 'Wybielanie', { sim: 18, grain: 3, hi: -0.5, sh: 0, color: -1, sharp: 0, nr: -4 }),
    mk('p-srebro', 'Srebro', { sim: 12, dr: 200, grain: 3, hi: 0, sh: 1, sharp: 1, nr: -4, clarity: 1 }),
    mk('p-srebro-r', 'Srebro, filtr R', { sim: 14, grain: 5, hi: 1, sh: 2, sharp: 1, nr: -4, clarity: 2 }),
  ];

  const sgn = (v) => (v > 0 ? '+' : '') + String(v).replace('-', '−').replace('.', T.lang === 'pl' ? ',' : '.');

  // Teksty modelu trzymamy po polsku w tabelach źródłowych i podmieniamy w miejscu przy zmianie języka.
  const PL = { WB: { ...WB }, GRAIN: { ...GRAIN }, LEVEL: [...LEVEL], LABELS: { ...LABELS }, names: PRESETS.map((x) => x.name) };
  function setLang() {
    for (const [o, src] of [[WB, PL.WB], [GRAIN, PL.GRAIN], [LEVEL, PL.LEVEL], [LABELS, PL.LABELS]]) for (const k in src) o[k] = /^(Color Chrome|Auto$)/.test(src[k]) ? src[k] : T(src[k]);
    PRESETS.forEach((x, i) => { x.name = T(PL.names[i]); }); DEFAULTS.name = T('Nowa receptura');
  }
  setLang();

  function clean(r) {
    const o = { ...DEFAULTS, ...r };
    for (const k in RANGES) {
      const [lo, hi, st] = RANGES[k];
      const v = Number(o[k]);
      o[k] = Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v / st) * st)) : DEFAULTS[k];
    }
    if (!SIMS[o.sim]) o.sim = 1;
    if (![100, 200, 400].includes(o.dr)) o.dr = 100;
    if (!GRAIN[o.grain]) o.grain = 1;
    if (!LEVEL[o.cc]) o.cc = 0;
    if (!LEVEL[o.fxb]) o.fxb = 0;
    if (!WB[o.wb]) o.wb = 2;
    o.name = String(o.name || DEFAULTS.name).slice(0, 40);
    return o;
  }

  function show(k, r) {
    const v = r[k];
    switch (k) {
      case 'sim': return SIMS[v];
      case 'dr': return 'DR' + v;
      case 'grain': return GRAIN[v];
      case 'cc': case 'fxb': return LEVEL[v];
      case 'wb': return WB[v];
      case 'kelvin': return v + ' K';
      default: return sgn(v);
    }
  }

  // Do ręcznego wpisania w aparacie (FS1–FS3): [nazwa ang., wartość ang., nazwa z polskiego menu X-T30 III, wartość pol.]
  function menu(r) {
    const n = (v) => (v > 0 ? '+' : '') + v, lv = ['OFF', 'WEAK', 'STRONG'], lp = ['WYŁ.', 'SŁABY', 'SILNY'], mono = MONO.has(r.sim), z = (v) => (v > 0 ? '+' : '') + String(v).replace('-', '−').replace('.', ',');
    const wb = { 2: 'AUTO', 0x8020: 'AUTO, WHITE PRIORITY', 0x8021: 'AUTO, AMBIENCE PRIORITY', 4: 'DAYLIGHT', 0x8006: 'SHADE', 0x8001: 'FLUORESCENT 1', 0x8002: 'FLUORESCENT 2', 0x8003: 'FLUORESCENT 3', 6: 'INCANDESCENT', 8: 'UNDERWATER' };
    const gr = { 1: 'OFF', 2: 'WEAK, SMALL', 3: 'STRONG, SMALL', 4: 'WEAK, LARGE', 5: 'STRONG, LARGE' }, gp = { 1: 'WYŁ.', 2: 'SŁABY, małe', 3: 'SILNY, małe', 4: 'SŁABY, duże', 5: 'SILNY, duże' }, k = r.wb === 0x8007, sim = SIMS[r.sim].toUpperCase();
    const L = [['FILM SIMULATION', sim, 'SYMULACJA FILMU', sim], ['GRAIN EFFECT', gr[r.grain], 'EFEKT ZIARNISTOŚCI', gp[r.grain]]];
    if (!mono) L.push(['COLOR CHROME EFFECT', lv[r.cc], 'EFEKT KOLORU CHROM.', lp[r.cc]], ['COLOR CHROME FX BLUE', lv[r.fxb], 'COLOR CHROME FX NIEBIESKI', lp[r.fxb]]);
    L.push(['WHITE BALANCE', k ? r.kelvin + 'K' : wb[r.wb], 'BALANS BIELI', k ? r.kelvin + 'K' : WB[r.wb]], ['WB SHIFT', `R ${n(r.r)}, B ${n(r.b)}`, 'PRZESUNIĘCIE BALANSU BIELI', `R ${z(r.r)}, B ${z(r.b)}`], ['DYNAMIC RANGE', 'DR' + r.dr, 'ZAKRES DYNAMICZNY', 'DR' + r.dr], ['TONE CURVE', `H ${n(r.hi)}, S ${n(r.sh)}`, 'KRZYWA TONALNA', `światła ${z(r.hi)}, cienie ${z(r.sh)}`]);
    if (!mono) L.push(['COLOR', n(r.color), 'KOLOR', z(r.color)]);
    L.push(['SHARPNESS', n(r.sharp), 'WYOSTRZENIE', z(r.sharp)], ['HIGH ISO NR', n(r.nr), 'WYSOKI NR ISO', z(r.nr)], ['CLARITY', n(r.clarity), 'PRZEJRZYSTOŚĆ', z(r.clarity)]);
    return L;
  }

  function toText(r) {
    const en = { 2: 'Auto', 0x8020: 'Auto White Priority', 0x8021: 'Auto Ambience Priority', 4: 'Daylight', 0x8006: 'Shade', 0x8001: 'Fluorescent 1', 0x8002: 'Fluorescent 2', 0x8003: 'Fluorescent 3', 6: 'Incandescent', 8: 'Underwater' };
    const lv = ['Off', 'Weak', 'Strong'];
    const gr = { 1: 'Off', 2: 'Weak, Small', 3: 'Strong, Small', 4: 'Weak, Large', 5: 'Strong, Large' };
    const s = (v) => (v > 0 ? '+' : '') + v;
    const L = [r.name, 'Film Simulation: ' + SIMS[r.sim], 'Dynamic Range: DR' + r.dr, 'Grain Effect: ' + gr[r.grain]];
    if (!MONO.has(r.sim)) L.push('Color Chrome Effect: ' + lv[r.cc], 'Color Chrome FX Blue: ' + lv[r.fxb]);
    L.push('White Balance: ' + (r.wb === 0x8007 ? r.kelvin + 'K' : en[r.wb]) + ', ' + s(r.r) + ' Red & ' + s(r.b) + ' Blue');
    L.push('Highlight: ' + s(r.hi), 'Shadow: ' + s(r.sh));
    if (!MONO.has(r.sim)) L.push('Color: ' + s(r.color));
    L.push('Sharpness: ' + s(r.sharp), 'High ISO NR: ' + s(r.nr), 'Clarity: ' + s(r.clarity));
    return L.join('\n');
  }

  /* ---------- odczyt z tekstu ---------- */

  // Kolejność ma znaczenie: od najbardziej szczegółowych nazw.
  const SIM_WORDS = [
    [/eterna\s*bleach(\s*bypass)?|bleach\s*bypass/i, 18], [/eterna(\s*\/?\s*cinema)?/i, 16],
    [/classic\s*chrom[eo]?/i, 11], [/classic\s*neg(ative|\.)?/i, 17], [/nostalgic\s*neg(ative|\.)?/i, 19],
    [/real[ao]\s*ace/i, 20], [/pro\s*\.?\s*neg(ative|\.)?\s*\.?\s*hi(gh)?/i, 4], [/pro\s*\.?\s*neg(ative|\.)?\s*\.?\s*st(d|andard)/i, 5],
    [/acros\s*[+(&]?\s*(ye\b|yellow)/i, 13], [/acros\s*[+(&]?\s*(r\b|red)/i, 14], [/acros\s*[+(&]?\s*(g\b|green)/i, 15], [/acros/i, 12],
    [/mono(chrome)?\s*[+(&]?\s*(ye\b|yellow)/i, 7], [/mono(chrome)?\s*[+(&]?\s*(r\b|red)/i, 8], [/mono(chrome)?\s*[+(&]?\s*(g\b|green)/i, 9], [/monochrome/i, 6],
    [/sepia/i, 10], [/velvia/i, 2], [/astia/i, 3], [/provia/i, 1],
  ];
  const FIELD_RE = [
    ['film', /film\s*simulation|film\s*sim\b/gi],
    ['drp', /d[-\s.]*range\s*priority|dr[-\s]*p(riority)?\b|dynamic\s*range\s*priority/gi],
    ['dr', /dynamic\s*range|\bDR(?=\s*[:\d-]|\s*auto)/gi],
    ['grain', /grain(\s*effect)?/gi],
    ['fxb', /colou?r\s*chrome\s*(effect\s*)?(fx|ex|f\s*x|effect)?\s*blue|chrome\s*fx\s*blue|\bfx\s*blue/gi],
    ['cc', /colou?r\s*chrome(\s*effect|\s*fx(?!\s*blue))?/gi],
    ['shift', /(white\s*balance|wb)\s*(shift|fine\s*tun(e|ing))/gi],
    ['wb', /white\s*balance|\bWB\b/gi],
    ['tone', /tone\s*curve/gi],
    ['hi', /high\s*lights?(\s*tone)?/gi],
    ['sh', /shadows?(\s*tone)?/gi],
    ['sharp', /sharp(ness|ening|en)?/gi],
    ['nr', /(high\s*)?[il1]so\s*n\.?\s*r\b\.?|noise\s*reduction|\bNR\b/gi],
    ['clarity', /clarity/gi],
    ['color', /colou?r(?!\s*(chrome|temp|space|fx))(\s*saturation)?/gi],
    ['skip', /\bISO\b|exposure(\s*comp(ensation|\.)?)?|smooth\s*skin(\s*effect)?|colou?r\s*space|\bsensor\b|\bcamera\b/gi],
  ];

  function normalise(t) {
    return String(t)
      .replace(/[−–—‐‑﹣－~]/g, '-').replace(/[＋]/g, '+')
      .replace(/½/g, '.5').replace(/(\d),(\d)(?!\d)/g, '$1.$2')
      .replace(/[|]/g, ' ').replace(/([+-])\s+(?=\d)/g, '$1').replace(/([+-])[oO]\b/g, '$10')
      .replace(/\r/g, '').replace(/[ \t]+/g, ' ');
  }

  function num(seg) {
    const m = seg.match(/([+-]?)\s*(\d+(?:\.\d+)?|\.\d+)/);
    if (!m) return /(^|[\s:])[oO](\s|$)/.test(seg) ? { v: 0, signed: true } : null;
    const v = Number((m[1] === '-' ? '-' : '') + m[2]);
    return { v: v === 0 ? 0 : v, signed: !!m[1] || v === 0 };
  }
  const level = (s) => (/strong/i.test(s) ? 2 : /weak/i.test(s) ? 1 : /off|none|\bno\b/i.test(s) ? 0 : null);

  function parse(text) {
    const t = normalise(text);
    const out = {}, notes = {}, general = [];
    const hits = [];
    for (const [key, re] of FIELD_RE) {
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(t))) hits.push({ key, a: m.index, z: m.index + m[0].length });
    }
    hits.sort((x, y) => x.a - y.a || (y.z - y.a) - (x.z - x.a));
    const seg = [];
    for (const h of hits) if (!seg.length || h.a >= seg[seg.length - 1].z) seg.push(h);
    // Nazwy filmów zawierają słowa „chrome”/„neg”, ale nie kolidują z etykietami powyżej.

    const setNum = (k, n) => {
      if (!n || out[k] !== undefined) return;
      const [lo, hi, st] = RANGES[k];
      if (n.v < lo || n.v > hi || Math.abs(n.v / st - Math.round(n.v / st)) > 1e-6) {
        notes[k] = T('Odczytano {0}, a to wartość spoza skali. Ustaw ręcznie.', n.v);
        return;
      }
      out[k] = n.v;
      if (!n.signed) notes[k] = T('Brak znaku przy liczbie. Sprawdź, czy nie zgubił się minus.');
    };
    const shifts = (s) => {
      const pat = (c) => [new RegExp('(?:^|[^a-z])' + c + '(?:ed|lue)?\\s*[:=]?\\s*([+-]?\\s*\\d+)', 'i'), new RegExp('([+-]?\\d+)\\s*' + c + '(?:ed|lue)?\\b', 'i')];
      // „+2 Red & -4 Blue” kontra „R:+2 B:-4”: rozstrzyga to, co stoi pierwsze.
      const first = s.match(/\b(?:red|blue|r|b)\b|\b[rb](?=[+-]?\d)|\d/i);
      const numberFirst = !!first && /\d/.test(first[0]);
      let any = false;
      for (const [k, c] of [['r', 'R'], ['b', 'B']]) {
        const p = pat(c);
        const m = s.match(p[numberFirst ? 1 : 0]);
        if (m) { setNum(k, num(m[1])); any = true; }
      }
      return any;
    };

    seg.forEach((h, i) => {
      const end = i + 1 < seg.length ? seg[i + 1].a : t.length;
      const s = t.slice(h.z, end).slice(0, 140);
      const line = s.replace(/^[\s:.\-=]*\n/, '').split('\n')[0] || s;
      switch (h.key) {
        case 'film': { const f = SIM_WORDS.find(([re]) => re.test(s)); if (f && out.sim === undefined) out.sim = f[1]; break; }
        case 'dr': {
          const m = s.match(/(100|200|400)/);
          if (m && out.dr === undefined) out.dr = Number(m[1]);
          else if (/auto/i.test(s) && out.dr === undefined) { out.dr = 100; notes.dr = T('W recepturze jest DR Auto. Ustawiam DR100, zmień w razie potrzeby.'); }
          break;
        }
        case 'drp': if (!/off/i.test(s)) general.push(T('Receptura używa D-Range Priority. Ta wersja tego nie obsługuje.')); break;
        case 'grain': {
          const l = level(s);
          if (l === null || out.grain !== undefined) break;
          if (l === 0) out.grain = 1;
          else {
            const big = /large/i.test(s);
            out.grain = l === 1 ? (big ? 4 : 2) : (big ? 5 : 3);
            if (!big && !/small/i.test(s)) notes.grain = T('Nie podano wielkości ziarna. Ustawiam drobne.');
          }
          break;
        }
        case 'cc': case 'fxb': { const l = level(line); if (l !== null && out[h.key] === undefined) out[h.key] = l; break; }
        case 'shift': shifts(s); break;
        case 'wb': {
          const k = s.match(/(\d{4,5})\s*K?\b/);
          if (out.wb === undefined) {
            if (k && k[1] >= 2500 && k[1] <= 10000) { out.wb = 0x8007; out.kelvin = Math.round(k[1] / 10) * 10; }
            else if (/white\s*prior/i.test(s)) out.wb = 0x8020;
            else if (/ambien/i.test(s)) out.wb = 0x8021;
            else if (/auto|awb/i.test(s)) out.wb = 2;
            else if (/daylight|sunny|fine/i.test(s)) out.wb = 4;
            else if (/shade|cloudy/i.test(s)) out.wb = 0x8006;
            else if (/fluor\w*\s*(light)?\s*-?([123])?/i.test(s)) out.wb = 0x8000 + Number((s.match(/fluor\w*\s*(?:light)?\s*-?\s*([123])/i) || [0, 1])[1]);
            else if (/incand|tungsten/i.test(s)) out.wb = 6;
            else if (/underwater/i.test(s)) out.wb = 8;
          }
          shifts(s.replace(/\d{4,5}\s*K?|fluor\w*\s*(light)?\s*-?\s*[123]?/gi, ' '));
          break;
        }
        case 'tone': {
          const a = s.match(/\bH\s*[:=]?\s*([+-]?\d+(?:\.\d+)?)/i), b = s.match(/\bS\s*[:=]?\s*([+-]?\d+(?:\.\d+)?)/i);
          if (a) setNum('hi', num(a[1])); if (b) setNum('sh', num(b[1])); break;
        }
        case 'hi': case 'sh': case 'sharp': case 'nr': case 'clarity': case 'color': setNum(h.key, num(line)); break;
      }
    });
    if (out.sim === undefined) { const f = SIM_WORDS.find(([re]) => re.test(t)); if (f) out.sim = f[1]; }

    const firstLabel = seg.length ? seg[0].a : t.length;
    const name = t.slice(0, firstLabel).split('\n').map((x) => x.trim())
      .filter((x) => x.length > 2 && x.length < 42 && /[a-ząćęłńóśźż]{3}/i.test(x) && !/^(recipe|settings|receptura)$/i.test(x)).pop();
    if (name) out.name = name.replace(/^[^\wĄ-ż]+|[^\wĄ-ż)]+$/g, '');

    const mono = out.sim && MONO.has(out.sim);
    const want = ['sim', 'dr', 'grain', 'cc', 'fxb', 'wb', 'r', 'b', 'hi', 'sh', 'color', 'sharp', 'nr', 'clarity']
      .filter((k) => !(mono && ['cc', 'fxb', 'color'].includes(k)));
    const missing = want.filter((k) => out[k] === undefined);
    return { values: out, notes, general, missing, found: want.length - missing.length, total: want.length };
  }

  root.Recipe = { SIMS, MONO, WB, GRAIN, LEVEL, DEFAULTS, RANGES, LABELS, PRESETS, setLang, clean, show, menu, toText, parse, sgn };
  if (typeof module !== 'undefined') module.exports = root.Recipe;
})(typeof window !== 'undefined' ? window : globalThis);
