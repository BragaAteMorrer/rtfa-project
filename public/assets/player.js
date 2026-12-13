'use strict';
let v=document.getElementById('v');const mire=document.getElementById('mire'),status=document.getElementById('status'),activate=document.getElementById('activate'),sound=document.getElementById('sound');
const embedded=new URLSearchParams(location.search).get('embed')==='1';document.body.classList.toggle('embed',embedded);
const modernMode=new URLSearchParams(location.search).get('modern')==='1';document.body.classList.toggle('modern-player',modernMode);
const draftMode=new URLSearchParams(location.search).get('draft')==='1'&&window.parent!==window;let draftRunning=false,draftTime=0,draftReceived=0;
let active=null,clock=null,busy=false,lastGood=0,retryAt=0,playing=false,hasSound=false,requestGeneration=0;
v.muted=true;
let standby=document.createElement('video');standby.className='playback-deck';v.classList.add('playback-deck');standby.hidden=true;standby.muted=true;standby.defaultMuted=true;standby.playsInline=true;standby.setAttribute('webkit-playsinline','');standby.preload='none';v.after(standby);
function nativeControls(){v.controls=modernMode&&!draftMode&&active?.kind==='video';standby.controls=false;}
let prepared=null;
function playbackMedia(p){return !!p&&['video','audio'].includes(p.kind)&&typeof p.url==='string'&&/^\/media\/[a-zA-Z0-9_-]+\.(webm|mp4|mkv|avi|mp3|wav|flac|ogg)$/.test(p.url)&&Number.isFinite(p.start)&&Number.isFinite(p.end)&&p.end>p.start&&Number.isFinite(Number(p.offset||0))&&Number(p.offset||0)>=0;}
function playbackKey(p){return playbackMedia(p)?JSON.stringify([p.url,p.start,p.end,Number(p.offset||0)]):null;}
function playbackShouldPrepare(p,t,saveData=false){return !saveData&&playbackMedia(p)&&p.start>t&&p.start-t<=15;}
function clearStandby(){prepared=null;standby.pause();standby.muted=true;standby.hidden=true;standby.preload='none';if(standby.hasAttribute('src')){standby.removeAttribute('src');standby.load();}}
function prepareNext(p,t){
 if(document.hidden||!playbackShouldPrepare(p,t,navigator.connection?.saveData===true)){if(prepared)clearStandby();return;}
 const key=playbackKey(p);if(prepared?.key===key)return;
 clearStandby();prepared={key,offset:Number(p.offset||0)};standby.preload='auto';standby.src=p.url;standby.load();
}
function takePrepared(p){
 if(!prepared||prepared.key!==playbackKey(p)||standby.error)return false;
 const old=v;v=standby;standby=old;standby.removeAttribute('id');v.id='v';prepared=null;clearStandby();nativeControls();return true;
}
const screenSound=document.getElementById('screenSound');let soundWanted=false;try{soundWanted=localStorage.getItem('rtfa-sound')==='on';}catch{}
function soundUI(){const label=hasSound?'Couper le son':'Activer le son';sound.textContent=label;screenSound.textContent=label;screenSound.setAttribute('aria-pressed',String(hasSound));sound.setAttribute('aria-pressed',String(hasSound));}
function rememberSound(value){if(draftMode)return;try{localStorage.setItem('rtfa-sound',value?'on':'off');}catch{}}
function soundBlocked(){hasSound=false;v.muted=true;guideSound.pause();stopMireSound();activate.hidden=false;soundUI();}
let guidePending=false,mediaPending=false;
let mireBrand={},offAir=false,radioRetry=0,toneContext=null,toneOsc=null,toneGain=null;
const continuity=document.getElementById('continuity'),guideSound=new Audio();guideSound.preload='none';
let lastTick=null,guideKey='',upcoming=null;
const clockParis=new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
function stopContinuity(){document.getElementById('audioCard').hidden=true;continuity.hidden=true;lastTick=null;guideKey='';if(guideSound.hasAttribute('src')){guideSound.pause();guideSound.removeAttribute('src');guideSound.load();}}
function tickSound(){if(draftMode&&!draftRunning)return;if(!hasSound||!toneContext||toneContext.state!=='running')return;const o=toneContext.createOscillator(),g=toneContext.createGain(),t=toneContext.currentTime;o.frequency.value=1000;g.gain.setValueAtTime(0,t);const level=Math.max(0,Math.min(1,Number(mireBrand.clockVolume??55)/100))*.1;g.gain.linearRampToValueAtTime(level,t+.005);g.gain.setValueAtTime(level,t+.075);g.gain.linearRampToValueAtTime(0,t+.09);o.connect(g);g.connect(toneContext.destination);o.start(t);o.stop(t+.1);o.onended=()=>{o.disconnect();g.disconnect();};}
function renderContinuity(t){if(active?.kind==='blue')return;
 if(!active)return;
 continuity.hidden=false;const isClock=active.kind==='clock';const bg=identityUrl(isClock?mireBrand.clockBackground:mireBrand.guideBackground);continuity.style.backgroundImage=bg?'url('+bg+')':'none';
 document.getElementById('analogClock').hidden=!isClock;document.getElementById('dailyGuide').hidden=isClock;
 if(isClock){
  const [h,m,s]=clockParis.format(new Date(t*1000)).split(':').map(Number);
  for(const [id,angle] of [['clockHour',(h%12+m/60+s/3600)*30],['clockMinute',(m+s/60)*6],['clockSecond',s*6]])document.getElementById(id).setAttribute('transform','rotate('+angle+' 100 100)');
  const second=Math.floor(t);if(lastTick!==second){if(lastTick!==null)tickSound();lastTick=second;}
 }else{
  const lines=active.lines||[],elapsed=Math.max(0,t-active.start),length=active.end-active.start;
  const state=rtfaGuideState(elapsed,length,lines.length),guide=document.getElementById('dailyGuide'),logo=document.getElementById('guideLogo'),src=identityUrl(state.outro>0?mireBrand.guideLogoMono:null)||identityUrl(mireBrand.logoImage);
  if(src&&logo.getAttribute('src')!==src)logo.src=src;
  logo.hidden=!src;logo.style.left=(50-36*state.corner)+'%';logo.style.top=(48-34*state.corner)+'%';logo.style.width=(46-27*state.corner)+'%';logo.style.opacity=state.logoOpacity;
  guide.querySelector('h1').style.opacity=state.heading;document.getElementById('guideFarewell').style.opacity=state.outro;
  const root=document.getElementById('guideLines');root.style.opacity=state.rowsOpacity;
  const key=active.start+':'+state.page+':'+state.count+':'+JSON.stringify(lines);
  if(guideKey!==key){guideKey=key;root.replaceChildren();for(const line of lines.slice(state.page*7,state.page*7+state.count)){const row=document.createElement('div'),time=document.createElement('b'),title=document.createElement('span');time.textContent=String(line.time).replace(':','H')+' :';title.textContent=String(line.title).toUpperCase();row.append(time,title);root.append(row);}}
  const audio=mireBrand.guideAudio;
  if(hasSound&&(!draftMode||draftRunning)&&typeof audio==='string'&&/^[a-f0-9]{32}\.(mp3|wav|ogg)$/.test(audio)){
   const src='/api/identity/'+audio;if(guideSound.getAttribute('src')!==src){guideSound.src=src;guideSound.loop=true;}
   guideSound.volume=Math.max(0,Math.min(1,elapsed,(active.end-t)))*Math.max(0,Math.min(1,Number(mireBrand.guideVolume??80)/100));
   if(guideSound.readyState>=1&&Number.isFinite(guideSound.duration)&&guideSound.duration>0){const target=elapsed%guideSound.duration;if(Math.abs(guideSound.currentTime-target)>1.5)try{guideSound.currentTime=target;}catch{}}
   if(guideSound.paused&&!guidePending){guidePending=true;guideSound.play().catch(()=>{if(hasSound)soundBlocked();}).finally(()=>{guidePending=false;});}
  }else if(!guideSound.paused)guideSound.pause();
 }
}
function updateLogoVisibility(){document.getElementById('screen').classList.toggle('clean-screen',!active||active.hideLogo===true);}
updateLogoVisibility();
function selectProgramme(p){
 const changed=!active||active.start!==p.start||active.url!==p.url||active.kind!==p.kind;
 offAir=false;stopMireSound();active=p;nativeControls();updateLogoVisibility();updateAnalog();status.textContent=p.title;
 if(!changed)return;
 requestGeneration++;retryAt=0;stopContinuity();v.pause();playing=false;
 document.getElementById('screen').classList.toggle('blue-screen',p.kind==='blue');
 if(p.kind==='blue'){v.removeAttribute('src');v.load();v.hidden=true;mire.hidden=true;return;}
 if(p.kind==='clock'||p.kind==='guide'){if(v.hasAttribute('src')){v.removeAttribute('src');v.load();}v.hidden=true;mire.hidden=true;renderContinuity(now());}
 else{const warmed=takePrepared(p);v.style.opacity=p.fade?'0':'1';v.volume=p.fade?0:1;v.muted=!hasSound;if(!warmed){v.preload='auto';v.src=p.url;}const audio=p.kind==='audio'||/\.(mp3|wav|flac|ogg)$/.test(p.url);v.hidden=false;v.classList.toggle('audio-only',audio);mire.hidden=true;const card=document.getElementById('audioCard');card.hidden=!audio;document.getElementById('audioTitle').textContent=p.title;if(!warmed)v.load();}
}
const mireRadio=new Audio();mireRadio.preload='none';
mireRadio.addEventListener('error',()=>{radioRetry=Date.now()+15000;});
function stopMireSound(){
 if(toneOsc){try{toneOsc.stop();}catch{}toneOsc.disconnect();toneOsc=null;}
 if(toneGain){toneGain.disconnect();toneGain=null;}
 if(mireRadio.hasAttribute('src')){mireRadio.pause();mireRadio.removeAttribute('src');mireRadio.load();}
}
function updateMireSound(){
 const mode=mireBrand.mireAudio||'silent',volume=Math.max(0,Math.min(1,Number(mireBrand.mireVolume??15)/100));
 if((draftMode&&!draftRunning)||!offAir||active||!hasSound||!volume||mode==='silent'){stopMireSound();return;}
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
  if(mireRadio.paused&&Date.now()>=radioRetry){radioRetry=Date.now()+15000;mireRadio.play().catch(()=>{if(hasSound)soundBlocked();});}
 }else stopMireSound();
}
function now(){if(draftMode)return draftTime+(draftRunning?(performance.now()-draftReceived)/1000:0);return clock?clock.time+(performance.now()-clock.at)/1000:Date.now()/1000;}
function fallback(message,scheduledMire=false){document.getElementById('screen').classList.remove('blue-screen');if(draftMode&&!active&&offAir===scheduledMire&&mire.hidden===false){status.textContent=message;updateMireSound();return;}offAir=scheduledMire;if(active)requestGeneration++;active=null;nativeControls();updateLogoVisibility();updateAnalog();stopContinuity();v.pause();if(v.hasAttribute('src')){v.removeAttribute('src');v.load();}v.hidden=true;v.style.opacity='1';v.volume=1;mire.hidden=false;status.textContent=message;updateMireSound();}
function play(){if(draftMode&&!draftRunning)return;if(playing||!active||!v.paused||Date.now()<retryAt)return;playing=true;const generation=requestGeneration;v.play().then(()=>{if(generation===requestGeneration)activate.hidden=hasSound;}).catch(()=>{if(generation===requestGeneration){if(hasSound)soundBlocked();activate.hidden=false;status.textContent='Toucher pour autoriser la lecture';retryAt=Date.now()+1500;}}).finally(()=>{if(generation===requestGeneration)playing=false;});}
function sync(){if(!clock&&!draftMode)return;const t=now();if(!active&&upcoming&&t>=upcoming.start&&t<upcoming.end){selectProgramme(upcoming);upcoming=null;}if(!active){prepareNext(upcoming,t);return;}if(t>=active.end){if(draftMode){fallback('Fin du bloc');return;}if(upcoming&&t>=upcoming.start&&t<upcoming.end){selectProgramme(upcoming);upcoming=null;}else{fallback('Transition antenne');refresh();return;}}prepareNext(upcoming,t);if(active.kind==='blue')return;if(active.kind==='clock'||active.kind==='guide'){renderContinuity(t);return;}if(v.readyState<1)return;const elapsed=Math.max(0,t-active.start),target=elapsed+(Number(active.offset)||0);const fade=Math.max(0,Number(active.fade)||0),gain=fade?Math.max(0,Math.min(1,elapsed/fade,(active.end-t)/fade)):1;v.volume=gain;v.style.opacity=String(gain);document.getElementById('audioCard').style.opacity=String(gain);if(Number.isFinite(v.duration)&&target>=v.duration){fallback('Fin du média — mire');retryAt=Date.now()+5000;return;}if(!v.seeking&&v.readyState>=3&&Math.abs(v.currentTime-target)>3){try{v.currentTime=target;}catch{}}play();}
async function refresh(){if(draftMode||busy)return;busy=true;const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),5000);try{const sent=performance.now();const r=await fetch('/api/antenne',{cache:'no-store',signal:controller.signal});if(!r.ok)throw Error('HTTP '+r.status);const data=await r.json();if(!Number.isFinite(data.serverTime))throw Error('Horloge invalide');const received=performance.now();clock={time:data.serverTime+(received-sent)/2000,at:received};lastGood=Date.now();applyBranding(data.branding||{});const p=data.program;upcoming=data.mode==='auto'?data.next:null;if(!upcoming&&prepared)clearStandby();if(!p){fallback(data.mode==='mire'?'Mire forcée par la régie':'Hors programmes',true);prepareNext(upcoming,now());return;}if(!Number.isFinite(p.start)||!Number.isFinite(p.end)||(!['clock','guide','blue'].includes(p.kind)&&!/^\/media\/[a-zA-Z0-9_-]+\.(webm|mp4|mkv|avi|mp3|wav|flac|ogg)$/.test(p.url)))throw Error('Programme invalide');if(Date.now()<retryAt&&active&&active.start===p.start&&active.url===p.url&&!['clock','guide','blue'].includes(p.kind))return;selectProgramme(p);sync();}catch{if(active&&clock&&now()<active.end){status.textContent='Synchronisation antenne — nouvelle tentative';}else if(Date.now()-lastGood>60000){fallback('Antenne indisponible — mire de secours');}}finally{clearTimeout(timer);busy=false;}}
function bindDeck(deck){
 deck.addEventListener('loadedmetadata',()=>{
  if(deck!==v){if(prepared&&prepared.offset>0){try{deck.currentTime=prepared.offset;}catch{}}return;}
  sync();if(draftMode&&!draftRunning&&active&&!['clock','guide','blue'].includes(active.kind)){try{v.currentTime=now()-active.start+(active.offset||0);}catch{}}
 });
 deck.addEventListener('error',()=>{if(deck!==v||!active||!playbackMedia(active))return;if(draftMode){fallback('Média indisponible');return;}if(Date.now()<retryAt)return;retryAt=Date.now()+5000;const g=requestGeneration;status.textContent='Média — reconnexion en cours';setTimeout(()=>{if(g===requestGeneration&&active&&now()<active.end){v.load();play();}},5000);});
 deck.addEventListener('ended',()=>{if(deck!==v||!active)return;const t=now();if(upcoming&&t>=upcoming.start&&t<upcoming.end){selectProgramme(upcoming);upcoming=null;}else{fallback('Transition antenne');refresh();}});
}
bindDeck(v);bindDeck(standby);
function enable(){
 hasSound=true;soundWanted=true;rememberSound(true);retryAt=0;radioRetry=0;v.muted=false;soundUI();activate.hidden=true;
 try{const AC=window.AudioContext||window.webkitAudioContext;if(AC&&!toneContext)toneContext=new AC();if(toneContext)toneContext.resume().then(()=>{if(hasSound){updateMireSound();if(active?.kind==='clock')renderContinuity(now());}}).catch(()=>{if(active?.kind==='clock'||(!active&&mireBrand.mireAudio==='tone'))soundBlocked();});}catch{}
 if(active&&['clock','guide','blue'].includes(active.kind))renderContinuity(now());
 else if(active&&(!draftMode||draftRunning)){const generation=requestGeneration;v.play().catch(()=>{if(generation===requestGeneration&&hasSound)soundBlocked();});}
 else updateMireSound();
}
function toggleSound(){if(!hasSound){enable();return;}hasSound=false;soundWanted=false;rememberSound(false);v.muted=true;guideSound.pause();stopMireSound();soundUI();activate.hidden=true;}
activate.onclick=enable;sound.onclick=toggleSound;screenSound.onclick=toggleSound;soundUI();
document.getElementById('full').onclick=()=>{const screen=document.getElementById('screen');if(document.fullscreenElement)document.exitFullscreen();else if(screen.requestFullscreen)screen.requestFullscreen().catch(()=>{if(!v.hidden&&v.webkitEnterFullscreen)v.webkitEnterFullscreen();});else if(!v.hidden&&v.webkitEnterFullscreen)v.webkitEnterFullscreen();};
function resumePage(){if(document.hidden)return;if(hasSound&&toneContext&&toneContext.state!=='running')toneContext.resume().then(updateMireSound).catch(()=>{activate.hidden=false;});if(!hasSound&&soundWanted)activate.hidden=false;radioRetry=0;updateAnalog();refresh();sync();}
document.addEventListener('visibilitychange',resumePage);window.addEventListener('pageshow',resumePage);activate.hidden=draftMode?true:false;if(!draftMode){refresh();setInterval(refresh,4000+Math.random()*1500);setInterval(sync,100);}

