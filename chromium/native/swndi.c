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
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#ifdef _WIN32
#include <winsock2.h>
#include <ws2tcpip.h>
#include <windows.h>
#include <process.h>
typedef SOCKET sock; typedef HMODULE lib;
#define BADSOCK INVALID_SOCKET
#define closesock closesocket
#define sym(l, n) ((void *)GetProcAddress(l, n))
static double now(void) { return GetTickCount64() / 1000.0; }
#else
#include <arpa/inet.h>
#include <dirent.h>
#include <dlfcn.h>
#include <netinet/in.h>
#include <netinet/tcp.h>
#include <pthread.h>
#include <signal.h>
#include <sys/select.h>
#include <sys/socket.h>
#include <unistd.h>
typedef int sock; typedef void *lib;
#define BADSOCK (-1)
#define closesock close
#define sym dlsym
static double now(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec + t.tv_nsec / 1e9; }
#endif

/* what is used of the NDI library */
typedef struct { const char *name, *url; } Source;
typedef struct { bool local; const char *groups, *ips; } FindSet;
typedef struct { Source src; int color, bandwidth; bool fields; const char *name; } RecvSet;
typedef struct { const char *name, *groups; bool clock_video, clock_audio; } SendSet;
typedef struct { int w, h; uint32_t fourcc; int rn, rd; float aspect; int format; int64_t timecode; uint8_t *data; int stride; const char *meta; int64_t stamp; } Video;
enum { FRAME_VIDEO = 1, FASTEST = 100, HIGHEST = 100 };
#define CC(a, b, c, d) ((uint32_t)(a) | (uint32_t)(b) << 8 | (uint32_t)(c) << 16 | (uint32_t)(d) << 24)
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

static void say_str(const char *s) {
  putchar('"');
  for (; *s; s++) { unsigned char c = *s; if (c == '"' || c == '\\') printf("\\%c", c); else if (c < 32) printf("\\u%04x", c); else putchar(c); }
  putchar('"');
}

/* StageWall closed (or crashed): stop */
#ifdef _WIN32
static void __cdecl watch(void *x) { char b[64]; (void)x; while (fread(b, 1, 1, stdin) == 1) {} exit(0); }
static void watch_parent(void) { _beginthread(watch, 0, 0); }
#else
static void *watch(void *x) { char b[64]; (void)x; while (read(0, b, sizeof b) > 0) {} _exit(0); return 0; }
static void watch_parent(void) { pthread_t t; pthread_create(&t, 0, watch, 0); }
#endif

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

static int send_all(sock c, const uint8_t *b, size_t n) {
  while (n) { int k = send(c, (const char *)b, n > (1 << 20) ? (1 << 20) : (int)n, 0); if (k <= 0) return 0; b += k; n -= k; }
  return 1;
}
static void put32(uint8_t *p, uint32_t v) { p[0] = v; p[1] = v >> 8; p[2] = v >> 16; p[3] = v >> 24; }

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

static int readable(sock s) { fd_set r; struct timeval t = { 0, 0 }; FD_ZERO(&r); FD_SET(s, &r); return select((int)s + 1, &r, 0, 0, &t) > 0; }

/* a port on 127.0.0.1 with a key that is new every time, told to StageWall */
static sock serve(char key[33]) {
  { uint8_t k[16] = { 0 };
#ifdef _WIN32
    HMODULE adv = LoadLibraryA("advapi32.dll"); BOOLEAN (WINAPI *rnd)(PVOID, ULONG) = adv ? (void *)GetProcAddress(adv, "SystemFunction036") : 0; if (!rnd || !rnd(k, 16)) return BADSOCK;
#else
    FILE *u = fopen("/dev/urandom", "rb"); if (!u || fread(k, 1, 16, u) != 16) return BADSOCK; fclose(u);
#endif
    for (int i = 0; i < 16; i++) sprintf(key + 2 * i, "%02x", k[i]); }
  sock l = socket(AF_INET, SOCK_STREAM, 0); struct sockaddr_in a; memset(&a, 0, sizeof a); a.sin_family = AF_INET; a.sin_addr.s_addr = htonl(INADDR_LOOPBACK); socklen_t al = sizeof a;
  if (l == BADSOCK || bind(l, (struct sockaddr *)&a, sizeof a) || listen(l, 4) || getsockname(l, (struct sockaddr *)&a, &al)) return BADSOCK;
  printf("{\"port\":%d,\"key\":\"%s\"}\n", ntohs(a.sin_port), key); fflush(stdout);
  return l;
}

