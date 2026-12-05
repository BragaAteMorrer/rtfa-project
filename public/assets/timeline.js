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
 toolbar.append(day,zoom,snap,undo,redo);root.append(toolbar);
 let begin,end;try{begin=Date.parse(parisInstant(day.value+'T00:00:00'));const d=new Date(day.value+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+1);end=Date.parse(parisInstant(d.toISOString().slice(0,10)+'T00:00:00'));}catch(e){return;}
 const visible=entries.filter(e=>Date.parse(e.start)<end&&Date.parse(e.start)+e.duration*1000>begin);
 if(!visible.length){root.append('Aucun bloc ce jour.');return;}
 const first=Math.max(begin,Math.floor(Math.min(...visible.map(e=>Date.parse(e.start)))/3600000)*3600000),last=Math.min(end,Math.ceil(Math.max(...visible.map(e=>Date.parse(e.start)+e.duration*1000))/3600000)*3600000),span=Math.max(3600000,last-first);
 const viewport=document.createElement('div');viewport.className='timelineViewport';const canvas=document.createElement('div');canvas.className='timelineCanvas';canvas.style.width=Math.max(100,timelineZoom*100)+'%';
 const ruler=document.createElement('div');ruler.className='timelineRuler';
 const step=timelineZoom>=16?60000:timelineZoom>=8?300000:timelineZoom>=4?900000:1800000;
 for(let t=first;t<last;t+=step){const marker=document.createElement('span');marker.style.left=(t-first)/span*100+'%';marker.textContent=clockFmt.format(new Date(t));ruler.append(marker);}
 canvas.append(ruler);
 for(const [lane,label] of ['Programmes','Publicités / jingles','Continuité'].entries()){
  const track=document.createElement('div');track.className='timelineEditTrack';track.dataset.lane=lane;const title=document.createElement('span');title.className='timelineLaneLabel';title.textContent=label;track.append(title);
  for(const e of visible.filter(e=>timelineLane(e)===lane)){
   const b=button(e.title,()=>{});b.className='timelineEditBlock lane'+lane+(timelineLocked(e)?' locked':'');b.title=e.title+' · '+duration(e.duration)+(timelineLocked(e)?' · Horaire protégé':'');const start=Date.parse(e.start);b.style.left=(Math.max(first,start)-first)/span*100+'%';b.style.width=(Math.min(last,start+e.duration*1000)-Math.max(first,start))/span*100+'%';
   b.onclick=()=>{timelineSelection=e;const index=entries.indexOf(e);$('entries').children[index]?.querySelector('button')?.click();};
   b.onpointerdown=ev=>{if(ev.button!==0||!timelineCanEdit()||timelineLocked(e))return;const x=ev.clientX,rect=track.getBoundingClientRect();let moved=false,target=start;b.setPointerCapture(ev.pointerId);
    b.onpointermove=p=>{const delta=p.clientX-x;if(Math.abs(delta)<4&&!moved)return;moved=true;target=Math.round((start+delta/rect.width*span)/(timelineSnap*1000))*timelineSnap*1000;b.style.left=(target-first)/span*100+'%';b.textContent=clockFmt.format(new Date(target))+' · '+e.title;};
    b.onpointerup=()=>{b.onpointermove=null;b.onpointerup=null;b.onpointercancel=null;if(!moved)return;b.onclick=null;try{if(target<begin||target+e.duration*1000>end)throw Error('Déplacement hors journée');timelineCommit(timelineMove(entries,entries.indexOf(e),target));}catch(err){notify(err.message,true);renderInteractiveTimeline();}};
    b.onpointercancel=()=>{b.onpointermove=null;b.onpointerup=null;b.onpointercancel=null;renderInteractiveTimeline();};
   };
   track.append(b);
  }canvas.append(track);
 }
 viewport.append(canvas);root.append(viewport);
 const help=document.createElement('p');help.textContent='Glisser un bloc pour déplacer son horaire. Cliquer pour modifier ses points de montage et fondus. Les JT et blocs de continuité sont protégés contre le déplacement.';root.append(help);
}
let timelineDay='',timelineZoom=1,timelineSnap=1;
function resetTimelineHistory(){timelineUndo=[];timelineRedo=[];timelineSelection=null;}
