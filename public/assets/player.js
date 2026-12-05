'use strict';
const v=document.getElementById('v'),mire=document.getElementById('mire'),status=document.getElementById('status'),activate=document.getElementById('activate'),sound=document.getElementById('sound');
const embedded=new URLSearchParams(location.search).get('embed')==='1';document.body.classList.toggle('embed',embedded);
let active=null,clock=null,busy=false,lastGood=0,retryAt=0,playing=false,hasSound=false,requestGeneration=0;
v.muted=true;
let mireBrand={},offAir=false,radioRetry=0,toneContext=null,toneOsc=null,toneGain=null;
const mireRadio=new Audio();mireRadio.preload='none';
mireRadio.addEventListener('error',()=>{radioRetry=Date.now()+15000;});
function stopMireSound(){
 if(toneOsc){try{toneOsc.stop();}catch{}toneOsc.disconnect();toneOsc=null;}
 if(toneGain){toneGain.disconnect();toneGain=null;}
 if(mireRadio.hasAttribute('src')){mireRadio.pause();mireRadio.removeAttribute('src');mireRadio.load();}
}
function updateMireSound(){
 const mode=mireBrand.mireAudio||'silent',volume=Math.max(0,Math.min(1,Number(mireBrand.mireVolume??15)/100));
 if(!offAir||active||!hasSound||!volume||mode==='silent'){stopMireSound();return;}
 if(mode==='tone'){
  if(mireRadio.hasAttribute('src')){mireRadio.pause();mireRadio.removeAttribute('src');mireRadio.load();}
  if(!toneContext||toneContext.state!=='running')return;
  if(!toneOsc){toneOsc=toneContext.createOscillator();toneGain=toneContext.createGain();toneOsc.type='sine';toneGain.gain.value=0;toneOsc.connect(toneGain);toneGain.connect(toneContext.destination);toneOsc.start();}
  toneOsc.frequency.value=[400,440,800,1000].includes(Number(mireBrand.mireFrequency))?Number(mireBrand.mireFrequency):1000;
  toneGain.gain.setTargetAtTime(volume*0.1,toneContext.currentTime,0.02);
 }else if(mode==='radio'){
  if(toneOsc){try{toneOsc.stop();}catch{}toneOsc.disconnect();toneOsc=null;toneGain.disconnect();toneGain=null;}
  let url;try{url=new URL(mireBrand.mireRadio);if(url.protocol!=='https:'||url.username||url.password)return;}catch{return;}
  if(mireRadio.getAttribute('src')!==url.href){mireRadio.pause();mireRadio.src=url.href;radioRetry=0;}
  mireRadio.volume=volume;
  if(mireRadio.paused&&Date.now()>=radioRetry){radioRetry=Date.now()+15000;mireRadio.play().catch(()=>{activate.hidden=false;});}
 }else stopMireSound();
}
function now(){return clock?clock.time+(performance.now()-clock.at)/1000:Date.now()/1000;}
function fallback(message,scheduledMire=false){offAir=scheduledMire;active=null;v.pause();if(v.hasAttribute('src')){v.removeAttribute('src');v.load();}v.hidden=true;v.style.opacity='1';v.volume=1;mire.hidden=false;status.textContent=message;updateMireSound();}
function play(){if(playing||!active||!v.paused)return;playing=true;const generation=requestGeneration;v.play().then(()=>{if(generation===requestGeneration)activate.hidden=hasSound;}).catch(()=>{if(generation===requestGeneration){activate.hidden=false;status.textContent='Cliquer pour autoriser la lecture';}}).finally(()=>{playing=false;});}
function sync(){if(!active||!clock)return;const t=now();if(t>=active.end){fallback('Transition antenne');return;}if(v.readyState<1)return;const elapsed=Math.max(0,t-active.start),target=elapsed+(Number(active.offset)||0);const fade=Math.max(0,Number(active.fade)||0),gain=fade?Math.max(0,Math.min(1,elapsed/fade,(active.end-t)/fade)):1;v.volume=gain;v.style.opacity=String(gain);if(Number.isFinite(v.duration)&&target>=v.duration){fallback('Fin du média — mire');retryAt=Date.now()+5000;return;}if(Math.abs(v.currentTime-target)>1.5){try{v.currentTime=target;}catch{}}play();}
async function refresh(){if(busy)return;busy=true;const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),5000);try{const sent=performance.now();const r=await fetch('/api/antenne',{cache:'no-store',signal:controller.signal});if(!r.ok)throw Error('HTTP '+r.status);const data=await r.json();if(!Number.isFinite(data.serverTime))throw Error('Horloge invalide');const received=performance.now();clock={time:data.serverTime+(received-sent)/2000,at:received};lastGood=Date.now();applyBranding(data.branding||{});const p=data.program;if(!p){fallback(data.mode==='mire'?'Mire forcée par la régie':'Hors programmes',true);return;}if(!/^\/media\/[a-zA-Z0-9_-]+\.(webm|mp4)$/.test(p.url)||!Number.isFinite(p.start)||!Number.isFinite(p.end))throw Error('Programme invalide');offAir=false;stopMireSound();if(Date.now()<retryAt)return;const changed=!active||active.url!==p.url||active.start!==p.start;active=p;status.textContent=p.title;if(changed){requestGeneration++;v.style.opacity=p.fade?'0':'1';v.volume=p.fade?0:1;v.src=p.url;v.hidden=false;mire.hidden=true;v.load();}sync();}catch{if(Date.now()-lastGood>12000)fallback('Antenne indisponible — mire de secours');}finally{clearTimeout(timer);busy=false;}}
v.addEventListener('loadedmetadata',sync);v.addEventListener('error',()=>{retryAt=Date.now()+5000;fallback('Média indisponible');});v.addEventListener('ended',()=>{retryAt=Date.now()+5000;fallback('Transition antenne');});
function enable(){hasSound=true;try{const AC=window.AudioContext||window.webkitAudioContext;if(AC&&!toneContext)toneContext=new AC();if(toneContext)toneContext.resume().then(updateMireSound).catch(()=>{});}catch{}v.muted=false;activate.hidden=true;sound.textContent='Couper le son';if(active)v.play().catch(()=>{activate.hidden=false;});else updateMireSound();}
activate.onclick=enable;sound.onclick=()=>{if(v.muted)enable();else{hasSound=false;v.muted=true;stopMireSound();sound.textContent='Activer le son';}};
document.getElementById('full').onclick=()=>{const screen=document.getElementById('screen');if(document.fullscreenElement)document.exitFullscreen();else if(screen.requestFullscreen)screen.requestFullscreen().catch(()=>{});};
document.addEventListener('visibilitychange',()=>{if(!document.hidden){refresh();sync();}});if(embedded)activate.hidden=false;refresh();setInterval(refresh,2000+Math.random()*800);setInterval(sync,500);

