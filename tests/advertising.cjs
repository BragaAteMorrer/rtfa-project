'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const s=fs.readFileSync('public/assets/advertising.js','utf8');
const ctx=vm.createContext({});vm.runInContext(s.slice(0,s.indexOf('function advertisingSelect')),ctx);
const stats=ctx.advertisingStats;
const a={file:'a.mp4',category:'Publicité',start:100,end:130,mode:'auto'};
const result=stats([a,{...a,firstSeen:110},{...a,start:200,end:230},{...a,category:'Jingle',file:'j.mp4'}],[{file:'a.mp4',campaign:'Noël'}]);
assert.equal(JSON.stringify(result),JSON.stringify([{name:'Noël',spots:1,count:2}]));
console.log('Advertising statistics OK');
