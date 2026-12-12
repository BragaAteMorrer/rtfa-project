'use strict';
let studioProjects=[],studioProjectId='',studioProjectRevision='',studioProfileLoaded=false,studioOpenedRevision='';
function studioSettings(){return {adIntro:$('trafficAdIntro').value,adOutro:$('trafficAdOutro').value,fallback:$('trafficFallback').value,opening:$('trafficOpening').value,closing:$('trafficClosing').value,guide:Number($('trafficGuide').value),clock:Number($('trafficClock').value),fade:Number($('trafficFade').value),breakEvery:Math.round(Number($('trafficBreak').value)*60),adMax:Number($('trafficAdMax').value)};}
function studioApplySettings(v){for(const [id,key,def] of [['trafficAdIntro','adIntro',''],['trafficAdOutro','adOutro',''],['trafficFallback','fallback',''],['trafficOpening','opening',''],['trafficClosing','closing',''],['trafficGuide','guide',60],['trafficClock','clock',15],['trafficFade','fade',1],['trafficBreak','breakEvery',900],['trafficAdMax','adMax',120]])$(id).value=id==='trafficBreak'?(v[key]??def)/60:v[key]??def;}
function studioProjectList(data){studioProjects=data.projects||[];studioProjectRevision=data.planningRevision||'';const pick=$('planningPick');pick.replaceChildren(new Option('Aucun projet sélectionné',''));for(const p of studioProjects)pick.add(new Option(p.name,p.id));pick.value=studioProjectId;}
function studioLoad(data){studioProjectList(data);if(!studioProfileLoaded){studioApplySettings(data.trafficProfile||{});studioProfileLoaded=true;}studioBin();}
function studioBin(){
 const root=$('studioMediaList');root.replaceChildren();const q=norm($('studioMediaSearch').value),cat=$('studioMediaCategory').value;
 const list=media.filter(m=>(!cat||m.category===cat)&&norm(m.title+' '+m.category).includes(q));
 for(const m of list){const b=button(m.title+' · '+duration(m.duration),()=>{if(timelineSelectedSlot){try{studioLinkSlot(timelineSelectedSlot,m);}catch(e){notify(e.message,true);}}else notify('Sélectionner un créneau puis cliquer sur un média, ou le glisser sur la grille.');});b.className='studioMediaItem';if(typeof thumbAttach==='function')thumbAttach(b,m);b.draggable=Number(m.duration)>0;b.ondragstart=ev=>{ev.dataTransfer.setData('text/rtfa-media',m.file);ev.dataTransfer.effectAllowed='copy';};root.append(b);}
 if(!list.length){const p=document.createElement('p');p.textContent='Aucun média. Importer des fichiers dans Médiathèque.';root.append(p);}
}
for(const c of categories)$('studioMediaCategory').add(new Option(c,c));
$('studioMediaSearch').oninput=studioBin;$('studioMediaCategory').onchange=studioBin;
$('profileSave').onclick=()=>run(async()=>{await api('profile-save',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(studioSettings())});notify('Réglages permanents enregistrés');});
$('planningSave').onclick=()=>run(async()=>{const name=$('planningName').value.trim();if(!name)throw Error('Donner un nom au projet');const d=await api('planning-save',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:studioProjectId,name,revision:studioProjectRevision,...(studioProjectId?{projectRevision:studioOpenedRevision}:{}),baseRevision:revision,slots:trafficDraft,entries,settings:studioSettings()})});studioProjectId=d.id;studioProjectList(d);await collaborationHeartbeat(d.id).catch(e=>notify(e.message,true));studioOpenedRevision=studioProjects.find(p=>p.id===d.id)?.projectRevision||'';$('planningStatus').textContent='Projet sauvegardé sur le serveur, hors antenne.';notify('Projet sauvegardé');});
$('planningOpen').onclick=()=>run(async()=>{const p=studioProjects.find(p=>p.id===$('planningPick').value);if(!p)throw Error('Choisir un projet');if((dirty||trafficDraft.length)&&!confirm('Remplacer la préparation locale ?'))return;await collaborationHeartbeat(p.id);studioProjectId=p.id;studioOpenedRevision=p.projectRevision||'';$('planningName').value=p.name;trafficDraft=structuredClone(p.slots);entries=structuredClone(p.entries);revision=p.baseRevision;resetTimelineHistory();cancelEntryEdit();studioApplySettings(p.settings);timelineDay=localInput(new Date(trafficDraft[0]?.start||entries[0]?.start||Date.now())).slice(0,10);setDirty(true);trafficRender();renderEntries();$('planningStatus').textContent='Projet ouvert. Rien n’a été publié.';});
$('planningNew').onclick=()=>run(async()=>{if((dirty||trafficDraft.length)&&!confirm('Abandonner la préparation locale ?'))return;await collaborationHeartbeat('');await load();studioProjectId='';studioOpenedRevision='';$('planningPick').value='';$('planningName').value='';trafficDraft=[];resetTimelineHistory();trafficRender();$('planningStatus').textContent='Nouveau projet : conducteur publié conservé comme base.';});
$('planningDelete').onclick=()=>run(async()=>{const id=$('planningPick').value;if(!id||!confirm('Supprimer ce projet enregistré ?'))return;const d=await api('planning-delete',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,revision:studioProjectRevision,projectRevision:studioProjects.find(p=>p.id===id)?.projectRevision||''})});if(studioProjectId===id){studioProjectId='';studioOpenedRevision='';}studioProjectList(d);notify('Projet supprimé');});
function studioAssociate(){
 let count=0;for(const slot of trafficDraft){if(slot.file)continue;const item=catalogue.find(x=>x.id===slot.catalogId&&['confirme','confirmes','autorise','autorises','acquis'].includes(norm(x.rights)));const m=media.find(m=>m.file===item?.file&&m.duration>0&&Math.floor(m.duration)<=slot.duration);if(m){slot.file=m.file;count++;}}
 trafficRender();$('trafficReport').textContent=count+' associations automatiques ; '+trafficDraft.filter(s=>!s.file&&s.type!=='opening'&&s.type!=='closing').length+' créneaux à compléter.';
}
$('trafficAssociate').onclick=studioAssociate;
$('trafficCheck').onclick=()=>{const missing=trafficDraft.filter(s=>!s.file&&s.type!=='opening'&&s.type!=='closing');const invalid=trafficDraft.filter(s=>s.file&&!media.some(m=>m.file===s.file&&m.duration>0&&Math.floor(m.duration)<=s.duration));const profile=studioSettings();$('trafficReport').textContent=trafficDraft.length+' créneaux · '+missing.length+' non associés · '+invalid.length+' médias absents ou trop longs · '+(profile.fallback?'secours configuré':'aucun secours')+'. '+(missing.length&&!profile.fallback?'Compléter les médias avant le calcul.':'Vérifier le rendu avant publication.');};

