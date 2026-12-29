/* swmedia for Windows: what Windows itself can read of its own old formats (Windows Media sound, Windows Media Video 7 and 8, interlaced
   video of Windows Media), for StageWall's converter. Nobody has published how these are made, so Windows' own decoder (Media Foundation) does it.
   Own code (Copyright (C) 2026 Clinton Due).

     swmedia sound <file>      → "SWS1", channels, rate, bits (24: whole numbers), then for each piece: its time (100 ns), how many bytes, the bytes
     swmedia pictures <file>   → "SWV1", width, height, 0, then for each picture: its time, how many bytes, the points (NV12 without gaps)

   All numbers are little-endian, 32 bits, the times 64. It ends with 0, or with 1 and a word on stderr. */
#define COBJMACROS
#define UNICODE
#include <windows.h>
#include <initguid.h>
#include <mfapi.h>
#include <mfidl.h>
#include <mfreadwrite.h>
#include <mferror.h>
#include <fcntl.h>
#include <io.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static int fail(const char *what, HRESULT h) { fprintf(stderr, "%s (0x%08lx)\n", what, (unsigned long)h); return 1; }
static int put(const void *p, size_t n) { return fwrite(p, 1, n, stdout) == n; }
static int head(const char *k, uint32_t a, uint32_t b, uint32_t c) { uint32_t h[4] = { 0, a, b, c }; memcpy(h, k, 4); return put(h, 16); }
static int piece(int64_t t, const uint8_t *p, uint32_t n) { return put(&t, 8) && put(&n, 4) && put(p, n); }

