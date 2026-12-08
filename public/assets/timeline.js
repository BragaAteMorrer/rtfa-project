'use strict';
let timelineUndo=[],timelineRedo=[],timelineSelection=null;
function timelineLocked(e){return e.file==='@blue'||e.file==='@clock'||e.file==='@guide'||/\b(journal|jt)\b/i.test(e.title);}
function timelineCanEdit(){return authenticated&&!pending&&!editing&&currentOperator&&(currentOperator.rights.includes('*')||currentOperator.rights.includes('schedule'));}
function timelineMove(list,index,start){
 const e=list[index];if(!e||timelineLocked(e))throw Error('Bloc horaire protégé');
 if(!Number.isFinite(start)||start%1000!==0)throw Error('Horaire invalide');
 const end=start+e.duration*1000;
 if(list.some((p,i)=>i!==index&&start<Date.parse(p.start)+p.duration*1000&&end>Date.parse(p.start)))throw Error('Chevauchement : déplacement annulé');
 return list.map((p,i)=>i===index?{...p,start:new Date(start).toISOString()}:p);
}
function timelineRipple(list,index,start){
 const e=list[index];if(!e||timelineLocked(e))throw Error('Bloc horaire protégé');
 if(!Number.isFinite(start)||start%1000!==0)throw Error('Horaire invalide');
 const sorted=[...list].sort((a,b)=>Date.parse(a.start)-Date.parse(b.start)),i=sorted.indexOf(e);
 const delta=start-Date.parse(e.start);if(!delta)return list;
 const result=sorted.slice(0,i);let cursor=result.length?Date.parse(result.at(-1).start)+result.at(-1).duration*1000:-Infinity;
 for(let j=i;j<sorted.length;j++){
  const p=sorted[j],a=Date.parse(p.start);
  if(j>i&&timelineLocked(p)){if(cursor>a)throw Error('Ripple bloqué par un horaire impératif : '+p.title);result.push(...sorted.slice(j));break;}
  const at=a+delta;if(at<cursor)throw Error('Ripple : chevauchement');
  result.push({...p,start:new Date(at).toISOString()});cursor=at+p.duration*1000;
 }
 return result;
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
function timelineDelete(list,index){if(!list[index]||timelineLocked(list[index]))throw Error('Bloc horaire protégé');return list.filter((_,i)=>i!==index);}
function timelineDeleteSelected(){if(!timelineCanEdit()||!timelineSelection)return;try{const next=timelineDelete(entries,entries.indexOf(timelineSelection));timelineSelection=null;timelineCommit(next);notify('Bloc retiré du brouillon — Ctrl+Z pour annuler');}catch(e){notify(e.message,true);}}
function timelineCommit(next){if(typeof studioSimulation!=='undefined'){studioSimulation=null;studioAuto=false;}timelineUndo.push(structuredClone(entries));if(timelineUndo.length>30)timelineUndo.shift();timelineRedo=[];entries=next;setDirty(true);renderEntries();}
function timelineRestore(from,to){studioSimulation=null;studioAuto=false;if(!timelineCanEdit()||!from.length)return;to.push(structuredClone(entries));entries=from.pop();timelineSelection=null;setDirty(true);renderEntries();}
function timelineLane(e){if(e.file==='@missing')return 0;if(e.file==='@blue')return 1;if(e.file==='@clock'||e.file==='@guide')return 2;const m=media.find(m=>m.file===e.file);return ['Publicité','Autopromotion','Sponsoring','Jingle','Bande-annonce','Interlude'].includes(m?.category)?1:(e.hideLogo||['Générique d\'ouverture','Générique de fermeture','Générique d\'émission'].includes(m?.category)?2:0);}
function renderInteractiveTimeline(){
 const root=$('timeline');const previous=root.querySelector('.timelineViewport');const oldScroll=previous?.scrollLeft||0;root.replaceChildren();$('gapSummary').textContent='';
 const toolbar=document.createElement('div');toolbar.className='timelineToolbar';
 const day=document.createElement('input');day.type='date';day.value=timelineDay||localInput(new Date(trafficDraft[0]?.start||entries[0]?.start||Date.now())).slice(0,10);day.onchange=()=>{timelineDay=day.value;timelineZoom=1;timelineSelectedSlot=null;$('playoutDay').value=day.value;previewPause();trafficRender();playoutRender();};
 const levels=[1,2,4,8,16,32,64,128,256,512,1024];const zoom=document.createElement('select');for(const n of levels)zoom.add(new Option('Zoom ×'+n,n));zoom.value=timelineZoom;zoom.onchange=()=>changeZoom(Number(zoom.value));const minus=button('−',()=>changeZoom(levels[Math.max(0,levels.indexOf(timelineZoom)-1)])),plus=button('+',()=>changeZoom(levels[Math.min(levels.length-1,levels.indexOf(timelineZoom)+1)]));function changeZoom(n,anchor){if(n===timelineZoom)return;const old=root.querySelector('.timelineViewport');const oldCanvas=root.querySelector('.timelineCanvas');const x=anchor??(old?.clientWidth||0)/2;const ratio=oldCanvas?(old.scrollLeft+x)/oldCanvas.offsetWidth:0;timelineZoom=n;renderInteractiveTimeline();const next=root.querySelector('.timelineViewport'),nextCanvas=root.querySelector('.timelineCanvas');if(next&&nextCanvas)next.scrollLeft=Math.max(0,ratio*nextCanvas.offsetWidth-x);}
 const snap=document.createElement('select');for(const n of [1,5,15,30,60])snap.add(new Option('Aimantation '+n+' s',n));snap.value=timelineSnap;snap.onchange=()=>timelineSnap=Number(snap.value);
 const undo=button('Annuler',()=>timelineRestore(timelineUndo,timelineRedo)),redo=button('Rétablir',()=>timelineRestore(timelineRedo,timelineUndo));undo.disabled=!timelineUndo.length;redo.disabled=!timelineRedo.length;
 const pick=document.createElement('select');pick.add(new Option('Média à déposer',''));for(const m of media.filter(m=>Number(m.duration)>=1))pick.add(new Option(m.title+' · '+duration(m.duration),m.file));const drag=button('Glisser le média',()=>notify('Choisir un média puis le glisser sur la piste'));drag.draggable=true;drag.ondragstart=ev=>{if(!timelineCanEdit()||!pick.value){ev.preventDefault();return;}ev.dataTransfer.setData('text/rtfa-media',pick.value);ev.dataTransfer.effectAllowed='copy';};
 const insertAt=document.createElement('input');insertAt.type='datetime-local';insertAt.step='1';insertAt.value=day.value+'T18:00:00';
 const insert=button('Insérer à l’heure',()=>{try{if(!timelineCanEdit())throw Error('Modification indisponible');timelineCommit(timelineInsert(entries,media.find(m=>m.file===pick.value),Date.parse(parisInstant(insertAt.value))));}catch(e){notify(e.message,true);}});
 const split=button('Scinder à l’heure',()=>{try{if(!timelineCanEdit()||!timelineSelection)throw Error('Sélectionner un bloc modifiable');timelineCommit(timelineSplit(entries,entries.indexOf(timelineSelection),Date.parse(parisInstant(insertAt.value))));timelineSelection=null;}catch(e){notify(e.message,true);}});
 const ripple=button(timelineRippleMode?'Ripple : actif':'Ripple : inactif',()=>{timelineRippleMode=!timelineRippleMode;renderInteractiveTimeline();});ripple.setAttribute('aria-pressed',String(timelineRippleMode));const fullDay=button(timelineFullDay?'Journée entière':'Zone programmée',()=>{timelineFullDay=!timelineFullDay;renderInteractiveTimeline();});const fit=button('Tout afficher',()=>{timelineZoom=1;timelineFullDay=false;renderInteractiveTimeline();root.querySelector('.timelineViewport').scrollLeft=0;});const auto=button(studioAuto?'Calcul auto : ON':'Calcul auto : OFF',()=>{studioAuto=!studioAuto;trafficRender();previewRender(true);});auto.setAttribute('aria-pressed',String(studioAuto));const simulate=button('Simuler cette journée',()=>{try{studioSimulateDay();}catch(e){notify(e.message,true);}});const build=button('Calculer cette journée',()=>{$('trafficCompileDay').value=day.value;$('trafficGenerate').click();});toolbar.append(day,fit,minus,zoom,plus,auto,simulate,build,undo,redo);const advanced=document.createElement('details');advanced.className='timelineAdvanced';const summary=document.createElement('summary');summary.textContent='Montage avancé';const tools=document.createElement('div');tools.className='timelineToolbar';tools.append(snap,ripple,fullDay,pick,drag,insertAt,insert,split,button('Supprimer (Suppr)',timelineDeleteSelected));advanced.append(summary,tools);root.append(toolbar,advanced);
 let begin,end;try{begin=Date.parse(parisInstant(day.value+'T00:00:00'));const d=new Date(day.value+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+1);end=Date.parse(parisInstant(d.toISOString().slice(0,10)+'T00:00:00'));}catch(e){return;}
 const planning=typeof trafficDraft!=='undefined'?trafficDraft:[];
 const visibleSlots=planning.filter(e=>Date.parse(e.start)<end&&Date.parse(e.start)+e.duration*1000>begin);
 const simulated=studioSimulation?.day===day.value;const visible=(simulated?studioSimulation.entries:entries).filter(e=>Date.parse(e.start)<end&&Date.parse(e.start)+e.duration*1000>begin);
 const bounds=[...visible,...visibleSlots];
 
 const first=!timelineFullDay&&bounds.length?Math.max(begin,Math.floor(Math.min(...bounds.map(e=>Date.parse(e.start)))/3600000)*3600000):begin,last=!timelineFullDay&&bounds.length?Math.min(end,Math.ceil(Math.max(...bounds.map(e=>Date.parse(e.start)+e.duration*1000))/3600000)*3600000):end,span=Math.max(3600000,last-first);
 const viewport=document.createElement('div');viewport.className='timelineViewport';const canvas=document.createElement('div');canvas.className='timelineCanvas';canvas.style.width=Math.max(100,timelineZoom*100)+'%';
 const ruler=document.createElement('div');ruler.className='timelineRuler';
 
 canvas.append(ruler);
 function scrub(ev){const rect=canvas.getBoundingClientRect();const at=Math.max(first,Math.min(last-1,first+(ev.clientX-rect.left)/rect.width*span));previewSeek(Math.floor(at/1000)*1000);}
 function bindScrub(el){el.addEventListener('pointerdown',ev=>{if(ev.button!==0)return;ev.preventDefault();ev.stopPropagation();previewPause();el.setPointerCapture(ev.pointerId);scrub(ev);});el.addEventListener('pointermove',ev=>{if(el.hasPointerCapture(ev.pointerId))scrub(ev);});el.addEventListener('pointerup',ev=>{if(el.hasPointerCapture(ev.pointerId)){scrub(ev);el.releasePointerCapture(ev.pointerId);}});}
 bindScrub(ruler);
 for(const [lane,label] of ['Grille à préparer','Programmes','Publicités / jingles','Continuité','Mire / espaces libres'].entries()){
  const track=document.createElement('div');track.className='timelineEditTrack';track.dataset.lane=lane;const title=document.createElement('span');title.className='timelineLaneLabel';title.textContent=label;track.append(title);track.ondragover=ev=>{if(!simulated&&timelineCanEdit()&&ev.dataTransfer.types.includes('text/rtfa-media')){ev.preventDefault();ev.dataTransfer.dropEffect='copy';}};track.ondrop=ev=>{ev.preventDefault();if(simulated||!timelineCanEdit()||lane===0)return;try{const m=media.find(m=>m.file===ev.dataTransfer.getData('text/rtfa-media')),rect=track.getBoundingClientRect(),at=Math.round((first+(ev.clientX-rect.left)/rect.width*span)/(timelineSnap*1000))*timelineSnap*1000;if(at<begin||at+Math.floor(m?.duration||0)*1000>end)throw Error('Insertion hors journée');timelineCommit(timelineInsert(entries,m,at));}catch(e){notify(e.message,true);}};
  if(lane===4){for(const e of playoutRundown(visible,first,last).filter(e=>e.file==='@mire')){const a=Date.parse(e.start),b=button('Mire · '+duration(e.duration),()=>{previewPause();previewSeek(a);timelineSelection=null;playoutInspect(e);});b.className='timelineEditBlock mireGap';b.style.left=(a-first)/span*100+'%';b.style.width=e.duration*1000/span*100+'%';b.title=clockFmt.format(new Date(a))+' — '+clockFmt.format(new Date(a+e.duration*1000));track.append(b);}}else if(lane===0){for(const slot of visibleSlots){const block=button(slot.title,()=>{});block.className='timelineEditBlock planningSlot '+(slot.file?'linked':'unlinked');const start=Date.parse(slot.start);block.style.left=(Math.max(first,start)-first)/span*100+'%';block.style.width=(Math.min(last,start+slot.duration*1000)-Math.max(first,start))/span*100+'%';const m=media.find(m=>m.file===slot.file);block.textContent=slot.title+' · '+(m?'✓ '+m.title:'À associer');block.title=slot.title+' — '+duration(slot.duration)+(m?' — '+m.title:' — Déposer un média ici');block.ondragover=ev=>{if(timelineCanEdit()&&ev.dataTransfer.types.includes('text/rtfa-media')){ev.preventDefault();ev.stopPropagation();ev.dataTransfer.dropEffect='link';}};block.ondrop=ev=>{ev.preventDefault();ev.stopPropagation();if(!timelineCanEdit())return;const m=media.find(m=>m.file===ev.dataTransfer.getData('text/rtfa-media'));if(!m)return;try{studioLinkSlot(slot,m); }catch(e){notify(e.message,true);}};block.onclick=()=>{timelineSelection=null;timelineSelectedSlot=slot;pick.value=slot.file;insertAt.value=localInput(new Date(slot.start));previewPause();previewSeek(studioCalculatedStart(slot));studioSlotInspect(slot);for(const el of root.querySelectorAll('.timelineEditBlock'))el.classList.toggle('selected',el===block);};if(timelineSelectedSlot===slot)block.classList.add('selected');block.oncontextmenu=ev=>{ev.preventDefault();if(timelineCanEdit()&&slot.file&&confirm('Dissocier ce média ?')){slot.file='';trafficRender();studioSlotInspect(slot);}};track.append(block);}}else for(const e of visible.filter(e=>timelineLane(e)===lane-1)){
   const b=button(e.title,()=>{});b.className='timelineEditBlock '+(e.file==='@missing'?'unlinked ':'')+(e.file==='@blue'?'blueGap ':'')+'lane'+(lane-1)+(timelineLocked(e)?' locked':'');b.title=e.title+' · '+duration(e.duration)+(timelineLocked(e)?' · Horaire protégé':'');const start=Date.parse(e.start);b.style.left=(Math.max(first,start)-first)/span*100+'%';b.style.width=(Math.min(last,start+e.duration*1000)-Math.max(first,start))/span*100+'%';
   b.onclick=()=>{timelineSelectedSlot=null;timelineSelection=simulated?null:e;insertAt.value=localInput(new Date(e.start));previewSeek(Date.parse(e.start));if(typeof playoutInspect==='function')playoutInspect(e);for(const el of root.querySelectorAll('.timelineEditBlock'))el.classList.toggle('selected',el===b);};b.ondblclick=()=>{if(simulated)return;$('entries').children[entries.indexOf(e)]?.querySelector('button')?.click();};
   b.onpointerdown=ev=>{if(simulated||ev.button!==0||!timelineCanEdit()||timelineLocked(e))return;const x=ev.clientX,rect=track.getBoundingClientRect();let moved=false,target=start;const edge=ev.target.dataset.edge||'',base=edge==='right'?start+e.duration*1000:start;b.setPointerCapture(ev.pointerId);
    b.onpointermove=p=>{const delta=p.clientX-x;if(Math.abs(delta)<4&&!moved)return;moved=true;target=Math.round((base+delta/rect.width*span)/(timelineSnap*1000))*timelineSnap*1000;if(edge==='right')b.style.width=Math.max(0,(target-start)/span*100)+'%';else if(edge==='left'){b.style.left=(target-first)/span*100+'%';b.style.width=Math.max(0,(start+e.duration*1000-target)/span*100)+'%';}else b.style.left=(target-first)/span*100+'%';b.textContent=clockFmt.format(new Date(target))+' · '+e.title;};
    b.onpointerup=()=>{b.onpointermove=null;b.onpointerup=null;b.onpointercancel=null;if(!moved)return;b.onclick=null;try{if(target<begin||target>=end||(!edge&&target+e.duration*1000>end))throw Error('Modification hors journée');timelineCommit(edge?timelineTrim(entries,entries.indexOf(e),edge,target,media):(timelineRippleMode?timelineRipple:timelineMove)(entries,entries.indexOf(e),target));}catch(err){notify(err.message,true);renderInteractiveTimeline();}};
    b.onpointercancel=()=>{b.onpointermove=null;b.onpointerup=null;b.onpointercancel=null;renderInteractiveTimeline();};
   };
   if(typeof timelineMediaDecorate==='function')timelineMediaDecorate(b,e,media.find(m=>m.file===e.file),Math.max(first,start),Math.min(last,start+e.duration*1000));
   if(!simulated&&!timelineLocked(e)){for(const edge of ['left','right']){const handle=document.createElement('span');handle.className='trimHandle '+edge;handle.dataset.edge=edge;handle.title='Ajuster '+(edge==='left'?'le début':'la fin');b.append(handle);}}if(e===timelineSelection)b.classList.add('selected');track.append(b);
  }canvas.append(track);
 }
 const head=document.createElement('div');head.className='timelinePlayhead';canvas.append(head);bindScrub(head);previewScale={first,span,head};previewUpdateHead();viewport.append(canvas);root.append(viewport);viewport.scrollLeft=oldScroll;
 const ticks=[1000,2000,5000,10000,15000,30000,60000,120000,300000,600000,900000,1800000,3600000,7200000,14400000];
 function drawRuler(){const width=canvas.offsetWidth;if(!width)return;const step=ticks.find(s=>s/span*width>=85)||ticks[ticks.length-1];const from=first+viewport.scrollLeft/width*span,to=first+(viewport.scrollLeft+viewport.clientWidth)/width*span;ruler.replaceChildren();for(let t=Math.max(first,Math.floor(from/step)*step);t<=Math.min(last,to+step);t+=step){const marker=document.createElement('span');marker.style.left=(t-first)/span*100+'%';marker.textContent=clockFmt.format(new Date(t));ruler.append(marker);}}
 viewport.addEventListener('scroll',drawRuler,{passive:true});viewport.addEventListener('wheel',ev=>{if(!ev.ctrlKey&&!ev.metaKey)return;ev.preventDefault();const i=levels.indexOf(timelineZoom);changeZoom(levels[Math.max(0,Math.min(levels.length-1,i+(ev.deltaY<0?1:-1)))],ev.clientX-viewport.getBoundingClientRect().left);},{passive:false});requestAnimationFrame(drawRuler);
 const help=document.createElement('p');help.textContent=studioSimulationError?'Calcul impossible : '+studioSimulationError:simulated?'SIMULATION — '+(studioSimulation.missing?.length??0)+' médias manquants · '+(studioSimulation.screens??0)+' écrans publicitaires. Calculer cette journée pour préparer le conducteur publiable.':'Glisser un bloc pour le déplacer, ses poignées pour le rogner. Cliquer pour sélectionner, double-cliquer pour modifier les fondus. Déposer un média ou utiliser les commandes horaires. Les JT et blocs de continuité sont protégés contre le déplacement.';root.append(help);
}
let timelineSelectedSlot=null;let timelineDay='',timelineZoom=1,timelineSnap=1,timelineRippleMode=false,timelineFullDay=false;
function resetTimelineHistory(){timelineUndo=[];timelineRedo=[];timelineSelection=null;timelineSelectedSlot=null;timelineZoom=1;}

if(typeof document!=='undefined')document.addEventListener('keydown',ev=>{if(!authenticated||$('schedule').hidden||ev.target.closest?.('input,textarea,select,[contenteditable=true]'))return;if(ev.key==='Delete'&&timelineSelection){ev.preventDefault();timelineDeleteSelected();}else if((ev.ctrlKey||ev.metaKey)&&ev.key.toLowerCase()==='z'&&timelineCanEdit()){ev.preventDefault();timelineRestore(ev.shiftKey?timelineRedo:timelineUndo,ev.shiftKey?timelineUndo:timelineRedo);}});
