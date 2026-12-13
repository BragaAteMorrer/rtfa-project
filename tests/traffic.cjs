'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const script=fs.readFileSync('public/assets/traffic.js','utf8');
const ctx=vm.createContext({Date,Math,Map,Number,Error,console,localInput:d=>new Date(d.getTime()+3600000).toISOString().slice(0,19),parisInstant:s=>new Date(s+'+01:00').toISOString(),duration:s=>String(s),dateFmt:{format:d=>d.toISOString()}});
const norm=script.slice(script.indexOf('const norm='),script.indexOf('function trafficMedia'));
const compiler=script.slice(script.indexOf('function trafficCompile'),script.indexOf("$('trafficGenerate').onclick"));
vm.runInContext(norm+compiler,ctx);
const compile=ctx.trafficCompile;
const slot=(title,h,d,file,extra={})=>({title,start:'2026-12-07T'+h+':00+01:00',duration:d,file,...extra});
const media=[{file:'opening.mp4',title:'Opening',duration:30},{file:'news.mp4',title:'News',duration:900},{file:'show.mp4',title:'Show',duration:1440},{file:'ad.mp4',title:'Ad',duration:30,category:'Publicité'},{file:'fallback.mp4',title:'Fallback',duration:120},{file:'closing.mp4',title:'Closing',duration:30}];
const config={opening:'opening.mp4',closing:'closing.mp4',fallback:'fallback.mp4',fade:1,breakEvery:900,adMax:120,guide:60,clock:15};
const slots=[slot('Ouverture','18:00',900,'',{type:'opening'}),slot('Le Journal de 18h15','18:15',900,'news.mp4',{category:'Information'}),slot('Nicky Larson','19:30',1800,'show.mp4'),slot('Grand Journal','20:00',900,'news.mp4',{category:'Information'}),slot('Missing','20:15',900,''),slot('Journal de la nuit','23:00',900,'news.mp4',{category:'Information'}),slot('Fermeture','23:45',900,'',{type:'closing'})];
const result=compile(slots,config,media),e=result.entries;
const ts=s=>Date.parse(s)/1000;
const news=e.filter(x=>x.file==='news.mp4');
assert.equal(news.length,3);
assert.equal(news[0].start,'2026-12-07T17:00:00.000Z');
assert.equal(news[0].title,'Le Journal de 18h');
assert.equal(news[1].start,'2026-12-07T19:00:00.000Z');
assert.equal(news[2].start,'2026-12-07T22:00:00.000Z');
const guide=e.find(x=>x.file==='@guide');
assert.equal(guide.lines[0].time,'18:00');
assert.equal(guide.lines[0].title,'Le Journal de 18h');
assert.equal(guide.duration,60);
assert.equal(e[0].file,'opening.mp4');
assert.equal(e[1].file,'@guide');
assert.equal(e[2].file,'@clock');
assert.equal(e[2].duration,15);
assert.equal(e.filter(x=>x.file==='@clock').length,3);
assert.equal(e.filter(x=>x.file==='show.mp4').reduce((n,x)=>n+x.duration,0),1440);
assert.ok(e.some(x=>x.file==='show.mp4'&&x.offset===900));
assert.equal(e.filter(x=>x.title==='Missing').reduce((n,x)=>n+x.duration,0),900);
for(let i=1;i<e.length;i++)assert.ok(ts(e[i-1].start)+e[i-1].duration<=ts(e[i].start),'No overlap');
assert.throws(()=>compile([slot('Overrun','18:00',20,'show.mp4')],config,media),/trop long/);
console.log('Traffic compiler regression tests OK');

assert.throws(()=>compile([slot('Full programme','19:45',900,'news.mp4'),slot('Grand Journal','20:00',900,'news.mp4')],config,media),/trop long/);

const jIn={file:'in.mp4',title:'Jingle entrée',category:'Jingle',duration:5},jOut={file:'out.mp4',title:'Jingle sortie',category:'Jingle',duration:5};
const spot={file:'ad2.mp4',title:'Spot 2',category:'Publicité',duration:20};
const withJingles=compile(slots,{...config,adIntro:jIn.file,adOutro:jOut.file},[...media,jIn,jOut,spot]);
assert.ok(withJingles.screens>0);
for(let i=0;i<withJingles.entries.length;i++){const a=withJingles.entries[i];if(a.file===jIn.file){let j=i+1;while(['ad.mp4','ad2.mp4','@blue'].includes(withJingles.entries[j]?.file))j++;assert.ok(j>i+1);assert.equal(withJingles.entries[j].file,jOut.file);}}
assert.equal(withJingles.entries.filter(x=>x.file==='show.mp4').reduce((n,x)=>n+x.duration,0),1440);
assert.throws(()=>compile(slots,{...config,adIntro:'unknown.mp4'},media),/Jingle/);
const noAds=compile([slot('Magazine','18:00',1440,'show.mp4')],{...config,opening:'',closing:'',adMax:0},media);
assert.equal(noAds.entries.filter(x=>x.file==='show.mp4').length,1);
console.log('Automatic advertising tests OK');

