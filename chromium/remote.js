// Remote desktop for display computers: the Director that added a display computer can see its screens
// and use its mouse and keyboard. The picture is live video, sent by the page (WebRTC): here it only gets
// the screen's capture id. Where that can't work, pictures one by one (MJPEG over HTTP) from Electron's desktopCapturer;
// input goes through the system: Windows (user32 via a PowerShell helper), macOS (CoreGraphics events via
// a JavaScript-for-Automation helper; needs Accessibility and Screen Recording permission) and Linux (xdotool).
const { desktopCapturer, screen } = require('electron');
const { spawn, execFile } = require('child_process');

// browser KeyboardEvent.code → Windows virtual-key, macOS key code, X keysym
const K = {};
const add = (code, vk, mac, x) => { K[code] = { vk, mac, x }; };
'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').forEach((c, i) => add('Key' + c, 0x41 + i,
  [0, 11, 8, 2, 14, 3, 5, 4, 34, 38, 40, 37, 46, 45, 31, 35, 12, 15, 1, 17, 32, 9, 13, 7, 16, 6][i], c.toLowerCase()));
[29, 18, 19, 20, 21, 23, 22, 26, 28, 25].forEach((m, i) => add('Digit' + i, 0x30 + i, m, String(i)));
for (let i = 1; i <= 12; i++) add('F' + i, 0x6F + i, [122, 120, 99, 118, 96, 97, 98, 100, 101, 109, 103, 111][i - 1], 'F' + i);
[['Enter', 0x0D, 36, 'Return'], ['Escape', 0x1B, 53, 'Escape'], ['Backspace', 0x08, 51, 'BackSpace'], ['Tab', 0x09, 48, 'Tab'],
 ['Space', 0x20, 49, 'space'], ['Minus', 0xBD, 27, 'minus'], ['Equal', 0xBB, 24, 'equal'], ['BracketLeft', 0xDB, 33, 'bracketleft'],
 ['BracketRight', 0xDD, 30, 'bracketright'], ['Backslash', 0xDC, 42, 'backslash'], ['Semicolon', 0xBA, 41, 'semicolon'],
 ['Quote', 0xDE, 39, 'apostrophe'], ['Backquote', 0xC0, 50, 'grave'], ['Comma', 0xBC, 43, 'comma'], ['Period', 0xBE, 47, 'period'],
 ['Slash', 0xBF, 44, 'slash'], ['CapsLock', 0x14, 57, 'Caps_Lock'], ['ArrowLeft', 0x25, 123, 'Left'], ['ArrowRight', 0x27, 124, 'Right'],
 ['ArrowUp', 0x26, 126, 'Up'], ['ArrowDown', 0x28, 125, 'Down'], ['Delete', 0x2E, 117, 'Delete'], ['Home', 0x24, 115, 'Home'],
 ['End', 0x23, 119, 'End'], ['PageUp', 0x21, 116, 'Prior'], ['PageDown', 0x22, 121, 'Next'], ['Insert', 0x2D, 114, 'Insert'],
 ['ShiftLeft', 0xA0, 56, 'Shift_L'], ['ShiftRight', 0xA1, 60, 'Shift_R'], ['ControlLeft', 0xA2, 59, 'Control_L'], ['ControlRight', 0xA3, 62, 'Control_R'],
 ['AltLeft', 0xA4, 58, 'Alt_L'], ['AltRight', 0xA5, 61, 'Alt_R'], ['MetaLeft', 0x5B, 55, 'Super_L'], ['MetaRight', 0x5C, 54, 'Super_R'],
 ['ContextMenu', 0x5D, 110, 'Menu'], ['NumpadEnter', 0x0D, 76, 'KP_Enter']
].forEach((a) => add(...a));
const EXT = new Set([0x25, 0x26, 0x27, 0x28, 0x2E, 0x24, 0x23, 0x21, 0x22, 0x2D, 0xA3, 0xA5, 0x5B, 0x5C, 0x5D]);