int main(void)
{
  int argc = 0; wchar_t **argv = CommandLineToArgvW(GetCommandLineW(), &argc); if (argc < 3) return fail("swmedia sound|pictures <file>", 0);
  const int video = !wcscmp(argv[1], L"pictures"); const DWORD S = video ? (DWORD)MF_SOURCE_READER_FIRST_VIDEO_STREAM : (DWORD)MF_SOURCE_READER_FIRST_AUDIO_STREAM; HRESULT h; IMFSourceReader *r = 0; IMFMediaType *want = 0, *got = 0; IMFAttributes *at = 0;
  _setmode(1, _O_BINARY); setvbuf(stdout, 0, _IOFBF, 1 << 20); CoInitializeEx(0, COINIT_MULTITHREADED);
  if (FAILED(h = MFStartup(MF_VERSION, MFSTARTUP_LITE))) return fail("Windows has no Media Foundation", h);
  MFCreateAttributes(&at, 1); if (FAILED(h = MFCreateSourceReaderFromURL(argv[2], at, &r))) return fail("Windows can't open it", h);
  IMFSourceReader_SetStreamSelection(r, (DWORD)MF_SOURCE_READER_ALL_STREAMS, FALSE); if (FAILED(h = IMFSourceReader_SetStreamSelection(r, S, TRUE))) return fail(video ? "it has no picture in it" : "it has no sound in it", h);
  UINT32 bits = 24, ch = 0, rate = 0, w = 0, hh = 0;
  for (int go = 0;; go++) { /* sound: whole numbers of 24 bits, or of 16 where Windows has nothing else */
    MFCreateMediaType(&want); IMFMediaType_SetGUID(want, &MF_MT_MAJOR_TYPE, video ? &MFMediaType_Video : &MFMediaType_Audio); IMFMediaType_SetGUID(want, &MF_MT_SUBTYPE, video ? &MFVideoFormat_NV12 : &MFAudioFormat_PCM); if (!video && !go) IMFMediaType_SetUINT32(want, &MF_MT_AUDIO_BITS_PER_SAMPLE, 24);
    h = IMFSourceReader_SetCurrentMediaType(r, S, 0, want); IMFMediaType_Release(want); if (SUCCEEDED(h)) break; if (video || go) return fail("Windows has no decoder for it", h); }
  int first = 1; uint8_t *flat = 0; LONG stride = 0; UINT32 cw = 0, chh = 0;
  for (;;) {
    DWORD f = 0; LONGLONG t = 0; IMFSample *s = 0; IMFMediaBuffer *b = 0; BYTE *p = 0; DWORD n = 0;
    if (FAILED(h = IMFSourceReader_ReadSample(r, S, 0, 0, &f, &t, &s))) return fail("it can't be read any further", h);
    if (first || f & MF_SOURCE_READERF_CURRENTMEDIATYPECHANGED) {
      if (FAILED(h = IMFSourceReader_GetCurrentMediaType(r, S, &got))) return fail("no format", h);
      if (video) { UINT64 v = 0; IMFMediaType_GetUINT64(got, &MF_MT_FRAME_SIZE, &v); const UINT32 a = v >> 32, e = (UINT32)v; UINT32 st = 0; MFVideoArea area; UINT32 k = 0; cw = a; chh = e; if (FAILED(IMFMediaType_GetUINT32(got, &MF_MT_DEFAULT_STRIDE, &st))) st = a; stride = (LONG)st; if (stride < 0) stride = -stride;
        UINT32 vw = a, vh = e; if (SUCCEEDED(IMFMediaType_GetBlob(got, &MF_MT_MINIMUM_DISPLAY_APERTURE, (UINT8 *)&area, sizeof area, &k)) && area.Area.cx > 0) { vw = area.Area.cx; vh = area.Area.cy; } if (!vw || !vh || vw > 16384 || vh > 16384) return fail("an unusual size", 0);
        if (first) { w = vw; hh = vh; flat = malloc((size_t)w * hh * 2 + 64); if (!flat || !head("SWV1", w, hh, 0)) return 1; } else if (vw != w || vh != hh) return fail("its size changes", 0); }
      else { UINT32 c = 0, q = 0, d = 0; IMFMediaType_GetUINT32(got, &MF_MT_AUDIO_NUM_CHANNELS, &c); IMFMediaType_GetUINT32(got, &MF_MT_AUDIO_SAMPLES_PER_SECOND, &q); IMFMediaType_GetUINT32(got, &MF_MT_AUDIO_BITS_PER_SAMPLE, &d);
        if (first) { ch = c; rate = q; bits = d; if (!ch || !rate || (bits != 16 && bits != 24) || !head("SWS1", ch, rate, bits)) return fail("an unusual kind of sound", 0); } else if (c != ch || q != rate || d != bits) return fail("the sound changes its kind", 0); }
      IMFMediaType_Release(got); first = 0; }
    if (s) {
      if (video) { /* the points without the gaps between the lines; the colours stand behind as many lines as were decoded */
        IMFSample_GetBufferByIndex(s, 0, &b); IMF2DBuffer *d2 = 0; LONG st = stride; int locked2 = 0; if (SUCCEEDED(IMFMediaBuffer_QueryInterface(b, &IID_IMF2DBuffer, (void **)&d2)) && SUCCEEDED(IMF2DBuffer_Lock2D(d2, &p, &st))) locked2 = 1; else if (FAILED(h = IMFMediaBuffer_Lock(b, &p, 0, &n))) return fail("a picture can't be read", h);
        if (st < (LONG)w || (!locked2 && n < (DWORD)st * chh * 3 / 2)) return fail("a damaged picture", 0);
        for (UINT32 y = 0; y < hh; y++) memcpy(flat + (size_t)y * w, p + (size_t)y * st, w);
        const UINT32 uw = (w + 1) / 2 * 2; uint8_t *o = flat + (size_t)w * hh; for (UINT32 y = 0; y < (hh + 1) / 2; y++) memcpy(o + (size_t)y * uw, p + (size_t)st * chh + (size_t)y * st, uw); if (!piece(t, flat, w * hh + uw * ((hh + 1) / 2))) return 1;
        if (locked2) IMF2DBuffer_Unlock2D(d2); else IMFMediaBuffer_Unlock(b); if (d2) IMF2DBuffer_Release(d2); }
      else { if (FAILED(h = IMFSample_ConvertToContiguousBuffer(s, &b)) || FAILED(h = IMFMediaBuffer_Lock(b, &p, 0, &n))) return fail("a piece of sound can't be read", h); if (!piece(t, p, n)) return 1; IMFMediaBuffer_Unlock(b); }
      IMFMediaBuffer_Release(b); IMFSample_Release(s); }
    if (f & (MF_SOURCE_READERF_ENDOFSTREAM | MF_SOURCE_READERF_ERROR)) break;
  }
  (void)cw; if (first) return fail("there is nothing in it", 0); fflush(stdout); return ferror(stdout) ? 1 : 0;
}
