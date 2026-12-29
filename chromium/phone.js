// Phone remote: a page for a phone or tablet on the show network (http://this-computer:47815/remote#key), served by
// control.js. The key is part of the address in the QR code; without it nothing answers. It can be switched off and renewed.
const fs = require('fs'), path = require('path'), crypto = require('crypto');

module.exports = ({ app, ipcMain }) => {
  const file = path.join(app.getPath('userData'), 'stagewall-phone.json');
  let cfg = { on: null, key: '' };
  try { Object.assign(cfg, JSON.parse(fs.readFileSync(file, 'utf8'))); } catch (e) {}
  const save = () => { try { fs.writeFileSync(file, JSON.stringify(cfg)); } catch (e) {} };
  let extra = () => ({});
  const info = () => Object.assign({ on: cfg.on, key: cfg.key }, extra());
  ipcMain.handle('phone-info', info);
  ipcMain.handle('phone-set', (_e, o) => {
    if (o && o.on !== undefined) cfg.on = !!o.on;
    if (!cfg.key || (o && o.renew)) cfg.key = crypto.randomBytes(9).toString('base64url').replace(/[-_]/g, 'x');
    save(); return info();
  });
  const same = (a, b) => { a = Buffer.from(String(a)); b = Buffer.from(String(b)); return a.length === b.length && crypto.timingSafeEqual(a, b); };
  return {
    setInfo: (f) => { extra = f; },
    // true when the request was for the remote
    handle(req, res, parts, status, run) {
      if (parts[0] !== 'remote') return false;
      const send = (code, type, body) => { res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }); res.end(body); };
      if (parts.length === 1) { send(200, 'text/html; charset=utf-8', cfg.on ? PAGE : OFF); return true; }
      if (!cfg.on || !cfg.key || !same(req.headers['x-stagewall-key'] || '', cfg.key)) { send(403, 'application/json', '{"error":"key"}'); return true; }
      if (parts[1] === 'status') { send(200, 'application/json', JSON.stringify(status())); return true; }
      if (parts[1] === 'do' && req.method === 'POST') { const r = run(parts.slice(2)); send(r ? 200 : 404, 'application/json', JSON.stringify({ ok: !!r })); return true; }
      send(404, 'application/json', '{}'); return true;
    }
  };
};

