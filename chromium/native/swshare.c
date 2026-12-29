/* swshare for Windows: live pictures from and to other programs on this computer, the way Spout does it, for StageWall.
   Own code (Copyright (C) 2026 Clinton Due); what the programs agree on (names of shared memory and locks, what is in them)
   is as published by the Spout project (spout.zeal.co).

     swshare list | recv | send    as swndi does it, see swndi.c and swpipe.h

   A sender keeps a texture in the graphics card that others may open, and tells its number, size and format in shared
   memory of the sender's name; the names of all senders are in "SpoutSenderNames".
   shortcut: the picture goes through the computer's memory (4K at 60 pictures a second is about 2 GB/s), when Electron's
   shared textures are no longer an experiment */
#define COBJMACROS
#include "swpipe.h"
#include <initguid.h>
#include <d3d11.h>
#include <dxgi.h>
typedef struct { uint32_t handle, w, h, format, usage; char about[256]; uint32_t partner; } Info; /* 280 bytes */
enum { NAME = 256, SLOTS = 64 };

static void convert(const char *in, UINT from, char *out, int n, UINT to) { wchar_t w[1024]; if (!MultiByteToWideChar(from, 0, in, -1, w, 1024) || !WideCharToMultiByte(to, 0, w, -1, out, n, 0, 0)) out[0] = 0; out[n - 1] = 0; }
/* shared memory with its lock */
typedef struct { HANDLE map, lock; char *p; } Mem;
static void mem_close(Mem *m) { if (m->p) UnmapViewOfFile(m->p); if (m->map) CloseHandle(m->map); if (m->lock) CloseHandle(m->lock); memset(m, 0, sizeof *m); }
static bool mem_open(Mem *m, const char *name, DWORD make) {
  char l[NAME + 16]; memset(m, 0, sizeof *m); m->map = make ? CreateFileMappingA(INVALID_HANDLE_VALUE, 0, PAGE_READWRITE, 0, make, name) : OpenFileMappingA(FILE_MAP_ALL_ACCESS, FALSE, name);
  if (m->map) m->p = MapViewOfFile(m->map, FILE_MAP_ALL_ACCESS, 0, 0, 0); if (!m->p) { mem_close(m); return false; }
  snprintf(l, sizeof l, "%s_mutex", name); m->lock = CreateMutexA(0, FALSE, l); return true;
}
static size_t mem_size(const Mem *m) { MEMORY_BASIC_INFORMATION i; return VirtualQuery(m->p, &i, sizeof i) ? i.RegionSize : 0; }
static bool hold(HANDLE l) { if (!l) return true; DWORD r = WaitForSingleObject(l, 67); return r == WAIT_OBJECT_0 || r == WAIT_ABANDONED; }
static void let(HANDLE l) { if (l) ReleaseMutex(l); }
static bool info_of(const char *name, Info *o) { Mem m; bool ok = false; if (!mem_open(&m, name, 0)) return false; if (mem_size(&m) >= sizeof *o && hold(m.lock)) { memcpy(o, m.p, sizeof *o); let(m.lock); ok = o->handle && o->w && o->h && o->w <= 16384 && o->h <= 16384; } mem_close(&m); return ok; }
/* the names of all senders, in order; how many */
static int names(char L[][NAME], int most) {
  Mem m; int n = 0; if (!mem_open(&m, "SpoutSenderNames", 0)) return 0; if (hold(m.lock)) { const int slots = (int)(mem_size(&m) / NAME); for (int i = 0; i < slots && n < most && m.p[i * NAME]; i++) { memcpy(L[n], m.p + i * NAME, NAME); L[n++][NAME - 1] = 0; } let(m.lock); } mem_close(&m); return n;
}
/* puts a name into the list, or takes it out */
static bool enter(const char *name, bool in) {
  static char L[1024][NAME]; Mem m; int n = 0, at = 0, slots; if (!mem_open(&m, "SpoutSenderNames", SLOTS * NAME)) return false; if (!hold(m.lock)) { mem_close(&m); return false; } slots = (int)(mem_size(&m) / NAME); if (slots > 1024) slots = 1024;
  for (int i = 0; i < slots && m.p[i * NAME]; i++) { m.p[i * NAME + NAME - 1] = 0; if (strcmp(m.p + i * NAME, name)) memcpy(L[n++], m.p + i * NAME, NAME); }
  if (in && n < slots) { while (at < n && strcmp(L[at], name) < 0) at++; memmove(L[at + 1 < 1024 ? at + 1 : 1023], L[at], (size_t)(n - at) * NAME); memset(L[at], 0, NAME); snprintf(L[at], NAME, "%s", name); n++; } else if (in) { let(m.lock); mem_close(&m); return false; }
  for (int i = 0; i < n; i++) memcpy(m.p + i * NAME, L[i], NAME); if (n < slots) m.p[n * NAME] = 0; let(m.lock);
  { static Mem keep; if (in && !keep.p) keep = m; else mem_close(&m); } /* the list stays there as long as somebody has it open */
  return true;
}

