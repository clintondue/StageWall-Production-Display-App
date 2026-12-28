/* swshare for the Mac: live pictures from and to other programs on this computer, the way Syphon does it, for StageWall.
   Own code (Copyright (C) 2026 Clinton Due); what the programs agree on (names of the notifications and messages, what is
   in them) is as published by the Syphon project (syphon.info).

     swshare list | recv | send    as swndi does it, see swndi.c and swpipe.h

   A server announces itself with a notification that all programs can hear, and listens on a message port with its ID as
   its name. A client opens a port of its own and tells the server that name; the server says which IOSurface has the
   picture, and when there is a new one. The first line in it is the lowest one of the picture.
   shortcut: the picture goes through the computer's memory (4K at 60 pictures a second is about 2 GB/s), when Electron's
   shared textures are no longer an experiment */
#import <Foundation/Foundation.h>
#import <IOSurface/IOSurface.h>
#include <stdatomic.h>
#include "swpipe.h"
#define ID "info.v002.Syphon"
static NSString *const Uuid = @"SyphonServerDescriptionUUIDKey", *const Name = @"SyphonServerDescriptionNameKey", *const App = @"SyphonServerDescriptionAppNameKey", *const Version = @"SyphonServerDescriptionDictionaryVersionKey", *const Surfaces = @"SyphonServerDescriptionSurfacesKey";
static NSString *const Ask = @ID ".ServerAnnounceRequest", *const Here = @ID ".ServerAnnounce", *const Gone = @ID ".ServerRetire", *const Changed = @ID ".ServerUpdate";
enum { ADD_INFO, ADD_FRAMES, DROP_INFO, DROP_FRAMES }; enum { NEW_NAME, NEW_FRAME, NEW_SURFACE, RETIRED }; /* to a server; to a client */

static NSString *text(id x) { return [x isKindOfClass:[NSString class]] ? x : @""; }
static NSString *newId(void) { return [@ID "." stringByAppendingString:[NSUUID UUID].UUIDString]; }
static void post(NSString *what, NSString *object, NSDictionary *info) { [[NSDistributedNotificationCenter defaultCenter] postNotificationName:what object:object userInfo:info deliverImmediately:YES]; }
static bool tell(CFMessagePortRef p, SInt32 type, id data) { NSData *d = data ? [NSKeyedArchiver archivedDataWithRootObject:data requiringSecureCoding:YES error:nil] : nil; const SInt32 r = CFMessagePortSendRequest(p, type, (__bridge CFDataRef)d, 1, 0, NULL, NULL); return r != kCFMessagePortIsInvalid && r != kCFMessagePortTransportError; }
/* a port of our own; what comes in is handled on a queue */
typedef void (^Hear)(SInt32 type, id data);
static CFDataRef heard(CFMessagePortRef p, SInt32 type, CFDataRef d, void *who) { (void)p; id x = d && CFDataGetLength(d) ? [NSKeyedUnarchiver unarchivedObjectOfClasses:[NSSet setWithObjects:[NSString class], [NSNumber class], nil] fromData:(__bridge NSData *)d error:nil] : nil; ((__bridge Hear)who)(type, x); return NULL; }
static CFMessagePortRef listenAt(NSString *name, dispatch_queue_t q, Hear h) { CFMessagePortContext c = { 0, (void *)CFBridgingRetain([h copy]), NULL, NULL, NULL }; CFMessagePortRef p = CFMessagePortCreateLocal(NULL, (__bridge CFStringRef)name, heard, &c, NULL); if (p) CFMessagePortSetDispatchQueue(p, q); return p; }

