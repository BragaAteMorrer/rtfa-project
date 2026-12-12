'use strict';
function trafficEpisodePlan(slots,episodes,library,catalogueRows,published,settings={}){
 const byFile=new Map(library.map(m=>[m.file,m])),rights=new Set(catalogueRows.filter(c=>['confirme','confirmes','autorise','autorises','acquis'].includes(String(c.rights||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase())).map(c=>c.id));
 const valid=episodes.filter(e=>e.status==='approved'&&rights.has(e.catalogId)&&byFile.has(e.file)&&Number(byFile.get(e.file).duration)>0).sort((a,b)=>a.season-b.season||a.episode-b.episode||a.id.localeCompare(b.id));
 const used=new Set([...published,...(settings.observed||[]),...slots].filter(s=>s.file).map(s=>s.file)),chosen=[],missing=[];
 const ordered=[...slots].sort((a,b)=>Date.parse(a.start)-Date.parse(b.start));
 const isNews=s=>/\b(jt|journal)\b/i.test(s.title)||s.category==='Information';
 const fit=(m,s,i)=>{const end=Date.parse(s.start)+s.duration*1000,next=ordered[i+1];const limit=next&&isNews(next)?Math.min(end,Date.parse(next.start)-(settings.clock??15)*1000):end;return Math.floor(Number(m.duration))>=1&&Math.floor(Number(m.duration))*1000<=limit-Date.parse(s.start);};
 const rerunUsed=new Set();
 const minGap=Math.max(0,Number(settings.minGapHours)||0)*3600000, maxPasses=Math.max(0,Number(settings.maxPasses)||0);
 const observed=(settings.observed||[]).filter(x=>x.file&&Number.isFinite(x.lastSeen)).map(x=>({file:x.file,start:new Date(x.lastSeen*1000).toISOString(),duration:0}));
 for(const [i,s] of ordered.entries()){
  if(s.file||s.type==='opening'||s.type==='closing')continue;
  const rerun=s.category==='Rediffusion'||s.catalogId==='TV-0217';
  if(rerun&&!settings.reruns)continue;
  if(rerun){
   const t=Date.parse(s.start), candidates=valid.filter(e=>(!settings.rerunCatalog||e.catalogId===settings.rerunCatalog)&&(!settings.rerunCategory||catalogueRows.some(c=>c.id===e.catalogId&&c.category===settings.rerunCategory))&&!rerunUsed.has(e.file)&&fit(byFile.get(e.file),s,i));
   const previous=[...published,...observed,...ordered.filter(x=>x.file),...chosen.map(x=>({...x.slot,file:x.file}))].filter(x=>Date.parse(x.start)+x.duration*1000<=t).sort((a,b)=>Date.parse(b.start)-Date.parse(a.start));
   const history=new Map();
   for(const x of previous){const end=Date.parse(x.start)+x.duration*1000;if(!history.has(x.file))history.set(x.file,new Set());history.get(x.file).add(end);}
   const ranked=candidates.filter(e=>{const times=history.get(e.file);return times?.size&&(!maxPasses||times.size<maxPasses)&&t-Math.max(...times)>=minGap;});
   ranked.sort((a,b)=>settings.balance?(history.get(a.file).size-history.get(b.file).size||Math.max(...history.get(a.file))-Math.max(...history.get(b.file))||a.id.localeCompare(b.id)):Math.max(...history.get(b.file))-Math.max(...history.get(a.file))||a.id.localeCompare(b.id));
   const e=ranked[0];
   if(e){chosen.push({slot:s,file:e.file,episode:e,rerun:true});rerunUsed.add(e.file);}else missing.push({slot:s,reason:'Aucun épisode antérieur compatible'});
   continue;
  }
  const pool=valid.filter(e=>e.catalogId===s.catalogId);
  if(!pool.length)continue;
  const e=pool.find(e=>!used.has(e.file));
  if(!e){missing.push({slot:s,reason:'Tous les épisodes disponibles sont déjà programmés'});continue;}
  if(!fit(byFile.get(e.file),s,i)){missing.push({slot:s,reason:'Le prochain épisode dépasse la durée disponible'});continue;}
  chosen.push({slot:s,file:e.file,episode:e,rerun:false});used.add(e.file);
 }
 return {chosen,missing};
}

$('trafficEpisodes').onclick=async()=>{
 if(!timelineCanEdit())return notify('Modification indisponible',true);
 try{await airlogLoad();}catch(e){return notify('Journal indisponible : '+e.message,true);}
 const observed=airlogRows.filter(r=>r.file).map(r=>({file:r.file,lastSeen:r.lastSeen}));
 const plan=trafficEpisodePlan(trafficDraft,productionItems,media,catalogue,entries,{clock:studioSettings().clock,reruns:$('trafficReruns').checked,minGapHours:Number($('rerunGap').value),maxPasses:Number($('rerunMax').value),balance:$('rerunBalance').checked,rerunCatalog:$('rerunCatalogFilter').value,rerunCategory:$('rerunCategoryFilter').value,observed});
 const root=$('trafficEpisodeReport');root.replaceChildren();
 const summary=document.createElement('p');summary.textContent=plan.chosen.length+' associations proposées · '+plan.missing.length+' créneaux à résoudre';root.append(summary);
 const list=document.createElement('ul');for(const p of plan.chosen){const li=document.createElement('li');li.textContent=dateFmt.format(new Date(p.slot.start))+' · '+p.slot.title+' → S'+p.episode.season+' E'+p.episode.episode+' — '+p.episode.title+(p.rerun?' (rediffusion)':'');list.append(li);}for(const p of plan.missing){const li=document.createElement('li');li.textContent=p.slot.title+' · '+p.reason;list.append(li);}root.append(list);
 if(!plan.chosen.length)return;
 const apply=button('Appliquer les associations proposées',()=>{if(!timelineCanEdit())return;const fresh=trafficEpisodePlan(trafficDraft,productionItems,media,catalogue,entries,{clock:studioSettings().clock,reruns:$('trafficReruns').checked,minGapHours:Number($('rerunGap').value),maxPasses:Number($('rerunMax').value),balance:$('rerunBalance').checked,rerunCatalog:$('rerunCatalogFilter').value,rerunCategory:$('rerunCategoryFilter').value,observed});if(JSON.stringify(fresh.chosen)!==JSON.stringify(plan.chosen))return notify('La grille a changé : recalculer les propositions',true);for(const p of fresh.chosen){if(!p.slot.file)p.slot.file=p.file;}studioAuto=true;trafficRender();root.replaceChildren();notify(fresh.chosen.length+' épisodes associés au brouillon, aucune publication');});root.append(apply);
};
