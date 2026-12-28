/* swndi: receives and sends NDI for StageWall. It uses the NDI runtime installed on this computer (NDI Tools or the NDI
   Runtime; both free from ndi.video) and brings none of its own.

     swndi list    writes the sources on the network to stdout, one JSON line each time they change
     swndi recv    reads a source's name (UTF-8, one line) from stdin, receives it, and serves its pictures on
                   127.0.0.1; writes {"port":…,"key":…} first, then a line each time something changes

     swndi send    reads the name to send under (UTF-8, one line) from stdin and announces that source; takes its
                   pictures on 127.0.0.1 as POST /<key> with 32 bytes ("SWF2", width, height, FourCC, rate
                   numerator, rate denominator, bytes in a line, 0) and then the picture

   A client asks for GET /<key> and gets an endless answer: for every picture 32 bytes (little endian: "SWF1",
   width, height, alpha 0/1, rate numerator, rate denominator, size, sequence) and then the picture as I420, or
   I420 and an alpha plane. A client that is slow gets fewer pictures, never late ones. Both stop when stdin closes.
   NDI® is a registered trademark of Vizrt NDI AB. */
#include "swpipe.h"

/* what is used of the NDI library */
typedef struct { const char *name, *url; } Source;
typedef struct { bool local; const char *groups, *ips; } FindSet;
typedef struct { Source src; int color, bandwidth; bool fields; const char *name; } RecvSet;
typedef struct { const char *name, *groups; bool clock_video, clock_audio; } SendSet;
typedef struct { int w, h; uint32_t fourcc; int rn, rd; float aspect; int format; int64_t timecode; uint8_t *data; int stride; const char *meta; int64_t stamp; } Video;
enum { FRAME_VIDEO = 1, FASTEST = 100, HIGHEST = 100 };
static bool (*ndi_init)(void);
static void *(*find_new)(const FindSet *);
static bool (*find_wait)(void *, uint32_t);
static const Source *(*find_get)(void *, uint32_t *);
static void *(*recv_new)(const RecvSet *);
static void (*recv_connect)(void *, const Source *);
static int (*recv_get)(void *, Video *, void *, void *, uint32_t);
static void (*recv_free)(void *, const Video *);
static int (*recv_links)(void *);
static void *(*send_new)(const SendSet *);
static void (*send_video)(void *, const Video *);
static int (*send_links)(void *, uint32_t);