/* which servers there are */
@interface Book : NSObject @property NSMutableDictionary *on; @property NSMutableDictionary *seen; @end
@implementation Book
- (instancetype)init {
  self = [super init]; _on = [NSMutableDictionary new]; _seen = [NSMutableDictionary new]; NSDistributedNotificationCenter *c = [NSDistributedNotificationCenter defaultCenter];
  for (NSString *n in @[Here, Changed]) [c addObserver:self selector:@selector(here:) name:n object:nil suspensionBehavior:NSNotificationSuspensionBehaviorDeliverImmediately];
  [c addObserver:self selector:@selector(gone:) name:Gone object:nil suspensionBehavior:NSNotificationSuspensionBehaviorDeliverImmediately]; [self ask]; return self;
}
- (void)ask { post(Ask, nil, nil); }
- (void)here:(NSNotification *)n { NSDictionary *d = n.userInfo; NSString *u = text(d[Uuid]); if (!u.length) return; for (id s in ([d[Surfaces] isKindOfClass:[NSArray class]] ? d[Surfaces] : @[])) if ([s isKindOfClass:[NSDictionary class]] && [text(s[@"SyphonSurfaceType"]) isEqual:@"SyphonSurfaceTypeIOSurface"]) { _on[u] = d; _seen[u] = @(now()); } }
- (void)gone:(NSNotification *)n { NSString *u = text(n.userInfo[Uuid]); if (u.length) { [_on removeObjectForKey:u]; [_seen removeObjectForKey:u]; } }
/* one that crashed says nothing: it doesn't answer any more */
- (void)tidy { for (NSString *u in _seen.allKeys) if (now() - [_seen[u] doubleValue] > 12) { [_on removeObjectForKey:u]; [_seen removeObjectForKey:u]; } }
- (NSString *)title:(NSString *)u { NSDictionary *d = _on[u]; NSString *a = text(d[App]), *n = text(d[Name]); return !n.length ? (a.length ? a : @"Syphon") : a.length ? [NSString stringWithFormat:@"%@ – %@", a, n] : n; }
- (NSString *)find:(NSString *)title { for (NSString *u in [_on.allKeys sortedArrayUsingSelector:@selector(compare:)]) if ([[self title:u] isEqual:title]) return u; return nil; }
@end
static void wait_(double s) { [[NSRunLoop mainRunLoop] runMode:NSDefaultRunLoopMode beforeDate:[NSDate dateWithTimeIntervalSinceNow:s]]; }

static int do_list(void) {
  watch_parent(); Book *b = [Book new]; NSString *was = nil; double at = now(), t0 = at;
  for (;;) @autoreleasepool {
    wait_(.3); if (now() - at > 4) { at = now(); [b ask]; [b tidy]; }
    NSMutableArray *l = [NSMutableArray new]; for (NSString *u in b.on) { NSString *t = [b title:u]; if (![l containsObject:t]) [l addObject:t]; } [l sortUsingSelector:@selector(compare:)]; NSString *is = [l componentsJoinedByString:@"\n"];
    if ((!was && now() - t0 > .8) || (was && ![is isEqual:was])) { was = is; printf("{\"sources\":["); for (NSUInteger i = 0; i < l.count; i++) { if (i) putchar(','); say_str([l[i] UTF8String]); } puts("]}"); fflush(stdout); }
  }
}

