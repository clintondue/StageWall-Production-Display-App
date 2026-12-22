// Graphics-card readings: name, temperature (°C) and load (%), read every 5 seconds.
//  • NVIDIA (Windows and Linux): nvidia-smi, which comes with the NVIDIA driver — name, temperature and load.
//  • Other cards on Windows: load from Windows' own GPU counters (temperature isn't available there).
//  • AMD on Linux: the driver's files under /sys.
//  • Mac: load from the graphics driver's statistics (macOS doesn't give the temperature to apps).
// Anything a computer can't report is left out (null); nothing here needs administrator rights.
const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');

module.exports = function ({ ipcMain, send }) {
  let last = null, busy = false, noSmi = false, smiOk = false;
  const run = (cmd, args, ms = 4000) => new Promise(res => {
    try { execFile(cmd, args, { timeout: ms, windowsHide: true, maxBuffer: 1 << 20 }, (err, out) => res(err ? null : String(out || ''))); }
    catch (e) { res(null); }
  });
  const num = v => { const n = parseFloat(v); return isFinite(n) ? n : null; };

  async function nvidia() {
    if (noSmi) return null;
    const cands = process.platform === 'win32'
      ? ['nvidia-smi', path.join(process.env.ProgramFiles || 'C:\\Program Files', 'NVIDIA Corporation', 'NVSMI', 'nvidia-smi.exe'), 'C:\\Windows\\System32\\nvidia-smi.exe']
      : ['nvidia-smi'];
    for (const c of cands) {
      const o = await run(c, ['--query-gpu=name,temperature.gpu,utilization.gpu', '--format=csv,noheader,nounits']);
      if (o && o.trim()) {
        smiOk = true;
        // several cards: report the busiest (the one drawing the show), and list them all
        const cards = o.trim().split(/\r?\n/).map(l => { const [name, t, u] = l.split(',').map(s => s.trim()); return { name, temp: num(t), load: num(u) }; });
        const top = cards.slice().sort((a, b) => (b.load || 0) - (a.load || 0))[0];
        return Object.assign({}, top, { cards: cards.length > 1 ? cards : undefined });
      }
    }
    noSmi = !smiOk; return smiOk ? last : null; // it worked before: keep the last reading and try again
  }

  async function windowsLoad() {
    // the busiest graphics engine's 3D use, summed per adapter, in one quick sample
    const ps = "$s=(Get-Counter '\\GPU Engine(*engtype_3D)\\Utilization Percentage' -ErrorAction SilentlyContinue).CounterSamples;" +
      "if($s){($s|Group-Object {($_.InstanceName -split '_eng_')[0] -replace '^pid_\\d+_',''}|%{($_.Group|Measure-Object CookedValue -Sum).Sum}|Measure-Object -Maximum).Maximum};" +
      "(Get-CimInstance Win32_VideoController|Select-Object -First 1 -ExpandProperty Name)";
    const o = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], 8000);
    if (!o) return null;
    const lines = o.trim().split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    let load = null, name = null;
    for (const l of lines) { const n = num(l.replace(',', '.')); if (n != null && /^[\d.,]+$/.test(l)) load = n; else name = l; }
    return { name, temp: null, load: load == null ? null : Math.min(100, load) };
  }

  function linuxAmd() {
    try {
      for (const c of fs.readdirSync('/sys/class/drm')) {
        if (!/^card\d+$/.test(c)) continue;
        const d = `/sys/class/drm/${c}/device`;
        let load = null, temp = null;
        try { load = num(fs.readFileSync(d + '/gpu_busy_percent', 'utf8')); } catch (e) {}
        try { const h = fs.readdirSync(d + '/hwmon')[0]; temp = num(fs.readFileSync(`${d}/hwmon/${h}/temp1_input`, 'utf8')) / 1000; } catch (e) {}
        if (load != null || temp != null) return { name: null, temp: temp == null ? null : Math.round(temp), load };
      }
    } catch (e) {}
    return null;
  }

  async function mac() {
    const o = await run('/usr/sbin/ioreg', ['-r', '-d', '1', '-w', '0', '-c', 'IOAccelerator']);
    if (!o) return null;
    const m = o.match(/"Device Utilization %"\s*=\s*(\d+)/) || o.match(/"GPU Activity\(%\)"\s*=\s*(\d+)/);
    const n = o.match(/"model"\s*=\s*"([^"]+)"/) || o.match(/"IOGLBundleName"\s*=\s*"([^"]+)"/);
    if (!m && !n) return null;
    return { name: n ? n[1] : null, temp: null, load: m ? num(m[1]) : null };
  }

  async function read() {
    if (busy) return last; busy = true;
    let r = null;
    try {
      if (process.platform === 'darwin') r = await mac();
      else { r = await nvidia(); if (!r) r = process.platform === 'win32' ? await windowsLoad() : linuxAmd(); }
    } catch (e) { r = null; }
    busy = false;
    last = r ? { name: r.name || null, temp: r.temp, load: r.load == null ? null : Math.round(r.load), cards: r.cards, at: Date.now() } : { none: true, at: Date.now() };
    try { send('gpu', last); } catch (e) {}
    return last;
  }

  if (!process.env.STAGEWALL_NO_GPU_READ) { setTimeout(read, 3000); setInterval(read, 5000); }
  ipcMain.handle('gpu-get', () => last || read());
  return { get: () => last };
};
