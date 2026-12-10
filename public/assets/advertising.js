'use strict';
const advertisingCategories=['Publicité','Autopromotion','Sponsoring','Bande-annonce','Interlude'];
function advertisingStats(rows,items){
 const byFile=new Map(items.map(m=>[m.file,m])),groups=new Map(),seen=new Set();
 for(const r of rows){
  if(!r.file||!advertisingCategories.includes(r.category))continue;
  const key=JSON.stringify([r.file,r.start,r.end,r.mode]);
  if(seen.has(key))continue;seen.add(key);
  const name=byFile.get(r.file)?.campaign||'Sans campagne / média absent';
  if(!groups.has(name))groups.set(name,{name,files:new Set(),count:0});
  const g=groups.get(name);g.files.add(r.file);g.count++;
 }
 return Array.from(groups.values(),g=>({name:g.name,spots:g.files.size,count:g.count})).sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name));
}
function advertisingSelect(){
 const f=$('adPolicyForm'),m=media.find(x=>x.file===$('adSpot').value),p=m?.adPolicy||{};
 for(const k of ['campaign','from','until','startTime','endTime'])f.elements.namedItem(k).value=p[k]??'';
 f.elements.namedItem('adWeight').value=p.adWeight??1;f.elements.namedItem('minSpacing').value=p.minSpacing??0;f.elements.namedItem('enabled').checked=p.enabled!==false;
 f.querySelector('button').disabled=!m||!allowed('advertising-save');
}
function advertisingRender(){
 const select=$('adSpot'),old=select.value;select.replaceChildren();
 for(const m of media.filter(m=>advertisingCategories.includes(m.category)))select.add(new Option(m.title,m.file));
 if(Array.from(select.options).some(o=>o.value===old))select.value=old;
 advertisingSelect();
 $('adStatsRows').replaceChildren();$('adStatsStatus').textContent='Actualiser pour consulter les observations.';
}
async function advertisingRefresh(){
 const d=await api('airlog');airlogRows=d.rows||[];
 const rows=advertisingStats(airlogRows,media);$('adStatsRows').replaceChildren();
 for(const r of rows){const tr=document.createElement('tr');for(const v of [r.name,r.spots,r.count])cell(tr,v);$('adStatsRows').append(tr);}
 $('adStatsStatus').textContent='Journal limité aux 2 000 dernières observations. Passages dédupliqués, attribution selon la campagne actuelle ; pas une preuve de lecture complète.';
}
$('adSpot').onchange=advertisingSelect;
$('adPolicyForm').onsubmit=e=>{e.preventDefault();run(async()=>{
 const f=$('adPolicyForm'),p=Object.fromEntries(new FormData(f));p.enabled=f.elements.namedItem('enabled').checked;p.adWeight=Number(p.adWeight);p.minSpacing=Number(p.minSpacing);
 await api('advertising-save',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(p)});
 await load({keepDraft:dirty||!!editing});notify('Paramètres publicitaires enregistrés');
});};
$('adStatsRefresh').onclick=()=>run(advertisingRefresh);
document.querySelector('[data-tab="advertising"]').addEventListener('click',()=>run(advertisingRefresh));
