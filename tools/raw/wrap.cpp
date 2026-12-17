// Dial C: cienka nakładka na LibRaw. Wywołuje RAW do liniowego sRGB i pakuje go do 10 bitów na kanał.
#include "libraw/libraw.h"
#include <emscripten.h>
#include <cmath>
#include <cstdlib>
#include <cstring>
static LibRaw *P = nullptr;
static char err[160];
static float meta[64];
static uint32_t *out = nullptr; static int ow, oh;
static uint32_t lut[65536]; static bool lutok = false;
extern "C" {
EMSCRIPTEN_KEEPALIVE const char *dc_error() { return err; }
EMSCRIPTEN_KEEPALIVE void dc_close() { if (out) { free(out); out = nullptr; } if (P) { delete P; P = nullptr; } }
static int fail(const char *w, int r) { snprintf(err, sizeof err, "%s: %s", w, libraw_strerror(r)); return r ? r : -1; }
EMSCRIPTEN_KEEPALIVE const char *dc_model() { return P ? P->imgdata.idata.model : ""; }
// [0] korekta ekspozycji Fuji w EV, [1] DR zdjęcia, [2] kod symulacji, [3..] balans: 8 x rgb względem balansu zdjęcia
static void readmeta() {
  memset(meta, 0, sizeof meta); 
  auto &fu = P->imgdata.makernotes.fuji; auto &C = P->imgdata.color;
  meta[0] = fu.ExpoMidPointShift; meta[1] = fu.DevelopmentDynamicRange < 1000 ? fu.DevelopmentDynamicRange : fu.AutoDynamicRange < 1000 ? fu.AutoDynamicRange : 0; meta[2] = fu.FilmMode;
  static const int ids[8] = {LIBRAW_WBI_FineWeather, LIBRAW_WBI_Shade, LIBRAW_WBI_FL_D, LIBRAW_WBI_FL_N, LIBRAW_WBI_FL_W, LIBRAW_WBI_Tungsten, LIBRAW_WBI_Underwater, LIBRAW_WBI_Cloudy};
  for (int i = 0; i < 8; i++) {
    float m[3]; bool ok = true;
    for (int c = 0; c < 3; c++) { float v = C.WB_Coeffs[ids[i]][c]; if (v <= 0 && i == 0) v = C.pre_mul[c]; if (v <= 0 || C.cam_mul[c] <= 0) { ok = false; break; } m[c] = v / C.cam_mul[c]; }
    if (!ok) continue;
    float g = m[1]; for (int c = 0; c < 3; c++) m[c] /= g;
    for (int r = 0; r < 3; r++) meta[3 + i * 3 + r] = C.rgb_cam[r][0] * m[0] + C.rgb_cam[r][1] * m[1] + C.rgb_cam[r][2] * m[2];
  }
  }
EMSCRIPTEN_KEEPALIVE float *dc_meta() { return meta; }
EMSCRIPTEN_KEEPALIVE int dc_open(void *buf, int len) {
  dc_close(); err[0] = 0; P = new LibRaw();
  int r = P->open_buffer(buf, len); if (r) return fail("open", r);
  readmeta();
  if ((r = P->unpack())) return fail("unpack", r);
  return 0;
}
EMSCRIPTEN_KEEPALIVE int dc_develop(int half) {
  if (!P) return -1;
  auto &p = P->imgdata.params;
  p.use_camera_wb = 1; p.output_color = 1; p.output_bps = 16; p.gamm[0] = p.gamm[1] = 1; p.no_auto_bright = 1;
  p.adjust_maximum_thr = 0; p.highlight = 0; p.half_size = half; p.user_qual = 2; p.user_flip = -1;
  int r = P->dcraw_process(); if (r) return fail("process", r);
  if (!lutok) { for (int i = 0; i < 65536; i++) lut[i] = (uint32_t)lround(1023 * pow(i / 65535.0, 1 / 2.2)); lutok = true; }
  auto &S = P->imgdata.sizes; int w = S.iwidth, h = S.iheight, f = S.flip;
  ow = f & 4 ? h : w; oh = f & 4 ? w : h;
  if (out) free(out); out = (uint32_t *)malloc((size_t)ow * oh * 4); if (!out) return fail("memory", LIBRAW_UNSUFFICIENT_MEMORY);
  auto *im = P->imgdata.image; bool mono = P->imgdata.idata.colors == 1;
  for (int y = 0; y < oh; y++) for (int x = 0; x < ow; x++) {
    int a = y, b = x; if (f & 4) { int t = a; a = b; b = t; } if (f & 2) a = h - 1 - a; if (f & 1) b = w - 1 - b;
    const ushort *q = im[a * w + b];
    out[y * ow + x] = lut[q[0]] | lut[q[mono ? 0 : 1]] << 10 | lut[q[mono ? 0 : 2]] << 20 | 3u << 30;
  }
  return 0;
}
EMSCRIPTEN_KEEPALIVE uint32_t *dc_pixels() { return out; }
EMSCRIPTEN_KEEPALIVE int dc_w() { return ow; }
EMSCRIPTEN_KEEPALIVE int dc_h() { return oh; }

}
