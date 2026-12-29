/* What StageWall's helpers for live pictures share (swndi for NDI, swshare for Spout and Syphon): one JSON line each time
   something changes, and pictures to and from StageWall's page over 127.0.0.1, with a key that is new every time.

   Out of the helper: GET /<key> gets an endless answer: for every picture 32 bytes (little endian: "SWF1", width, height,
   kind (0 I420, 1 I420 and alpha, 2 BGRA), rate numerator, rate denominator, size, sequence) and then the picture.
   Into the helper: POST /<key> with 32 bytes ("SWF2", width, height, FourCC, rate numerator, rate denominator, bytes in a
   line, 0) and then the picture. */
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
#define av_unused __attribute__((unused))
#define CC(a, b, c, d) ((uint32_t)(a) | (uint32_t)(b) << 8 | (uint32_t)(c) << 16 | (uint32_t)(d) << 24)

static av_unused void say_str(const char *s) {
  putchar('"');
  for (; *s; s++) { unsigned char c = *s; if (c == '"' || c == '\\') printf("\\%c", c); else if (c < 32) printf("\\u%04x", c); else putchar(c); }
  putchar('"');
}

/* StageWall closed (or crashed): stop */
static void (*leave)(void); /* what has to be done first */
#ifdef _WIN32
static void __cdecl watch(void *x) { char b[64]; (void)x; while (fread(b, 1, 1, stdin) == 1) {} if (leave) leave(); exit(0); }
static av_unused void watch_parent(void) { _beginthread(watch, 0, 0); }
#else
static void *watch(void *x) { char b[64]; (void)x; while (read(0, b, sizeof b) > 0) {} if (leave) leave(); _exit(0); return 0; }
static av_unused void watch_parent(void) { pthread_t t; pthread_create(&t, 0, watch, 0); }
#endif

static int send_all(sock c, const uint8_t *b, size_t n) {
  while (n) { int k = send(c, (const char *)b, n > (1 << 20) ? (1 << 20) : (int)n, 0); if (k <= 0) return 0; b += k; n -= k; }
  return 1;
}
static av_unused void put32(uint8_t *p, uint32_t v) { p[0] = v; p[1] = v >> 8; p[2] = v >> 16; p[3] = v >> 24; }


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

static int take(sock c, uint8_t *b, size_t n) { while (n) { int k = recv(c, (char *)b, n > (1 << 20) ? (1 << 20) : (int)n, 0); if (k <= 0) return 0; b += k; n -= k; } return 1; }
static uint32_t get32(const uint8_t *p) { return p[0] | (uint32_t)p[1] << 8 | (uint32_t)p[2] << 16 | (uint32_t)p[3] << 24; }
/* whoever asks last with the right key gets the pictures */
static av_unused sock client(sock l, sock c, const char *key) {
  if (!readable(l)) return c;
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
  return c;
}
/* some programs leave alpha at 0 in a picture that isn't see-through at all: it has colours then */
static av_unused void solid(uint8_t *p, size_t n) { uint32_t a = 0, c = 0; for (size_t i = 0; i < n; i++) { uint32_t v; memcpy(&v, p + 4 * i, 4); a |= v >> 24; c |= v & 0xFFFFFF; } if (!a && c) for (size_t i = 0; i < n; i++) p[4 * i + 3] = 255; }
/* takes pictures for ever: POST /<key> with "SWF2" and what it is, then the picture */
static av_unused void posts(sock l, const char *key, void (*picture)(uint8_t *, int w, int h, int stride, uint32_t fourcc, int rn, int rd)) {
  static uint8_t q[16384]; uint8_t *pic = 0; size_t cap = 0;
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
      { int w = (int)get32(pic + 4), h = (int)get32(pic + 8), st = (int)get32(pic + 24); uint32_t cc = get32(pic + 12);
        if (w < 16 || h < 16 || w > 16384 || h > 16384 || st < w * (cc == CC('U', 'Y', 'V', 'Y') ? 2 : 4) || (size_t)st * h > len - 32) break;
        picture(pic + 32, w, h, st, cc, (int)get32(pic + 16), (int)get32(pic + 20)); }
      if (!send_all(c, (const uint8_t *)ok, strlen(ok))) break;
    }
    done: closesock(c);
  }
}
