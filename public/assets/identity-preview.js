'use strict';
let identityMode='mire',identityPublished={},identityUrls=new Map(),identitySound=null,identityAudioContext=null,identityOsc=null,identityGain=null,identityTick=null;
const identityForm=$('brandingForm'),identityScreen=$('identityScreen');
function identityValue(name){return identityForm.elements.namedItem(name)?.value??'';}
function identityNumber(name,min,max,fallback){const n=Number(identityValue(name));return Number.isFinite(n)?Math.min(max,Math.max(min,n)):fallback;}
function identityAsset(name){
 const field=identityForm.elements.namedItem(name),file=field?.files?.[0],old=identityUrls.get(name);
 if(old&&old.file!==file){URL.revokeObjectURL(old.url);identityUrls.delete(name);}
 if(file){if(!identityUrls.has(name))identityUrls.set(name,{file,url:URL.createObjectURL(file)});return identityUrls.get(name).url;}
 if(identityForm.elements.namedItem('remove_'+name)?.checked)return '';
 const id=identityPublished[name];return typeof id==='string'&&/^[a-f0-9]{32}\.(png|jpg|webp|mp3|wav|ogg|mp4)$/.test(id)?'/api/identity/'+id:'';
}
function identityImage(el,src){if(src){if(el.getAttribute('src')!==src)el.src=src;el.hidden=false;}else{el.hidden=true;el.removeAttribute('src');}}
function identitySvg(tag,attrs){const el=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,String(v));return el;}
function identityClockTick(){if(identityMode!=='clock')return;const hms=new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).format(new Date()).split(':').map(Number);const [h,m,s]=hms;for(const [id,a] of [['identityHour',(h%12+m/60+s/3600)*30],['identityMinute',(m+s/60)*6],['identitySecond',s*6]])$(id)?.setAttribute('transform','rotate('+a+' 100 100)');}
function identityRender(){
 identityAnalogRender();
 const content=$('identityPreviewContent');content.replaceChildren();
 const bg=identityMode==='mire'?identityAsset('mireImage')||'/assets/mire.svg':identityMode==='guide'?identityAsset('guideBackground'):identityMode==='clock'?identityAsset('clockBackground'):'';
 identityScreen.style.backgroundColor=identityMode==='video'?'#334353':identityValue('continuityBg')||'#141b35';
 identityImage($('identityPreviewBackground'),bg);
 const logo=$('identityPreviewLogo'),textLogo=$('identityPreviewTextLogo'),logoSrc=identityAsset('logoImage');
 identityImage(logo,logoSrc);textLogo.textContent=identityValue('logo')||'1';textLogo.hidden=!!logoSrc||identityMode==='mire';if(identityMode==='mire')logo.hidden=true;
 const pos=identityValue('position')||'top-right';
 for(const el of [logo,textLogo]){el.style.top=pos.startsWith('top')?'4%':'auto';el.style.bottom=pos.startsWith('bottom')?'4%':'auto';el.style.left=pos.endsWith('left')?'4%':'auto';el.style.right=pos.endsWith('right')?'4%':'auto';}
 logo.style.width=identityNumber('width',5,25,12)+'%';
 const ticker=$('identityPreviewTicker');ticker.textContent=identityValue('ticker');ticker.hidden=!ticker.textContent;
 $('identityPreviewName').textContent=identityValue('name')||'LA PREMIÈRE';
 if(identityMode==='clock'){
  const dial=identitySvg('svg',{viewBox:'0 0 200 200','aria-label':'Horloge analogique'});dial.style.height=identityNumber('clockSize',50,85,85)+'%';
  const fg=identityValue('clockColor'),accent=identityValue('clockAccent'),style=identityValue('clockStyle');
  dial.append(identitySvg('circle',{cx:100,cy:100,r:98,fill:'none',stroke:fg}));
  for(let i=0;i<60;i++)dial.append(identitySvg('line',{x1:100,y1:4,x2:100,y2:i%5===0?13:7,stroke:fg,'stroke-width':i%5===0?2:.7,transform:'rotate('+i*6+' 100 100)'}));
  if(style!=='minimal')for(let n=1;n<=12;n++){if(style!=='numbers'&&n%3!==0)continue;const label=identitySvg('text',{x:100+Math.sin(n*Math.PI/6)*73,y:104-Math.cos(n*Math.PI/6)*73,fill:fg,'text-anchor':'middle','font-size':12});label.textContent=n;dial.append(label);}
  for(const [id,y,width,color] of [['identityHour',48,5,fg],['identityMinute',22,3,fg],['identitySecond',12,1.5,accent]])dial.append(identitySvg('line',{id,x1:100,y1:105,x2:100,y2:y,stroke:color,'stroke-width':width}));
  dial.append(identitySvg('circle',{cx:100,cy:100,r:3,fill:accent}));content.append(dial);identityClockTick();
 }else if(identityMode==='guide'){
  logo.hidden=true;textLogo.hidden=true;
  const actual=entries.find(e=>e.file==='@guide'&&e.lines?.length)?.lines;
  const lines=actual||[{time:'18:00',title:'Le Journal'},{time:'18:30',title:'Documentaire'},{time:'19:30',title:'Émission'},{time:'20:00',title:'Le Grand Journal'},{time:'21:00',title:'Le film de votre soirée'},{time:'23:00',title:'Le Journal de la nuit'}];
  const guide=document.createElement('div');guide.style.cssText='position:absolute;inset:0;color:'+identityValue('guideColor')+';font-family:var(--rtfa-display)';
  const mark=document.createElement('img');mark.style.cssText='position:absolute;transform:translate(-50%,-50%);max-height:58%;object-fit:contain';guide.append(mark);
  const title=document.createElement('div');title.textContent='LES PROGRAMMES DE LA JOURNÉE';title.style.cssText='position:absolute;left:30%;top:5%;width:66%;text-align:center;font-size:3.5cqw';guide.append(title);
  const rows=document.createElement('div');rows.style.cssText='position:absolute;left:5%;right:5%;top:28%;height:65%;font-size:3cqw';guide.append(rows);
  const farewell=document.createElement('div');farewell.textContent='BONNE SOIRÉE';farewell.style.cssText='position:absolute;bottom:7%;width:100%;text-align:center;font-size:4cqw';guide.append(farewell);content.append(guide);
  const length=34+Math.max(0,Math.ceil(lines.length/7)-1)*12,started=performance.now();
  function draw(now){if(!guide.isConnected||identityMode!=='guide'||document.hidden)return;const state=rtfaGuideState((now-started)/1000%length,length,lines.length);identityImage(mark,(state.outro>0&&identityAsset('guideLogoMono'))||logoSrc);mark.style.left=(50-36*state.corner)+'%';mark.style.top=(48-34*state.corner)+'%';mark.style.width=(46-27*state.corner)+'%';mark.style.opacity=state.logoOpacity;title.style.opacity=state.heading;farewell.style.opacity=state.outro;rows.style.opacity=state.rowsOpacity;const key=state.page+':'+state.count;if(rows.dataset.key!==key){rows.dataset.key=key;rows.replaceChildren();for(const line of lines.slice(state.page*7,state.page*7+state.count)){const row=document.createElement('div');row.style.cssText='height:14.2857%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis';row.textContent=String(line.time).replace(':','H')+' : '+String(line.title).toUpperCase();rows.append(row);}}requestAnimationFrame(draw);}
  requestAnimationFrame(draw);
 }else if(identityMode==='video'){const label=document.createElement('span');label.textContent='IMAGE DE PROGRAMME — SIMULATION';label.className='identityVideoSample';content.append(label);}
 for(const b of document.querySelectorAll('[data-identity-mode]')){b.classList.toggle('selected',b.dataset.identityMode===identityMode);b.setAttribute('aria-pressed',String(b.dataset.identityMode===identityMode));}
}
function identityAnalogRender(){
 const el=$('identityAnalog'),targets=[...document.querySelectorAll('[data-analog-target]:checked')].map(x=>x.dataset.analogTarget);
 identityForm.elements.namedItem('analogTargets').value=targets.join(',');
 const opacity=identityNumber('analogOpacity',0,100,15),src=identityAsset('analogVideo'),enabled=identityValue('analogEnabled')==='1'&&targets.includes(identityMode)&&!!src;
 $('analogValue').textContent=opacity+'% (transparence '+(100-opacity)+'%)';
 el.loop=true;el.defaultMuted=true;el.muted=true;el.volume=0;
 el.style.opacity=opacity/100;el.style.mixBlendMode=identityValue('analogBlend');el.hidden=!enabled;
 if(enabled){if(el.getAttribute('src')!==src)el.src=src;el.play().catch(()=>{$('analogStatus').textContent='Prévisualisation vidéo indisponible';});}else el.pause();
}
function identityStop(){if(identitySound){identitySound.pause();identitySound.removeAttribute('src');identitySound.load();identitySound=null;}if(identityOsc){try{identityOsc.stop();}catch{}identityOsc.disconnect();identityOsc=null;}if(identityGain){identityGain.disconnect();identityGain=null;}if(identityTick){clearInterval(identityTick);identityTick=null;}$('identitySoundStatus').textContent='';}
async function identityTest(){
 identityStop();const status=$('identitySoundStatus');
 try{
  if(identityMode==='video'){status.textContent='Aucun son de test pour le logo.';return;}
  if(identityMode==='guide'||identityMode==='mire'&&identityValue('mireAudio')==='radio'){
   const src=identityMode==='guide'?identityAsset('guideAudio'):identityValue('mireRadio');
   if(!src){status.textContent='Aucune source sonore sélectionnée.';return;}
   if(identityMode==='mire'&&!/^https:\/\//i.test(src))throw Error('URL HTTPS attendue');
   const audio=new Audio(src);identitySound=audio;audio.volume=identityNumber(identityMode==='guide'?'guideVolume':'mireVolume',0,100,15)/100;await audio.play();if(identitySound===audio)status.textContent='Lecture locale en cours';return;
  }
  if(identityMode==='mire'&&identityValue('mireAudio')!=='tone'){status.textContent='Mire silencieuse';return;}
  const AC=window.AudioContext||window.webkitAudioContext;if(!AC)throw Error('Web Audio indisponible');identityAudioContext??=new AC();await identityAudioContext.resume();
  const ac=identityAudioContext,osc=ac.createOscillator(),gain=ac.createGain();identityOsc=osc;identityGain=gain;osc.frequency.value=identityMode==='clock'?1000:identityNumber('mireFrequency',400,1000,1000);osc.connect(gain);gain.connect(ac.destination);const vol=identityNumber(identityMode==='clock'?'clockVolume':'mireVolume',0,100,15)/100*.1;gain.gain.value=identityMode==='clock'?0:vol;osc.start();
  if(identityMode==='clock'){const pulse=()=>{const t=ac.currentTime;gain.gain.cancelScheduledValues(t);gain.gain.setValueAtTime(0,t);gain.gain.linearRampToValueAtTime(vol,t+.005);gain.gain.setValueAtTime(vol,t+.075);gain.gain.linearRampToValueAtTime(0,t+.09);};pulse();identityTick=setInterval(pulse,1000);}
  status.textContent='Test sonore local en cours';
 }catch(e){identityStop();status.textContent='Lecture impossible : '+e.message;}
}
for(const b of document.querySelectorAll('[data-identity-mode]'))b.onclick=()=>{identityStop();identityMode=b.dataset.identityMode;identityRender();};
identityForm.addEventListener('input',()=>{identityStop();identityRender();});
identityForm.addEventListener('change',()=>{identityStop();identityRender();});
$('identityTestSound').onclick=identityTest;$('identityStopSound').onclick=identityStop;
function identityPreviewLoad(brand){identityPublished=brand||{};for(const [k,v] of Object.entries({analogEnabled:brand?.analogEnabled?'1':'0',analogOpacity:brand?.analogOpacity??15,analogBlend:brand?.analogBlend??'screen'}))identityForm.elements.namedItem(k).value=v;for(const el of document.querySelectorAll('[data-analog-target]'))el.checked=(brand?.analogTargets??['video','news','ads','generics','clock','guide','mire']).includes(el.dataset.analogTarget);$('analogStatus').textContent=brand?.analogVideo?'Vidéo publiée':'Aucune vidéo publiée';identityStop();identityRender();}
setInterval(()=>{if($('identity').hidden||!authenticated){if(identitySound||identityOsc)identityStop();$('identityAnalog').pause();return;}identityClockTick();const el=$('identityAnalog');if(!el.hidden&&el.paused)el.play().catch(()=>{});},250);
window.addEventListener('pagehide',()=>{identityStop();for(const x of identityUrls.values())URL.revokeObjectURL(x.url);identityUrls.clear();});