const HEAD = '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-status-bar-style" content="black"><meta name="theme-color" content="#0e1015"><title>StageWall Remote</title>';
const OFF = HEAD + '<style>body{background:#0e1015;color:#e8ecf5;font:17px system-ui,sans-serif;padding:32px}</style></head><body><h1 style="font-size:22px">Phone remote is off</h1><p>Turn it on in StageWall Production: File, Preferences, Phone Remote.</p></body></html>';
const PAGE = HEAD + `<style>
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}html,body{margin:0;height:100%;background:#0e1015;color:#e8ecf5;font:16px system-ui,-apple-system,sans-serif}
body{display:flex;flex-direction:column;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);overscroll-behavior:none;user-select:none;-webkit-user-select:none}
header{padding:12px 16px;border-bottom:1px solid #232a3a;display:flex;align-items:center;gap:12px}#now{flex:1;min-width:0}#now b{display:block;font-size:19px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#now span{color:#97a1b8;font-size:14px;font-variant-numeric:tabular-nums}
#lost{display:none;background:#7a2a10;color:#fff;padding:8px 16px;font-size:14px}body.off #lost{display:block}body.off main,body.off footer{opacity:.45}
button{font:600 17px system-ui,-apple-system,sans-serif;color:#e8ecf5;background:#1b2130;border:1px solid #2f3850;border-radius:12px;min-height:52px;padding:0 16px;touch-action:manipulation}button:active{filter:brightness(1.35)}
main{flex:1;overflow:auto;padding:12px 16px;-webkit-overflow-scrolling:touch}#list{display:grid;gap:8px}#list button{display:flex;align-items:center;gap:12px;text-align:left;width:100%;min-height:58px}#list i{font-style:normal;color:#97a1b8;min-width:22px;text-align:right}#list span{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#list em{font-style:normal;font-size:14px;color:#9db4ff}#list .on{background:#234bd0;border-color:#4f7bff}#list .on i,#list .on em{color:#dfe7ff}
footer{border-top:1px solid #232a3a;padding:12px 16px;display:grid;gap:10px}.r{display:flex;gap:10px;align-items:center}.r button{flex:1}#bo{margin-top:6px;touch-action:none;background:linear-gradient(#e5484d,#e5484d) 0/0 100% no-repeat #1b2130;transition:background-size .15s}#bo.on{background-color:#a8262b;border-color:#ff7a7e}#bo.hold{background-size:100% 100%;transition:background-size .6s linear}#sl[hidden]{display:none}#sln{min-width:84px;text-align:center;font-variant-numeric:tabular-nums}
input[type=range]{flex:1;height:44px;accent-color:#4f7bff}label{color:#97a1b8;font-size:14px;min-width:58px}output{min-width:46px;text-align:right;font-variant-numeric:tabular-nums}
@media(orientation:landscape) and (min-width:700px){#list{grid-template-columns:1fr 1fr}}
</style></head><body><div id="lost" role="status">No answer from Production</div><header><div id="now"><b>…</b><span></span></div><button id="pp" aria-label="Play or pause">❚❚</button></header>
<main><div id="list"></div></main>
<footer><div class="r" id="sl" hidden><button id="slp" aria-label="Previous slide">‹</button><span id="sln"></span><button id="slx" aria-label="Next slide">›</button></div>
<div class="r"><button id="pv">Previous</button><button id="nx">Next</button></div>
<div class="r"><label for="vol">Volume</label><input id="vol" type="range" min="0" max="100" step="1"><output id="vo"></output></div>
<div class="r"><button id="bo" aria-pressed="false">Hold for blackout</button></div></footer>
<script>
const $=i=>document.getElementById(i);let K='';try{K=location.hash.slice(1)||localStorage.getItem('sw-key')||'';if(K)localStorage.setItem('sw-key',K)}catch(e){K=location.hash.slice(1)}
let S={},hold=0,miss=0,sig='';const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const say=t=>{$('lost').textContent=t;document.body.classList.add('off')};
async function go(p){try{const r=await fetch('/remote/do/'+p,{method:'POST',headers:{'X-StageWall-Key':K}});if(navigator.vibrate)navigator.vibrate(12);if(r.status===403)say('This address is no longer valid. Scan the code in Production again.')}catch(e){say('No answer from Production')}setTimeout(look,120)}
const mt=t=>{t=Math.max(0,t||0);return Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0')};
function draw(){const c=S.scenario;$('now').firstElementChild.textContent=c?c.name:'Nothing playing';$('now').lastElementChild.textContent=(S.playing?'Playing · ':'Paused · ')+mt(S.time)+(S.length?' of '+mt(S.length):'')+(S.locked?' · locked':'');$('pp').textContent=S.playing?'❚❚':'▶';
 const L=S.scenarios||[],g=JSON.stringify([L,c&&c.number]);if(g!==sig){sig=g;$('list').innerHTML=L.map(x=>'<button data-n="'+x.number+'" class="'+(c&&c.number===x.number?'on':'')+'"><i>'+x.number+'</i><span>'+esc(x.name)+'</span><em>'+(c&&c.number===x.number?'On the wall':'Go')+'</em></button>').join('')}
 $('bo').classList.toggle('on',!!S.blackout);$('bo').setAttribute('aria-pressed',!!S.blackout);$('bo').textContent=S.blackout?'Blackout on · hold to end':'Hold for blackout';const s=S.slides;$('sl').hidden=!s;if(s)$('sln').textContent=s.page+' / '+(s.pages||'?');
 if(Date.now()>hold&&S.volume!=null){$('vol').value=Math.round(S.volume*100);$('vo').textContent=$('vol').value+'%'}}
let busy=false;async function look(){if(busy)return;busy=true;const c=new AbortController(),t=setTimeout(()=>c.abort(),3000);try{const r=await fetch('/remote/status',{headers:{'X-StageWall-Key':K},signal:c.signal});if(r.status===403)say('This address is no longer valid. Scan the code in Production again.');else{S=await r.json();miss=0;document.body.classList.remove('off');draw()}}catch(e){if(++miss>1)say('No answer from Production')}clearTimeout(t);busy=false}
$('list').onclick=e=>{const b=e.target.closest('[data-n]');if(b)go('go/'+b.dataset.n)};$('pp').onclick=()=>go('toggle');$('pv').onclick=()=>go('prev');$('nx').onclick=()=>go('next');$('slp').onclick=()=>go('slides/prev');$('slx').onclick=()=>go('slides/next');
// blackout: held for 0.6 s, so a slip of the thumb does nothing; a keyboard's click (detail 0) works at once
let bt=0;const bo=$('bo'),black=()=>go('blackout/'+(S.blackout?'off':'on')),drop=()=>{clearTimeout(bt);bo.classList.remove('hold')};
bo.onpointerdown=()=>{drop();bo.classList.add('hold');bt=setTimeout(()=>{drop();black()},600)};bo.onpointerup=bo.onpointercancel=bo.onpointerleave=drop;bo.onclick=e=>{if(!e.detail)black()};bo.oncontextmenu=e=>e.preventDefault();
let vt=0;$('vol').oninput=()=>{hold=Date.now()+1500;$('vo').textContent=$('vol').value+'%';const n=Date.now();clearTimeout(vt.t);if(n-(vt.at||0)>90){vt={at:n};go('volume/'+$('vol').value)}else vt={at:vt.at,t:setTimeout(()=>go('volume/'+$('vol').value),100)}};
look();setInterval(()=>{if(!document.hidden)look()},700);document.addEventListener('visibilitychange',()=>{if(!document.hidden)look()});
let wl;const wake=async()=>{try{wl=await navigator.wakeLock.request('screen')}catch(e){}};document.addEventListener('click',wake,{once:true});
</script></body></html>`;