static int do_list(void) {
  static char L[1024][NAME], u[NAME * 3]; char *was = 0; watch_parent();
  for (;;) {
    int n = names(L, 1024), k = 0; Info t; size_t room = 64 + (size_t)n * NAME * 6; char *is = calloc(1, room); for (int i = 0; i < n; i++) if (info_of(L[i], &t)) { strcat(is, L[i]); strcat(is, "\n"); memmove(L[k++], L[i], NAME); }
    if (!was || strcmp(is, was)) { printf("{\"sources\":["); for (int i = 0; i < k; i++) { if (i) putchar(','); convert(L[i], CP_ACP, u, sizeof u, CP_UTF8); say_str(u); } puts("]}"); fflush(stdout); free(was); was = is; } else free(is);
    Sleep(700);
  }
}

/* one device for each graphics card: a texture can only be opened on the card that has it */
static struct { ID3D11Device *d; ID3D11DeviceContext *c; } dev[9]; static int devs = -1;
static void devices(void) {
  if (devs >= 0) return; devs = 0; IDXGIFactory1 *f = 0; IDXGIAdapter1 *a; if (SUCCEEDED(CreateDXGIFactory1(&IID_IDXGIFactory1, (void **)&f))) { for (UINT i = 0; devs < 8 && IDXGIFactory1_EnumAdapters1(f, i, &a) == S_OK; i++) { if (SUCCEEDED(D3D11CreateDevice((IDXGIAdapter *)a, D3D_DRIVER_TYPE_UNKNOWN, 0, D3D11_CREATE_DEVICE_BGRA_SUPPORT, 0, 0, D3D11_SDK_VERSION, &dev[devs].d, 0, &dev[devs].c))) devs++; IDXGIAdapter1_Release(a); } IDXGIFactory1_Release(f); }
  if (!devs && SUCCEEDED(D3D11CreateDevice(0, D3D_DRIVER_TYPE_WARP, 0, D3D11_CREATE_DEVICE_BGRA_SUPPORT, 0, 0, D3D11_SDK_VERSION, &dev[0].d, 0, &dev[0].c))) devs = 1;
}
static uint8_t half(uint16_t h) { const int e = h >> 10 & 31, m = h & 1023; float v; if (h & 0x8000) return 0; if (e == 31) return 255; v = e ? (float)(m + 1024) * (float)(1u << e) / 33554432.f : (float)m / 16777216.f; return v >= 1 ? 255 : (uint8_t)(v * 255 + .5f); }
/* one line of any usual format to BGRA; false: a format we don't know */
static bool line(const uint8_t *s, uint8_t *o, int w, DXGI_FORMAT f) {
  switch (f) {
    case DXGI_FORMAT_B8G8R8A8_UNORM: case DXGI_FORMAT_B8G8R8A8_UNORM_SRGB: case DXGI_FORMAT_B8G8R8A8_TYPELESS: memcpy(o, s, (size_t)w * 4); return true;
    case DXGI_FORMAT_B8G8R8X8_UNORM: case DXGI_FORMAT_B8G8R8X8_UNORM_SRGB: for (int x = 0; x < w; x++) { memcpy(o + 4 * x, s + 4 * x, 3); o[4 * x + 3] = 255; } return true;
    case DXGI_FORMAT_R8G8B8A8_UNORM: case DXGI_FORMAT_R8G8B8A8_UNORM_SRGB: case DXGI_FORMAT_R8G8B8A8_TYPELESS: for (int x = 0; x < w; x++, s += 4, o += 4) { o[0] = s[2]; o[1] = s[1]; o[2] = s[0]; o[3] = s[3]; } return true;
    case DXGI_FORMAT_R10G10B10A2_UNORM: for (int x = 0; x < w; x++, o += 4) { const uint32_t v = get32(s + 4 * x); o[0] = v >> 22; o[1] = v >> 12; o[2] = v >> 2; o[3] = (v >> 30) * 85; } return true;
    case DXGI_FORMAT_R16G16B16A16_UNORM: for (int x = 0; x < w; x++, s += 8, o += 4) { o[0] = s[5]; o[1] = s[3]; o[2] = s[1]; o[3] = s[7]; } return true;
    case DXGI_FORMAT_R16G16B16A16_FLOAT: for (int x = 0; x < w; x++, s += 8, o += 4) { uint16_t v[4]; memcpy(v, s, 8); o[0] = half(v[2]); o[1] = half(v[1]); o[2] = half(v[0]); o[3] = half(v[3]); } return true;
    default: return false;
  }
}
static char me[NAME]; static HANDLE turn, count; /* whose turn it is to use the texture; how many pictures there were */
static void locks(const char *name) { char b[NAME + 32]; if (turn) CloseHandle(turn); if (count) CloseHandle(count); snprintf(b, sizeof b, "%s_SpoutAccessMutex", name); turn = CreateMutexA(0, FALSE, b); snprintf(b, sizeof b, "%s_Count_Semaphore", name); count = CreateSemaphoreA(0, 1, LONG_MAX, b); }

