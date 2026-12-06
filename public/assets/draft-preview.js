'use strict';
let previewScale=null,previewTime=null,previewRunning=false,previewAnchor=0,previewBase=0,previewEntry=null,previewBrand={};
const draftVideo=$('draftVideo'),draftMire=$('draftMire'),draftGraphic=$('draftGraphic');
function previewIdentityUrl(id){return typeof id==='string'&&/^[a-f0-9]{32}\.(png|jpg|webp)$/.test(id)?'/api/identity/'+id:'';}
function previewLoadBrand(brand){previewBrand=brand||{};draftMire.src=previewIdentityUrl(previewBrand.mireImage)||'/assets/mire.svg';draftGraphic.dataset.kind='';if(previewTime!==null)previewRender(true);}
draftMire.addEventListener('error',()=>{if(draftMire.getAttribute('src')!=='/assets/mire.svg')draftMire.src='/assets/mire.svg';});
function previewUpdateHead(){if(previewScale){const {head,first,span}=previewScale;head.hidden=previewTime===null||previewTime<first||previewTime>first+span;head.style.left=((previewTime-first)/span*100)+'%';}}
function previewSeek(t){if(!Number.isFinite(t))return;previewTime=t;previewBase=t;previewAnchor=performance.now();previewRender(true);}
function previewPause(){previewRunning=false;draftVideo.pause();}
function previewRender(force=false){
 if(previewTime===null)return;
 if(previewRunning)previewTime=previewBase+performance.now()-previewAnchor;
 const within=x=>Date.parse(x.start)<=previewTime&&previewTime<Date.parse(x.start)+x.duration*1000;
 const slot=trafficDraft.find(within);const linked=slot&&media.find(m=>m.file===slot.file);const e=entries.find(within)||(slot?{...slot,file:linked&&previewTime<Date.parse(slot.start)+linked.duration*1000?linked.file:'@missing'}:null);
 const changed=e?.file!==previewEntry?.file||e?.start!==previewEntry?.start;previewEntry=e;
 if(document.activeElement!==$('draftTime'))$('draftTime').value=localInput(new Date(previewTime));$('draftStatus').textContent=clockFmt.format(new Date(previewTime))+' · '+(e?.title||'Mire');previewUpdateHead();
 const video=e&&!['@guide','@clock','@missing'].includes(e.file);
 const audio=video&&/\.(mp3|wav|flac|ogg)$/.test(e.file);draftVideo.hidden=!video||audio;draftMire.hidden=!!e;draftGraphic.hidden=!e||!!video&&!audio;if(audio){draftGraphic.dataset.kind='audio';draftGraphic.textContent='♪ '+e.title;}
 if(video){
  const src='/media/'+encodeURIComponent(e.file);
  if(draftVideo.getAttribute('src')!==src){draftVideo.src=src;draftVideo.load();}
  const elapsed=(previewTime-Date.parse(e.start))/1000,target=elapsed+(e.offset||0),fade=e.fade||0,gain=fade?Math.max(0,Math.min(1,elapsed/fade,(e.duration-elapsed)/fade)):1;
  draftVideo.style.opacity=String(gain);draftVideo.volume=gain;
  if(draftVideo.readyState>=1&&(changed||force||Math.abs(draftVideo.currentTime-target)>0.75)){try{draftVideo.currentTime=target;}catch{}}
  if(previewRunning&&draftVideo.paused)draftVideo.play().catch(()=>{});else if(!previewRunning)draftVideo.pause();
 }else{
  draftVideo.pause();
  if(e?.file==='@clock'){
   const parts=clockFmt.format(new Date(previewTime)).split(':').map(Number),[h,m,s]=parts;
   if(draftGraphic.dataset.kind!=='clock'){
    draftGraphic.replaceChildren();const dial=document.createElementNS('http://www.w3.org/2000/svg','svg');dial.setAttribute('viewBox','0 0 200 200');
    const add=(tag,attrs)=>{const el=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v);dial.append(el);return el;};
    add('circle',{cx:100,cy:100,r:96,fill:'none',stroke:previewBrand.clockColor||'#ebebeb'});
    for(let i=0;i<60;i++)add('line',{x1:100,y1:4,x2:100,y2:i%5===0?13:8,stroke:previewBrand.clockColor||'#ebebeb',transform:'rotate('+i*6+' 100 100)'});
    for(const [id,y,width,color] of [['draftHour',48,5,previewBrand.clockColor||'#ebebeb'],['draftMinute',22,3,previewBrand.clockColor||'#ebebeb'],['draftSecond',12,1.5,previewBrand.clockAccent||'#b53838']])add('line',{id,x1:100,y1:105,x2:100,y2:y,'stroke-width':width,stroke:color});
    draftGraphic.append(dial);draftGraphic.dataset.kind='clock';
   }
   for(const [id,angle] of [['draftHour',(h%12+m/60)*30],['draftMinute',(m+s/60)*6],['draftSecond',s*6]])$(id).setAttribute('transform','rotate('+angle+' 100 100)');
  }else if(e?.file==='@missing'){draftGraphic.dataset.kind='missing';draftGraphic.textContent=slot.title+' — '+(linked?'Fin du média associé':'Média à associer');}else if(e?.file==='@guide'){
   const count=Math.min(e.lines.length,Math.floor((previewTime-Date.parse(e.start))/1000/Math.max(.5,(e.duration-2)/e.lines.length))+1),page=Math.floor(Math.max(0,count-1)/7),key=e.start+':'+count;
   if(draftGraphic.dataset.kind!==key){draftGraphic.dataset.kind=key;draftGraphic.replaceChildren();const title=document.createElement('h3');title.textContent='AU PROGRAMME AUJOURD’HUI';draftGraphic.append(title);for(const line of e.lines.slice(page*7,count)){const row=document.createElement('p');row.textContent=line.time+' — '+line.title;draftGraphic.append(row);}}
  }
 }
}
$('draftPlay').onclick=()=>{if(previewTime===null)previewSeek(Date.parse(entries[0]?.start||new Date().toISOString()));previewBase=previewTime;previewAnchor=performance.now();previewRunning=true;previewRender(true);};
$('draftStop').onclick=previewPause;
$('draftBack').onclick=()=>previewSeek((previewTime??Date.now())-5000);
$('draftForward').onclick=()=>previewSeek((previewTime??Date.now())+5000);
$('draftSeek').onclick=()=>{try{previewSeek(Date.parse(parisInstant($('draftTime').value)));}catch(e){notify(e.message,true);}};
draftVideo.addEventListener('loadedmetadata',()=>previewRender(true));
setInterval(()=>{if(!authenticated||$('schedule').hidden){previewPause();return;}if(previewRunning)previewRender();},100);