function identityUrl(id){return typeof id==='string'&&/^[a-f0-9]{32}\.(png|jpg|webp)$/.test(id)?'/api/identity/'+id:null;}
function applyBranding(brand){mireBrand=brand;
 const logo=document.getElementById('logo'),image=document.getElementById('logoImage');
 logo.textContent=brand.logo??'1';
 const src=identityUrl(brand.logoImage);
 if(src){if(image.getAttribute('src')!==src){image.hidden=false;image.src=src;}logo.hidden=!image.hidden;}
 else{image.hidden=true;image.removeAttribute('src');logo.hidden=false;}
 const pos=['top-right','top-left','bottom-right','bottom-left'].includes(brand.position)?brand.position:'top-right';
 for(const el of [logo,image]){el.style.top=pos.startsWith('top')?'4%':'auto';el.style.bottom=pos.startsWith('bottom')?'4%':'auto';el.style.left=pos.endsWith('left')?'4%':'auto';el.style.right=pos.endsWith('right')?'4%':'auto';}
 image.style.width=Math.max(5,Math.min(25,Number(brand.width)||12))+'%';
 const mireSrc=identityUrl(brand.mireImage)||'/assets/mire.svg';
 if(mire.getAttribute('src')!==mireSrc&&mire.dataset.failed!==mireSrc)mire.src=mireSrc;
 document.getElementById('ticker').textContent=brand.ticker||'';
 document.getElementById('ticker').hidden=!brand.ticker;
 document.getElementById('channelName').textContent=brand.name||'LA PREMIÈRE';
}
document.getElementById('logoImage').addEventListener('error',e=>{e.target.hidden=true;document.getElementById('logo').hidden=false;});
mire.addEventListener('error',()=>{if(mire.getAttribute('src')!=='/assets/mire.svg'){mire.dataset.failed=mire.getAttribute('src');mire.src='/assets/mire.svg';}});

let audienceToken=null;
try{audienceToken=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');}catch{}
async function heartbeat(){
 if(!audienceToken||document.hidden||new URLSearchParams(location.search).get('monitor')==='1')return;
 const state=Date.now()-lastGood>12000?'error':!active?'mire':v.error?'error':v.readyState<3?'buffering':v.paused?'paused':'playing';
 try{await fetch('/api/audience',{method:'POST',headers:{'Content-Type':'application/json','X-RTFA-Request':'player'},body:JSON.stringify({token:audienceToken,state,source:embedded?'embed':'web'}),cache:'no-store',keepalive:true});}catch{}
}
setTimeout(heartbeat,5000);setInterval(heartbeat,30000+Math.random()*5000);

window.addEventListener('pagehide',stopMireSound);