function injector(onError) {
  const plat = process.platform;
  let child = null, dead = false;
  const start = () => {
    if (plat === 'win32') {
      const ps = `
$src=@"
using System;using System.Runtime.InteropServices;
public static class SWI{
 [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
 [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr v);
 [DllImport("user32.dll")] public static extern bool SetCursorPos(int x,int y);
 [DllImport("user32.dll")] public static extern void mouse_event(uint f,uint dx,uint dy,int d,UIntPtr e);
 [DllImport("user32.dll")] public static extern void keybd_event(byte vk,byte sc,uint f,UIntPtr e);
}
"@
Add-Type $src
try{[SWI]::SetProcessDpiAwarenessContext([IntPtr](-4))|Out-Null}catch{[SWI]::SetProcessDPIAware()|Out-Null}
while(($l=[Console]::In.ReadLine()) -ne $null){$p=$l.Split(' ')
 switch($p[0]){
  'M'{[SWI]::SetCursorPos([int]$p[1],[int]$p[2])|Out-Null}
  'B'{[SWI]::mouse_event([uint32]$p[1],0,0,0,[UIntPtr]::Zero)}
  'W'{[SWI]::mouse_event([uint32]$p[1],0,0,[int]$p[2],[UIntPtr]::Zero)}
  'K'{[SWI]::keybd_event([byte]$p[1],0,[uint32]$p[2],[UIntPtr]::Zero)}
 }}`;
      child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(ps, 'utf16le').toString('base64')], { windowsHide: true, stdio: ['pipe', 'ignore', 'pipe'] });
    } else if (plat === 'darwin') {
      const jxa = `ObjC.import('Cocoa');ObjC.import('CoreGraphics');
function post(e){$.CGEventPost(0,e);}
var btn=[0,1,2],down=[1,3,25],up=[2,4,26],drag=[6,7,27],held=-1,last={n:0};
// macOS doesn't count clicks by itself: a double-click says it is the second one
function clicks(b,p){var t=Date.now(),L=last;return last={b:b,t:t,x:p.x,y:p.y,n:L.b===b&&t-L.t<$.NSEvent.doubleClickInterval*1000&&Math.abs(p.x-L.x)<5&&Math.abs(p.y-L.y)<5?L.n+1:1};}
function handle(l){var p=l.split(' ');
 if(p[0]==='M'){var t=held<0?5:drag[held];post($.CGEventCreateMouseEvent($(),t,{x:+p[1],y:+p[2]},held<0?0:btn[held]));}
 else if(p[0]==='D'||p[0]==='U'){var b=+p[1],loc=$.CGEventGetLocation($.CGEventCreate($()));held=p[0]==='D'?b:-1;if(held===b)clicks(b,loc);var e=$.CGEventCreateMouseEvent($(),held===b?down[b]:up[b],loc,btn[b]);$.CGEventSetIntegerValueField(e,1,last.n);post(e);}
 else if(p[0]==='W'){try{post($.CGEventCreateScrollWheelEvent2($(),0,1,+p[1],0,0));}catch(e){}}
 else if(p[0]==='K'){post($.CGEventCreateKeyboardEvent($(),+p[1],p[2]==='1'));}}
function run(){var fh=$.NSFileHandle.fileHandleWithStandardInput,buf='';
 while(true){var d=fh.availableData;if(d.length==0)break;buf+=$.NSString.alloc.initWithDataEncoding(d,4).js;var i;
  while((i=buf.indexOf('\\n'))>=0){var l=buf.slice(0,i);buf=buf.slice(i+1);try{handle(l);}catch(e){}}}}`;
      child = spawn('osascript', ['-l', 'JavaScript', '-e', jxa], { stdio: ['pipe', 'ignore', 'pipe'] });
    } else return; // Linux: one xdotool call per event (see send)
    child.on('exit', () => { child = null; });
    child.stderr.on('data', (d) => onError && onError(String(d).slice(0, 300)));
  };
  const line = (s) => { if (dead) return; if (!child) start(); try { child.stdin.write(s + '\n'); } catch (e) {} };
  const X = []; let xb = false; // one after the other: two at once can overtake each other
  const xgo = () => { if (xb || !X.length) return; xb = true; execFile('xdotool', X.shift(), (err) => { xb = false; if (err && onError) onError(err.code === 'ENOENT' ? 'xdotool is not installed' : err.message); xgo(); }); };
  const xdo = (...a) => { if (a[0] === 'mousemove' && X.length && X[X.length - 1][0] === 'mousemove') X.pop(); X.push(a); xgo(); };
  const WINB = [[0x02, 0x04], [0x20, 0x40], [0x08, 0x10]];
  return {
    warm() { if (!child && !dead) start(); }, // its helper takes a second or more to start: before the first click, not with it
    move(x, y) { x = Math.round(x); y = Math.round(y); if (plat === 'linux') xdo('mousemove', String(x), String(y)); else line(`M ${x} ${y}`); },
    button(b, isDown) {
      b = Math.max(0, Math.min(2, b | 0));
      if (plat === 'win32') line(`B ${WINB[b][isDown ? 0 : 1]}`);
      else if (plat === 'darwin') line(`${isDown ? 'D' : 'U'} ${b === 1 ? 2 : b === 2 ? 1 : 0}`);
      else xdo(isDown ? 'mousedown' : 'mouseup', String([1, 2, 3][b]));
    },
    wheel(dy, dx) {
      const n = Math.max(-10, Math.min(10, Math.round(-dy / 40)));
      if (!n) return;
      if (plat === 'win32') line(`W 2048 ${n * 120}`);
      else if (plat === 'darwin') line(`W ${n}`);
      else xdo('click', '--repeat', String(Math.abs(n)), n > 0 ? '4' : '5');
    },
    key(code, isDown) {
      const k = K[code]; if (!k) return;
      if (plat === 'win32') line(`K ${k.vk} ${(isDown ? 0 : 2) | (EXT.has(k.vk) ? 1 : 0)}`);
      else if (plat === 'darwin') line(`K ${k.mac} ${isDown ? 1 : 0}`);
      else xdo(isDown ? 'keydown' : 'keyup', k.x);
    },
    stop() { dead = true; try { child && child.kill(); } catch (e) {} }
  };
}