static int do_recv(void) {
  char name[1024], key[33]; if (!fgets(name, sizeof name, stdin)) return 1; name[strcspn(name, "\r\n")] = 0; NSString *want = [NSString stringWithUTF8String:name]; watch_parent(); if (!want) return 1; sock l = serve(key), c = BADSOCK; if (l == BADSOCK) return 1;
  Book *b = [Book new]; NSString *me = newId(), *server = nil; CFMessagePortRef to = NULL; __block atomic_uint fresh = 0, surface = 0; __block atomic_bool over = false; __block double at = now();
  dispatch_semaphore_t bell = dispatch_semaphore_create(0);
  CFMessagePortRef in = listenAt(me, dispatch_queue_create("in", DISPATCH_QUEUE_SERIAL), ^(SInt32 t, id d) { if (t == NEW_FRAME) atomic_fetch_add(&fresh, 1); else if (t == NEW_SURFACE && [d isKindOfClass:[NSNumber class]]) { atomic_store(&surface, [d unsignedIntValue]); atomic_fetch_add(&fresh, 1); } else if (t == RETIRED) atomic_store(&over, true); else return; dispatch_semaphore_signal(bell); }); if (!in) { puts("{\"error\":\"start\"}"); return 1; }
  IOSurfaceRef s = NULL; unsigned have = 0, last = 0; int on = -1, w = 0, h = 0; uint8_t *buf = 0; size_t cap = 0; uint32_t seq = 0;
  for (;;) @autoreleasepool {
    { sock n = client(l, c, key); if (n != c) { c = n; last = atomic_load(&fresh) - 1; } } /* (a new one gets the picture that is there now) */
    if (to && (atomic_load(&over) || !CFMessagePortIsValid(to))) { CFRelease(to); to = NULL; if (server) { [b.on removeObjectForKey:server]; [b.seen removeObjectForKey:server]; } server = nil; if (s) CFRelease(s); s = NULL; have = 0; atomic_store(&surface, 0); on = 0; puts("{\"on\":false}"); fflush(stdout); }
    if (!to) {
      wait_(.1); if (now() - at > 2) { at = now(); [b ask]; [b tidy]; if (on < 0) { on = 0; puts("{\"on\":false}"); fflush(stdout); } } server = [b find:want]; if (!server) continue;
      atomic_store(&over, false); to = CFMessagePortCreateRemote(NULL, (__bridge CFStringRef)server); if (!to || !tell(to, ADD_INFO, me) || !tell(to, ADD_FRAMES, me)) { if (to) CFRelease(to); to = NULL; [b.on removeObjectForKey:server]; server = nil; } continue;
    }
    wait_(0); if (last == atomic_load(&fresh)) { dispatch_semaphore_wait(bell, dispatch_time(DISPATCH_TIME_NOW, 20 * NSEC_PER_MSEC)); continue; } last = atomic_load(&fresh);
    const unsigned id = atomic_load(&surface); if (id != have || !s) { if (s) CFRelease(s); s = id ? IOSurfaceLookup(id) : NULL; have = id; } if (!s) continue;
    const int W = (int)IOSurfaceGetWidth(s), H = (int)IOSurfaceGetHeight(s); const uint32_t f = IOSurfaceGetPixelFormat(s); const bool bgra = f == 'BGRA' || f == 0, rgba = f == 'RGBA', deep = f == 'RGhA';
    if (W < 1 || H < 1 || W > 16384 || H > 16384 || !(bgra || rgba || deep)) { static uint32_t odd; if (odd != f) { odd = f; printf("{\"error\":\"format\",\"fourcc\":%u}\n", f); fflush(stdout); } continue; }
    if (on != 1 || W != w || H != h) { on = 1; w = W; h = H; printf("{\"on\":true,\"w\":%d,\"h\":%d,\"rn\":60,\"rd\":1,\"alpha\":true}\n", w, h); fflush(stdout); } if (c == BADSOCK) continue;
    const size_t need = 32 + (size_t)w * h * 4; if (cap < need) { free(buf); buf = malloc(need); cap = buf ? need : 0; if (!buf) return 1; }
    if (IOSurfaceLock(s, kIOSurfaceLockReadOnly, NULL)) continue; { const uint8_t *p = IOSurfaceGetBaseAddress(s); const size_t st = IOSurfaceGetBytesPerRow(s);
      for (int y = 0; y < h; y++) { const uint8_t *q = p + (size_t)(h - 1 - y) * st; uint8_t *o = buf + 32 + (size_t)y * w * 4; if (bgra) memcpy(o, q, (size_t)w * 4); else if (rgba) for (int x = 0; x < w; x++, q += 4, o += 4) { o[0] = q[2]; o[1] = q[1]; o[2] = q[0]; o[3] = q[3]; } else for (int x = 0; x < w; x++, q += 8, o += 4) { __fp16 v[4]; memcpy(v, q, 8); for (int k = 0; k < 4; k++) { const float z = v[k < 3 ? 2 - k : 3]; o[k] = z <= 0 ? 0 : z >= 1 ? 255 : (uint8_t)(z * 255 + .5f); } } } } IOSurfaceUnlock(s, kIOSurfaceLockReadOnly, NULL);
    solid(buf + 32, (size_t)w * h);
    memcpy(buf, "SWF1", 4); put32(buf + 4, w); put32(buf + 8, h); put32(buf + 12, 2); put32(buf + 16, 60); put32(buf + 20, 1); put32(buf + 24, (uint32_t)(need - 32)); put32(buf + 28, seq++); if (!send_all(c, buf, need)) { closesock(c); c = BADSOCK; }
  }
}