static lib open_lib(const char *p) {
#ifdef _WIN32
  wchar_t w[1024]; if (!MultiByteToWideChar(CP_UTF8, 0, p, -1, w, 1024)) return 0;
  return LoadLibraryExW(w, 0, LOAD_WITH_ALTERED_SEARCH_PATH);
#else
  return dlopen(p, RTLD_NOW | RTLD_LOCAL);
#endif
}
static lib find_lib(void) {
  static const char *env[] = { "STAGEWALL_NDI_DIR", "NDI_RUNTIME_DIR_V7", "NDI_RUNTIME_DIR_V6", "NDI_RUNTIME_DIR_V5", "NDI_RUNTIME_DIR_V4", 0 };
  char p[1200]; lib l;
#ifdef _WIN32
  static const char *dll = "Processing.NDI.Lib.x64.dll";
  for (int i = 0; env[i]; i++) {
    wchar_t k[64], v[900]; char u[1000]; MultiByteToWideChar(CP_UTF8, 0, env[i], -1, k, 64);
    DWORD n = GetEnvironmentVariableW(k, v, 900); if (!n || n >= 900) continue;
    if (!WideCharToMultiByte(CP_UTF8, 0, v, -1, u, sizeof u, 0, 0)) continue;
    snprintf(p, sizeof p, "%s\\%s", u, dll); if ((l = open_lib(p))) return l;
  }
  static const char *dirs[] = { "C:\\Program Files\\NDI\\NDI 6 Runtime\\v6", "C:\\Program Files\\NDI\\NDI 6 Tools\\Runtime", "C:\\Program Files\\NDI\\NDI 5 Runtime\\v5", "C:\\Program Files\\NDI\\NDI 5 Tools\\Runtime", 0 };
  for (int i = 0; dirs[i]; i++) { snprintf(p, sizeof p, "%s\\%s", dirs[i], dll); if ((l = open_lib(p))) return l; }
#else
  static const char *names[] = { "libndi.dylib", "libndi.6.dylib", "libndi.5.dylib", "libndi.4.dylib", "libndi_advanced.dylib", "libndi.so.6", "libndi.so.5", "libndi.so", 0 };
  static const char *dirs[] = { "/usr/local/lib", "/Library/NDI SDK for Apple/lib/macOS", "/opt/homebrew/lib", "/usr/lib", 0 };
  for (int i = 0; env[i]; i++) { const char *d = getenv(env[i]); if (d && *d) for (int k = 0; names[k]; k++) { snprintf(p, sizeof p, "%s/%s", d, names[k]); if ((l = open_lib(p))) return l; } }
  for (int i = 0; dirs[i]; i++) for (int k = 0; names[k]; k++) { snprintf(p, sizeof p, "%s/%s", dirs[i], names[k]); if ((l = open_lib(p))) return l; }
  /* NDI Tools for Mac keeps the library inside its programs */
  DIR *a = opendir("/Applications"); struct dirent *e;
  if (a) { while ((e = readdir(a))) if (!strncmp(e->d_name, "NDI ", 4) && strstr(e->d_name, ".app"))
      for (int k = 0; k < 5; k++) { snprintf(p, sizeof p, "/Applications/%s/Contents/Frameworks/%s", e->d_name, names[k]); if ((l = open_lib(p))) { closedir(a); return l; } }
    closedir(a); }
#endif
  return 0;
}
static bool load(void) {
  lib l = find_lib(); if (!l) return false;
#define GET(v, n) if (!(*(void **)&v = sym(l, n))) return false
  GET(ndi_init, "NDIlib_initialize"); GET(find_new, "NDIlib_find_create_v2"); GET(find_wait, "NDIlib_find_wait_for_sources"); GET(find_get, "NDIlib_find_get_current_sources");
  GET(recv_new, "NDIlib_recv_create_v3"); GET(recv_connect, "NDIlib_recv_connect"); GET(recv_get, "NDIlib_recv_capture_v2"); GET(recv_free, "NDIlib_recv_free_video_v2"); GET(recv_links, "NDIlib_recv_get_no_connections");
  GET(send_new, "NDIlib_send_create"); GET(send_video, "NDIlib_send_send_video_v2"); GET(send_links, "NDIlib_send_get_no_connections");
  return ndi_init();
}

static void *finder(void) { FindSet f = { true, 0, getenv("STAGEWALL_NDI_IPS") }; return find_new(&f); }

static int do_list(void) {
  watch_parent(); void *f = finder(); if (!f) { puts("{\"error\":\"start\"}"); return 1; }
  char *was = 0; bool first = true;
  for (;;) {
    find_wait(f, first ? 1500 : 5000);
    uint32_t n = 0; const Source *s = find_get(f, &n); size_t len = 1; for (uint32_t i = 0; i < n; i++) len += strlen(s[i].name) + 1;
    char *is = calloc(1, len); for (uint32_t i = 0; i < n; i++) { strcat(is, s[i].name); strcat(is, "\n"); }
    if (first || !was || strcmp(is, was)) { printf("{\"sources\":["); for (uint32_t i = 0; i < n; i++) { if (i) putchar(','); say_str(s[i].name); } puts("]}"); fflush(stdout); free(was); was = is; } else free(is);
    first = false;
  }
}