module.exports = function setupRemote({ isAllowed, onError, onViewing }) {
  let viewers = 0;
  let inj = null;
  const getInj = () => inj || (inj = injector(onError));
  const displayById = (id) => screen.getAllDisplays().find((d) => String(d.id) === String(id)) || screen.getPrimaryDisplay();
  // a point in 0..1 of a display → the system's screen coordinates
  const toScreen = (d, nx, ny) => {
    const b = d.bounds, p = { x: b.x + Math.max(0, Math.min(1, nx)) * (b.width - 1), y: b.y + Math.max(0, Math.min(1, ny)) * (b.height - 1) };
    return process.platform === 'win32' && screen.dipToScreenPoint ? screen.dipToScreenPoint(p) : p;
  };
  // the page shows a display as live video: `watch` keeps saying so every 2 seconds, so a page that went away counts as closed
  const live = new Map(), down = new Map(); let liveT = null; // down: what is pressed, and how to let go of it when nobody is there any more
  const count = (n) => { const was = viewers; viewers = Math.max(0, viewers + n); if (!was && viewers) { try { getInj().warm(); } catch (e) {} if (onViewing) onViewing(true); } else if (was && !viewers) { for (const up of down.values()) up(); down.clear(); if (onViewing) onViewing(false); } };
  function watch(id, on) {
    id = String(id);
    if (on) { if (!live.has(id)) count(1); live.set(id, Date.now()); } else if (live.delete(id)) count(-1);
    if (live.size && !liveT) liveT = setInterval(() => { for (const [k, t] of live) if (Date.now() - t > 7000) { live.delete(k); count(-1); } if (!live.size) { clearInterval(liveT); liveT = null; } }, 2000);
    return true;
  }
  async function source(id) {
    const d = displayById(id), L = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } });
    const s = L.find((x) => String(x.display_id) === String(d.id)) || (L.length === 1 ? L[0] : null);
    return s ? { id: s.id, w: Math.round(d.size.width * d.scaleFactor), h: Math.round(d.size.height * d.scaleFactor) } : null;
  }
  // GET /screen.mjpg?dir=&d=&w=  → pictures of one display, up to 12 a second, never more than the network takes
  function stream(req, res, q) {
    if (!isAllowed(q.get('dir'))) { res.writeHead(403); res.end(); return; }
    const d = displayById(q.get('d')), maxW = Math.max(320, Math.min(2560, +q.get('w') || 1600));
    const k = Math.min(1, maxW / (d.size.width * d.scaleFactor)), tw = Math.round(d.size.width * d.scaleFactor * k), th = Math.round(d.size.height * d.scaleFactor * k);
    res.writeHead(200, { 'Content-Type': 'multipart/x-mixed-replace; boundary=swframe', 'Cache-Control': 'no-store', Connection: 'close', 'Access-Control-Allow-Origin': '*' });
    let open = true; count(1);
    req.on('close', () => { open = false; count(-1); });
    const loop = async () => {
      while (open) {
        const t0 = Date.now();
        if (res.writableLength > 0) { await new Promise((r) => setTimeout(r, 10)); continue; } // the last picture is still on its way: a new one would only queue behind it
        try {
          const srcs = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: tw, height: th } });
          const s = srcs.find((x) => String(x.display_id) === String(d.id)) || srcs[0];
          if (s && !s.thumbnail.isEmpty()) {
            const jpg = s.thumbnail.toJPEG(62);
            res.write(`--swframe\r\nContent-Type: image/jpeg\r\nContent-Length: ${jpg.length}\r\n\r\n`); res.write(jpg); res.write('\r\n');
          }
        } catch (e) { onError && onError('Screen capture failed: ' + e.message); }
        await new Promise((r) => setTimeout(r, Math.max(15, 80 - (Date.now() - t0))));
      }
    };
    loop();
  }
  // POST /input {dir, d, ev:[{t:'m',x,y}|{t:'d'|'u',b}|{t:'w',dy}|{t:'k'|'ku',c}]}
  function input(m) {
    if (!isAllowed(m && m.dir)) return false;
    const d = displayById(m.d), I = getInj();
    for (const e of (Array.isArray(m.ev) ? m.ev : []).slice(0, 200)) {
      if (e.t === 'm') { const p = toScreen(d, +e.x, +e.y); I.move(p.x, p.y); }
      else if (e.t === 'd' || e.t === 'u') { I.button(+e.b, e.t === 'd'); if (e.t === 'd') down.set('b' + e.b, () => I.button(+e.b, false)); else down.delete('b' + e.b); }
      else if (e.t === 'w') I.wheel(+e.dy || 0, +e.dx || 0);
      else if (e.t === 'k' || e.t === 'ku') { const c = String(e.c); I.key(c, e.t === 'k'); if (e.t === 'k') down.set(c, () => I.key(c, false)); else down.delete(c); }
    }
    return true;
  }
  return { stream, input, watch, source, stop: () => inj && inj.stop() };
};
