'use strict';
// Lot 14: pure functions, no writes, no automatic approval.
function editorialNorm(v){return String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();}
function editorialCatalogue(template,existing){
 const ids=new Set(existing.map(c=>c.id)), rows=new Map();
 for(const r of [...template.common,...template.monSat,...template.days.flat()]){
  const [time,minutes,id,category,title]=r;
  if(!ids.has(id)&&!rows.has(id))rows.set(id,{id,title,category,format:'',duration:minutes*60,rights:'À vérifier',notes:'Grille RTFA',file:''});
 }
 return [...rows.values()];
}
function editorialScan(library,catalogue,production){
 const known=new Set(production.map(p=>p.catalogId+'/'+p.season+'/'+p.episode)), used=new Set(production.map(p=>p.file)), proposals=[],issues=[];
 const aliases={'TV-RTFA-H':['h'],'TV-0003':['inspecteur derrick','derrick'],'TV-0001':['nicky larson','city hunter'],'TV-RTFA-STARSKY-HUTCH':['starsky et hutch','starsky hutch']};
 for(const m of library){
  if(used.has(m.file)||!['Série','Film / Série','Dessin animé'].includes(m.category)||!Number.isFinite(Number(m.duration))||m.duration<1)continue;
  const title=editorialNorm(m.title), ep=seriesDetect(m.title);
  if(!ep)continue;
  const matches=catalogue.filter(c=>(aliases[c.id]||[editorialNorm(c.title)]).some(a=>a&& (a.length===1?title.startsWith(a+' '):(' '+title+' ').includes(' '+a+' '))));
  if(matches.length!==1){issues.push({title:m.title,reason:matches.length?'Émission ambiguë':'Émission inconnue'});continue;}
  const catalogId=matches[0].id,key=catalogId+'/'+ep.season+'/'+ep.episode;
  if(known.has(key)){issues.push({title:m.title,reason:'Épisode déjà référencé ou doublon'});continue;}
  known.add(key);used.add(m.file);
  proposals.push({catalogId,file:m.file,title:m.title.slice(0,200),...ep,status:'review'});
 }
 return {proposals,issues};
}
function editorialPrepare(slots,episodes,library,catalogue,published,settings={}){
 const copy=slots.map(s=>({...s})), notes=[];
 const plan=trafficEpisodePlan(copy,episodes,library,catalogue,published,settings);
 for(const p of plan.chosen)p.slot.file=p.file;
 const rights=c=>['confirme','confirmes','autorise','autorises','acquis'].includes(editorialNorm(c.rights));
 const series=new Set(episodes.map(e=>e.catalogId));
 const ordered=copy.slice().sort((a,b)=>Date.parse(a.start)-Date.parse(b.start));
 for(const [i,s] of ordered.entries()){
  if(s.file||s.type==='opening'||s.type==='closing')continue;
  const c=catalogue.find(c=>c.id===s.catalogId&&rights(c));
  const next=ordered[i+1],start=Date.parse(s.start),end=start+s.duration*1000;
  const limit=next&&(/\b(jt|journal)\b/i.test(next.title)||next.category==='Information')?Math.min(end,Date.parse(next.start)-(settings.clock??15)*1000):end;
  const fits=m=>m&&Number.isFinite(Number(m.duration))&&Math.floor(m.duration)>=1&&Math.floor(m.duration)*1000<=limit-start;
  if(c&&!series.has(c.id)&&fits(library.find(m=>m.file===c.file))){s.file=c.file;continue;}
  if(settings.repeatSeries&&c&&series.has(c.id)&&s.category!=='Rediffusion'&&s.catalogId!=='TV-0217'){
   const pool=episodes.filter(e=>e.catalogId===c.id&&e.status==='approved'&&fits(library.find(m=>m.file===e.file)));
   const used=[...published,...copy.filter(x=>x.file&&Date.parse(x.start)<start),...(settings.observed||[]).filter(x=>x.lastSeen*1000<start).map(x=>({...x,start:new Date(x.lastSeen*1000).toISOString()}))];
   const ranked=pool.map(e=>({e,last:Math.max(-Infinity,...used.filter(x=>x.file===e.file).map(x=>Date.parse(x.start)))})).filter(x=>start-x.last>=Math.max(0,Number(settings.minGapHours)||0)*3600000).sort((a,b)=>a.last===b.last?a.e.season-b.e.season||a.e.episode-b.e.episode:a.last-b.last);
   // Repeat only after all approved episodes have been used; do not skip a too-long premiere.
   const all=episodes.filter(e=>e.catalogId===c.id&&e.status==='approved');
   if(!settings.maxPasses&&all.length&&all.every(e=>used.some(x=>x.file===e.file))&&ranked.length){s.file=ranked[0].e.file;notes.push(s.title+' : rediffusion');continue;}
  }
  notes.push(s.title+' : média indisponible ou non validé');
 }
 return {slots:copy,notes,associated:copy.filter((s,i)=>s.file&&!slots[i].file).length};
}
if(typeof module!=='undefined')module.exports={editorialNorm,editorialCatalogue,editorialScan,editorialPrepare};
