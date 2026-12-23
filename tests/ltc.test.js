// LTC (timecode as sound): the page's decoder against generated LTC at every rate, sample rate and signal quality.
const { ok: check, done, html, cut } = require('./lib');
const ltcCore = eval('(' + cut(html(), 'function ltcCore(', 'const LTC={ctx:null') + ')');
// makes LTC sound: samples, and the frames in it with the time each one ends
function frameBits(h,m,s,f,df){const b=new Array(80).fill(0),p=(v,i,k)=>{for(let j=0;j<k;j++)b[i+j]=v>>j&1};
 p(f%10,0,4);p(f/10|0,8,2);b[10]=df?1:0;p(s%10,16,4);p(s/10|0,24,3);p(m%10,32,4);p(m/10|0,40,3);p(h%10,48,4);p(h/10|0,56,2);p(0xA,4,4);p(5,20,4);
 [0,0,1,1,1,1,1,1,1,1,1,1,1,1,0,1].forEach((v,i)=>b[64+i]=v);if(b.reduce((a,c)=>a+c)%2)b[27]=1;return b}
function next(t,nom,df){let [h,m,s,f]=t;f++;if(f>=nom){f=0;s++;if(s>59){s=0;m++;if(m>59){m=0;h=(h+1)%24}if(df&&m%10)f=2}}return [h,m,s,f]}
function gen(o){const sr=o.sr||48000,nom=Math.round(o.fps),n=o.frames,len=Math.ceil(n*sr/o.fps)+10,x=new Float32Array(len),L=[];let t=o.start,lev=1,pos=0,k=0;
 for(let i=0;i<n;i++){const b=frameBits(...t,o.df),T=sr/o.fps/80;L.push([t,(i+1)*80*T/sr]);
  for(const v of b){lev=-lev;const mid=pos+T/2,end=pos+T;for(;k<end&&k<len;k++){if(v&&k>=mid){x[k]=-lev}else x[k]=lev}if(v)lev=-lev;pos=end}t=next(t,nom,o.df)}
 return {x,L}}
const run=(name,o,fx,want)=>{const sr=o.sr||48000,g=gen(o);let x=fx?fx(g.x,sr):g.x;const out=[];const d=ltcCore(sr,m=>out.push(m));for(let i=0;i<x.length;i+=128)d.block(x.subarray(i,i+128));
 const key=t=>t.join(':'),W=new Map(g.L.map(([t,e])=>[key(t),e]));let bad=0,lat=0;for(const m of out){const e=W.get([m.h,m.m,m.s,m.f].join(':'));if(e==null)bad++;else lat=Math.max(lat,Math.abs(m.at/(o.k||1)-e))}
 const got=new Set(out.map(m=>[m.h,m.m,m.s,m.f].join(':'))).size,f=out.length?out[out.length-1].fps:0;const ok=want?want(out,bad,got,f):bad===0&&got>=o.frames-3&&f===(o.exp||o.fps)&&lat<.002;check(`${name}: ${got}/${o.frames} frames, wrong ${bad}, ${f} fps, off by up to ${(lat*1e3).toFixed(2)} ms`,ok)};
const lp=fc=>(x,sr)=>{const a=1-Math.exp(-2*Math.PI*fc/sr),y=new Float32Array(x.length);let v=0;for(let i=0;i<x.length;i++){v+=a*(x[i]-v);y[i]=v}return y};
let sd=1;const rnd=()=>{sd=(sd*16807)%2147483647;return sd/2147483647*2-1};
const F=1/1.001;
run('24',{fps:24,start:[0,59,50,0],frames:400});run('25',{fps:25,start:[9,59,55,0],frames:500});run('30',{fps:30,start:[23,59,50,0],frames:600});
run('23.976',{fps:24*F,start:[1,0,0,0],frames:300,exp:23.976});run('29.97',{fps:30*F,start:[1,0,0,0],frames:300,exp:29.97});run('29.97 drop frame, over a minute',{fps:30*F,df:true,start:[1,0,55,0],frames:400,exp:29.97});
run('25 at 44.1 kHz',{fps:25,sr:44100,start:[1,2,3,0],frames:200});run('30 at 96 kHz',{fps:30,sr:96000,start:[1,2,3,0],frames:200});
run('upside-down signal',{fps:25,start:[1,2,3,0],frames:200},x=>x.map(v=>-v));run('very quiet, -46 dB',{fps:25,start:[1,2,3,0],frames:200},x=>x.map(v=>v*.005));
run('dull cable (4 kHz)',{fps:25,start:[1,2,3,0],frames:200},lp(4000));run('noise at -14 dB',{fps:25,start:[1,2,3,0],frames:200},x=>x.map(v=>v*.5+rnd()*.1));
run('DC offset and clipping',{fps:30,start:[1,2,3,0],frames:200},x=>x.map(v=>Math.max(-1,Math.min(1,v*3+.4))));
run('noise only',{fps:25,start:[1,2,3,0],frames:200},x=>x.map(v=>rnd()*.4),(o)=>o.length===0);
run('music only',{fps:25,start:[1,2,3,0],frames:500},x=>x.map((v,i)=>.4*Math.sin(i*.12)+.3*Math.sin(i*.031)*Math.sin(i*.0007)+.1*rnd()),o=>o.length===0);
run('silence',{fps:25,start:[1,2,3,0],frames:200},x=>x.map(()=>0),o=>o.length===0);
{const a=gen({fps:25,start:[1,0,0,0],frames:100}).x,b=gen({fps:25,start:[2,30,0,0],frames:100}).x;const x=new Float32Array(a.length+48000+b.length);x.set(a);x.set(b,a.length+48000);const out=[];const d=ltcCore(48000,m=>out.push(m));for(let i=0;i<x.length;i+=128)d.block(x.subarray(i,i+128));const j=out.findIndex(m=>m.h===2),ok=out[j]&&out[j].f<=3&&!out.some(m=>m.h!==1&&m.h!==2);check('stops, then starts elsewhere: picked up at frame '+(out[j]&&out[j].f),ok)}
for(const [n,k] of [['5% fast',1.05],['5% slow',.95]]){run(n,{fps:25*k,start:[1,2,3,0],frames:200},null,(o,b,g)=>b===0&&g>=197)}
done('LTC');
