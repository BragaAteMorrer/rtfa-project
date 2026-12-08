'use strict';
let previewScale=null,previewTime=null,previewRunning=false,previewAnchor=0,previewBase=0,previewEntry=null,previewBrand={};
const draftFrame=$('draftFrame');
function previewLoadBrand(brand){previewBrand=brand||{};if(previewTime!==null)previewRender(true);}
function previewUpdateHead(){if(previewScale){const {head,first,span}=previewScale;head.hidden=previewTime===null||previewTime<first||previewTime>first+span;head.style.left=((previewTime-first)/span*100)+'%';}}
function previewSeek(t){if(!Number.isFinite(t))return;previewTime=t;previewBase=t;previewAnchor=performance.now();previewRender(true);}
function previewPause(){if(!previewRunning)return;previewTime=previewBase+performance.now()-previewAnchor;previewRunning=false;previewRender(true);}
function previewProgram(e,library,settings){
 if(!e||e.file==='@missing')return null;
 const kind=e.file==='@blue'?'blue':e.file==='@clock'?'clock':e.file==='@guide'?'guide':/\.(mp3|wav|flac|ogg)$/.test(e.file)?'audio':'video';
 const m=library.find(m=>m.file===e.file);
 const hideLogo=e.file==='@blue'||e.hideLogo===true||[settings.opening,settings.closing].includes(e.file)||["Générique d'ouverture","Générique de fermeture"].includes(m?.category)||/(ouverture|fermeture)\s+(?:d[’']\s*)?antenne/i.test(e.title);
 const analogTarget=['clock','guide','blue'].includes(kind)?kind:hideLogo?'generics':playoutKind(e,library)==='Publicité'?'ads':playoutKind(e,library)==='Journal'?'news':'video';
 return {title:e.title,kind,analogTarget,url:['clock','guide','blue'].includes(kind)?null:'/media/'+e.file,start:Date.parse(e.start)/1000,end:Date.parse(e.start)/1000+e.duration,offset:e.offset||0,fade:e.fade||0,lines:e.lines||[],hideLogo};
}
function previewResolve(time,simulation,conducted,slots,library){
 const within=x=>Date.parse(x.start)<=time&&time<Date.parse(x.start)+x.duration*1000;
 // An existing calculated rundown is authoritative, including its deliberate gaps.
 if(simulation!==null)return simulation.find(within)||null;
 const dayHasEntries=conducted.some(x=>Date.parse(x.start)<=time&&time<Date.parse(x.start)+x.duration*1000)||conducted.some(x=>localInput(new Date(x.start)).slice(0,10)===localInput(new Date(time)).slice(0,10));
 if(dayHasEntries)return conducted.find(within)||null;
 const slot=slots.find(within);if(!slot)return null;
 const linked=library.find(m=>m.file===slot.file);
 if(!linked)return {...slot,file:'@missing'};
 const length=Math.min(slot.duration,Number(linked.duration));
 return time<Date.parse(slot.start)+length*1000?{...slot,duration:length,file:linked.file}:null;
}
function previewRender(force=false){
 if(previewTime===null)return;
 if(previewRunning)previewTime=previewBase+performance.now()-previewAnchor;
 const simulation=studioSimulation?.day===localInput(new Date(previewTime)).slice(0,10)?studioSimulation.entries:null;
 const e=previewResolve(previewTime,simulation,entries,trafficDraft,media);
 const next=(simulation||entries).filter(x=>Date.parse(x.start)>previewTime).sort((a,b)=>Date.parse(a.start)-Date.parse(b.start))[0];
 previewEntry=e;
 if(document.activeElement!==$('draftTime'))$('draftTime').value=localInput(new Date(previewTime));
 $('draftStatus').textContent=clockFmt.format(new Date(previewTime))+' · '+(e?.title||'Mire')+(e?.file==='@missing'?' — média à associer':'');
 previewUpdateHead();
 draftFrame.contentWindow?.postMessage({type:'rtfa-draft-render',time:previewTime/1000,running:previewRunning,program:previewProgram(e,media,studioSettings()),missing:e?.file==='@missing',next:previewProgram(next,media,studioSettings()),branding:previewBrand},location.origin);
}
function previewBoundary(direction){
 const t=previewTime??Date.now(),points=[...new Set([...(studioSimulation?.entries||entries),...trafficDraft].flatMap(e=>[Date.parse(e.start),Date.parse(e.start)+e.duration*1000]))].sort((a,b)=>a-b);
 const target=direction>0?points.find(p=>p>t+100):points.filter(p=>p<t-100).pop();
 if(target!==undefined)previewSeek(target);
}
if(typeof document!=='undefined'){
 $('draftPlay').onclick=()=>{if(previewTime===null)previewSeek(Date.parse(entries[0]?.start||new Date().toISOString()));previewBase=previewTime;previewAnchor=performance.now();previewRunning=true;previewRender(true);};
 $('draftStop').onclick=previewPause;
 $('draftBack').onclick=()=>previewSeek((previewTime??Date.now())-5000);
 $('draftForward').onclick=()=>previewSeek((previewTime??Date.now())+5000);
 $('draftPrevious').onclick=()=>previewBoundary(-1);
 $('draftNext').onclick=()=>previewBoundary(1);
 $('draftFull').onclick=()=>{const el=$('draftScreen');if(el.requestFullscreen)el.requestFullscreen().catch(()=>notify('Plein écran indisponible',true));else notify('Plein écran indisponible',true);};
 $('draftSeek').onclick=()=>{try{previewSeek(Date.parse(parisInstant($('draftTime').value)));}catch(e){notify(e.message,true);}};
 window.addEventListener('message',e=>{if(e.origin===location.origin&&e.source===draftFrame.contentWindow&&e.data?.type==='rtfa-draft-ready'&&previewTime!==null)previewRender(true);});
 setInterval(()=>{if(!authenticated||$('schedule').hidden){previewPause();return;}if(previewRunning)previewRender();},100);
}
