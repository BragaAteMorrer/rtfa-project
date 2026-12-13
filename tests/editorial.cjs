'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const ctx={module:{exports:{}},console,$:()=>({}),Set,Map,Date};
vm.createContext(ctx);
for(const [file,marker] of [['series-manager.js','let seriesRows='],['traffic-episodes.js',"$('trafficEpisodes').onclick"],['editorial.js',null]]){
 const s=fs.readFileSync('public/assets/'+file,'utf8');vm.runInContext(marker?s.slice(0,s.indexOf(marker)):s,ctx);
}
const {editorialCatalogue,editorialScan,editorialPrepare}=ctx.module.exports;
const template=JSON.parse(fs.readFileSync('config/weekly-grid.json'));
const rows=editorialCatalogue(template,[]);assert(rows.some(x=>x.id==='TV-RTFA-H'));assert.equal(new Set(rows.map(x=>x.id)).size,rows.length);assert(rows.every(x=>x.rights==='À vérifier'));
const cat=[{id:'TV-RTFA-H',title:'H',rights:'Confirmés'},{id:'TV-0003',title:'Inspecteur Derrick',rights:'À vérifier'}];
const media=[{file:'h1.avi',title:'H - Saison 1 Episode 1',duration:1500,category:'Série'},{file:'h2.avi',title:'H.S01E02',duration:1400,category:'Série'},{file:'d.mp4',title:'redpandacompress_Inspecteur.Derrick.S01E02.Johanna',duration:2800,category:'Série'}];
const scan=editorialScan(media,cat,[]);assert.equal(scan.proposals.length,3);assert(scan.proposals.every(p=>p.status==='review'));
assert.equal(editorialScan(media,cat,scan.proposals).proposals.length,0);
const eps=scan.proposals.map((p,i)=>({...p,status:'approved',id:String(i)}));
const slot=(id,start,duration,file='')=>({catalogId:id,title:'Série',start,duration,file});
const slots=[slot('TV-RTFA-H','2026-12-18T19:00:00Z',1800),slot('TV-RTFA-H','2026-12-19T19:00:00Z',1800),slot('TV-0003','2026-12-20T19:00:00Z',3600)];
const plan=editorialPrepare(slots,eps,media,cat,[]);assert.equal(plan.slots[0].file,'h1.avi');assert.equal(plan.slots[1].file,'h2.avi');assert.equal(plan.slots[2].file,'');assert.equal(slots[0].file,'');
const manual=editorialPrepare([slot('TV-RTFA-H','2026-12-18T19:00:00Z',1800,'h2.avi')],eps,media,cat,[]);assert.equal(manual.slots[0].file,'h2.avi');
assert.equal(editorialPrepare([slot('TV-RTFA-H','2026-12-18T19:00:00Z',30)],eps,media,cat,[]).slots[0].file,'');
console.log('Editorial automation tests passed');