const markedMedia=media.map(m=>m.file==='show.mp4'?{...m,markers:[420,1100]}:m);
const markedResult=compile(slots,config,markedMedia).entries.filter(e=>e.file==='show.mp4');
assert.equal(markedResult[0].duration,420);
assert.equal(markedResult.reduce((n,e)=>n+e.duration,0),1440);
assert.ok(markedResult.slice(1).every(e=>[420,1100].includes(e.offset)));

const opening79={file:'opening79.mp4',title:'Ouverture antenne',duration:79};
const linkedOpening=compile(slots.map(s=>s.type==='opening'?{...s,file:opening79.file}:s),config,[...media,opening79]).entries;
assert.equal(linkedOpening[0].file,opening79.file);
assert.equal(linkedOpening[0].duration,79);
assert.equal(linkedOpening[0].start,'2026-12-07T16:57:26.000Z');
assert.equal(linkedOpening[1].start,'2026-12-07T16:58:45.000Z');

const partial=compile(slots.map(s=>s.title==='Missing'?{...s,file:''}:s),{...config,fallback:''},media,true);
assert.ok(partial.entries.some(e=>e.file==='@missing'&&e.title==='Missing'));
assert.ok(partial.entries.some(e=>e.file==='@clock'));
assert.equal(partial.missing.length,1);
assert.throws(()=>compile(slots,{...config,fallback:''},media),/Aucun média/);

// Advertising selection must be reproducible for identical inputs.
const rotationMedia=[...media,{file:'ad-b.mp4',title:'Spot B',duration:30,category:'Publicité'},{file:'ad-c.mp4',title:'Spot C',duration:30,category:'Publicité'}];
const firstRotation=JSON.stringify(compile(slots,config,rotationMedia).entries);
for(let i=0;i<10;i++)assert.equal(JSON.stringify(compile(slots,config,rotationMedia).entries),firstRotation);
assert.equal(JSON.stringify(compile(slots,config,rotationMedia.slice().reverse()).entries),firstRotation);
console.log('Deterministic advertising rotation tests OK');

const restricted=policy=>rotationMedia.filter(m=>m.category!=='Publicité').concat({...media.find(m=>m.file==='ad.mp4'),adPolicy:policy});
assert.ok(!compile(slots,config,restricted({from:'2026-12-08'})).entries.some(e=>e.file==='ad.mp4'));
assert.ok(!compile(slots,config,restricted({until:'2026-12-06'})).entries.some(e=>e.file==='ad.mp4'));
assert.ok(!compile(slots,config,restricted({startTime:'01:00',endTime:'02:00'})).entries.some(e=>e.file==='ad.mp4'));
const spaced=compile(slots,config,restricted({minSpacing:86400})).entries.filter(e=>e.file==='ad.mp4');
assert.equal(spaced.length,1);
assert.ok(compile(slots,config,restricted({startTime:'18:00',endTime:'01:00'})).entries.some(e=>e.file==='ad.mp4'));
console.log('Advertising schedule rules OK');

{

 // Lot 14: official opening at 17:45, immediate daily guide, then news clock.
 const official=[slot('Ouverture','17:45',900,'',{type:'opening'}),slot('Le Journal de 18h','18:00',900,'news.mp4',{category:'Information'}),slot('Nicky Larson','19:30',1800,'show.mp4')];
 const daily=compile(official,config,media).entries;
 const op=daily.find(x=>x.file==='opening.mp4'),g=daily.find(x=>x.file==='@guide'),clock=daily.find(x=>x.file==='@clock');
 assert.equal(op.start,'2026-12-07T16:45:00.000Z');
 assert.equal(ts(g.start),ts(op.start)+op.duration);
 assert.equal(ts(clock.start),ts(g.start)+g.duration);
 assert.equal(ts(clock.start)+clock.duration,ts(official[1].start));
 assert.equal(daily.filter(x=>x.file==='@guide').length,1);
 assert.throws(()=>compile(official,{...config,guide:600},media.map(m=>m.file==='opening.mp4'?{...m,duration:400}:m)),/Ouverture et présentation trop longues/);

}
