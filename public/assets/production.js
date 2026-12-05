'use strict';
let productionItems=[],productionRevision='';
const productionLabels={planned:'Planifié',shooting:'Tournage',editing:'Montage',review:'À valider',approved:'Validé',archived:'Archivé'};
const productionForm=$('productionForm');
for(const [k,v] of Object.entries(productionLabels))$('productionStatus').add(new Option(v,k));
function productionRender(data){
 if(data){productionItems=data.production||[];productionRevision=data.productionRevision||'';}
 for(const [name,list] of [['catalogId',catalogue],['file',media]]){const el=productionForm.elements.namedItem(name),old=el.value;el.replaceChildren(new Option(name==='file'?'Aucun média':'Choisir une émission',''));for(const item of list)el.add(new Option(item.title,name==='file'?item.file:item.id));el.value=old;}
 const root=$('productionList');root.replaceChildren();const q=norm($('productionFilter').value),status=$('productionStatus').value;
 $('productionStats').textContent=Object.entries(productionLabels).map(([k,v])=>v+' : '+productionItems.filter(p=>p.status===k).length).join(' · ');
 for(const p of productionItems.filter(p=>(!status||p.status===status)&&norm(p.title+' '+p.catalogId+' '+p.responsible).includes(q))){
  const tr=document.createElement('tr');for(const v of [p.catalogId+' · S'+p.season+' E'+p.episode+' · '+p.title,p.shootDate||'—',p.dueDate||'—',p.responsible||'—',productionLabels[p.status]])cell(tr,v);
  const td=cell(tr,'');td.append(button('Ouvrir',()=>{for(const k of Object.keys(p)){const el=productionForm.elements.namedItem(k);if(el)el.value=p[k];}}));
  if(p.status==='approved'&&allowed('schedule'))td.append(button('Associer au créneau',()=>{const slots=trafficDraft.filter(s=>s.catalogId===p.catalogId&&!s.file);if(!slots.length){notify('Aucun créneau libre correspondant dans la grille importée',true);return;}const slot=slots[0],m=media.find(m=>m.file===p.file);if(!m||Math.floor(m.duration)>slot.duration){notify('Média absent ou trop long',true);return;}if(!confirm('Associer '+p.title+' au créneau du '+dateFmt.format(new Date(slot.start))+' ?'))return;slot.file=p.file;trafficRender();document.querySelector('[data-tab="schedule"]').click();}));
  if(allowed('production-delete'))td.append(button('Supprimer',()=>run(async()=>{if(confirm('Supprimer cette fiche de production ?'))await productionWrite('production-delete',{id:p.id});})));
  root.append(tr);
 }
}
async function productionWrite(action,body){const data=await api(action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,revision:productionRevision})});productionRender(data);notify('Production enregistrée');}
productionForm.onsubmit=e=>{e.preventDefault();run(async()=>{const item=Object.fromEntries(new FormData(productionForm));await productionWrite('production-save',{id:item.id,item});productionForm.reset();});};
$('productionNew').onclick=()=>productionForm.reset();$('productionFilter').oninput=()=>productionRender();$('productionStatus').onchange=()=>productionRender();
