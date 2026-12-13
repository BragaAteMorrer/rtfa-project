#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..'),input=JSON.parse(fs.readFileSync(0,'utf8'));
const fmt=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
function localInput(date){const p=Object.fromEntries(fmt.formatToParts(date).map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute+':'+p.second;}
function parisInstant(value){const wanted=value.length===16?value+':00':value;const naive=Date.parse(wanted+'Z');const matches=[-2,-1,0,1,2].map(h=>naive+h*3600000).filter(t=>localInput(new Date(t))===wanted);if(matches.length!==1)throw Error('Heure locale invalide');return new Date(matches[0]).toISOString();}
const ctx={localInput,parisInstant,norm:s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase(),duration:s=>Math.round(s)+' s',dateFmt:new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',dateStyle:'short',timeStyle:'short'}),airlogRows:input.observed||[],catalogue:input.catalogue.filter(c=>!input.episodes.some(e=>e.catalogId===c.id))};
vm.createContext(ctx);
for(const [file,start,stop] of [['series-manager.js',null,'let seriesRows='],['traffic-episodes.js',null,"$('trafficEpisodes').onclick"],['editorial.js',null,null],['traffic.js','function trafficCompile(',"$('trafficGenerate').onclick"]]){
 const code=fs.readFileSync(path.join(root,'public/assets',file),'utf8'),a=start?code.indexOf(start):0,b=stop?code.indexOf(stop):code.length;if(a<0||b<=a)throw Error('Missing compiler boundary');vm.runInContext(code.slice(a,b),ctx,{filename:file,timeout:5000});
}
const media=input.media.filter(m=>m.file&&m.duration>=1);
const result=ctx.editorialPrepare(input.slots,input.episodes,media,input.catalogue,input.published,{...input.options,clock:input.settings.clock,observed:input.observed});
const compiled=ctx.trafficCompile(result.slots,input.settings,media,true);
process.stdout.write(JSON.stringify({slots:result.slots,entries:compiled.entries,missing:compiled.missing,notes:[...result.notes,...compiled.notes],screens:compiled.screens,adSeconds:compiled.adSeconds}));
