const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const script=fs.readFileSync('public/assets/traffic-episodes.js','utf8').split("$('trafficEpisodes').onclick")[0];
const ctx=vm.createContext({});vm.runInContext(script,ctx);
const plan=ctx.trafficEpisodePlan;
const slot=(h,id='TV-0001',file='')=>({start:'2026-12-18T'+h+':00+01:00',duration:1800,title:'Série',catalogId:id,file});
const episodes=[1,2,3].map(n=>({id:String(n),catalogId:'TV-0001',season:1,episode:n,status:'approved',file:n+'.mp4'}));
const library=episodes.map(e=>({file:e.file,duration:1200}));
const cat=[{id:'TV-0001',rights:'Confirmés'}];
let p=plan([slot('19:00'),slot('18:00')],episodes,library,cat,[],{});assert.equal(p.chosen[0].file,'1.mp4');assert.equal(p.chosen[1].file,'2.mp4');
p=plan([slot('19:00'),slot('18:00','TV-0001','1.mp4')],episodes,library,cat,[],{});assert.equal(p.chosen.length,1);assert.equal(p.chosen[0].file,'2.mp4');
assert.equal(plan([slot('19:00')],episodes,library,[],[],{}).chosen.length,0);
p=plan([slot('18:00'),slot('23:15','TV-0217')],episodes,library,cat,[],{reruns:true});assert.equal(p.chosen[1].file,'1.mp4');assert.equal(p.chosen[1].rerun,true);
assert.equal(plan([slot('19:00')],episodes,library.map(m=>({...m,duration:1900})),cat,[],{}).chosen.length,0);
console.log('Episode planning tests OK');

const historical=[{file:'2.mp4',lastSeen:Date.parse('2026-12-17T20:00:00+01:00')/1000}];
p=plan([slot('23:15','TV-0217')],episodes,library,cat,[],{reruns:true,observed:historical});
assert.equal(p.chosen[0].file,'2.mp4');
assert.equal(plan([slot('23:15','TV-0217')],episodes,library,cat,[],{reruns:true,observed:[{file:'2.mp4',lastSeen:Date.parse('2026-12-19T20:00:00+01:00')/1000}]}).chosen.length,0);
assert.equal(plan([slot('23:15','TV-0217')],episodes,library,[],[],{reruns:true,observed:historical}).chosen.length,0);
console.log('Historical rerun tests OK');

const history=[{file:'1.mp4',lastSeen:Date.parse('2026-12-17T20:00:00+01:00')/1000},{file:'2.mp4',lastSeen:Date.parse('2026-12-18T22:00:00+01:00')/1000}];
const target=[slot('23:15','TV-0217')];
assert.equal(plan(target,episodes,library,cat,[],{reruns:true,observed:history,minGapHours:2}).chosen[0].file,'1.mp4');
assert.equal(plan(target,episodes,library,cat,[],{reruns:true,observed:history,maxPasses:1}).chosen.length,0);
assert.equal(plan(target,episodes,library,cat,[],{reruns:true,observed:history,balance:true}).chosen[0].file,'1.mp4');

assert.equal(plan(target,episodes,library,cat,[],{reruns:true,observed:history,rerunCatalog:'TV-0002'}).chosen.length,0);
assert.equal(plan(target,episodes,library,cat.map(c=>({...c,category:'Série'})),[],{reruns:true,observed:history,rerunCategory:'Film'}).chosen.length,0);
assert.equal(plan(target,episodes,library,cat.map(c=>({...c,category:'Série'})),[],{reruns:true,observed:history,rerunCategory:'Série'}).chosen.length,1);
