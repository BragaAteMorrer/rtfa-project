'use strict';
// Reuse authenticated catalogue/production endpoints and their optimistic revisions.
$('editorialSeed').onclick=()=>run(async()=>{
 if(!allowed('catalogue-import'))throw Error('Permission insuffisante');
 const d=await api('weekly-grid',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({from:'2026-12-18',days:7})});
 const rows=new Map();
 for(const s of d.slots)if(s.catalogId&&!catalogue.some(c=>c.id===s.catalogId)&&!rows.has(s.catalogId))rows.set(s.catalogId,{id:s.catalogId,title:s.title,category:s.category,format:'',duration:s.duration,rights:'À vérifier',notes:'Grille RTFA',file:''});
 if(!rows.size)return notify('Catalogue déjà initialisé');
 if(!confirm('Créer '+rows.size+' fiches manquantes, sans confirmer les droits ?'))return;
 await catalogueWrite('catalogue-import',{items:[...rows.values()]});productionRender();seriesRefreshPick();
 $('editorialStatus').textContent=rows.size+' fiches créées. Confirmer les droits dans le catalogue.';
});
let editorialPending=null;
$('editorialScan').onclick=()=>{
 const result=editorialScan(media,catalogue,productionItems);
 editorialPending={result,revision:productionRevision,catalogueRevision};
 const root=$('editorialResults');root.replaceChildren();
 for(const p of result.proposals){const label=document.createElement('label'),check=document.createElement('input');check.type='checkbox';check.checked=true;check.dataset.file=p.file;label.append(check,document.createTextNode(' '+p.catalogId+' · '+p.title));root.append(label);}
 for(const issue of result.issues){const p=document.createElement('p');p.textContent=issue.title+' — '+issue.reason;root.append(p);}
 $('editorialStatus').textContent=result.proposals.length+' propositions · '+result.issues.length+' cas à contrôler.';
};
$('editorialImport').onclick=()=>run(async()=>{
 if(!allowed('production-import'))throw Error('Permission insuffisante');
 if(!editorialPending||editorialPending.revision!==productionRevision||editorialPending.catalogueRevision!==catalogueRevision)throw Error('Relancer la détection');
 const selected=new Set([...$('editorialResults').querySelectorAll('input:checked')].map(e=>e.dataset.file));
 const items=editorialPending.result.proposals.filter(p=>selected.has(p.file));
 if(!items.length)throw Error('Sélection vide');
 if(!confirm('Importer '+items.length+' épisodes à valider ?'))return;
 await productionWrite('production-import',{items});editorialPending=null;$('editorialResults').replaceChildren();$('editorialStatus').textContent='Épisodes importés à valider dans Production.';
});
$('editorialBuild').onclick=()=>run(async()=>{
 if(!timelineCanEdit()||editing)throw Error('Terminer la modification en cours');
 const day=$('trafficCompileDay').value||timelineDay;
 const selected=trafficDraft.filter(s=>!day||localInput(new Date(s.start)).slice(0,10)===day);
 if(!selected.length)throw Error('Ajouter une grille hebdomadaire ou importer des créneaux');
 const snapshot=JSON.stringify(trafficDraft);
 await airlogLoad();
 if(!timelineCanEdit()||JSON.stringify(trafficDraft)!==snapshot)throw Error('Grille modifiée : recommencer');
 const settings=studioSettings();
 const result=editorialPrepare(selected,productionItems,media,catalogue,entries,{clock:settings.clock,reruns:$('trafficReruns').checked,repeatSeries:$('editorialRepeat').checked,minGapHours:Number($('rerunGap').value),maxPasses:Number($('rerunMax').value),balance:$('rerunBalance').checked,rerunCatalog:$('rerunCatalogFilter').value,rerunCategory:$('rerunCategoryFilter').value,observed:airlogRows.filter(r=>r.file).map(r=>({file:r.file,lastSeen:r.lastSeen}))});
 const compiled=trafficCompile(result.slots,settings,media,true);
 const report=$('editorialBuildReport');report.replaceChildren();
 const summary=document.createElement('p');summary.textContent=result.associated+' associations · '+compiled.entries.length+' éléments · '+compiled.missing.length+' indisponibles · '+compiled.screens+' écrans publicitaires';report.append(summary);
 for(const note of [...result.notes,...compiled.notes].slice(0,200)){const p=document.createElement('p');p.textContent=note;report.append(p);}
 if(compiled.missing.length){report.append(document.createTextNode('Choisir un remplacement validé ou compléter les médias avant de construire.'));}
 const apply=button('Appliquer les associations au brouillon',()=>{if(!timelineCanEdit()||JSON.stringify(trafficDraft)!==snapshot)return notify('Grille modifiée : recalculer',true);for(const [i,s] of selected.entries())if(!s.file)s.file=result.slots[i].file;trafficRender();report.replaceChildren();notify('Associations appliquées. Utiliser Construire le conducteur avec pubs, puis la validation habituelle.');});report.append(apply);
});
