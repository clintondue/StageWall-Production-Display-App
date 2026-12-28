#define INITGUID
#include <windows.h>
#include <mfapi.h>
#include <mfidl.h>
#include <mferror.h>
#include <mftransform.h>
#include <dshow.h>
#include <wmcodecdsp.h>
#include <propvarutil.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
struct K { const char *n; const PROPERTYKEY *k; };
static const K keys[] = {
#include "keys.inc"
};
#define T(x) do { HRESULT h_ = (x); if (FAILED(h_)) { printf("  %s: %08lx\n", #x, h_); return 1; } } while (0)
int main(int c, char **v) {
  // in w h sub rate out name=value…
  int w = atoi(v[2]), h = atoi(v[3]), rate = atoi(v[5]), inter = 0; const GUID sub = !strcmp(v[4], "WMV3") ? MFVideoFormat_WMV3 : MFVideoFormat_WVC1; IMFTransform *t; IPropertyStore *ps; IWMCodecPrivateData *pd; IMFMediaType *in, *out;
  T(CoInitializeEx(0, COINIT_MULTITHREADED)); T(MFStartup(MF_VERSION)); T(CoCreateInstance(CLSID_CWMV9EncMediaObject, 0, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(&t))); T(t->QueryInterface(IID_PPV_ARGS(&ps)));
  for (int i = 7; i < c; i++) { char *e = strchr(v[i], '='); *e = 0; const PROPERTYKEY *k = 0; for (auto &q : keys) if (!strcmp(q.n, v[i])) k = q.k; if (!k) { printf("  no key %s\n", v[i]); continue; } if (!strcmp(v[i], "INTERLACEDCODINGENABLED")) inter = 1; PROPVARIANT p; PropVariantInit(&p); if (e[1] == 't' || e[1] == 'f') { p.vt = VT_BOOL; p.boolVal = e[1] == 't' ? VARIANT_TRUE : VARIANT_FALSE; } else if (e[1] == 's') { static WCHAR s[64]; mbstowcs(s, e + 2, 63); p.vt = VT_BSTR; p.bstrVal = SysAllocString(s); } else { p.vt = VT_I4; p.lVal = atoi(e + 1); } HRESULT r = ps->SetValue(*k, p); printf("  %s %s %08lx\n", v[i], e + 1, r); }
  T(MFCreateMediaType(&in)); in->SetGUID(MF_MT_MAJOR_TYPE, MFMediaType_Video); in->SetGUID(MF_MT_SUBTYPE, MFVideoFormat_NV12); MFSetAttributeSize(in, MF_MT_FRAME_SIZE, w, h); MFSetAttributeRatio(in, MF_MT_FRAME_RATE, 25, 1); MFSetAttributeRatio(in, MF_MT_PIXEL_ASPECT_RATIO, 1, 1); in->SetUINT32(MF_MT_INTERLACE_MODE, inter ? MFVideoInterlace_FieldInterleavedUpperFirst : MFVideoInterlace_Progressive); T(t->SetInputType(0, in, 0));
  T(MFCreateMediaType(&out)); out->SetGUID(MF_MT_MAJOR_TYPE, MFMediaType_Video); out->SetGUID(MF_MT_SUBTYPE, sub); MFSetAttributeSize(out, MF_MT_FRAME_SIZE, w, h); MFSetAttributeRatio(out, MF_MT_FRAME_RATE, 25, 1); MFSetAttributeRatio(out, MF_MT_PIXEL_ASPECT_RATIO, 1, 1); out->SetUINT32(MF_MT_INTERLACE_MODE, inter ? MFVideoInterlace_FieldInterleavedUpperFirst : MFVideoInterlace_Progressive); out->SetUINT32(MF_MT_AVG_BITRATE, rate);
  T(t->QueryInterface(IID_PPV_ARGS(&pd))); DMO_MEDIA_TYPE d; memset(&d, 0, sizeof(d)); T(MFInitAMMediaTypeFromMFMediaType(out, FORMAT_VideoInfo, (AM_MEDIA_TYPE *)&d)); T(pd->SetPartialOutputType(&d)); ULONG n = 0; T(pd->GetPrivateData(0, &n)); BYTE *priv = (BYTE *)calloc(n + 1, 1); T(pd->GetPrivateData(priv, &n)); T(out->SetBlob(MF_MT_USER_DATA, priv, n)); T(t->SetOutputType(0, out, 0));
  FILE *f = fopen(v[1], "rb"), *o = fopen(v[6], "wb"); fwrite(&n, 4, 1, o); fwrite(priv, 1, n, o); int size = w * h * 3 / 2, i = 0, got = 0; BYTE *b = (BYTE *)malloc(size); bool end = false; MFT_OUTPUT_STREAM_INFO si; T(t->GetOutputStreamInfo(0, &si)); DWORD big = si.cbSize < (1 << 21) ? 1 << 21 : si.cbSize; printf("  size %lu\n", si.cbSize); T(t->ProcessMessage(MFT_MESSAGE_NOTIFY_BEGIN_STREAMING, 0));
  for (;;) {
    if (!end) { if (fread(b, 1, size, f) == (size_t)size) { IMFSample *s; IMFMediaBuffer *m; BYTE *q; T(MFCreateSample(&s)); T(MFCreateMemoryBuffer(size, &m)); T(m->Lock(&q, 0, 0)); memcpy(q, b, size); m->Unlock(); m->SetCurrentLength(size); s->AddBuffer(m); s->SetSampleTime(i * 400000LL); s->SetSampleDuration(400000); i++; T(t->ProcessInput(0, s, 0)); s->Release(); m->Release(); } else { end = true; T(t->ProcessMessage(MFT_MESSAGE_NOTIFY_END_OF_STREAM, 0)); T(t->ProcessMessage(MFT_MESSAGE_COMMAND_DRAIN, 0)); } }
    for (;;) { MFT_OUTPUT_DATA_BUFFER ob; memset(&ob, 0, sizeof(ob)); IMFSample *s; IMFMediaBuffer *m; DWORD st; T(MFCreateSample(&s)); T(MFCreateMemoryBuffer(big, &m)); s->AddBuffer(m); ob.pSample = s; HRESULT r = t->ProcessOutput(0, 1, &ob, &st); if (FAILED(r)) { s->Release(); m->Release(); if (r != MF_E_TRANSFORM_NEED_MORE_INPUT) { printf("  out %08lx\n", r); return 1; } break; } BYTE *q; DWORD len = 0; LONGLONG tm = 0; s->GetSampleTime(&tm); m->Lock(&q, 0, &len); if (len) { ULONG l = len, ms = (ULONG)(tm / 10000); fwrite(&l, 4, 1, o); fwrite(&ms, 4, 1, o); fwrite(q, 1, len, o); got++; } m->Unlock(); s->Release(); m->Release(); }
    if (end) break;
  } fclose(o); printf("  %d in, %d out, head %lu\n", i, got, n); return 0; }