function identityUrl(id){return typeof id==='string'&&/^[a-f0-9]{32}\.(png|jpg|webp)$/.test(id)?'/api/identity/'+id:null;}
function updateAnalog(){
 const el=document.getElementById('analogOverlay'),brand=mireBrand,target=active?(active.analogTarget||active.kind||'video'):'mire';
 const enabled=target!=='blue'&&brand.analogEnabled===true&&(brand.analogTargets??['video','news','ads','generics','clock','guide','mire']).includes(target)&&/^[a-f0-9]{32}\.mp4$/.test(brand.analogVideo||'');
 el.loop=true;el.defaultMuted=true;el.muted=true;el.volume=0;
 el.hidden=!enabled;el.style.opacity=String(Math.max(0,Math.min(100,Number(brand.analogOpacity??15)))/100);el.style.mixBlendMode=['screen','normal','overlay','multiply'].includes(brand.analogBlend)?brand.analogBlend:'screen';
 if(enabled){const src='/api/identity/'+brand.analogVideo;if(el.getAttribute('src')!==src)el.src=src;if(!draftMode||draftRunning){if(el.paused)el.play().catch(()=>{});}else el.pause();}
 else if(!brand.analogEnabled||!brand.analogVideo){el.pause();if(el.hasAttribute('src')){el.removeAttribute('src');el.load();}}else el.pause();
}
function applyBranding(brand){mireBrand=brand;
 updateAnalog();

 const color=(k,d)=>/^#[0-9a-f]{6}$/i.test(brand[k]||'')?brand[k]:d;
 for(const [k,d] of Object.entries({guideColor:'#ffffff',guideAccent:'#f2d89b',clockColor:'#ebebeb',clockAccent:'#b53838',continuityBg:'#141b35'}))continuity.style.setProperty('--'+k,color(k,d));
 continuity.style.setProperty('--guideSize',String(Math.max(80,Math.min(130,Number(brand.guideSize)||100))/100));continuity.style.setProperty('--clockSize',Math.max(50,Math.min(85,Number(brand.clockSize)||85))+'%');
 continuity.style.setProperty('--guideFont',brand.guideFont==='eurostile'||!brand.guideFont?'var(--rtfa-display)':['serif','sans-serif','monospace'].includes(brand.guideFont)?brand.guideFont:'var(--rtfa-display)');
 continuity.dataset.clockStyle=['classic','minimal','numbers'].includes(brand.clockStyle)?brand.clockStyle:'classic';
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
 if(draftMode||!audienceToken||document.hidden||new URLSearchParams(location.search).get('monitor')==='1')return;
 const state=Date.now()-lastGood>12000?'error':!active?'mire':['clock','guide','blue'].includes(active.kind)?'playing':v.error?'error':v.readyState<3?'buffering':v.paused?'paused':'playing';
 try{await fetch('/api/audience',{method:'POST',headers:{'Content-Type':'application/json','X-RTFA-Request':'player'},body:JSON.stringify({token:audienceToken,state,source:embedded?'embed':'web'}),cache:'no-store',keepalive:true});}catch{}
}
setTimeout(heartbeat,5000);setInterval(heartbeat,30000+Math.random()*5000);

