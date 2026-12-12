'use strict';
function rerunFilters(){
 const eligible=catalogue.filter(c=>productionItems.some(e=>e.catalogId===c.id&&e.status==='approved'));
 for(const [id,values] of [['rerunCatalogFilter',eligible.map(c=>[c.id,c.title])],['rerunCategoryFilter',[...new Set(eligible.map(c=>c.category).filter(Boolean))].sort().map(c=>[c,c])]]){
  const el=$(id),old=el.value;el.replaceChildren(new Option('Toutes',''));for(const [v,label] of values)el.add(new Option(label,v));if(Array.from(el.options).some(o=>o.value===old))el.value=old;
 }
 $('rerunRows').replaceChildren();$('rerunStatus').textContent='Actualiser pour consulter le journal.';
}
function rerunRender(){
 const term=$('rerunSearch').value.toLowerCase(),root=$('rerunRows');root.replaceChildren();
 const logs=new Map();
 for(const r of airlogRows){if(!r.file||!Number.isFinite(r.lastSeen))continue;if(!logs.has(r.file))logs.set(r.file,new Map());const group=logs.get(r.file),key=JSON.stringify([r.start,r.end,r.mode]);group.set(key,Math.max(group.get(key)||0,r.lastSeen));}
 let count=0;
 for(const e of productionItems.filter(e=>e.status==='approved')){
  const c=catalogue.find(c=>c.id===e.catalogId),title=c?.title||e.catalogId;
  if(!(title+' '+e.title).toLowerCase().includes(term))continue;
  const times=[...(logs.get(e.file)?.values()||[])],last=times.length?Math.max(...times):0;
  const rights=['confirme','confirmes','autorise','autorises','acquis'].includes(String(c?.rights||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase());
  const available=rights&&media.some(m=>m.file===e.file&&Number(m.duration)>0);
  const tr=document.createElement('tr');for(const v of [title,'S'+e.season+' E'+e.episode+' — '+e.title,times.length,last?dateFmt.format(new Date(last*1000)):'—',!available?'Indisponible':last?'Déjà observé':'Non observé'])cell(tr,v);root.append(tr);count++;
 }
 $('rerunStatus').textContent=count+' épisodes · 2 000 dernières observations au maximum ; absence de passage ne signifie pas inédit certifié.';
}
$('rerunRefresh').onclick=()=>run(async()=>{await airlogLoad();rerunRender();});
$('rerunSearch').oninput=rerunRender;
$('rerunOpenTraffic').onclick=()=>document.querySelector('[data-tab="schedule"]').click();
document.querySelector('[data-tab="reruns"]').addEventListener('click',()=>run(async()=>{await airlogLoad();rerunRender();}));
