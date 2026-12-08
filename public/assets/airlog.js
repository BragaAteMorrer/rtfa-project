'use strict';
let airlogRows=[];
const airlogAdCategories=['Publicité','Autopromotion','Sponsoring','Jingle','Bande-annonce','Interlude'];
function airlogFiltered(){const filter=$('airlogFilter').value;return airlogRows.filter(r=>!filter||(filter==='ads'?airlogAdCategories.includes(r.category):filter==='media'?r.file&&!airlogAdCategories.includes(r.category):!r.file));}
function airlogRender(){
 const root=$('airlogRows');root.replaceChildren();
 const rows=airlogFiltered();for(const r of rows.slice(0,200)){const tr=document.createElement('tr');for(const v of [dateFmt.format(new Date(r.firstSeen*1000)),dateFmt.format(new Date(r.lastSeen*1000)),r.title,r.mode,r.samples])cell(tr,v);root.append(tr);}
 $('airlogStatus').textContent=rows.length+' observations disponibles (200 affichées au maximum).';
}
async function airlogLoad(){const d=await api('airlog');airlogRows=d.rows||[];airlogRender();}
$('airlogRefresh').onclick=()=>run(airlogLoad);
$('airlogFilter').onchange=airlogRender;
$('airlogExport').onclick=()=>{const quote=v=>'"'+String(v??'').replace(/^[=+@\-\t\r\n]/,"'$&").replaceAll('"','""')+'"';const lines=[['firstSeen','lastSeen','title','file','category','mode','samples'],...airlogFiltered().map(r=>[new Date(r.firstSeen*1000).toISOString(),new Date(r.lastSeen*1000).toISOString(),r.title,r.file,r.category,r.mode,r.samples])];const url=URL.createObjectURL(new Blob(['\ufeff'+lines.map(r=>r.map(quote).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='rtfa-observations.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