/* one line of U Y V Y to a line of Y, and (from two lines) half a line each of U and V */
static void luma(const uint8_t *restrict s, uint8_t *restrict y, int w) { for (int x = 0; x < w; x++) y[x] = s[2 * x + 1]; }
static void chroma(const uint8_t *restrict a, const uint8_t *restrict b, uint8_t *restrict u, uint8_t *restrict v, int n) {
  for (int x = 0; x < n; x++) { u[x] = (a[4 * x] + b[4 * x] + 1) >> 1; v[x] = (a[4 * x + 2] + b[4 * x + 2] + 1) >> 1; }
}
/* the picture as I420(A), with even sides; returns its size, 0 when its format isn't known */
static size_t pack(const Video *f, uint8_t **buf, size_t *cap, int *W, int *H, int *A) {
  int w = f->w & ~1, h = f->h & ~1, a = f->fourcc == CC('U', 'Y', 'V', 'A'); if (w < 2 || h < 2 || w > 16384 || h > 16384) return 0;
  size_t Y = (size_t)w * h, need = 32 + Y + Y / 2 + (a ? Y : 0); if (*cap < need) { free(*buf); *buf = malloc(need); *cap = *buf ? need : 0; if (!*buf) return 0; }
  uint8_t *y = *buf + 32, *u = y + Y, *v = u + Y / 4, *al = v + Y / 4; const uint8_t *s = f->data; int st = f->stride;
  if (a || f->fourcc == CC('U', 'Y', 'V', 'Y')) {
    if (!st) st = f->w * 2;
    for (int r = 0; r < h; r += 2) { const uint8_t *p = s + (size_t)r * st, *q = p + st; luma(p, y + (size_t)r * w, w); luma(q, y + (size_t)(r + 1) * w, w); chroma(p, q, u + (size_t)(r / 2) * (w / 2), v + (size_t)(r / 2) * (w / 2), w / 2); }
    if (a) { const uint8_t *p = s + (size_t)st * f->h; for (int r = 0; r < h; r++) memcpy(al + (size_t)r * w, p + (size_t)r * (st / 2), w); }
  } else if (f->fourcc == CC('N', 'V', '1', '2') || f->fourcc == CC('I', '4', '2', '0') || f->fourcc == CC('Y', 'V', '1', '2')) {
    if (!st) st = f->w;
    const uint8_t *c = s + (size_t)st * f->h; for (int r = 0; r < h; r++) memcpy(y + (size_t)r * w, s + (size_t)r * st, w);
    if (f->fourcc == CC('N', 'V', '1', '2')) for (int r = 0; r < h / 2; r++) for (int x = 0; x < w / 2; x++) { u[(size_t)r * (w / 2) + x] = c[(size_t)r * st + 2 * x]; v[(size_t)r * (w / 2) + x] = c[(size_t)r * st + 2 * x + 1]; }
    else { const uint8_t *d = c + (size_t)(st / 2) * (f->h / 2), *cu = f->fourcc == CC('I', '4', '2', '0') ? c : d, *cv = cu == c ? d : c; for (int r = 0; r < h / 2; r++) { memcpy(u + (size_t)r * (w / 2), cu + (size_t)r * (st / 2), w / 2); memcpy(v + (size_t)r * (w / 2), cv + (size_t)r * (st / 2), w / 2); } }
  } else return 0;
  *W = w; *H = h; *A = a; return need;
}

