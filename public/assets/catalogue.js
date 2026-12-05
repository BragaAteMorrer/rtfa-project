'use strict';
let catalogue=[],catalogueRevision='',catalogueRows=[];
const catalogueFields={id:['id','id catalogue','identifiant','code'],title:['titre','titre / programme','programme','nom','titre du programme'],category:['categorie','genre','type'],format:['format','type de programme'],duration:['duree indicative (min)','duree (min)','duree moyenne (min)','duree indicative','duree'],rights:['droits','statut des droits','droits de diffusion'],notes:['notes','commentaires','observations','remarques']};
function catalogueRender(data){
 if(data){catalogue=data.catalogue||[];catalogueRevision=data.catalogueRevision||'';}
 const select=$('catalogueForm').elements.namedItem('file'),old=select.value;
 select.replaceChildren(new Option('Aucun média',''));
 for(const m of media)select.add(new Option(m.title+' · '+duration(m.duration),m.file));select.value=old;
 const root=$('catalogueList');root.replaceChildren();const term=norm($('catalogueFilter').value);
 for(const item of catalogue.filter(i=>norm([i.id,i.title,i.category,i.rights].join(' ')).includes(term))){
  const tr=document.createElement('tr');for(const v of [item.id,item.title,item.category,duration(item.duration),item.rights,media.find(m=>m.file===item.file)?.title||'Non associé'])cell(tr,v);
  const td=cell(tr,'');td.append(button('Modifier',()=>{for(const k of Object.keys(catalogueFields).concat('file'))$('catalogueForm').elements.namedItem(k).value=item[k]??'';}),button('Supprimer',()=>run(async()=>{if(confirm('Supprimer la fiche '+item.id+' ?'))await catalogueWrite('catalogue-delete',{id:item.id});})));root.append(tr);
 }
}
async function catalogueWrite(action,payload){
 const data=await api(action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...payload,revision:catalogueRevision})});catalogueRender(data);notify('Catalogue enregistré');
}
$('catalogueForm').onsubmit=e=>{e.preventDefault();run(async()=>{const item=Object.fromEntries(new FormData($('catalogueForm')));await catalogueWrite('catalogue-save',{item});});};
$('catalogueClear').onclick=()=>$('catalogueForm').reset();
$('catalogueFilter').oninput=()=>catalogueRender();
$('catalogueRead').onclick=()=>run(async()=>{
 const file=$('catalogueFile').files[0];if(!file)throw Error('Choisir un fichier');
 const fd=new FormData();fd.set('table',file);fd.set('sheet',$('catalogueSheet').value);
 const data=await api('traffic-import',{method:'POST',body:fd});catalogueRows=data.rows;
 const header=catalogueRows.findIndex(row=>row.map(norm).some(v=>catalogueFields.id.includes(v))&&row.map(norm).some(v=>catalogueFields.title.includes(v)));
 if(header<0)throw Error('Colonnes identifiant et titre introuvables');
 catalogueRows=catalogueRows.slice(header);const root=$('catalogueMapping');root.replaceChildren();
 for(const [key,aliases] of Object.entries(catalogueFields)){
  const label=document.createElement('label');label.textContent=key;
  const select=document.createElement('select');select.id='catalogueCol_'+key;select.add(new Option('Non utilisé',''));catalogueRows[0].forEach((v,i)=>select.add(new Option(v||'Colonne '+(i+1),String(i))));
  const match=catalogueRows[0].findIndex(v=>aliases.includes(norm(v)));if(match>=0)select.value=String(match);label.append(select);root.append(label);
 }
 const unit=document.createElement('select');unit.id='catalogueUnit';unit.add(new Option('Durées en minutes','60'));unit.add(new Option('Durées en secondes','1'));root.append(unit);
 $('catalogueImport').hidden=false;$('catalogueStatus').textContent=(catalogueRows.length-1)+' lignes à vérifier ; aucune modification enregistrée.';
});
$('catalogueImport').onclick=()=>run(async()=>{
 const items=[];
 for(const row of catalogueRows.slice(1)){
  const item={};for(const key of Object.keys(catalogueFields)){const i=$('catalogueCol_'+key).value;item[key]=i===''?'':String(row[Number(i)]??'').trim();}
  if(!item.id&&!item.title)continue;
  if(!item.id||!item.title)throw Error('Identifiant ou titre manquant : '+item.title);
  if(item.duration){const n=Number(item.duration.replace(',','.'));item.duration=Number.isFinite(n)?n*Number($('catalogueUnit').value):trafficSeconds(item.duration);}
  const old=catalogue.find(x=>x.id===item.id.toUpperCase());item.file=old?.file||'';items.push(item);
 }
 if(!items.length)throw Error('Aucune fiche');
 if(!confirm('Importer '+items.length+' fiches ? Les identifiants existants seront mis à jour.'))return;
 await catalogueWrite('catalogue-import',{items});$('catalogueStatus').textContent=items.length+' fiches importées.';
});
