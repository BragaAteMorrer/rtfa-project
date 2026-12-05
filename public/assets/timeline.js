'use strict';
let timelineUndo=[],timelineRedo=[],timelineSelection=null;
function timelineLocked(e){return e.file==='@clock'||e.file==='@guide'||/\b(journal|jt)\b/i.test(e.title);}
function timelineCanEdit(){return authenticated&&!pending&&!editing&&currentOperator&&(currentOperator.rights.includes('*')||currentOperator.rights.includes('schedule'));}
function timelineMove(list,index,start){
 const e=list[index];if(!e||timelineLocked(e))throw Error('Bloc horaire protégé');
 if(!Number.isFinite(start)||start%1000!==0)throw Error('Horaire invalide');
 const end=start+e.duration*1000;
 if(list.some((p,i)=>i!==index&&start<Date.parse(p.start)+p.duration*1000&&end>Date.parse(p.start)))throw Error('Chevauchement : déplacement annulé');
 return list.map((p,i)=>i===index?{...p,start:new Date(start).toISOString()}:p);
}
function timelineTrim(list,index,edge,target,catalog){
 const e=list[index];if(!e||timelineLocked(e))throw Error('Bloc horaire protégé');
 const start=Date.parse(e.start),end=start+e.duration*1000;
 if(!['left','right'].includes(edge)||!Number.isFinite(target)||target%1000!==0)throw Error('Point de montage invalide');
 const nextStart=edge==='left'?target:start,nextEnd=edge==='right'?target:end;
 const offset=(e.offset||0)+(nextStart-start)/1000,len=(nextEnd-nextStart)/1000;
 const source=catalog.find(m=>m.file===e.file);
 if(!source||!Number.isFinite(Number(source.duration))||offset<0||len<1||offset+len>Number(source.duration)+0.001)throw Error('Limites du média dépassées');
 if(list.some((p,i)=>i!==index&&nextStart<Date.parse(p.start)+p.duration*1000&&nextEnd>Date.parse(p.start)))throw Error('Chevauchement : découpage annulé');
 return list.map((p,i)=>i===index?{...p,start:new Date(nextStart).toISOString(),duration:len,offset,fade:Math.min(e.fade||0,len/2)}:p);
}
function timelineInsert(list,m,start){
 if(!m||!Number.isFinite(Number(m.duration))||m.duration<1||!Number.isFinite(start)||start%1000!==0)throw Error('Média ou horaire invalide');
 const len=Math.floor(m.duration),end=start+len*1000;
 if(list.length>=5000)throw Error('Conducteur trop volumineux');
 if(list.some(p=>start<Date.parse(p.start)+p.duration*1000&&end>Date.parse(p.start)))throw Error('Chevauchement : insertion annulée');
 return [...list,{file:m.file,title:m.title,start:new Date(start).toISOString(),duration:len}];
}
function timelineSplit(list,index,target){
 const e=list[index];if(!e||timelineLocked(e))throw Error('Bloc horaire protégé');
 const start=Date.parse(e.start),left=(target-start)/1000,right=e.duration-left;
 if(!Number.isFinite(target)||target%1000!==0||left<1||right<1||list.length>=5000)throw Error('Point de coupe invalide');
 return [...list.slice(0,index),{...e,duration:left,fade:Math.min(e.fade||0,left/2)},{...e,start:new Date(target).toISOString(),duration:right,offset:(e.offset||0)+left,fade:Math.min(e.fade||0,right/2)},...list.slice(index+1)];
}
function timelineCommit(next){timelineUndo.push(structuredClone(entries));if(timelineUndo.length>30)timelineUndo.shift();timelineRedo=[];entries=next;setDirty(true);renderEntries();}
function timelineRestore(from,to){if(!timelineCanEdit()||!from.length)return;to.push(structuredClone(entries));entries=from.pop();timelineSelection=null;setDirty(true);renderEntries();}
function timelineLane(e){if(e.file==='@clock'||e.file==='@guide')return 2;const m=media.find(m=>m.file===e.file);return ['Publicité','Jingle','Bande-annonce'].includes(m?.category)?1:0;}
function renderInteractiveTimeline(){
 const root=$('timeline');root.replaceChildren();$('gapSummary').textContent='';
 const toolbar=document.createElement('div');toolbar.className='timelineToolbar';
 const day=document.createElement('input');day.type='date';day.value=timelineDay||localInput(new Date(entries[0]?.start||Date.now())).slice(0,10);day.onchange=()=>{timelineDay=day.value;renderInteractiveTimeline();};
 const zoom=document.createElement('select');for(const n of [1,2,4,8,16,32])zoom.add(new Option('Zoom ×'+n,n));zoom.value=timelineZoom;zoom.onchange=()=>{timelineZoom=Number(zoom.value);renderInteractiveTimeline();};
 const snap=document.createElement('select');for(const n of [1,5,15,30,60])snap.add(new Option('Aimantation '+n+' s',n));snap.value=timelineSnap;snap.onchange=()=>timelineSnap=Number(snap.value);
 const undo=button('Annuler',()=>timelineRestore(timelineUndo,timelineRedo)),redo=button('Rétablir',()=>timelineRestore(timelineRedo,timelineUndo));undo.disabled=!timelineUndo.length;redo.disabled=!timelineRedo.length;
 const pick=document.createElement('select');pick.add(new Option('Média à déposer',''));for(const m of media.filter(m=>Number(m.duration)>=1))pick.add(new Option(m.title+' · '+duration(m.duration),m.file));const drag=button('Glisser le média',()=>notify('Choisir un média puis le glisser sur la piste'));drag.draggable=true;drag.ondragstart=ev=>{if(!timelineCanEdit()||!pick.value){ev.preventDefault();return;}ev.dataTransfer.setData('text/rtfa-media',pick.value);ev.dataTransfer.effectAllowed='copy';};
 const insertAt=document.createElement('input');insertAt.type='datetime-local';insertAt.step='1';insertAt.value=day.value+'T18:00:00';
 const insert=button('Insérer à l’heure',()=>{try{if(!timelineCanEdit())throw Error('Modification indisponible');timelineCommit(timelineInsert(entries,media.find(m=>m.file===pick.value),Date.parse(parisInstant(insertAt.value))));}catch(e){notify(e.message,true);}});
 const split=button('Scinder à l’heure',()=>{try{if(!timelineCanEdit()||!timelineSelection)throw Error('Sélectionner un bloc modifiable');timelineCommit(timelineSplit(entries,entries.indexOf(timelineSelection),Date.parse(parisInstant(insertAt.value))));timelineSelection=null;}catch(e){notify(e.message,true);}});
 toolbar.append(day,zoom,snap,undo,redo,pick,drag,insertAt,insert,split);root.append(toolbar);
 let begin,end;try{begin=Date.parse(parisInstant(day.value+'T00:00:00'));const d=new Date(day.value+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+1);end=Date.parse(parisInstant(d.toISOString().slice(0,10)+'T00:00:00'));}catch(e){return;}
 const visible=entries.filter(e=>Date.parse(e.start)<end&&Date.parse(e.start)+e.duration*1000>begin);
 
 const first=visible.length?Math.max(begin,Math.floor(Math.min(...visible.map(e=>Date.parse(e.start)))/3600000)*3600000):begin,last=visible.length?Math.min(end,Math.ceil(Math.max(...visible.map(e=>Date.parse(e.start)+e.duration*1000))/3600000)*3600000):end,span=Math.max(3600000,last-first);
 const viewport=document.createElement('div');viewport.className='timelineViewport';const canvas=document.createElement('div');canvas.className='timelineCanvas';canvas.style.width=Math.max(100,timelineZoom*100)+'%';
 const ruler=document.createElement('div');ruler.className='timelineRuler';
 const step=timelineZoom>=16?60000:timelineZoom>=8?300000:timelineZoom>=4?900000:1800000;
 for(let t=first;t<last;t+=step){const marker=document.createElement('span');marker.style.left=(t-first)/span*100+'%';marker.textContent=clockFmt.format(new Date(t));ruler.append(marker);}
 canvas.append(ruler);
 for(const [lane,label] of ['Programmes','Publicités / jingles','Continuité'].entries()){
  const track=document.createElement('div');track.className='timelineEditTrack';track.dataset.lane=lane;const title=document.createElement('span');title.className='timelineLaneLabel';title.textContent=label;track.append(title);track.ondragover=ev=>{if(timelineCanEdit()&&ev.dataTransfer.types.includes('text/rtfa-media')){ev.preventDefault();ev.dataTransfer.dropEffect='copy';}};track.ondrop=ev=>{ev.preventDefault();if(!timelineCanEdit())return;try{const m=media.find(m=>m.file===ev.dataTransfer.getData('text/rtfa-media')),rect=track.getBoundingClientRect(),at=Math.round((first+(ev.clientX-rect.left)/rect.width*span)/(timelineSnap*1000))*timelineSnap*1000;if(at<begin||at+Math.floor(m?.duration||0)*1000>end)throw Error('Insertion hors journée');timelineCommit(timelineInsert(entries,m,at));}catch(e){notify(e.message,true);}};
  for(const e of visible.filter(e=>timelineLane(e)===lane)){
   const b=button(e.title,()=>{});b.className='timelineEditBlock lane'+lane+(timelineLocked(e)?' locked':'');b.title=e.title+' · '+duration(e.duration)+(timelineLocked(e)?' · Horaire protégé':'');const start=Date.parse(e.start);b.style.left=(Math.max(first,start)-first)/span*100+'%';b.style.width=(Math.min(last,start+e.duration*1000)-Math.max(first,start))/span*100+'%';
   b.onclick=()=>{timelineSelection=e;insertAt.value=localInput(new Date(e.start));for(const el of root.querySelectorAll('.timelineEditBlock'))el.classList.toggle('selected',el===b);};b.ondblclick=()=>{$('entries').children[entries.indexOf(e)]?.querySelector('button')?.click();};
   b.onpointerdown=ev=>{if(ev.button!==0||!timelineCanEdit()||timelineLocked(e))return;const x=ev.clientX,rect=track.getBoundingClientRect();let moved=false,target=start;const edge=ev.target.dataset.edge||'',base=edge==='right'?start+e.duration*1000:start;b.setPointerCapture(ev.pointerId);
    b.onpointermove=p=>{const delta=p.clientX-x;if(Math.abs(delta)<4&&!moved)return;moved=true;target=Math.round((base+delta/rect.width*span)/(timelineSnap*1000))*timelineSnap*1000;if(edge==='right')b.style.width=Math.max(0,(target-start)/span*100)+'%';else if(edge==='left'){b.style.left=(target-first)/span*100+'%';b.style.width=Math.max(0,(start+e.duration*1000-target)/span*100)+'%';}else b.style.left=(target-first)/span*100+'%';b.textContent=clockFmt.format(new Date(target))+' · '+e.title;};
    b.onpointerup=()=>{b.onpointermove=null;b.onpointerup=null;b.onpointercancel=null;if(!moved)return;b.onclick=null;try{if(target<begin||target>=end||(!edge&&target+e.duration*1000>end))throw Error('Modification hors journée');timelineCommit(edge?timelineTrim(entries,entries.indexOf(e),edge,target,media):timelineMove(entries,entries.indexOf(e),target));}catch(err){notify(err.message,true);renderInteractiveTimeline();}};
    b.onpointercancel=()=>{b.onpointermove=null;b.onpointerup=null;b.onpointercancel=null;renderInteractiveTimeline();};
   };
   if(!timelineLocked(e)){for(const edge of ['left','right']){const handle=document.createElement('span');handle.className='trimHandle '+edge;handle.dataset.edge=edge;handle.title='Ajuster '+(edge==='left'?'le début':'la fin');b.append(handle);}}if(e===timelineSelection)b.classList.add('selected');track.append(b);
  }canvas.append(track);
 }
 viewport.append(canvas);root.append(viewport);
 const help=document.createElement('p');help.textContent='Glisser un bloc pour le déplacer, ses poignées pour le rogner. Cliquer pour sélectionner, double-cliquer pour modifier les fondus. Déposer un média ou utiliser les commandes horaires. Les JT et blocs de continuité sont protégés contre le déplacement.';root.append(help);
}
let timelineDay='',timelineZoom=1,timelineSnap=1;
function resetTimelineHistory(){timelineUndo=[];timelineRedo=[];timelineSelection=null;}