static int do_recv(void) {
  char name[1024], key[33]; if (!fgets(name, sizeof name, stdin)) return 1; name[strcspn(name, "\r\n")] = 0; convert(name, CP_UTF8, me, NAME, CP_ACP); watch_parent(); sock l = serve(key), c = BADSOCK; if (l == BADSOCK) return 1; devices(); if (!devs) { puts("{\"error\":\"start\"}"); return 1; }
  Info was = { 0 }, is; ID3D11Texture2D *tex = 0, *copy = 0; IDXGIKeyedMutex *km = 0; int k = 0, on = -1, w = 0, h = 0; DXGI_FORMAT fmt = 0; uint8_t *buf = 0; uint32_t seq = 0; LONG last = -1; double at = 0, tried = 0; bool told = false; timeBeginPeriod(1);
  for (;;) {
    { sock n = client(l, c, key); if (n != c) { c = n; last = -1; } } /* (a new one gets the picture that is there now) */
    if (!info_of(me, &is)) { if (on != 0) { on = 0; puts("{\"on\":false}"); fflush(stdout); } was.handle = 0; Sleep(100); continue; }
    if (!tex || is.handle != was.handle || is.w != was.w || is.h != was.h || is.format != was.format) {
      if (was.handle == is.handle && !tex && now() - tried < 1) { Sleep(20); continue; } tried = now(); was = is; if (km) IDXGIKeyedMutex_Release(km); if (tex) ID3D11Texture2D_Release(tex); if (copy) ID3D11Texture2D_Release(copy); km = 0; tex = copy = 0; last = -1;
      for (k = 0; k < devs; k++) if (SUCCEEDED(ID3D11Device_OpenSharedResource(dev[k].d, (HANDLE)(uintptr_t)is.handle, &IID_ID3D11Texture2D, (void **)&tex)) && tex) break;
      if (tex) { D3D11_TEXTURE2D_DESC d; ID3D11Texture2D_GetDesc(tex, &d); fmt = d.Format; w = d.Width; h = d.Height; uint8_t a[8] = { 0 }, b[4]; bool known = line(a, b, 1, fmt) && w <= 16384 && h <= 16384;
        if (d.MiscFlags & D3D11_RESOURCE_MISC_SHARED_KEYEDMUTEX) ID3D11Texture2D_QueryInterface(tex, &IID_IDXGIKeyedMutex, (void **)&km);
        d.Usage = D3D11_USAGE_STAGING; d.BindFlags = 0; d.MiscFlags = 0; d.CPUAccessFlags = D3D11_CPU_ACCESS_READ; d.MipLevels = d.ArraySize = 1; free(buf); buf = known ? malloc(32 + (size_t)w * h * 4) : 0; if (!buf || FAILED(ID3D11Device_CreateTexture2D(dev[k].d, &d, 0, &copy))) { if (!told) printf("{\"error\":\"format\",\"fourcc\":%d}\n", fmt); told = true; fflush(stdout); ID3D11Texture2D_Release(tex); tex = 0; copy = 0; } }
      if (!tex) { if (on != 0) { on = 0; puts("{\"on\":false}"); fflush(stdout); } continue; } locks(me);
      on = 1; printf("{\"on\":true,\"w\":%d,\"h\":%d,\"rn\":60,\"rd\":1,\"alpha\":true}\n", w, h); fflush(stdout);
    }
    { LONG n = 0; if (count && WaitForSingleObject(count, 0) == WAIT_OBJECT_0) ReleaseSemaphore(count, 1, &n); /* 0: this sender doesn't count its pictures, so ask 60 times a second */
      if (n && n == last) { Sleep(1); continue; } if (!n && now() - at < .016) { Sleep(4); continue; } last = n; at = now(); }
    if (c == BADSOCK) { Sleep(10); last = -1; continue; }
    if (km ? IDXGIKeyedMutex_AcquireSync(km, 0, 67) != S_OK : !hold(turn)) { last = -1; continue; }
    ID3D11DeviceContext_CopySubresourceRegion(dev[k].c, (ID3D11Resource *)copy, 0, 0, 0, 0, (ID3D11Resource *)tex, 0, 0); ID3D11DeviceContext_Flush(dev[k].c);
    D3D11_MAPPED_SUBRESOURCE m; const HRESULT r = ID3D11DeviceContext_Map(dev[k].c, (ID3D11Resource *)copy, 0, D3D11_MAP_READ, 0, &m); if (km) IDXGIKeyedMutex_ReleaseSync(km, 0); else let(turn);
    if (FAILED(r)) { ID3D11Texture2D_Release(tex); tex = 0; if (r == DXGI_ERROR_DEVICE_REMOVED || r == DXGI_ERROR_DEVICE_RESET) return 1; continue; } /* (StageWall starts it again) */
    for (int y = 0; y < h; y++) line((uint8_t *)m.pData + (size_t)y * m.RowPitch, buf + 32 + (size_t)y * w * 4, w, fmt); ID3D11DeviceContext_Unmap(dev[k].c, (ID3D11Resource *)copy, 0);
    solid(buf + 32, (size_t)w * h);
    memcpy(buf, "SWF1", 4); put32(buf + 4, w); put32(buf + 8, h); put32(buf + 12, 2); put32(buf + 16, 60); put32(buf + 20, 1); put32(buf + 24, (uint32_t)w * h * 4); put32(buf + 28, seq++); if (!send_all(c, buf, 32 + (size_t)w * h * 4)) { closesock(c); c = BADSOCK; }
  }
}