$('weeklyGenerate').onclick=()=>run(async()=>{
 if(!allowed('schedule'))throw Error('Permission insuffisante');
 const d=await api('weekly-grid',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({from:$('weeklyFrom').value,days:Number($('weeklyDays').value)})});
 const next=[...trafficDraft];let added=0,skipped=0;
 for(const slot of d.slots){const a=Date.parse(slot.start),b=a+slot.duration*1000;if(next.some(p=>Date.parse(p.start)<b&&Date.parse(p.start)+p.duration*1000>a)){skipped++;continue;}next.push(slot);added++;}
 if(next.length>5000)throw Error('Limite de 5000 créneaux');
 trafficDraft=next.sort((a,b)=>Date.parse(a.start)-Date.parse(b.start));timelineDay=$('weeklyFrom').value;trafficRender();$('weeklyStatus').textContent=added+' créneaux ajoutés · '+skipped+' conflits conservés sans écrasement. Enregistrer le projet.';
});

function studioLinkSlot(slot,m){
 if(!timelineCanEdit()||!trafficDraft.includes(slot))throw Error('Sélectionner un créneau modifiable');
 if(!m||!Number.isFinite(Number(m.duration))||m.duration<1)throw Error('Durée média inconnue');
 if(Math.floor(m.duration)>slot.duration)throw Error('Média trop long pour le créneau : '+duration(m.duration)+' / '+duration(slot.duration));
 slot.file=m.file;studioSimulation=null;studioAuto=true;timelineSelectedSlot=slot;
 trafficRender();studioSlotInspect(slot);previewPause();previewSeek(studioCalculatedStart(slot));notify('Média associé : '+slot.title+' — '+duration(m.duration));
}
function studioSlotInspect(slot){
 const root=$('playoutInspector');root.replaceChildren();
 const h=document.createElement('strong');h.textContent=slot.title;root.append(h);
 const p=document.createElement('p');p.textContent=dateFmt.format(new Date(slot.start))+' · Créneau '+duration(slot.duration);root.append(p);
 const select=document.createElement('select');select.add(new Option('Choisir un média',''));for(const m of media.filter(m=>Number(m.duration)>=1))select.add(new Option(m.title+' · '+duration(m.duration),m.file));select.value=slot.file||'';root.append(select);
 const m=media.find(m=>m.file===slot.file);const info=document.createElement('p');info.textContent=m?'Associé : '+m.title+' · '+duration(m.duration):'Aucun média associé';root.append(info);if(studioSimulation){const p=document.createElement('p');p.textContent='Début calculé : '+clockFmt.format(new Date(studioCalculatedStart(slot)));root.append(p);}
 const b=button('Associer au créneau',()=>{try{studioLinkSlot(slot,media.find(m=>m.file===select.value));}catch(e){notify(e.message,true);}});b.disabled=!timelineCanEdit();root.append(b);
 if(slot.file){const clear=button('Dissocier',()=>{if(!timelineCanEdit())return;slot.file='';trafficRender();studioSlotInspect(slot);previewRender(true);});root.append(clear);}
 if(slot.file&&['opening','closing'].includes(slot.type))root.append(button('Réutiliser sur les autres journées',()=>{try{studioReuseGeneric(slot);}catch(e){notify(e.message,true);}}));
 const note=document.createElement('p');note.textContent=slot.type==='opening'?'Le générique sera placé à rebours avant la présentation et le JT.':slot.type==='closing'?'Le générique sera placé à la fin du créneau.':'Les publicités, jingles et horloges seront calculés lors de la génération.';root.append(note);
}

