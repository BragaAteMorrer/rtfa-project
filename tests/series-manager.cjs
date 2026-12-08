const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const ctx=vm.createContext({});vm.runInContext(fs.readFileSync('public/assets/series-manager.js','utf8').split('let seriesRows=')[0],ctx);
for(const [title,s,e] of [['Nicky Larson S01E02.mp4',1,2],['Derrick 2x14',2,14],['Papa Schultz Saison 3 Episode 8',3,8]]){const v=ctx.seriesDetect(title);assert.equal(v.season,s);assert.equal(v.episode,e);}
assert.equal(ctx.seriesDetect('Nicky Larson 1080p'),null);
assert.equal(ctx.seriesDetect('S00E01'),null);
const row={file:'a.mp4',season:1,episode:1,title:'A',selected:true};
assert.equal(ctx.seriesConflicts([row,{...row,file:'b.mp4'}],[],'TV-1')[1],'Doublon');
assert.equal(ctx.seriesConflicts([row],[{...row,catalogId:'TV-1'}],'TV-1')[0],'Doublon');
assert.equal(ctx.seriesConflicts([{...row,episode:0}],[],'TV-1')[0],'Numérotation à compléter');
console.log('Series manager tests OK');