window.addEventListener('pagehide',()=>{document.getElementById('analogOverlay').pause();stopMireSound();stopContinuity();v.pause();active=null;upcoming=null;clearStandby();requestGeneration++;});

if(draftMode){
 document.body.classList.add('draft-mode');
 let draftBrandKey='',draftLastMessage=0;
 setInterval(()=>{if(draftRunning&&performance.now()-draftLastMessage>1200){draftTime=now();draftRunning=false;updateAnalog();v.pause();guideSound.pause();stopMireSound();}},500);
 window.addEventListener('message',event=>{
  if(event.origin!==location.origin||event.source!==window.parent||event.data?.type!=='rtfa-draft-render')return;
  const d=event.data;if(!Number.isFinite(d.time))return;
  draftTime=d.time;draftReceived=performance.now();draftLastMessage=draftReceived;draftRunning=d.running===true;
  const brand=d.branding||{},key=JSON.stringify(brand);
  if(key!==draftBrandKey){applyBranding(brand);draftBrandKey=key;}
  const p=d.program;upcoming=playbackMedia(d.next)?d.next:null;
  if(p&&Number.isFinite(p.start)&&Number.isFinite(p.end)&&p.start<=d.time&&p.end>d.time&&(['clock','guide','blue'].includes(p.kind)||(/^\/media\/[a-zA-Z0-9_-]+\.(webm|mp4|mkv|avi|mp3|wav|flac|ogg)$/.test(p.url)&&['video','audio'].includes(p.kind)))){
   selectProgramme(p);updateAnalog();sync();
   if(!draftRunning){v.pause();guideSound.pause();stopMireSound();if(!['clock','guide','blue'].includes(p.kind)&&v.readyState>=1){try{v.currentTime=d.time-p.start+(p.offset||0);}catch{}}}
  }else{prepareNext(upcoming,d.time);fallback(d.missing?'Média à associer':'Mire — prévisualisation',!d.missing);if(d.missing){mire.hidden=true;document.getElementById('draftMissing').hidden=false;}else document.getElementById('draftMissing').hidden=true;}
  if(p)document.getElementById('draftMissing').hidden=true;
 });
 window.parent.postMessage({type:'rtfa-draft-ready'},location.origin);
}