let studioSimulation=null,studioAuto=true,studioSimulationError='';
function studioRefreshSimulation(day){
 studioSimulation=null;studioSimulationError='';if(!studioAuto)return;
 const slots=trafficDraft.filter(s=>localInput(new Date(s.start)).slice(0,10)===day);if(!slots.length)return;
 try{const result=trafficCompile(slots,studioSettings(),media,true);studioSimulation={day,entries:result.entries,missing:result.missing,screens:result.screens};}catch(e){studioSimulationError=e.message;}
}
function studioCalculatedStart(slot){const rows=studioSimulation?.entries||[];const m=media.find(m=>m.file===(slot.file||studioSettings().opening));const t=Date.parse(slot.start);const e=slot.type==='opening'?rows.find(e=>e.file===m?.file&&e.hideLogo&&Date.parse(e.start)<t+slot.duration*1000):slot.type==='closing'?rows.find(e=>e.file===m?.file&&e.hideLogo&&Date.parse(e.start)>=t):rows.find(e=>e.title===slot.title&&Date.parse(e.start)>=t&&Date.parse(e.start)<t+slot.duration*1000);return e?Date.parse(e.start):t;}

function studioSimulateDay(){
 const day=timelineDay||localInput(new Date(trafficDraft[0]?.start||Date.now())).slice(0,10);
 const slots=trafficDraft.filter(s=>localInput(new Date(s.start)).slice(0,10)===day);
 if(!slots.length)throw Error('Aucun créneau pour cette journée');
 const result=trafficCompile(slots,studioSettings(),media,true);
 previewPause();studioSimulation={day,entries:result.entries,missing:result.missing,screens:result.screens};renderInteractiveTimeline();previewSeek(Date.parse(result.entries[0].start));
 notify('Simulation hors antenne : '+result.missing.length+' médias manquants · '+result.screens+' écrans publicitaires');
}
function studioReuseGeneric(slot){
 if(!timelineCanEdit()||!['opening','closing'].includes(slot.type)||!slot.file)throw Error('Associer un générique avant de le réutiliser');
 const m=media.find(m=>m.file===slot.file);if(!m)throw Error('Média absent');
 const targets=trafficDraft.filter(s=>s.type===slot.type&&!s.file&&Math.floor(m.duration)<=s.duration);
 if(!targets.length)return notify('Tous les créneaux compatibles sont déjà associés');
 if(!confirm('Associer ce générique aux '+targets.length+' créneaux encore libres ?'))return;
 for(const s of targets)s.file=m.file;studioSimulation=null;studioAuto=true;trafficRender();studioSlotInspect(slot);notify(targets.length+' associations ajoutées au projet');
}

for(const id of ['trafficAdIntro','trafficAdOutro','trafficFallback','trafficOpening','trafficClosing','trafficGuide','trafficClock','trafficFade','trafficBreak','trafficAdMax'])$(id).addEventListener('change',()=>{if(studioAuto&&authenticated){previewPause();trafficRender();previewRender(true);}});

async function collaborationHeartbeat(id=studioProjectId){
 if(!authenticated||!allowed('collaboration-heartbeat'))return;
 const d=await api('collaboration-heartbeat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id})});
 $('collaborationStatus').textContent=(d.operators||[]).map(o=>o.name+(o.project?' (projet ouvert)':'')).join(' · ')||'Aucun opérateur actif';
 return d;
}
setInterval(()=>{if(authenticated&&!pending&&allowed('collaboration-heartbeat'))collaborationHeartbeat().catch(e=>{$('collaborationStatus').textContent=e.message;});},30000);

$('planningCopy').onclick=()=>run(async()=>{
 const name=$('planningName').value.trim();if(!name)throw Error('Donner un nom au projet');
 const state=await api('state');const d=await api('planning-save',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:'',name:name+' (copie)',revision:state.planningRevision,baseRevision:revision,slots:trafficDraft,entries,settings:studioSettings()})});
 studioProjectId=d.id;studioProjectList(d);studioOpenedRevision=studioProjects.find(p=>p.id===d.id)?.projectRevision||'';await collaborationHeartbeat(d.id);$('planningName').value=name+' (copie)';notify('Copie sauvegardée, original conservé');
});