static Mem mine; static ID3D11Texture2D *out; static int ow, oh;
static void gone(void) { enter(me, false); }
static void show(uint8_t *b, int w, int h, int st, uint32_t cc, int rn, int rd) {
  (void)rn; (void)rd; if (cc != CC('B', 'G', 'R', 'A')) return;
  if (!out || w != ow || h != oh) {
    D3D11_TEXTURE2D_DESC d = { 0 }; IDXGIResource *r = 0; HANDLE sh = 0; ID3D11Texture2D *t = 0; d.Width = w; d.Height = h; d.MipLevels = d.ArraySize = 1; d.Format = DXGI_FORMAT_B8G8R8A8_UNORM; d.SampleDesc.Count = 1; d.BindFlags = D3D11_BIND_RENDER_TARGET | D3D11_BIND_SHADER_RESOURCE; d.MiscFlags = D3D11_RESOURCE_MISC_SHARED;
    if (FAILED(ID3D11Device_CreateTexture2D(dev[0].d, &d, 0, &t))) exit(1); if (SUCCEEDED(ID3D11Texture2D_QueryInterface(t, &IID_IDXGIResource, (void **)&r))) { IDXGIResource_GetSharedHandle(r, &sh); IDXGIResource_Release(r); } if (!sh) exit(1);
    if (hold(turn)) { ID3D11DeviceContext_UpdateSubresource(dev[0].c, (ID3D11Resource *)t, 0, 0, b, st, 0); ID3D11DeviceContext_Flush(dev[0].c); let(turn); } /* (the picture is in it before anybody hears of it) */
    if (hold(mine.lock)) { Info i = { 0 }; i.handle = (uint32_t)(uintptr_t)sh; i.w = w; i.h = h; i.format = d.Format; GetModuleFileNameA(0, i.about, 255); memcpy(mine.p, &i, sizeof i); let(mine.lock); } if (out) ID3D11Texture2D_Release(out); out = t; ow = w; oh = h;
  } else if (hold(turn)) { ID3D11DeviceContext_UpdateSubresource(dev[0].c, (ID3D11Resource *)out, 0, 0, b, st, 0); ID3D11DeviceContext_Flush(dev[0].c); let(turn); }
  if (count && WaitForSingleObject(count, 0) == WAIT_OBJECT_0) ReleaseSemaphore(count, 2, 0);
}
static int do_send(void) {
  char name[1024], key[33]; Info t; if (!fgets(name, sizeof name, stdin)) return 1; name[strcspn(name, "\r\n")] = 0; name[200] = 0; convert(name, CP_UTF8, me, NAME - 8, CP_ACP); if (!me[0]) strcpy(me, "StageWall"); devices(); if (!devs) { puts("{\"error\":\"start\"}"); return 1; }
  { char base[NAME]; strcpy(base, me); for (int i = 1; i < 50 && info_of(me, &t); i++) snprintf(me, NAME, "%.240s_%d", base, i); } /* somebody has this name already */
  if (!mem_open(&mine, me, sizeof(Info)) || !enter(me, true)) { puts("{\"error\":\"start\"}"); return 1; } leave = gone; watch_parent(); locks(me); { static Mem a; if (mem_open(&a, "ActiveSenderName", NAME) && hold(a.lock)) { snprintf(a.p, NAME, "%s", me); let(a.lock); } }
  sock l = serve(key); if (l == BADSOCK) { gone(); return 1; } posts(l, key, show); return 1;
}

int main(int argc, char **argv) {
  WSADATA d; WSAStartup(MAKEWORD(2, 2), &d); SetErrorMode(SEM_FAILCRITICALERRORS | SEM_NOOPENFILEERRORBOX); if (argc < 2) return 2;
  if (!strcmp(argv[1], "list")) return do_list(); if (!strcmp(argv[1], "recv")) return do_recv(); if (!strcmp(argv[1], "send")) return do_send(); return 2;
}