static int do_recv(void) {
  char name[1024]; if (!fgets(name, sizeof name, stdin)) return 1; name[strcspn(name, "\r\n")] = 0; watch_parent();
  char key[33]; sock l = serve(key); if (l == BADSOCK) return 1;

  void *f = finder(); RecvSet rs = { { name, 0 }, FASTEST, HIGHEST, false, "StageWall" }; void *r = recv_new(&rs); if (!r) { puts("{\"error\":\"start\"}"); return 1; }
  sock c = BADSOCK; uint8_t *buf = 0; size_t cap = 0; uint32_t seq = 0; int on = -1, tw = 0, th = 0; double look = 0; char url[512] = ""; uint32_t odd = 0;
  for (;;) {
    c = client(l, c, key); /* a new client takes over from the last one */
    Video v; memset(&v, 0, sizeof v);
    if (recv_get(r, &v, 0, 0, 250) == FRAME_VIDEO) {
      /* only the newest picture counts */
      for (int k = 0; k < 8; k++) { Video n; memset(&n, 0, sizeof n); if (recv_get(r, &n, 0, 0, 0) != FRAME_VIDEO) break; recv_free(r, &v); v = n; }
      int w = 0, h = 0, al2 = 0; size_t n = pack(&v, &buf, &cap, &w, &h, &al2);
      if (!n && v.fourcc != odd) { odd = v.fourcc; printf("{\"error\":\"format\",\"fourcc\":%u}\n", odd); fflush(stdout); }
      if (n) {
        if (on != 1 || w != tw || h != th) { on = 1; tw = w; th = h; printf("{\"on\":true,\"w\":%d,\"h\":%d,\"rn\":%d,\"rd\":%d,\"alpha\":%s}\n", w, h, v.rn, v.rd, al2 ? "true" : "false"); fflush(stdout); }
        if (c != BADSOCK) {
          memcpy(buf, "SWF1", 4); put32(buf + 4, w); put32(buf + 8, h); put32(buf + 12, al2); put32(buf + 16, v.rn); put32(buf + 20, v.rd); put32(buf + 24, (uint32_t)(n - 32)); put32(buf + 28, seq++);
          if (!send_all(c, buf, n)) { closesock(c); c = BADSOCK; }
        }
      }
      recv_free(r, &v);
    }
    /* a source that moved to another address, or that comes back, is connected again */
    if (now() - look > 1) {
      look = now(); int links = recv_links(r);
      if (!links) {
        if (on != 0) { on = 0; puts("{\"on\":false}"); fflush(stdout); }
        uint32_t n = 0; const Source *s = f ? find_get(f, &n) : 0;
        for (uint32_t i = 0; i < n; i++) if (!strcmp(s[i].name, name)) { if (strcmp(url, s[i].url ? s[i].url : "")) { snprintf(url, sizeof url, "%s", s[i].url ? s[i].url : ""); recv_connect(r, &s[i]); } break; }
      }
    }
  }
}

static void *sender; static int links = -1; static double asked;
static void ndi_picture(uint8_t *b, int w, int h, int st, uint32_t cc, int rn, int rd) {
  Video v; memset(&v, 0, sizeof v); v.w = w; v.h = h; v.fourcc = cc; v.rn = rn; v.rd = rd; v.stride = st; v.format = 1; v.timecode = INT64_MAX; v.data = b; send_video(sender, &v);
  if (now() - asked > 1) { asked = now(); int n = send_links(sender, 0); if (n != links) { links = n; printf("{\"links\":%d}\n", n); fflush(stdout); } }
}
static int do_send(void) {
  char name[256]; if (!fgets(name, sizeof name, stdin)) return 1; name[strcspn(name, "\r\n")] = 0; watch_parent();
  SendSet ss = { name, 0, false, false }; void *o = send_new(&ss); if (!o) { puts("{\"error\":\"start\"}"); return 1; }
  char key[33]; sock l = serve(key); if (l == BADSOCK) return 1;
  sender = o; posts(l, key, ndi_picture); return 1;
}

int main(int argc, char **argv) {
#ifdef _WIN32
  WSADATA d; WSAStartup(MAKEWORD(2, 2), &d); SetErrorMode(SEM_FAILCRITICALERRORS | SEM_NOOPENFILEERRORBOX);
#else
  signal(SIGPIPE, SIG_IGN);
#endif
  if (argc < 2) return 2;
  if (!load()) { puts("{\"error\":\"runtime\"}"); fflush(stdout); return 3; }
  if (!strcmp(argv[1], "list")) return do_list();
  if (!strcmp(argv[1], "recv")) return do_recv();
  if (!strcmp(argv[1], "send")) return do_send();
  return 2;
}