static NSDictionary *about; static NSMutableDictionary *info, *frames; static IOSurfaceRef pic; static dispatch_queue_t q;
static void bye(void) { dispatch_sync(q, ^{ for (NSString *k in info) tell((__bridge CFMessagePortRef)info[k], RETIRED, nil); [info removeAllObjects]; [frames removeAllObjects]; }); post(Gone, about[Uuid], about); }
static void said(void) { static int was = -1; const int n = (int)info.count; if (n != was) { was = n; printf("{\"links\":%d}\n", n); fflush(stdout); } }
static void show(uint8_t *b, int w, int h, int st, uint32_t cc, int rn, int rd) {
  (void)rn; (void)rd; if (cc != CC('B', 'G', 'R', 'A')) return;
  dispatch_sync(q, ^{ @autoreleasepool {
    const bool other = !pic || (int)IOSurfaceGetWidth(pic) != w || (int)IOSurfaceGetHeight(pic) != h;
    if (other) { if (pic) CFRelease(pic);
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
      pic = IOSurfaceCreate((__bridge CFDictionaryRef)@{ (NSString *)kIOSurfaceIsGlobal: @YES, (NSString *)kIOSurfaceWidth: @(w), (NSString *)kIOSurfaceHeight: @(h), (NSString *)kIOSurfacePixelFormat: @((uint32_t)'BGRA'), (NSString *)kIOSurfaceBytesPerElement: @4 });
#pragma clang diagnostic pop
      if (!pic) return; }
    if (IOSurfaceLock(pic, 0, NULL)) return; { uint8_t *p = IOSurfaceGetBaseAddress(pic); const size_t to = IOSurfaceGetBytesPerRow(pic); for (int y = 0; y < h; y++) memcpy(p + (size_t)(h - 1 - y) * to, b + (size_t)y * st, (size_t)w * 4); } IOSurfaceUnlock(pic, 0, NULL);
    NSMutableArray *dead = [NSMutableArray new]; if (other) for (NSString *k in info) if (!tell((__bridge CFMessagePortRef)info[k], NEW_SURFACE, @(IOSurfaceGetID(pic)))) [dead addObject:k];
    for (NSString *k in frames) if (!tell((__bridge CFMessagePortRef)frames[k], NEW_FRAME, nil)) [dead addObject:k]; [info removeObjectsForKeys:dead]; [frames removeObjectsForKeys:dead]; said(); } });
}
static int do_send(void) {
  char name[1024]; if (!fgets(name, sizeof name, stdin)) return 1; name[strcspn(name, "\r\n")] = 0; NSString *n = [NSString stringWithUTF8String:name] ?: @"StageWall", *u = newId(); info = [NSMutableDictionary new]; frames = [NSMutableDictionary new]; q = dispatch_queue_create("server", DISPATCH_QUEUE_SERIAL);
  about = @{ Version: @0u, Name: n, Uuid: u, App: @"StageWall", Surfaces: @[@{ @"SyphonSurfaceType": @"SyphonSurfaceTypeIOSurface" }] };
  CFMessagePortRef in = listenAt(u, q, ^(SInt32 t, id d) { if (![d isKindOfClass:[NSString class]]) return; if (t == DROP_INFO) [info removeObjectForKey:d]; else if (t == DROP_FRAMES) [frames removeObjectForKey:d]; else if (t == ADD_INFO || t == ADD_FRAMES) {
      id p = info[d] ?: frames[d]; if (!p) p = CFBridgingRelease(CFMessagePortCreateRemote(NULL, (__bridge CFStringRef)d)); if (!p) return; (t == ADD_INFO ? info : frames)[d] = p;
      if (pic) { CFRetain((__bridge CFTypeRef)p); dispatch_async(q, ^{ if (t == ADD_INFO) tell((__bridge CFMessagePortRef)p, NEW_SURFACE, @(IOSurfaceGetID(pic))); else tell((__bridge CFMessagePortRef)p, NEW_FRAME, nil); CFRelease((__bridge CFTypeRef)p); }); } } said(); }); if (!in) { puts("{\"error\":\"start\"}"); return 1; }
  leave = bye; watch_parent(); static char key[33]; const sock l = serve(key); if (l == BADSOCK) return 1; post(Here, u, about);
  [[NSDistributedNotificationCenter defaultCenter] addObserverForName:Ask object:nil queue:nil usingBlock:^(NSNotification *x) { (void)x; post(Here, u, about); }];
  [NSThread detachNewThreadWithBlock:^{ posts(l, key, show); }]; for (;;) @autoreleasepool { wait_(1); }
}

int main(int argc, char **argv) { @autoreleasepool {
  signal(SIGPIPE, SIG_IGN); if (argc < 2) return 2; static id awake; (void)awake; awake = [[NSProcessInfo processInfo] beginActivityWithOptions:NSActivityUserInitiatedAllowingIdleSystemSleep | NSActivityLatencyCritical reason:@"live pictures"]; /* (macOS doesn't slow it down) */
  if (!strcmp(argv[1], "list")) return do_list(); if (!strcmp(argv[1], "recv")) return do_recv(); if (!strcmp(argv[1], "send")) return do_send(); return 2; }
}
