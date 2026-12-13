'use strict';
let importedRows=[],trafficDraft=[];
const norm=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
function trafficMedia(){
 for(const id of ['trafficFallback','trafficOpening','trafficClosing','trafficAdIntro','trafficAdOutro']){
  const el=$(id),old=el.value;el.replaceChildren(new Option('Aucun',''));
  for(const m of media.filter(m=>m.duration>=1&&(!id.startsWith('trafficAd')||m.category==='Jingle')))el.add(new Option(m.title+' · '+duration(m.duration),m.file));el.value=old;
 }
}
function trafficDate(raw){
 const s=String(raw).trim();
 if(/^\d+(?:\.\d+)?$/.test(s)){
  const n=Number(s);if(n<61||n>100000)throw Error('Date Excel hors limites');
  return new Date(Date.UTC(1899,11,30)+Math.round(n*86400)*1000).toISOString().slice(0,19);
 }
 const french=s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ T](\d{1,2}:\d{2}(?::\d{2})?))?$/);
 if(french)return french[3]+'-'+french[2].padStart(2,'0')+'-'+french[1].padStart(2,'0')+'T'+(french[4]||'00:00').padStart(5,'0');
 if(/^\d{4}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2}(?::\d{2})?)?$/.test(s))return s.length===10?s+'T00:00':s.replace(' ','T');
 throw Error('Date non reconnue : '+s);
}
function trafficSeconds(raw,clock=false){
 const s=String(raw).trim();
 if(/^\d+(?:[.,]\d+)?$/.test(s)){const n=Number(s.replace(',','.'));return Math.round(clock?n*86400:n);}
 const m=s.match(/^(\d{1,3}):(\d{2})(?::(\d{2}))?$/);
 if(!m||Number(m[2])>59||Number(m[3]||0)>59)throw Error('Durée ou heure invalide : '+s);
 return m[3]!==undefined?Number(m[1])*3600+Number(m[2])*60+Number(m[3]):clock?Number(m[1])*3600+Number(m[2])*60:Number(m[1])*60+Number(m[2]);
}
function militaryImport(rows){
 const header=rows.findIndex(row=>row.map(norm).includes('jour modele')&&row.map(norm).includes('titre / element'));
 if(header<0)return false;
 const cols=rows[header].map(norm),get=(row,name)=>String(row[cols.indexOf(name)]??'').trim();
 const monday=$('trafficMonday').value;
 if(!monday||new Date(monday+'T12:00:00Z').getUTCDay()!==1)throw Error('Choisir un lundi pour dater la semaine modèle');
 const days=['lundi','mardi','mercredi','jeudi','vendredi','samedi','dimanche'];
 const next=[];
 for(const row of rows.slice(header+1)){
  const title=get(row,'titre / element');if(!title)continue;
  const day=days.indexOf(norm(get(row,'jour modele')));
  const date=get(row,'date');if(!date&&day<0)throw Error('Jour modèle absent : '+title);
  const d=new Date(monday+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+Math.max(0,day));
  const dayString=date?trafficDate(date).slice(0,10):d.toISOString().slice(0,10);
  const start=trafficSeconds(get(row,'debut'),true),minutes=Number(get(row,'duree prevue (min)').replace(',','.'));
  if(!Number.isFinite(start)||start<0||start>=86400||!Number.isFinite(minutes)||minutes<=0)throw Error('Horaire invalide : '+title);
  const duration=Math.round(minutes*60),end=trafficSeconds(get(row,'fin'),true);
  if((end-start+86400)%86400!==duration)throw Error('Durée incohérente : '+title);
  const time=[Math.floor(start/3600),Math.floor(start/60)%60,start%60].map(v=>String(v).padStart(2,'0')).join(':');
  const rights=norm(get(row,'droits du bloc')),approved=['confirme','confirmes','autorise','autorises','acquis'].includes(rights);
  const support=get(row,'support / url');
  const match=approved?media.find(m=>norm(m.file)===norm(support)||norm(m.title)===norm(title)):null;
  const type=norm(title).startsWith('ouverture d’antenne')||norm(title).startsWith("ouverture d'antenne")?'opening':norm(title).startsWith('fermeture d’antenne')||norm(title).startsWith("fermeture d'antenne")?'closing':'program';
  next.push({title,start:parisInstant(dayString+'T'+time),duration,file:match?.file||'',category:get(row,'categorie'),catalogId:get(row,'id catalogue'),rights:get(row,'droits du bloc'),type});
 }
 trafficDraft=next;trafficRender();$('trafficColumns').replaceChildren();$('trafficReport').textContent=next.length+' blocs MilitaryRP importés. Les droits non confirmés ne sont pas associés automatiquement.';return true;
}
function trafficMapping(){
 const root=$('trafficColumns');root.replaceChildren();
 const headers=importedRows[0]||[];
 for(const [id,title,aliases,optional] of [['date','Date / date et heure',['date','jour','debut','datetime'],false],['time','Heure séparée',['heure','horaire','start'],true],['title','Titre',['titre','programme','emission','title'],false],['duration','Créneau (secondes ou HH:MM:SS)',['duree','duration','creneau'],false],['media','Média associé',['media','fichier','video','file'],true]]){
  const label=document.createElement('label');label.textContent=title;
  const select=document.createElement('select');select.id='trafficCol'+id;select.add(new Option(optional?'Non utilisé':'Choisir une colonne',''));
  headers.forEach((v,i)=>select.add(new Option(String(v)||'Colonne '+(i+1),String(i))));
  const found=headers.findIndex(v=>aliases.includes(norm(v)));if(found>=0)select.value=String(found);
  label.append(select);root.append(label);select.onchange=trafficParse;
 }
 const btn=button('Créer les créneaux à partir des colonnes',trafficParse);root.append(btn);
 trafficParse();
}
function trafficParse(){
 try{
  const columns=Object.fromEntries(['date','time','title','duration','media'].map(k=>[k,$('trafficCol'+k).value]));
  if(['date','title','duration'].some(k=>columns[k]===''))return;
  const next=[];
  importedRows.slice(1).forEach((row,i)=>{
   const get=k=>columns[k]===''?'':String(row[Number(columns[k])]??'').trim();
   if(!get('title')&&!get('date'))return;
   try{
    let start=trafficDate(get('date'));
    if(get('time')){const t=trafficSeconds(get('time'),true);if(t<0||t>=86400)throw Error('Heure hors journée');start=start.slice(0,10)+'T'+[Math.floor(t/3600),Math.floor(t/60)%60,t%60].map(v=>String(v).padStart(2,'0')).join(':');}
    const seconds=trafficSeconds(get('duration'));
    if(seconds<1||seconds>86400||!get('title'))throw Error('Créneau invalide');
    const name=get('media')||get('title'),match=media.find(m=>norm(m.file)===norm(name)||norm(m.title)===norm(name));
    next.push({title:get('title'),start:parisInstant(start),duration:seconds,file:match?.file||''});
   }catch(e){throw Error('Ligne '+(i+2)+' : '+e.message);}
  });
  trafficDraft=next;trafficRender();$('trafficReport').textContent=next.length+' créneaux importés, non publiés';
 }catch(e){$('trafficReport').textContent=e.message;}
}
function trafficRender(){if(typeof studioRefreshSimulation==='function')studioRefreshSimulation(timelineDay||localInput(new Date(trafficDraft[0]?.start||Date.now())).slice(0,10));
 if(typeof renderInteractiveTimeline==='function')renderInteractiveTimeline();
 const root=$('trafficRows');root.replaceChildren();
 for(const slot of trafficDraft.filter(s=>!timelineDay||localInput(new Date(s.start)).slice(0,10)===timelineDay)){
  const row=document.createElement('div');row.className='historyRow';
  const label=document.createElement('span');label.textContent=dateFmt.format(new Date(slot.start))+' · '+slot.title+' · '+duration(slot.duration)+(slot.catalogId?' · '+slot.catalogId:'')+(slot.rights?' · Droits : '+slot.rights:'');
  const select=document.createElement('select');select.add(new Option('Média de remplacement',''));for(const m of media)select.add(new Option(m.title,m.file));select.value=slot.file;select.onchange=()=>{try{if(select.value)studioLinkSlot(slot,media.find(m=>m.file===select.value));else{slot.file='';trafficRender();}}catch(e){select.value=slot.file;notify(e.message,true);}};
  row.append(label,select,button('Retirer',()=>{trafficDraft=trafficDraft.filter(s=>s!==slot);trafficRender();}));root.append(row);
 }
}
$('trafficRead').onclick=()=>run(async()=>{
 const file=$('trafficFile').files[0];if(!file)throw Error('Sélectionner un fichier');
 const form=new FormData();form.set('table',file);form.set('sheet',$('trafficSheet').value);
 const d=await api('traffic-import',{method:'POST',body:form});importedRows=d.rows;trafficDraft=[];trafficRender();if(!militaryImport(importedRows))trafficMapping();if(trafficDraft.length){timelineDay=localInput(new Date(trafficDraft[0].start)).slice(0,10);studioAssociate();}
});
function trafficCompile(slots,settings,catalog,partial=false){
 const byFile=new Map(catalog.map(m=>[m.file,m])),out=[],notes=[],missing=[];
 if(!Number.isInteger(settings.fade)||settings.fade<0||settings.fade>5||!Number.isInteger(settings.breakEvery)||settings.breakEvery<0||settings.breakEvery>10800||!Number.isInteger(settings.adMax)||settings.adMax<0||settings.adMax>600)throw Error('Paramètres de calcul invalides');
 const isJT=s=>norm(s.category)==='jt'||/\b(journal|jt)\b/.test(norm(s.title));
 const dayOf=s=>localInput(new Date(s.start)).slice(0,10);
 const sorted=slots.filter(s=>s.type!=='opening').map(s=>{const e={...s};if(isJT(e)&&localInput(new Date(e.start)).slice(11,16)==='18:15'){e.start=parisInstant(dayOf(e)+'T18:00:00');e.title=e.title.replace(/18\s*h\s*15/gi,'18h');}return e;}).sort((a,b)=>Date.parse(a.start)-Date.parse(b.start));
 const guideLength=settings.guide??60,clockReserve=settings.clock??15;
 if(!Number.isInteger(guideLength)||guideLength<5||guideLength>600||!Number.isInteger(clockReserve)||clockReserve<1||clockReserve>600)throw Error('Durées de continuité invalides');
 if(!sorted.length)throw Error('Aucun créneau');
 const fallback=byFile.get(settings.fallback)||catalog.find(m=>m.category==='Programme de remplacement'&&m.duration>=1),opening=byFile.get(settings.opening)||catalog.find(m=>m.category==="Générique d'ouverture"&&m.duration>=1),closing=byFile.get(settings.closing)||catalog.find(m=>m.category==="Générique de fermeture"&&m.duration>=1);
 const intro=byFile.get(settings.adIntro),outro=byFile.get(settings.adOutro);
 for(const [key,m] of [['adIntro',intro],['adOutro',outro]])if(settings[key]&&(!m||m.category!=='Jingle'||!Number.isFinite(Number(m.duration))||m.duration<1))throw Error('Jingle publicitaire invalide : '+key);
 const ads=catalog.filter(m=>m.adEnabled!==false&&['Publicité','Autopromotion','Sponsoring','Bande-annonce','Interlude'].includes(m.category)&&Number.isFinite(Number(m.duration))&&Math.floor(m.duration)>=1);
 let screens=0,adSeconds=0;
 let lastAd='';const lastPlanned=new Map(),adUsage=new Map();if(typeof airlogRows!=='undefined')for(const row of airlogRows){if(row.file&&row.lastSeen>=Date.now()/1000-7*86400)adUsage.set(row.file,(adUsage.get(row.file)||0)+1);}
 function add(m,title,start,len,offset=0,hideLogo=false){
  if(len<=0)return;
  if(!m||offset+len>m.duration+0.001)throw Error('Durée média insuffisante : '+title);
  const e={file:m.file,title,start:new Date(start*1000).toISOString(),duration:len};
  if(hideLogo)e.hideLogo=true;if(offset)e.offset=offset;if(settings.fade)e.fade=Math.min(settings.fade,Math.floor(len/2));
  out.push(e);
 }
 function eligible(m,start,budget){
  const p=m.adPolicy||{},first=localInput(new Date(start*1000)),last=localInput(new Date((start+budget-1)*1000));
  if(p.from&&first.slice(0,10)<p.from||p.until&&last.slice(0,10)>p.until)return false;
  if(p.startTime&&p.endTime){
   // Check every second of the bounded screen, including midnight and DST.
   for(let s=0;s<budget;s++){const h=localInput(new Date((start+s)*1000)).slice(11,16);if(!(p.startTime<p.endTime?h>=p.startTime&&h<p.endTime:h>=p.startTime||h<p.endTime))return false;}
  }
  return !lastPlanned.has(m.file)||start-lastPlanned.get(m.file)>=(p.minSpacing||0);
 }
 function fill(start,budget){
  budget=Math.floor(budget);
  const a=intro?Math.floor(intro.duration):0,b=outro?Math.floor(outro.duration):0;
  let remaining=budget-a-b,used=0;const chosen=[];
  while(remaining>=1){
   const fit=ads.filter(m=>Math.floor(m.duration)<=remaining&&!chosen.some(c=>c.file===m.file)&&eligible(m,start,budget));if(!fit.length)break;
   const unique=fit.filter(m=>m.file!==lastAd),pool=unique.length?unique:fit;
   const score=m=>(adUsage.get(m.file)||0)/Math.max(1,Math.min(100,Number(m.adWeight)||1));const m=pool.slice().sort((a,b)=>score(a)-score(b)||(a.file<b.file?-1:a.file>b.file?1:0))[0];adUsage.set(m.file,(adUsage.get(m.file)||0)+1);chosen.push(m);remaining-=Math.floor(m.duration);lastAd=m.file;
  }
  if(!chosen.length)return 0;
  const sequence=[intro,...chosen,outro].filter(Boolean),gaps=sequence.length-1;
  for(const [i,m] of sequence.entries()){const len=Math.floor(m.duration);add(m,m.title,start+used,len);if(chosen.includes(m))lastPlanned.set(m.file,start+used+len);used+=len;if(i<gaps){const blue=Math.floor(remaining/gaps)+(i<remaining%gaps?1:0);if(blue){out.push({file:'@blue',title:'Écran bleu publicitaire',start:new Date((start+used)*1000).toISOString(),duration:blue,hideLogo:true});used+=blue;}}}
  if(out.length>5000)throw Error('Conducteur trop volumineux');
  screens++;adSeconds+=used;return used;
 }
 function gap(start,end){const nextNews=sorted.some(s=>isJT(s)&&Date.parse(s.start)/1000===end);if(nextNews)return;const available=Math.max(0,end-start),used=fill(start,Math.min(available,settings.adMax));if(available>used)notes.push(duration(available-used)+' de mire à '+dateFmt.format(new Date((start+used)*1000)));}
 for(let i=0;i<sorted.length;i++){
  const slot=sorted[i],start=Date.parse(slot.start)/1000,slotEnd=start+slot.duration,day=localInput(new Date(start*1000)).slice(0,10),prev=sorted[i-1],next=sorted[i+1];
  const nextStart=next?Date.parse(next.start)/1000:Infinity;const end=next&&isJT(next)?Math.min(slotEnd,nextStart-clockReserve):slotEnd;
  if(end<=start)throw Error('Créneau trop court avant le journal : '+slot.title);
  if(prev&&Date.parse(prev.start)/1000+prev.duration>start)throw Error('Créneaux superposés : '+slot.title);
  if(!prev||dayOf(prev)!==day){
   const lines=sorted.filter(s=>dayOf(s)===day&&s.type!=='closing').map(s=>({title:s.title,time:localInput(new Date(s.start)).slice(11,16)}));
   const openingSlot=slots.find(s=>s.type==='opening'&&dayOf(s)===day);const dayOpening=byFile.get(openingSlot?.file)||opening;
   const openingLength=dayOpening?Math.floor(Number(dayOpening.duration)):0;
   const plannedOpening=openingSlot?Date.parse(openingSlot.start)/1000:NaN;
   // Respect the opening slot; guide follows the last frame without a gap.
   // Legacy imports sometimes place opening at the same time as the normalized 18h news.
   const latestOpening=start-clockReserve-guideLength-openingLength;
   const openingStart=Number.isFinite(plannedOpening)&&plannedOpening<start?plannedOpening:latestOpening;
   if(openingStart>latestOpening)throw Error('Ouverture et présentation trop longues avant '+slot.title);
   const guideStart=openingStart+openingLength;
   if(dayOpening){if(openingLength<1)throw Error('Durée du générique inconnue');add(dayOpening,dayOpening.title,openingStart,openingLength,0,true);}else if(partial&&openingSlot){missing.push(openingSlot.title);}
   out.push({file:'@guide',title:'Au programme aujourd’hui',start:new Date(guideStart*1000).toISOString(),duration:guideLength,lines});
  }
  const special=slot.type==='opening'?opening:slot.type==='closing'?(byFile.get(slot.file)||closing):null;
  if(special){const len=Math.floor(special.duration);if(len>slot.duration)throw Error('Générique trop long : '+slot.title);if(slot.type==='opening'){add(special,special.title,start,len,0,true);gap(start+len,end);}else{gap(start,end-len);add(special,special.title,end-len,len,0,true);}continue;}
  const linked=typeof catalogue!=='undefined'?catalogue.find(x=>x.id===slot.catalogId&&['confirme','confirmes','autorise','autorises','acquis'].includes(norm(x.rights)))?.file:null;
  const selected=slot.file||linked;
  const m=byFile.get(selected)||fallback;if(!m&&partial){missing.push(slot.title);out.push({file:'@missing',title:slot.title,start:new Date(start*1000).toISOString(),duration:end-start});continue;}if(!m)throw Error('Aucun média pour '+slot.title+' — associer un média sur la timeline ou choisir un remplacement');
  const replacement=!byFile.has(selected);if(replacement)notes.push('Remplacement : '+slot.title);
  const content=Math.floor(m.duration);if(content<1)throw Error('Durée manquante : '+slot.title);
  if(!replacement&&content>end-start)throw Error('Programme trop long : '+slot.title+' — réserver '+clockReserve+' s avant le prochain JT, sans couper le programme.');
  let offset=0,cursor=start,remaining=Math.min(content,end-start);
  while(remaining>0){
   const canBreak=settings.breakEvery&&settings.adMax&&ads.length&&!isJT(slot)&&!replacement&&norm(slot.category)!=='information';
   const minAd=ads.length?Math.min(...ads.map(m=>Math.floor(m.duration)))+(intro?Math.floor(intro.duration):0)+(outro?Math.floor(outro.duration):0):Infinity;
   const marked=Array.isArray(m.markers)&&m.markers.length>0;
   const nextMark=marked?m.markers.filter(n=>Number.isInteger(n)&&n>offset&&n<content).sort((a,b)=>a-b)[0]:null;
   const cut=marked?(nextMark==null?remaining:nextMark-offset):Math.min(remaining,settings.breakEvery||remaining);
   const len=canBreak&&Math.min(settings.adMax,end-cursor-remaining)>=minAd?Math.min(remaining,cut):remaining;
   add(m,slot.title,cursor,len,offset);cursor+=len;offset+=len;remaining-=len;
   if(remaining&&canBreak){const budget=Math.min(settings.adMax,end-cursor-remaining);cursor+=fill(cursor,Math.max(0,budget));}
  }
  if(replacement&&cursor<end){
   while(cursor<end){const len=Math.min(content,end-cursor);add(m,slot.title,cursor,len);cursor+=len;if(out.length>5000)throw Error('Trop de répétitions du média de secours');}
  }else if(cursor<end)gap(cursor,end);
  if(!next||localInput(new Date(next.start)).slice(0,10)!==day){if(closing&&slot.type!=='closing')add(closing,closing.title,end,Math.floor(closing.duration),0,true);}
  else if(Date.parse(next.start)/1000>end)gap(end,Date.parse(next.start)/1000);
 }
 for(const slot of sorted.filter(isJT)){
   const end=Date.parse(slot.start)/1000;
   const earlier=out.filter(e=>Date.parse(e.start)/1000<end);
   const last=earlier.length?Math.max(...earlier.map(e=>Date.parse(e.start)/1000+e.duration)):end;
   const begin=Math.max(last,Date.parse(parisInstant(dayOf(slot)+'T00:00:00'))/1000);
   if(end-begin>=clockReserve)out.push({file:'@clock',title:'Horloge du journal',start:new Date(begin*1000).toISOString(),duration:end-begin});
   else throw Error('Horloge impossible avant '+slot.title+' : libérer le créneau précédent');
 }
 out.sort((a,b)=>Date.parse(a.start)-Date.parse(b.start));
 for(let i=1;i<out.length;i++)if(Date.parse(out[i].start)<Date.parse(out[i-1].start)+out[i-1].duration*1000)throw Error('Générique ou publicité en conflit avec un horaire fixe');
 return {entries:out,notes,screens,adSeconds,missing};
}
$('trafficGenerate').onclick=()=>run(async()=>{
 if(editing)throw Error('Terminer la modification en cours');
 const selectedDay=$('trafficCompileDay').value||timelineDay;const slots=selectedDay?trafficDraft.filter(s=>localInput(new Date(s.start)).slice(0,10)===selectedDay):trafficDraft;
 if(!slots.length)throw Error('Aucun créneau pour cette période');
 const result=trafficCompile(slots,studioSettings(),media);
 const selectedDates=new Set(slots.map(s=>localInput(new Date(s.start)).slice(0,10)));const existing=entries.filter(e=>selectedDates.has(localInput(new Date(e.start)).slice(0,10)));if(existing.length&&!confirm('Recalculer cette période ? '+existing.length+' éléments du brouillon seront remplacés. Les autres journées sont conservées.'))return;
 const merged=[...entries.filter(e=>!selectedDates.has(localInput(new Date(e.start)).slice(0,10))),...result.entries].sort((a,b)=>Date.parse(a.start)-Date.parse(b.start));
 if(merged.length>5000)throw Error('Limite de 5000 programmes');
 for(let i=1;i<merged.length;i++)if(Date.parse(merged[i].start)<Date.parse(merged[i-1].start)+merged[i-1].duration*1000)throw Error('Conflit avec le conducteur existant');
 timelineCommit(merged);$('trafficReport').textContent=result.entries.length+' éléments ajoutés · '+result.screens+' écrans publicitaires · '+duration(result.adSeconds)+' de publicité et jingles. '+result.notes.join(' · ');notify('Conducteur calculé, non publié');
});
function trafficViews(){
 const mode=$('trafficView').value,root=$('trafficGrid');root.hidden=mode!=='week';$('timeline').hidden=mode==='week';$('entries').closest('.tablewrap').hidden=mode!=='all';
 root.replaceChildren();if(mode!=='week')return;
 const day=$('trafficWeek').value;if(!day)return;
 const base=new Date(day+'T12:00:00Z');base.setUTCDate(base.getUTCDate()-((base.getUTCDay()+6)%7));
 for(let i=0;i<7;i++){
  const d=new Date(base);d.setUTCDate(d.getUTCDate()+i);const key=d.toISOString().slice(0,10),col=document.createElement('div');col.className='trafficDay';const h=document.createElement('h3');h.textContent=key;col.append(h);
  for(const e of entries.filter(e=>localInput(new Date(e.start)).slice(0,10)===key)){const p=button(clockFmt.format(new Date(e.start))+' · '+e.title,()=>{ $('trafficView').value='all';trafficViews();const index=entries.indexOf(e);$('entries').children[index]?.querySelector('button')?.click();});col.append(p);}
  root.append(col);
 }
}
const mondayDate=new Date(localInput(new Date()).slice(0,10)+'T12:00:00Z');mondayDate.setUTCDate(mondayDate.getUTCDate()+7-((mondayDate.getUTCDay()+6)%7));$('trafficMonday').value=mondayDate.toISOString().slice(0,10);
$('trafficWeek').value=localInput(new Date()).slice(0,10);$('trafficView').onchange=trafficViews;$('trafficWeek').onchange=trafficViews;
