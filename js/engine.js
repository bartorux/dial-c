/* Podgląd receptury na zdjęciu (WebGL2). To przybliżenie charakteru filmu, nie algorytm Fujifilm. */
(function (root) {
  'use strict';
  const R = root.Recipe;

  // Kąty barw w OKLCh: czerwień, żółć, zieleń, cyjan, błękit, magenta
  const HUES = [29, 105, 143, 200, 262, 328];
  const Z = [0, 1, 0];
  /* c: kontrast, p: punkt obrotu, lift: podniesienie czerni, top: biel, sat: nasycenie,
     sh/hl: zabarwienie cieni i świateł (a,b w OKLab), h: [przesunięcie barwy°, mnożnik nasycenia, jasność] dla HUES */
  const LOOK = {
    1: { c: 0.10, sat: 1.03, h: [Z, Z, Z, Z, Z, Z] },
    2: { c: 0.30, sat: 1.28, h: [[-2, 1.08, -0.01], [0, 1.05, 0], [3, 1.12, -0.03], [0, 1.08, -0.02], [4, 1.12, -0.04], [0, 1.1, 0]] },
    3: { c: 0.02, sat: 1.04, lift: 0.012, h: [[3, 0.92, 0.02], [0, 0.95, 0.01], [0, 1.1, 0], [0, 1.08, 0], [0, 1.08, 0], Z], hl: [0.002, 0.002] },
    4: { c: 0.12, sat: 0.92, h: [[3, 0.94, 0.01], Z, [0, 0.92, 0], Z, [0, 0.94, 0], Z] },
    5: { c: -0.04, sat: 0.86, lift: 0.01, h: [[3, 0.92, 0.01], Z, [0, 0.9, 0], Z, [0, 0.92, 0], Z] },
    11: { c: 0.16, sat: 0.80, h: [[4, 0.92, -0.03], [-5, 0.82, -0.01], [-8, 0.72, -0.02], [-6, 0.80, -0.03], [-9, 0.78, -0.04], [0, 0.8, -0.02]], sh: [-0.002, -0.004], hl: [0, 0.003] },
    16: { c: -0.16, sat: 0.74, lift: 0.03, top: 0.97, h: [[2, 0.95, 0], Z, [-4, 0.88, 0], [-3, 0.95, 0], [-4, 0.92, -0.01], Z], sh: [-0.003, -0.003] },
    17: { c: 0.24, sat: 0.94, h: [[5, 1.04, -0.02], [-6, 0.86, 0], [14, 0.74, -0.03], [-4, 0.92, -0.03], [-12, 0.86, -0.04], [8, 0.92, 0]], sh: [-0.009, -0.001], hl: [0.005, 0.005] },
    18: { c: 0.42, sat: 0.50, h: [Z, Z, Z, Z, Z, Z], sh: [-0.002, -0.003] },
    19: { c: 0.04, sat: 0.96, lift: 0.015, h: [[5, 1.08, 0], [-7, 1.08, 0], [-12, 0.84, 0], [-8, 0.82, 0], [-5, 0.80, 0], Z], sh: [0.004, 0.006], hl: [0.003, 0.016] },
    20: { c: 0.12, sat: 0.97, h: [[2, 0.99, 0], Z, [3, 0.94, -0.01], [-2, 0.96, -0.01], [-4, 0.95, -0.02], Z], sh: [-0.002, -0.001] },
    6: { c: 0.08, mono: [0.30, 0.59, 0.11] }, 7: { c: 0.12, mono: [0.40, 0.55, 0.05] }, 8: { c: 0.2, mono: [0.72, 0.25, 0.03] }, 9: { c: 0.1, mono: [0.18, 0.74, 0.08] },
    10: { c: 0.04, mono: [0.30, 0.59, 0.11], sh: [0.016, 0.040], hl: [0.008, 0.030] },
    12: { c: 0.22, mono: [0.31, 0.58, 0.11] }, 13: { c: 0.25, mono: [0.42, 0.54, 0.04] }, 14: { c: 0.32, mono: [0.74, 0.23, 0.03] }, 15: { c: 0.22, mono: [0.18, 0.75, 0.07] },
  };
  // Zdjęcie ma już ustawiony balans bieli, więc tryb traktujemy jako przesunięcie względem światła dziennego.
  const WB_K = { 2: 0, 0x8020: -250, 0x8021: 250, 4: 0, 0x8006: 1700, 0x8001: 500, 0x8002: -400, 0x8003: -900, 6: -2000, 8: 900 };

  const VS = `#version 300 es
  in vec2 p; out vec2 uv; uniform float flip; void main(){ uv=p*.5+.5; if(flip>0.5) uv.y=1.-uv.y; gl_Position=vec4(p,0.,1.); }`;
  const BLUR = `#version 300 es
  precision highp float; in vec2 uv; out vec4 o; uniform sampler2D t; uniform vec2 d;
  void main(){ vec4 s=texture(t,uv)*.2270; float w[4]=float[](.1946,.1216,.0541,.0162);
    for(int i=0;i<4;i++){ vec2 k=d*float(i+1); s+=(texture(t,uv+k)+texture(t,uv-k))*w[i]; } o=s; }`;
  const FS = `#version 300 es
  precision highp float;
  in vec2 uv; out vec4 o;
  uniform sampler2D src, blur, hue;
  uniform vec2 px; uniform vec3 wb; uniform float ev, con, lift, top, sat, hi, sh, cc, fxb, clar, sharp, grain, gsize, seed, shoulder, mono;
  uniform vec3 mixw; uniform vec2 tsh, thl; uniform vec2 dim; uniform float raw, rk, rn; uniform vec3 rg;
  vec3 lin(vec3 c){ return mix(c/12.92, pow((c+.055)/1.055, vec3(2.4)), step(.04045,c)); }
  vec3 enc(vec3 c){ c=max(c,0.); return mix(c*12.92, 1.055*pow(c,vec3(1./2.4))-.055, step(.0031308,c)); }
  vec3 toLab(vec3 c){ vec3 m=vec3(dot(c,vec3(.4122214708,.5363325363,.0514459929)),dot(c,vec3(.2119034982,.6806995451,.1073969566)),dot(c,vec3(.0883024619,.2817188376,.6299787005)));
    m=pow(max(m,0.),vec3(1./3.)); return vec3(dot(m,vec3(.2104542553,.7936177850,-.0040720468)),dot(m,vec3(1.9779984951,-2.4285922050,.4505937099)),dot(m,vec3(.0259040371,.7827717662,-.8086757660))); }
  vec3 toRgb(vec3 L){ vec3 m=vec3(L.x+.3963377774*L.y+.2158037573*L.z, L.x-.1055613458*L.y-.0638541728*L.z, L.x-.0894841775*L.y-1.2914855480*L.z); m=m*m*m;
    return vec3(dot(m,vec3(4.0767416621,-3.3077115913,.2309699292)),dot(m,vec3(-1.2684380046,2.6097574011,-.3413193965)),dot(m,vec3(-.0041960863,-.7034186147,1.7076147010))); }
  float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
  float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y)-.5; }
  vec3 curve(vec3 x){
    x=clamp(x,0.,1.);
    vec3 s=x*x*(3.-2.*x); x=mix(x,con>=0.?s:2.*x-s,abs(con));
    x-=shoulder*smoothstep(.55,1.,x)*x*.10;
    x+=hi*.052*4.*x*(1.-x)*smoothstep(.35,.85,x);
    x-=sh*.050*4.*x*(1.-x)*(1.-smoothstep(.12,.62,x));
    return lift+x*(top-lift);
  }
  // RAW: liniowe światło z zapasem w jasnych partiach. Ekspozycja i balans działają przed krzywą, jak w aparacie.
  vec3 px3(vec3 t){ if(raw<.5) return t; vec3 x=pow(pow(t,vec3(2.2))*rg,vec3(1.5)); return enc(min(rn*x/(x+rk),1.)); }
  void main(){
    vec3 c=px3(texture(src,uv).rgb);
    vec3 n=(px3(texture(src,uv+vec2(px.x,0)).rgb)+px3(texture(src,uv-vec2(px.x,0)).rgb)+px3(texture(src,uv+vec2(0,px.y)).rgb)+px3(texture(src,uv-vec2(0,px.y)).rgb))*.25;
    vec3 w=vec3(.299,.587,.114);
    float y=dot(c,w);
    c+=(y-dot(n,w))*sharp;
    float yb=dot(px3(texture(blur,uv).rgb),w);
    c+=clamp(y-yb,-.25,.25)*clar*4.*y*(1.-y);
    vec3 l=lin(clamp(c,0.,1.))*wb*exp2(ev);
    if(mono>.5){ float g=dot(l,mixw); vec3 e=curve(enc(vec3(g))); vec3 L=toLab(lin(e)); L.yz=mix(tsh,thl,smoothstep(.2,.9,L.x))*smoothstep(0.,.25,L.x)*(1.-smoothstep(.93,1.,L.x)); c=enc(toRgb(L)); }
    else {
      c=curve(enc(l));
      vec3 L=toLab(lin(c)); float C=length(L.yz), H=atan(L.z,L.y);
      vec3 a=texture(hue,vec2(H/6.2831853+.5,.5)).rgb; // barwa, nasycenie, jasność
      float k=smoothstep(.01,.09,C);
      H+=a.x*k; C*=sat*mix(1.,a.y,k); L.x+=a.z*smoothstep(.02,.2,C);
      L.x-=cc*.028*smoothstep(.07,.22,C);
      float bl=smoothstep(1.1,.35,abs(atan(sin(H-4.55),cos(H-4.55))));
      L.x-=fxb*.034*bl*smoothstep(.03,.14,C); C*=1.+fxb*.05*bl;
      L.yz=C*vec2(cos(H),sin(H))+mix(tsh,thl,smoothstep(.25,.85,L.x))*smoothstep(0.,.25,L.x)*(1.-smoothstep(.95,1.,L.x));
      c=enc(toRgb(L));
    }
    if(grain>0.){ vec2 q=uv*dim/gsize; float g=vn(q+seed)*.65+vn(q*2.1+seed*1.7+19.)*.5; float yy=clamp(dot(c,w),0.,1.); c+=g*grain*(.18+.82*4.*yy*(1.-yy)); }
    o=vec4(clamp(c,0.,1.),1.);
  }`;

  class Engine {
    constructor(canvas) {
      this.cv = canvas;
      const gl = (this.gl = canvas.getContext('webgl2', { preserveDrawingBuffer: true, premultipliedAlpha: false, antialias: false }));
      if (!gl) throw new Error('webgl2');
      const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s.trim()); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
      const prog = (f) => {
        const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, f)); gl.bindAttribLocation(p, 0, 'p'); gl.linkProgram(p);
        if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
        const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); } return { p, u };
      };
      this.main = prog(FS); this.blur = prog(BLUR);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      const tex = (f) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, f], [gl.TEXTURE_MAG_FILTER, f], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; };
      this.src = tex(gl.LINEAR); this.small = [tex(gl.LINEAR), tex(gl.LINEAR)]; this.fb = this.small.map(() => gl.createFramebuffer());
      this.hue = tex(gl.NEAREST);
      this.max = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), 8192);
      this.hueSim = null; this.w = this.h = 0;
    }
    // el: obraz, płótno, wideo albo RAW z raw.js ({data, gain, wb})
    setSource(el, w, h) {
      const gl = this.gl; this.w = w; this.h = h; this.raw = el.data && el.gain ? el : null;
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.src); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      if (this.raw) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB10_A2, w, h, 0, gl.RGBA, gl.UNSIGNED_INT_2_10_10_10_REV, el.data);
      else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, el);
      const k = 320 / Math.max(w, h), sw = Math.max(1, Math.round(w * k)), shh = Math.max(1, Math.round(h * k));
      for (let i = 0; i < 2; i++) { gl.bindTexture(gl.TEXTURE_2D, this.small[i]); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, sw, shh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb[i]); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.small[i], 0); }
      gl.useProgram(this.blur.p); gl.uniform1i(this.blur.u.t, 0); gl.uniform1f(this.blur.u.flip, 0); gl.viewport(0, 0, sw, shh);
      const pass = (from, to, dx, dy) => { gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb[to]); gl.bindTexture(gl.TEXTURE_2D, from); gl.uniform2f(this.blur.u.d, dx, dy); gl.drawArrays(gl.TRIANGLES, 0, 3); };
      pass(this.src, 0, 1.6 / sw, 0); pass(this.small[0], 1, 0, 1.6 / shh); pass(this.small[1], 0, 3 / sw, 0); pass(this.small[0], 1, 0, 3 / shh);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    _hue(sim) {
      if (this.hueSim === sim) return; this.hueSim = sim;
      const h = LOOK[sim].h || [Z, Z, Z, Z, Z, Z], d = new Float32Array(720 * 4);
      for (let i = 0; i < 720; i++) {
        const a = ((((i + 0.5) / 720 - 0.5) * 360) + 360) % 360;
        let j = HUES.findIndex((x) => x > a); if (j < 0) j = 0; const q = (j + 5) % 6;
        const span = (HUES[j] - HUES[q] + 360) % 360, t0 = ((a - HUES[q] + 360) % 360) / span, t = t0 * t0 * (3 - 2 * t0);
        for (let k = 0; k < 3; k++) d[i * 4 + k] = (h[q][k] * (1 - t) + h[j][k] * t) * (k ? 1 : Math.PI / 180);
        d[i * 4 + 3] = 1;
      }
      const gl = this.gl; gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.hue); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 720, 1, 0, gl.RGBA, gl.FLOAT, d);
    }
    // split 0..1: lewa część kadru to oryginał, prawa to receptura; null wyłącza podział
    render(r, o) {
      const { width, height, split = null } = o; this._draw(r, o); if (split === null || o.original || !this.w) return;
      const gl = this.gl, x = Math.round(width * split); if (!x) return;
      gl.enable(gl.SCISSOR_TEST); gl.scissor(0, 0, x, height); this._draw(r, { ...o, original: true }); gl.disable(gl.SCISSOR_TEST);
    }
    _draw(r, { width, height, ev = 0, original = false, seed = 7 }) {
      const gl = this.gl; if (!this.w) return;
      if (this.cv.width !== width || this.cv.height !== height) { this.cv.width = width; this.cv.height = height; }
      r = original ? { ...R.DEFAULTS } : r;
      const L = LOOK[r.sim], off = original; this._hue(r.sim);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, width, height); gl.useProgram(this.main.p);
      const u = this.main.u, f = (k, v) => gl.uniform1f(u[k], v);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.src); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.small[1]); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.hue);
      gl.uniform1i(u.src, 0); gl.uniform1i(u.blur, 1); gl.uniform1i(u.hue, 2); f('flip', 1);
      const s = Math.max(1, this.w / 1800); gl.uniform2f(u.px, s / this.w, s / this.h);
      // Krzywa RAW: szarość 18% zostaje na miejscu, a biel wypada tam, gdzie pozwala zakres dynamiki z receptury.
      const raw = this.raw; let rwb = [1, 1, 1], known = false, cut = false;
      f('raw', raw ? 1 : 0);
      if (raw) {
        const want = { 100: 1.65, 200: 3.3, 400: 6.6 }[r.dr], W = Math.max(1, Math.min(raw.gain, want)), A = W ** 1.5, B = 0.18 ** 1.5, t = 1 / 0.18, k = (A * B * (t - 1)) / (A - t * B); cut = raw.gain < want * 0.9;
        if (!off) { known = !!raw.wb[r.wb]; rwb = raw.wb[r.wb] || (r.wb === 0x8007 && raw.wb[4]) || rwb; }
        const e = raw.gain * Math.pow(2, off ? 0 : ev); gl.uniform3f(u.rg, ...rwb.map((x) => x * e)); f('rk', k); f('rn', (A + k) / A);
      }
      const dk = known ? 0 : r.wb === 0x8007 ? (1e6 / 5500 - 1e6 / r.kelvin) / 11 : WB_K[r.wb] ? (1e6 / 5500 - 1e6 / (5500 + WB_K[r.wb])) / 11 : 0; // w miredach, łagodnie
      let g = [Math.exp(dk * 0.030 + r.r * 0.026), Math.exp(-(r.r + r.b) * 0.004), Math.exp(-dk * 0.042 + r.b * 0.030)];
      const n = 0.2126 * g[0] + 0.7152 * g[1] + 0.0722 * g[2]; g = g.map((x) => x / n);
      gl.uniform3f(u.wb, ...(off ? [1, 1, 1] : g));
      f('ev', off || raw ? 0 : ev); f('con', off ? 0 : L.c); f('lift', off ? 0 : L.lift || 0); f('top', off ? 1 : L.top || 1);
      f('sat', off ? 1 : L.mono ? 1 : L.sat * (1 + r.color * 0.085)); f('hi', r.hi); f('sh', r.sh); f('shoulder', off || (raw && !cut) ? 0 : { 100: 0, 200: 0.6, 400: 1.2 }[r.dr]);
      f('cc', r.cc); f('fxb', r.fxb); f('clar', r.clarity * 0.16); f('sharp', (raw ? 0.22 : 0) + (off ? 0 : r.sharp * 0.16 - Math.max(0, r.nr) * 0.05));
      f('mono', L.mono ? 1 : 0); gl.uniform3f(u.mixw, ...(L.mono || [0.3, 0.59, 0.11])); gl.uniform2f(u.tsh, ...(L.sh || [0, 0])); gl.uniform2f(u.thl, ...(L.hl || [0, 0]));
      f('grain', [0, 0, 0.075, 0.135, 0.085, 0.15][r.grain]);
      // Ziarno liczone w ułamku kadru, więc na podglądzie i w pliku wygląda tak samo.
      const long = 2000, a = this.w >= this.h ? [long, (long * this.h) / this.w] : [(long * this.w) / this.h, long];
      gl.uniform2f(u.dim, ...a); f('gsize', r.grain >= 4 ? 2.9 : 1.7); f('seed', seed);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
  }
  root.Engine = Engine;
})(window);