static int do_recv(void) {
  char name[1024]; if (!fgets(name, sizeof name, stdin)) return 1; name[strcspn(name, "\r\n")] = 0; watch_parent();
  char key[33]; sock l = serve(key); if (l == BADSOCK) return 1;

  void *f = finder(); RecvSet rs = { { name, 0 }, FASTEST, HIGHEST, false, "StageWall" }; void *r = recv_new(&rs); if (!r) { puts("{\"error\":\"start\"}"); return 1; }
  sock c = BADSOCK; uint8_t *buf = 0; size_t cap = 0; uint32_t seq = 0; int on = -1, tw = 0, th = 0; double look = 0; char url[512] = ""; uint32_t odd = 0;
  for (;;) {
    if (readable(l)) { /* a new client takes over from the last one */
      sock n = accept(l, 0, 0);
      if (n != BADSOCK) {
        char q[2048]; int got = 0, good = 0;
#ifdef _WIN32
        DWORD t = 1000;
#else
        struct timeval t = { 1, 0 };
#endif
        setsockopt(n, SOL_SOCKET, SO_RCVTIMEO, (void *)&t, sizeof t);
        while (got < (int)sizeof q - 1) { int k = recv(n, q + got, sizeof q - 1 - got, 0); if (k <= 0) break; got += k; q[got] = 0; if (strstr(q, "\r\n\r\n")) { good = !strncmp(q, "GET /", 5) && !strncmp(q + 5, key, 32) && q[37] == ' '; break; } }
        if (good) {
          static const char *h = "HTTP/1.1 200 OK\r\nContent-Type: application/octet-stream\r\nCache-Control: no-store\r\nAccess-Control-Allow-Origin: *\r\nConnection: close\r\n\r\n";
          int big = 4 << 20, one = 1;
#ifdef _WIN32
          DWORD st = 5000;
#else
          struct timeval st = { 5, 0 };
#endif
          setsockopt(n, SOL_SOCKET, SO_SNDBUF, (void *)&big, sizeof big); setsockopt(n, IPPROTO_TCP, TCP_NODELAY, (void *)&one, sizeof one); setsockopt(n, SOL_SOCKET, SO_SNDTIMEO, (void *)&st, sizeof st);
          if (c != BADSOCK) closesock(c);
          c = n; if (!send_all(c, (const uint8_t *)h, strlen(h))) { closesock(c); c = BADSOCK; }
        } else { static const char *h = "HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"; send_all(n, (const uint8_t *)h, strlen(h)); closesock(n); }
      }
    }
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

static int take(sock c, uint8_t *b, size_t n) { while (n) { int k = recv(c, (char *)b, n > (1 << 20) ? (1 << 20) : (int)n, 0); if (k <= 0) return 0; b += k; n -= k; } return 1; }
static uint32_t get32(const uint8_t *p) { return p[0] | (uint32_t)p[1] << 8 | (uint32_t)p[2] << 16 | (uint32_t)p[3] << 24; }
static int do_send(void) {
  char name[256]; if (!fgets(name, sizeof name, stdin)) return 1; name[strcspn(name, "\r\n")] = 0; watch_parent();
  SendSet ss = { name, 0, false, false }; void *o = send_new(&ss); if (!o) { puts("{\"error\":\"start\"}"); return 1; }
  char key[33]; sock l = serve(key); if (l == BADSOCK) return 1;
  static uint8_t q[16384]; uint8_t *pic = 0; size_t cap = 0; int links = -1; double look = 0;
  static const char *ok = "HTTP/1.1 200 OK\r\nContent-Length: 0\r\nAccess-Control-Allow-Origin: *\r\n\r\n", *no = "HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n";
  for (;;) {
    sock c = accept(l, 0, 0); if (c == BADSOCK) continue; int big = 8 << 20, one = 1;
    setsockopt(c, SOL_SOCKET, SO_RCVBUF, (void *)&big, sizeof big); setsockopt(c, IPPROTO_TCP, TCP_NODELAY, (void *)&one, sizeof one);
    size_t got = 0;
    for (;;) { /* one request after the other on the same connection */
      char *end = 0; while (q[got] = 0, !(end = strstr((char *)q, "\r\n\r\n")) && got < sizeof q - 1) { int k = recv(c, (char *)q + got, (int)(sizeof q - 1 - got), 0); if (k <= 0) goto done; got += k; }
      if (!end) break;
      size_t head = end + 4 - (char *)q, len = 0; for (char *p = (char *)q; p < end; p++) if ((p[0] | 32) == 'c' && !(p - 1 >= (char *)q && p[-1] != '\n')) { char w[16] = ""; for (int i = 0; i < 15 && p[i]; i++) w[i] = p[i] | 32; if (!strncmp(w, "content-length:", 15)) len = strtoull(p + 15, 0, 10); }
      if (strncmp((char *)q, "POST /", 6) || strncmp((char *)q + 6, key, 32) || len < 32 || len > ((size_t)1 << 29)) { send_all(c, (const uint8_t *)no, strlen(no)); break; }
      if (cap < len) { free(pic); pic = malloc(len); cap = pic ? len : 0; if (!pic) break; }
      size_t have = got - head; if (have > len) have = len; memcpy(pic, q + head, have); if (!take(c, pic + have, len - have)) break;
      size_t left = got - head - have; memmove(q, q + head + have, left); got = left;
      if (memcmp(pic, "SWF2", 4)) break;
      Video v; memset(&v, 0, sizeof v); v.w = (int)get32(pic + 4); v.h = (int)get32(pic + 8); v.fourcc = get32(pic + 12); v.rn = (int)get32(pic + 16); v.rd = (int)get32(pic + 20); v.stride = (int)get32(pic + 24); v.format = 1; v.timecode = INT64_MAX; v.data = pic + 32;
      if (v.w < 16 || v.h < 16 || v.w > 16384 || v.h > 16384 || v.stride < v.w * (v.fourcc == CC('U', 'Y', 'V', 'Y') ? 2 : 4) || (size_t)v.stride * v.h > len - 32) break;
      send_video(o, &v);
      if (now() - look > 1) { look = now(); int n = send_links(o, 0); if (n != links) { links = n; printf("{\"links\":%d}\n", n); fflush(stdout); } }
      if (!send_all(c, (const uint8_t *)ok, strlen(ok))) break;
    }
    done: closesock(c);
  }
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
