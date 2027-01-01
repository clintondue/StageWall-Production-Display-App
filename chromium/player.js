// Where a presentation is that StageWall plays itself: which of its steps shows. The page draws its slides and moves what is on them (index.html,
// slidewall.mjs), and has turned every click animation into a step of its own. This keeps the place, for the page, the remotes and the other computers.
const os = require('os');

// one file: tell({t: 'at', …})
class Show {
  constructor(p, tell) { this.steps = p.steps; this.slides = p.slides; this.tell = tell; this.k = this.first(p.at || 1); this.held = !!p.hold; }
  first(n) { const i = this.steps.findIndex((s) => s.slide >= n); return i < 0 ? this.steps.length - 1 : i; }
  to(k, how) { this.k = Math.max(0, Math.min(this.steps.length - 1, k)); this.tell({ t: 'at', slide: this.steps[this.k].slide, slides: this.slides, step: this.k, how }); }
  cmd(c) {
    if (c === 'next') { if (this.k < this.steps.length - 1) this.to(this.k + 1, 'next'); }
    else if (c === 'prev') { if (this.k > 0) this.to(this.k - 1, 'back'); }
    else if (typeof c === 'object' && c) this.to(c.step | 0, c.how || 'back'); else this.to(this.first(Math.max(1, Math.round(+c) || 1)), 'next');
  }
  // held: open and waiting at its first step, so Go shows it at once
  hold(on) { if (this.held === on) return; this.held = on; this.to(0, on ? 'back' : 'next'); }
}
const shows = new Map();
module.exports = {
  has: (id) => shows.has(id),
  start(p, tell) { if (!Array.isArray(p.steps) || !p.steps.length) return { error: 'it has no slides' }; const s = new Show(p, (m) => tell(Object.assign({ id: p.id }, m))); shows.set(p.id, s); s.to(s.k); return { ok: true, slides: s.slides }; },
  cmd: (id, c) => { const s = shows.get(id); if (s) s.cmd(c); return !!s; },
  hold: (id, on) => { const s = shows.get(id); if (s) s.hold(!!on); },
  // how many files may be open at once on this computer (each takes about 300 MB)
  room: () => Math.max(2, Math.min(8, Math.floor(os.totalmem() / 1073741824 / 3))),
  stop: (id) => { shows.delete(id); },
};
