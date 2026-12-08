'use strict';
const thumbCache=new Map(),thumbWait=new Map(),thumbQueue=[];
let thumbBusy=false;
const thumbObserver=new IntersectionObserver(items=>{for(const item of items)if(item.isIntersecting){thumbObserver.unobserve(item.target);thumbRequest(item.target.dataset.file,item.target);}}, {rootMargin:'100px'});
function thumbAttach(parent,m){
 const box=document.createElement('span');box.className='studioThumb';box.dataset.file=m.file;
 box.textContent=/\.(mp3|wav|flac|ogg)$/i.test(m.file)?'♪':'▸';parent.prepend(box);
 if(/\.(mp4|webm|mkv|avi)$/i.test(m.file))thumbObserver.observe(box);
}
function thumbRequest(file,box){
 if(!/^[a-zA-Z0-9_-]+\.(mp4|webm|mkv|avi)$/.test(file))return;
 if(thumbCache.has(file)){thumbPaint(box,thumbCache.get(file));return;}
 if(thumbWait.has(file)){thumbWait.get(file).push(box);return;}
 thumbWait.set(file,[box]);thumbQueue.push(file);thumbProcess();
}
function thumbPaint(box,url){
 if(!box.isConnected||!url)return;
 const img=document.createElement('img');img.src=url;img.alt='';img.loading='lazy';box.replaceChildren(img);
}
async function thumbProcess(){
 if(thumbBusy)return;thumbBusy=true;
 while(thumbQueue.length){
  const file=thumbQueue.shift(),boxes=thumbWait.get(file)||[];
  if(!boxes.some(b=>b.isConnected)){thumbWait.delete(file);continue;}
  const url=await thumbDecode(file);
  if(thumbCache.size>=150)thumbCache.delete(thumbCache.keys().next().value);
  thumbCache.set(file,url);for(const box of thumbWait.get(file)||[])thumbPaint(box,url);thumbWait.delete(file);
 }
 thumbBusy=false;
}
function thumbDecode(file){return new Promise(resolve=>{
 const v=document.createElement('video');v.preload='metadata';v.muted=true;v.playsInline=true;
 let done=false;const finish=url=>{if(done)return;done=true;clearTimeout(timer);v.removeAttribute('src');v.load();resolve(url);};
 const timer=setTimeout(()=>finish(null),8000);
 v.onerror=()=>finish(null);
 v.onloadedmetadata=()=>{try{v.currentTime=Math.min(5,Math.max(0,(v.duration||0)/4));}catch{finish(null);}};
 v.onseeked=()=>{try{if(!v.videoWidth||!v.videoHeight)return finish(null);const c=document.createElement('canvas');c.width=160;c.height=90;const x=c.getContext('2d');x.fillStyle='#10151d';x.fillRect(0,0,160,90);const scale=Math.min(160/v.videoWidth,90/v.videoHeight),w=v.videoWidth*scale,h=v.videoHeight*scale;x.drawImage(v,(160-w)/2,(90-h)/2,w,h);finish(c.toDataURL('image/jpeg',.65));}catch{finish(null);}};
 v.src='/media/'+file;
});}

function timelineMediaDecorate(block,entry,source,clipStart,clipEnd){
 if(!source||!Number.isFinite(Number(source.duration))||source.duration<=0||clipEnd<=clipStart)return;
 const from=(entry.offset||0)+(clipStart-Date.parse(entry.start))/1000,to=from+(clipEnd-clipStart)/1000;
 const layer=document.createElement('span');layer.className='timelineMediaLayer';layer.setAttribute('aria-hidden','true');
 if(/\.(mp4|webm|mkv|avi)$/i.test(source.file)){const thumb=document.createElement('span');thumb.className='timelineThumb';thumb.dataset.file=source.file;layer.append(thumb);thumbObserver.observe(thumb);}
 const wave=source.probe?.quality?.waveform;
 if(Array.isArray(wave)&&wave.length){
  const canvas=document.createElement('canvas');canvas.className='timelineWave';canvas.width=240;canvas.height=28;
  const x=canvas.getContext('2d');x.fillStyle='#b9def0';
  for(let i=0;i<240;i++){const a=from+(to-from)*i/240,b=from+(to-from)*(i+1)/240;const lo=Math.max(0,Math.floor(a/source.duration*wave.length)),hi=Math.min(wave.length,Math.max(lo+1,Math.ceil(b/source.duration*wave.length)));let peak=0;for(let j=lo;j<hi;j++)peak=Math.max(peak,Number(wave[j])||0);const h=Math.max(1,Math.min(28,peak*28));x.fillRect(i,(28-h)/2,1,h);}
  layer.append(canvas);
 }
 for(const n of source.markers||[]){if(n<from||n>=to)continue;const mark=document.createElement('i');mark.className='timelineCutMarker';mark.style.left=(n-from)/(to-from)*100+'%';layer.append(mark);}
 const label=document.createElement('span');label.className='timelineClipLabel';label.textContent=entry.title;block.replaceChildren(layer,label);
}
