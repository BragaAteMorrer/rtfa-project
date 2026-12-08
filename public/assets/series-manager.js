'use strict';
function seriesDetect(title){
 const s=String(title||'').replace(/\.(mp4|webm|mkv|avi)$/i,'');
 const m=s.match(/(?:^|[^a-z0-9])s(?:aison)?[ ._-]*(\d{1,4})[ ._-]*e(?:p(?:isode)?)?[ ._-]*(\d{1,4})(?!\d)/i)||s.match(/(?:^|[^a-z0-9])(\d{1,4})x(\d{1,4})(?!\d)/i);
 if(!m||Number(m[1])<1||Number(m[2])<1)return null;
 return {season:Number(m[1]),episode:Number(m[2])};
}
function seriesConflicts(rows,existing,catalogId){
 const keys=new Set(existing.filter(p=>p.catalogId===catalogId).map(p=>p.season+'/'+p.episode)),files=new Set(existing.filter(p=>p.catalogId===catalogId).map(p=>p.file)),result=[];
 for(const row of rows){
  const key=row.season+'/'+row.episode;
  let error=!Number.isInteger(row.season)||!Number.isInteger(row.episode)||row.season<1||row.episode<1||row.season>9999||row.episode>9999?'Numérotation à compléter':!row.title.trim()?'Titre obligatoire':keys.has(key)||files.has(row.file)?'Doublon':'';
  result.push(error);if(row.selected&&!error){keys.add(key);files.add(row.file);}
 }
 return result;
}
let seriesRows=[],seriesId='',seriesRevision='';
function seriesRefreshPick(){
 const el=$('seriesCatalogue'),old=el.value;
 el.replaceChildren(new Option('Choisir une série',''));
 for(const c of catalogue)el.add(new Option(c.title+' · '+c.id,c.id));
 el.value=old;
 const status=$('seriesStatus');status.querySelector('[value="approved"]').disabled=!['director','editor'].includes(currentOperator?.role);if(status.selectedOptions[0]?.disabled)status.value='review';
}
function seriesRender(){
 const root=$('seriesRows');root.replaceChildren();
 const errors=seriesConflicts(seriesRows,productionItems,seriesId);
 for(const [i,row] of seriesRows.entries()){
  const tr=document.createElement('tr'),check=document.createElement('input');check.type='checkbox';check.checked=row.selected;check.onchange=()=>{row.selected=check.checked;seriesRender();};cell(tr,'').append(check);cell(tr,row.mediaTitle);
  for(const k of ['season','episode','title']){
   const input=document.createElement('input');input.type=k==='title'?'text':'number';if(k!=='title'){input.min=1;input.max=9999;}else input.maxLength=200;input.value=row[k]||'';input.onchange=()=>{row[k]=k==='title'?input.value:Number(input.value);seriesRender();};cell(tr,'').append(input);
  }
  cell(tr,errors[i]||'Prêt');root.append(tr);
 }
 $('seriesReport').textContent=seriesRows.filter(r=>r.selected).length+' sélectionnés / '+seriesRows.length+' médias ; '+errors.filter((e,i)=>e&&seriesRows[i].selected).length+' conflits sélectionnés.';
}
$('seriesManager').addEventListener('toggle',()=>{if($('seriesManager').open)seriesRefreshPick();});
$('seriesCatalogue').onchange=()=>{seriesRows=[];seriesRender();};
$('seriesScan').onclick=()=>{
 if(!allowed('production-import'))return notify('Permission insuffisante',true);
 seriesId=$('seriesCatalogue').value;if(!seriesId)return notify('Choisir une série',true);
 seriesRevision=productionRevision;
 const q=norm($('seriesSearch').value)||norm(catalogue.find(c=>c.id===seriesId)?.title||'');
 seriesRows=media.filter(m=>/\.(mp4|webm|mkv|avi)$/i.test(m.file)&&Number(m.duration)>0&&norm(m.title).includes(q)).slice(0,500).map(m=>{const d=seriesDetect(m.title);return {file:m.file,mediaTitle:m.title,title:m.title.slice(0,200),season:d?.season||0,episode:d?.episode||0,selected:false};});
 seriesRender();
};
$('seriesSelect').onclick=()=>{for(const r of seriesRows)r.selected=false;const errors=seriesConflicts(seriesRows,productionItems,seriesId);for(const [i,r] of seriesRows.entries()){if(!errors[i]){r.selected=true;const e=seriesConflicts(seriesRows,productionItems,seriesId);if(e[i])r.selected=false;}}seriesRender();};
$('seriesImport').onclick=()=>run(async()=>{
 if(seriesId!==$('seriesCatalogue').value||seriesRevision!==productionRevision)throw Error('Actualiser la sélection');
 const errors=seriesConflicts(seriesRows,productionItems,seriesId);
 if(errors.some((e,i)=>e&&seriesRows[i].selected))throw Error('Corriger les conflits sélectionnés');
 const items=seriesRows.filter(r=>r.selected).map(r=>({catalogId:seriesId,file:r.file,title:r.title,season:r.season,episode:r.episode,status:$('seriesStatus').value}));
 if(!items.length)throw Error('Sélection vide');
 if(!confirm('Créer '+items.length+' fiches épisodes sans modifier les fiches existantes ?'))return;
 const data=await api('production-import',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision:seriesRevision,items})});
 productionRender(data);seriesRows=[];seriesRender();notify(items.length+' épisodes importés. Aucune publication.');
});
