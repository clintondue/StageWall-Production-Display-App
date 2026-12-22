// Display refresh rates: read every display's current rate and the rates it offers at its current
// resolution, and change a display's rate. Windows: user32 (EnumDisplaySettings / ChangeDisplaySettingsEx)
// through PowerShell. Mac: the bundled swhz helper (CoreGraphics display modes). Linux: xrandr.
const { execFile } = require('child_process'), path = require('path'), fs = require('fs');

const WIN_CS = String.raw`
using System;using System.Collections.Generic;using System.Runtime.InteropServices;using System.Text;
public class SWHz{
 [StructLayout(LayoutKind.Sequential,CharSet=CharSet.Ansi)] public struct DEVMODE{
  [MarshalAs(UnmanagedType.ByValTStr,SizeConst=32)] public string dmDeviceName;
  public short dmSpecVersion;public short dmDriverVersion;public short dmSize;public short dmDriverExtra;public int dmFields;
  public int dmPositionX;public int dmPositionY;public int dmDisplayOrientation;public int dmDisplayFixedOutput;
  public short dmColor;public short dmDuplex;public short dmYResolution;public short dmTTOption;public short dmCollate;
  [MarshalAs(UnmanagedType.ByValTStr,SizeConst=32)] public string dmFormName;
  public short dmLogPixels;public int dmBitsPerPel;public int dmPelsWidth;public int dmPelsHeight;public int dmDisplayFlags;public int dmDisplayFrequency;
  public int dmICMMethod;public int dmICMIntent;public int dmMediaType;public int dmDitherType;public int dmReserved1;public int dmReserved2;public int dmPanningWidth;public int dmPanningHeight;}
 [StructLayout(LayoutKind.Sequential,CharSet=CharSet.Ansi)] public struct DISPLAY_DEVICE{
  public int cb;[MarshalAs(UnmanagedType.ByValTStr,SizeConst=32)] public string DeviceName;[MarshalAs(UnmanagedType.ByValTStr,SizeConst=128)] public string DeviceString;
  public int StateFlags;[MarshalAs(UnmanagedType.ByValTStr,SizeConst=128)] public string DeviceID;[MarshalAs(UnmanagedType.ByValTStr,SizeConst=128)] public string DeviceKey;}
 [DllImport("user32.dll",CharSet=CharSet.Ansi)] static extern bool EnumDisplayDevices(string dev,uint i,ref DISPLAY_DEVICE dd,uint f);
 [DllImport("user32.dll",CharSet=CharSet.Ansi)] static extern bool EnumDisplaySettings(string dev,int mode,ref DEVMODE dm);
 [DllImport("user32.dll",CharSet=CharSet.Ansi)] static extern int ChangeDisplaySettingsEx(string dev,ref DEVMODE dm,IntPtr hwnd,uint f,IntPtr p);
 static DEVMODE NewDM(){DEVMODE d=new DEVMODE();d.dmDeviceName=new String(' ',32);d.dmFormName=new String(' ',32);d.dmSize=(short)Marshal.SizeOf(typeof(DEVMODE));return d;}
 static string Esc(string s){return (s??"").Replace("\\","\\\\").Replace("\"","\\\"");}
 public static string List(){
  StringBuilder sb=new StringBuilder("[");bool first=true;
  for(uint i=0;;i++){DISPLAY_DEVICE dd=new DISPLAY_DEVICE();dd.cb=Marshal.SizeOf(dd);if(!EnumDisplayDevices(null,i,ref dd,0))break;if((dd.StateFlags&1)==0)continue;
   DEVMODE cur=NewDM();if(!EnumDisplaySettings(dd.DeviceName,-1,ref cur))continue;
   SortedSet<int> rates=new SortedSet<int>();DEVMODE m=NewDM();
   for(int k=0;EnumDisplaySettings(dd.DeviceName,k,ref m);k++){if(m.dmPelsWidth==cur.dmPelsWidth&&m.dmPelsHeight==cur.dmPelsHeight&&m.dmBitsPerPel==cur.dmBitsPerPel&&m.dmDisplayFrequency>1)rates.Add(m.dmDisplayFrequency);m=NewDM();}
   if(!first)sb.Append(",");first=false;
   sb.Append("{\"key\":\""+Esc(dd.DeviceName)+"\",\"name\":\""+Esc(dd.DeviceString)+"\",\"x\":"+cur.dmPositionX+",\"y\":"+cur.dmPositionY+",\"w\":"+cur.dmPelsWidth+",\"h\":"+cur.dmPelsHeight+",\"hz\":"+cur.dmDisplayFrequency+",\"rates\":["+String.Join(",",rates)+"]}");}
  return sb.Append("]").ToString();}
 public static string Set(string dev,int hz){
  DEVMODE cur=NewDM();if(!EnumDisplaySettings(dev,-1,ref cur))return "{\"ok\":false,\"error\":\"no display\"}";
  cur.dmDisplayFrequency=hz;cur.dmFields=0x400000;
  int r=ChangeDisplaySettingsEx(dev,ref cur,IntPtr.Zero,0x1,IntPtr.Zero);
  return r==0?"{\"ok\":true}":"{\"ok\":false,\"error\":\"Windows refused the change ("+r+")\"}";}
}`;

