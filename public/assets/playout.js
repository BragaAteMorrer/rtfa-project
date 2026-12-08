'use strict';
const playoutAdCategories=['Publicité','Autopromotion','Sponsoring','Jingle','Bande-annonce','Interlude'];
let playoutAds=[],playoutAdTarget=null;
function playoutKind(e,library){
 if(e.file==='@clock')return 'Horloge';
 if(e.file==='@guide')return 'Présentation';
 if(e.file==='@blue')return 'Publicité';
 if(e.file==='@mire')return 'Mire';
 const m=library.find(m=>m.file===e.file);
 if(e.hideLogo||m?.category==="Générique d'ouverture"||m?.category==="Générique de fermeture")return 'Générique';
 if(playoutAdCategories.includes(m?.category))return 'Publicité';
 if(/\b(journal|jt)\b/i.test(e.title)||m?.category==='JT')return 'Journal';
 return 'Programme';
}
function playoutRundown(list,from,to){
 const out=[];let cursor=from;
 for(const e of [...list].sort((a,b)=>Date.parse(a.start)-Date.parse(b.start))){
  const a=Date.parse(e.start),b=a+e.duration*1000;
  if(b<=from||a>=to)continue;
  if(a>cursor)out.push({file:'@mire',title:'Mire — intervalle libre',start:new Date(cursor).toISOString(),duration:(a-cursor)/1000});
  out.push(e);cursor=Math.max(cursor,b);
 }
 if(cursor<to)out.push({file:'@mire',title:'Mire — hors programmes',start:new Date(cursor).toISOString(),duration:(to-cursor)/1000});
 return out;
}
function playoutValidate(list,library){
 const sorted=[...list].sort((a,b)=>Date.parse(a.start)-Date.parse(b.start)),errors=[],warnings=[];
 for(let i=0;i<sorted.length;i++){
  const e=sorted[i],a=Date.parse(e.start),b=a+e.duration*1000,prev=sorted[i-1];
  if(!Number.isFinite(a)||!Number.isFinite(e.duration)||e.duration<=0)errors.push('Horaire invalide : '+e.title);
  if(prev&&Date.parse(prev.start)+prev.duration*1000>a)errors.push('Chevauchement : '+prev.title+' / '+e.title);
  if(!['@clock','@guide','@blue'].includes(e.file)){
   const m=library.find(x=>x.file===e.file);
   if(!m)errors.push('Média absent : '+e.title);
   else if(!Number.isFinite(Number(m.duration))||Number(m.duration)<=0||(e.offset||0)+e.duration>Number(m.duration)+.001)errors.push('Durée média incompatible : '+e.title);
   else if(/\.(mkv|webm|ogg|flac)$/i.test(e.file))warnings.push('Compatibilité à vérifier sur iPhone / GMod : '+e.title);
  }
  if(playoutKind(e,library)==='Journal'&&(!prev||prev.file!=='@clock'||Math.abs(Date.parse(prev.start)+prev.duration*1000-a)>1))errors.push('Horloge absente ou non contiguë : '+e.title);
  if(b<=a)errors.push('Durée invalide : '+e.title);
 }
 return {errors:[...new Set(errors)],warnings:[...new Set(warnings)]};
}
function playoutAdGroups(list,library){
 const groups=[];let group=null;
 for(const e of [...list].sort((a,b)=>Date.parse(a.start)-Date.parse(b.start))){
  if(playoutKind(e,library)!=='Publicité'){group=null;continue;}
  const start=Date.parse(e.start),end=start+e.duration*1000;
  if(!group||Math.abs(group.end-start)>1){group={start,end,items:[]};groups.push(group);}
  group.items.push(e);group.end=end;
 }
 return groups;
}
function playoutCompose(list,items,start,budget,library){
 if(!Number.isFinite(start)||start%1000!==0||!Number.isInteger(budget)||budget<1||budget>600||!items.length)throw Error('Écran ou horaire invalide');
 let cursor=start;const added=[];
 for(const file of items){
  const m=library.find(m=>m.file===file);
  if(!m||!playoutAdCategories.includes(m.category)||!Number.isFinite(Number(m.duration))||m.duration<1)throw Error('Spot indisponible');
  const duration=Math.floor(m.duration),end=cursor+duration*1000;
  if(end>start+budget*1000)throw Error('Budget publicitaire dépassé');
  if(list.some(e=>Date.parse(e.start)<end&&Date.parse(e.start)+e.duration*1000>cursor))throw Error('Écran en conflit avec le conducteur');
  added.push({file,title:m.title,start:new Date(cursor).toISOString(),duration});cursor=end;
 }
 const remaining=budget-(cursor-start)/1000,gaps=added.length-1;
 if(gaps>0&&remaining>0){const filled=[];let at=start;for(const [i,e] of added.entries()){filled.push({...e,start:new Date(at).toISOString()});at+=e.duration*1000;if(i<gaps){const d=Math.floor(remaining/gaps)+(i<remaining%gaps?1:0);if(d){filled.push({file:'@blue',title:'Écran bleu publicitaire',start:new Date(at).toISOString(),duration:d,hideLogo:true});at+=d*1000;}}}if(list.some(e=>Date.parse(e.start)<at&&Date.parse(e.start)+e.duration*1000>start))throw Error('Écran en conflit avec le conducteur');added.splice(0,added.length,...filled);}
 if(list.length+added.length>5000)throw Error('Conducteur trop volumineux');
 return [...list,...added];
}
function playoutReplaceAds(list,target,items,library){
 const group=playoutAdGroups(list,library).find(g=>g.start===target.start&&g.end===target.end&&JSON.stringify(g.items)===target.signature);
 if(!group)throw Error('Écran modifié depuis son ouverture : recharger le composeur');
 const budget=(group.end-group.start)/1000;
 const next=playoutCompose(list.filter(e=>!group.items.includes(e)),items,group.start,budget,library);
 return next;
}
function playoutAdSequence(items,intro,outro){
 return [...(intro?[intro]:[]),...items,...(outro?[outro]:[])];
}
function playoutInspect(e){
 const root=$('playoutInspector');root.replaceChildren();
 if(!e){root.textContent='Sélectionner un bloc du conducteur.';return;}
 const m=media.find(m=>m.file===e.file);
 for(const [k,v] of [['Type',playoutKind(e,media)],['Titre',e.title],['Début',dateFmt.format(new Date(e.start))],['Fin',dateFmt.format(new Date(Date.parse(e.start)+e.duration*1000))],['Durée',duration(e.duration)],['Entrée média',duration(e.offset||0)],['Sortie média',duration((e.offset||0)+e.duration)],['Fondu',duration(e.fade||0)],['Source',m?.title||e.file],['Logo',e.hideLogo||e.file==='@mire'?'Masqué':'Selon habillage'],['État',timelineLocked(e)?'Horaire protégé':'Modifiable']]){
  const label=document.createElement('small'),value=document.createElement('strong');label.textContent=k;value.textContent=v;root.append(label,value);
 }
 if(m&&allowed('media-markers')){const cue=button('Ajouter un point de coupure ici',()=>run(async()=>{if(previewTime===null)throw Error('Placer le curseur dans le média');const n=Math.round((previewTime-Date.parse(e.start))/1000+(e.offset||0));if(n<=0||n>=m.duration||previewTime<Date.parse(e.start)||previewTime>=Date.parse(e.start)+e.duration*1000)throw Error('Le curseur doit être à l’intérieur du bloc');const markers=[...new Set([...(m.markers||[]),n])].sort((a,b)=>a-b);await api('media-markers',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({file:m.file,markers})});m.markers=markers;renderInteractiveTimeline();notify('Point de coupure enregistré à '+duration(n)+' dans le média');}));root.append(cue);const list=document.createElement('p');list.textContent='Points de coupure source : '+((m.markers||[]).map(duration).join(' · ')||'aucun');root.append(list);}
 if(m&&!timelineLocked(e)&&entries.includes(e)&&timelineCanEdit()){const form=document.createElement('form');form.className='playoutTrim';const input=(label,value,min,max)=>{const l=document.createElement('label'),n=document.createElement('input');l.textContent=label;n.type='number';n.step='1';n.min=min;n.max=max;n.value=value;l.append(n);form.append(l);return n;};const start=input('IN (s)',e.offset||0,0,m.duration),end=input('OUT (s)',(e.offset||0)+e.duration,1,m.duration),fade=input('Fondu (s)',e.fade||0,0,5);const save=document.createElement('button');save.textContent='Appliquer le montage';form.append(save);form.onsubmit=ev=>{ev.preventDefault();try{const a=Number(start.value),b=Number(end.value),f=Number(fade.value),len=b-a,t=Date.parse(e.start);if(![a,b,f].every(Number.isFinite)||a<0||b>m.duration||len<1||f<0||f>5||f*2>len)throw Error('Points de montage invalides');if(entries.some(p=>p!==e&&Date.parse(p.start)<t+len*1000&&Date.parse(p.start)+p.duration*1000>t))throw Error('Chevauchement');const updated={...e,offset:a,duration:len,fade:f};timelineSelection=updated;timelineCommit(entries.map(p=>p===e?updated:p));previewSeek(t);notify('Montage appliqué au brouillon');}catch(err){notify(err.message,true);}};root.append(form);}
}
function playoutRender(){
 const day=$('playoutDay');if(!day.value)day.value=timelineDay||localInput(new Date(entries[0]?.start||Date.now())).slice(0,10);
 let from,to;try{from=Date.parse(parisInstant(day.value+'T00:00:00'));const d=new Date(day.value+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+1);to=Date.parse(parisInstant(d.toISOString().slice(0,10)+'T00:00:00'));}catch{return;}
 const rows=playoutRundown(entries,from,to),root=$('playoutRows');root.replaceChildren();
 const totals={};for(const e of rows){const kind=playoutKind(e,media),a=Date.parse(e.start),b=a+e.duration*1000;totals[kind]=(totals[kind]||0)+(Math.min(to,b)-Math.max(from,a))/1000;
  const tr=document.createElement('tr');tr.dataset.kind=kind;
  for(const v of [clockFmt.format(new Date(e.start)),clockFmt.format(new Date(b)),kind,e.title,duration(e.duration)])cell(tr,v);
  const td=cell(tr,'');td.append(button('Voir',()=>{previewPause();previewSeek(Math.max(from,a));timelineSelection=entries.includes(e)?e:null;playoutInspect(e);renderInteractiveTimeline();}));root.append(tr);
 }
 const metrics=$('playoutMetrics');metrics.replaceChildren();
 for(const kind of ['Programme','Journal','Publicité','Générique','Horloge','Présentation','Mire']){const card=document.createElement('div'),label=document.createElement('small'),value=document.createElement('strong');label.textContent=kind;value.textContent=duration(totals[kind]||0);card.append(label,value);metrics.append(card);}
 const pick=$('adPick'),old=pick.value;pick.replaceChildren(new Option('Choisir un spot',''));for(const m of media.filter(m=>playoutAdCategories.includes(m.category)&&m.duration>=1))pick.add(new Option(m.title+' · '+duration(m.duration),m.file));pick.value=old;
 for(const id of ['adIntro','adOutro']){const el=$(id),previous=el.value;el.replaceChildren(new Option('Aucun',''));for(const m of media.filter(m=>m.category==='Jingle'&&m.duration>=1))el.add(new Option(m.title+' · '+duration(m.duration),m.file));el.value=previous;}
 playoutInspect(timelineSelection);playoutChecks();playoutAdRender();playoutAdGroupsRender();
}
function playoutChecks(){
 const result=playoutValidate(entries,media),root=$('playoutChecks');root.replaceChildren();
 const summary=document.createElement('strong');summary.textContent=result.errors.length+' erreur(s) bloquante(s) · '+result.warnings.length+' avertissement(s)';root.append(summary);
 for(const [kind,messages] of [['error',result.errors],['warning',result.warnings]])for(const msg of messages.slice(0,100)){const p=document.createElement('p');p.className='qc-'+kind;p.textContent=msg;root.append(p);}
 return result;
}
function playoutAdGroupsRender(){
 const root=$('adGroups');root.replaceChildren();
 const day=$('playoutDay').value;
 const groups=playoutAdGroups(entries,media).filter(g=>localInput(new Date(g.start)).slice(0,10)===day);
 for(const [i,g] of groups.entries()){
  const box=document.createElement('article');box.className='adGroup';
  const h=document.createElement('strong');h.textContent='Écran '+String(i+1).padStart(2,'0')+' · '+clockFmt.format(new Date(g.start))+' → '+clockFmt.format(new Date(g.end))+' · '+duration((g.end-g.start)/1000);
  box.append(h);const ol=document.createElement('ol');
  for(const e of g.items){const li=document.createElement('li');li.textContent=e.title+' · '+duration(e.duration);ol.append(li);}
  box.append(ol,button('Visionner',()=>{previewSeek(g.start);$('draftPlay').click();}),button('Charger dans le composeur',()=>{playoutAdTarget={start:g.start,end:g.end,signature:JSON.stringify(g.items)};playoutAds=g.items.filter(e=>e.file!=='@blue').map(e=>e.file);$('adIntro').value='';$('adOutro').value='';$('adStart').value=localInput(new Date(g.start));$('adBudget').value=(g.end-g.start)/1000;playoutAdRender();notify('Écran chargé pour remplacement. Le conducteur reste inchangé.');}));
  root.append(box);
 }
 if(!groups.length)root.textContent='Aucun écran publicitaire dans cette journée.';
}
function playoutAdRender(){
 const root=$('adItems'),strip=$('adStrip');root.replaceChildren();strip.replaceChildren();let total=0;
 const intro=$('adIntro').value,outro=$('adOutro').value;
 function graphic(file,label){const m=media.find(m=>m.file===file);if(!m)return;const len=Math.floor(m.duration);total+=len;const block=document.createElement('span');block.style.flex=String(Math.max(1,len));block.textContent=label||m.title;block.title=m.title+' · '+duration(len);strip.append(block);}
 if(intro)graphic(intro,'Entrée');
 for(const [i,file] of playoutAds.entries()){const m=media.find(m=>m.file===file),len=Math.floor(m?.duration||0);total+=len;const li=document.createElement('li');li.textContent=(m?.title||file)+' · '+duration(len)+' ';
 for(const [label,fn] of [['↑',()=>{if(i>0)[playoutAds[i-1],playoutAds[i]]=[playoutAds[i],playoutAds[i-1]];}],['↓',()=>{if(i+1<playoutAds.length)[playoutAds[i+1],playoutAds[i]]=[playoutAds[i],playoutAds[i+1]];}],['Retirer',()=>playoutAds.splice(i,1)]])li.append(button(label,()=>{fn();playoutAdRender();}));root.append(li);
 const block=document.createElement('span');block.style.flex=String(Math.max(1,len));block.textContent=m?.title||file;block.title=block.textContent+' · '+duration(len);strip.append(block);}
 if(outro)graphic(outro,'Sortie');
 $('adApply').textContent=playoutAdTarget?'Remplacer l’écran sélectionné':'Insérer l’écran dans le brouillon';$('adStart').disabled=!!playoutAdTarget;$('adBudget').disabled=!!playoutAdTarget;$('adTargetStatus').textContent=playoutAdTarget?'Remplacement à horaire fixe · '+clockFmt.format(new Date(playoutAdTarget.start))+' — '+clockFmt.format(new Date(playoutAdTarget.end)):'Nouvel écran';
 $('adReport').textContent=duration(total)+' / '+duration(Number($('adBudget').value)||0)+' · '+playoutAds.length+' éléments';
}
if(typeof document!=='undefined'){
 $('playoutDay').onchange=playoutRender;$('playoutCheck').onclick=playoutChecks;
 $('adStart').value=localInput(new Date());$('adBudget').oninput=playoutAdRender;
 $('adAdd').onclick=()=>{if($('adPick').value&&playoutAds.length<600){playoutAds.push($('adPick').value);playoutAdRender();}};
 $('adClear').onclick=()=>{playoutAds=[];playoutAdTarget=null;$('adIntro').value='';$('adOutro').value='';playoutAdRender();};
 $('adIntro').onchange=playoutAdRender;$('adOutro').onchange=playoutAdRender;
 $('adAuto').onclick=()=>{let remaining=Number($('adBudget').value)-[$('adIntro').value,$('adOutro').value].reduce((n,f)=>n+Math.floor(media.find(m=>m.file===f)?.duration||0),0);if(!Number.isInteger(remaining)||remaining<1||remaining>600)return notify('Budget invalide',true);playoutAds=[];const pool=media.filter(m=>playoutAdCategories.includes(m.category)&&m.duration>=1&&![$('adIntro').value,$('adOutro').value].includes(m.file));while(remaining>=1){const fit=pool.filter(m=>Math.floor(m.duration)<=remaining&&!playoutAds.includes(m.file));if(!fit.length)break;const m=fit[Math.floor(Math.random()*fit.length)];playoutAds.push(m.file);remaining-=Math.floor(m.duration);}playoutAdRender();};
 $('adApply').onclick=()=>{try{if(!timelineCanEdit())throw Error('Modification indisponible');const sequence=playoutAdSequence(playoutAds,$('adIntro').value,$('adOutro').value);const target=playoutAdTarget;const next=target?playoutReplaceAds(entries,target,sequence,media):playoutCompose(entries,sequence,Date.parse(parisInstant($('adStart').value)),Number($('adBudget').value),media);if(target&&!confirm('Remplacer cet écran sans déplacer les programmes suivants ?'))return;playoutAdTarget=null;timelineCommit(next);notify(target?'Écran remplacé — horaires suivants conservés':'Écran ajouté au brouillon');}catch(e){notify(e.message,true);}};
 $('playoutExport').onclick=()=>{const quote=v=>'"'+String(v??'').replace(/^[=+\-@\t\r]/,"'$&").replace(/"/g,'""')+'"';const lines=[['Début','Fin','Type','Titre','Durée (s)','Source','Offset','Fondu'],...entries.map(e=>[e.start,new Date(Date.parse(e.start)+e.duration*1000).toISOString(),playoutKind(e,media),e.title,e.duration,e.file,e.offset||0,e.fade||0])];const url=URL.createObjectURL(new Blob(['\uFEFF'+lines.map(r=>r.map(quote).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='RTFA-conducteur.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
}
