// Wall Patch: slices at the exact resolution of their LED screens. Needs Linux with Xvfb, openbox and ELECTRON
const {ok,done}=require('../lib'),H=require('./harness'),{inside,wait}=H,P=9690;
(async()=>{await H.screen();H.launch(H.assemble('prod'),P);await H.ready(P);await wait(1500);
await inside(P,"aoOpen();return 1");await wait(800);await inside(P,"AO.tab='out';AO.view=null;aoBar();aoTools();const sc=state.ao.screens[0];for(const l of sc.slices){l.x+=7;l.w=333;l.h=222}aoSelect('scr',sc.id);commit();return 1");await wait(500);
const st="state.ao.screens[0].slices.map(l=>[Math.round(l.x),Math.round(l.y),l.w,l.h].join())",want="state.ao.screens[0].slices.map(l=>{const s=byId(l.auto);return [resW(s),resH(s)].join()})";
const a=await inside(P,'return '+st);await inside(P,"aoQ('aot-res').click();return 1");const b=await inside(P,'return '+st),w=await inside(P,'return '+want);ok('all slices: the pixels of their LED screens, in the same place',b.length>1&&b.every((v,i)=>v.endsWith(w[i])&&v.split(',').slice(0,2).join()===a[i].split(',').slice(0,2).join()),[a,b,w]);
await inside(P,"undo();return 1");ok('one Undo step',(await inside(P,'return '+st)).join()===a.join());
await inside(P,"aoSelect('sl',state.ao.screens[0].slices[0].id);return 1");await wait(300);H.shot('slice');await inside(P,"aoQ('ao-side').querySelector('[data-do=ledres]').click();return 1");const c=await inside(P,'return '+st);ok('one slice alone',c[0].endsWith(w[0])&&c.slice(1).join()===a.slice(1).join(),c);
await inside(P,"const sc=state.ao.screens[0];aoAddSlice(sc);const l=sc.slices[sc.slices.length-1];l.ix=10;l.iw=400;l.ih=300;aoDo('ledres');return 1");ok('a slice of your own: the size of what it shows',(await inside(P,'return '+st)).pop()==='0,0,400,300');
H.quit();done('slice resolution')})().catch(e=>{console.log('FAIL',e.stack);H.quit();process.exit(1)});