// Windows reports 59.94 Hz and friends as whole numbers (59): give them their real value
const ntsc = (n) => [23, 29, 47, 59, 71, 119, 143].includes(n) ? Math.round((n + 1) / 1.001 * 1000) / 1000 : n;
const ps = (script) => ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')];
// like run, but also gives back what went wrong (shown in the pop-up)
const runE = (cmd, args) => new Promise((resolve) => {
  execFile(cmd, args, { windowsHide: true, timeout: 20000, maxBuffer: 4 << 20 }, (err, out, errOut) => resolve({ out: String(out || ''), err: err ? (String(errOut || '').trim().split(/\r?\n/).find((l) => l.trim()) || err.message || 'failed').slice(0, 160) : '' }));
});
const run = (cmd, args, input) => new Promise((resolve) => {
  const p = execFile(cmd, args, { windowsHide: true, timeout: 20000, maxBuffer: 4 << 20 }, (err, out) => resolve(err ? null : String(out)));
  if (input != null) { p.stdin.end(input); }
});

module.exports = ({ screen }) => {
  const swhz = [path.join(__dirname, 'bin', 'swhz'), global.STAGEWALL_INSTALLED && path.join(global.STAGEWALL_INSTALLED, 'bin', 'swhz')].find((p) => p && require('fs').existsSync(p)) || path.join(__dirname, 'bin', 'swhz'); // an update runs from elsewhere: the helper stays with the installed app
  let lastErr = '';
  async function osList() {
    try {
      if (process.platform === 'win32') {
        const script = `Add-Type -TypeDefinition @'\n${WIN_CS}\n'@\n[SWHz]::List()`;
        const r = await runE('powershell.exe', ps(script)); lastErr = r.err ? 'Windows: ' + r.err : '';
        const out = r.err ? null : r.out;
        return out ? JSON.parse(out.trim()).map((d) => Object.assign(d, { hz: ntsc(d.hz), rates: d.rates.map(ntsc) })) : null;
      }
      if (process.platform === 'darwin') {
        if (!fs.existsSync(swhz)) return null;
        const out = await run(swhz, ['list']);
        return out ? JSON.parse(out).map((d) => Object.assign(d, { key: d.id })) : null;
      }
      const out = await run('xrandr', ['--query']); if (!out) return null;
      const L = [], lines = out.split('\n'); let o = null;
      for (const ln of lines) {
        const m = /^(\S+) connected (?:primary )?(\d+)x(\d+)\+(-?\d+)\+(-?\d+)/.exec(ln);
        if (m) { o = { key: m[1], name: m[1], w: +m[2], h: +m[3], x: +m[4], y: +m[5], hz: null, rates: [] }; L.push(o); continue; }
        if (/^\S/.test(ln)) { o = null; continue; }
        const mm = o && /^\s+(\d+)x(\d+)\S*\s+(.*)$/.exec(ln);
        if (mm && +mm[1] === o.w && +mm[2] === o.h) for (const r of mm[3].trim().split(/\s+/)) { const v = parseFloat(r); if (v > 1) { o.rates.push(v); if (r.includes('*')) o.hz = v; } }
      }
      return L;
    } catch (e) { return null; }
  }
  // the OS display that is this Electron display
  function match(list, d, i) {
    if (!list) return null;
    if (process.platform === 'darwin') return list.find((x) => +x.key === d.id) || null;
    const no = d.nativeOrigin, pw = Math.round(d.bounds.width * d.scaleFactor), ph = Math.round(d.bounds.height * d.scaleFactor);
    const ox = no ? no.x : Math.round(d.bounds.x * (process.platform === 'win32' ? d.scaleFactor : 1)), oy = no ? no.y : Math.round(d.bounds.y * (process.platform === 'win32' ? d.scaleFactor : 1));
    let best = null, bd = 1e9;
    for (const x of list) { const dd = Math.abs(x.x - ox) + Math.abs(x.y - oy) + (x.w === pw && x.h === ph ? 0 : 1e5); if (dd < bd) { bd = dd; best = x; } }
    return best || list[i] || null;
  }
  const cache = new Map(); let last = null, busy = null;
  async function refresh() {
    if (busy) return busy;
    busy = (async () => {
      last = await osList();
      cache.clear();
      screen.getAllDisplays().forEach((d, i) => { const m = match(last, d, i); if (m) cache.set(d.id, { hz: m.hz || null, rates: [...new Set(m.rates || [])].sort((a, b) => a - b), key: m.key, osName: m.name || '' }); });
      busy = null; return cache;
    })();
    return busy;
  }
  // can this computer change refresh rates at all?
  const canSet = () => process.platform === 'win32' || (process.platform === 'darwin' && fs.existsSync(swhz)) || process.platform === 'linux';
  async function set(id, rate) {
    rate = +rate; await refresh();
    const c = cache.get(+id);
    if (!c) return { ok: false, error: process.platform === 'darwin' && !fs.existsSync(swhz) ? "This Mac's build can't change refresh rates (its helper is missing)" : "This display's refresh rates can't be read" + (lastErr ? ' (' + lastErr + ')' : '') };
    // the closest rate the display reports; if it reports none, try the rate itself and let the OS decide
    const pick = (c.rates || []).length ? c.rates.filter((r) => Math.abs(r - rate) < 0.5).sort((a, b) => Math.abs(a - rate) - Math.abs(b - rate))[0] : rate;
    if (pick == null) return { ok: false, error: `${rate} Hz isn't offered by this display at its resolution` + (c.rates && c.rates.length ? ` (it offers ${c.rates.join(', ')} Hz)` : '') };
    let res = null;
    if (process.platform === 'win32') {
      const script = `Add-Type -TypeDefinition @'\n${WIN_CS}\n'@\n[SWHz]::Set('${String(c.key).replace(/'/g, "''")}',${Math.floor(pick)})`;
      const r = await runE('powershell.exe', ps(script));
      try { res = JSON.parse(r.out.trim()); } catch (e) { res = { ok: false, error: 'Windows: ' + (r.err || 'no answer from PowerShell') }; }
    } else if (process.platform === 'darwin') {
      const r = await runE(swhz, ['set', String(c.key), String(pick)]);
      try { res = JSON.parse(r.out.trim()); } catch (e) { res = { ok: false, error: 'macOS: ' + (r.err || 'no answer from the helper') }; }
    } else {
      const out = await run('xrandr', ['--output', String(c.key), '--rate', String(pick)]);
      res = out == null ? { ok: false, error: 'xrandr refused the change' } : { ok: true };
    }
    await new Promise((r) => setTimeout(r, 800)); await refresh();
    const now = cache.get(+id);
    return Object.assign(res || { ok: false }, { hz: now ? now.hz : null });
  }
  setTimeout(refresh, 1500);
  return { refresh, info: (id) => cache.get(id) || null, set, canSet };
};
