'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const code=fs.readFileSync('public/assets/draft-preview.js','utf8');
const ctx=vm.createContext({Date});
vm.runInContext(fs.readFileSync('public/assets/playout.js','utf8'),ctx);
vm.runInContext(code.slice(code.indexOf('function previewProgram'),code.indexOf('function previewRender')),ctx);
const e={file:'a.mp4',title:'Opening',start:'2026-12-07T17:00:00Z',duration:30,offset:2,fade:1};
const p=ctx.previewProgram(e,[],{opening:'a.mp4'});
assert.equal(p.hideLogo,true);assert.equal(p.offset,2);assert.equal(p.end-p.start,30);
assert.equal(ctx.previewProgram({...e,file:'@clock'},[],{}).kind,'clock');
assert.equal(ctx.previewProgram({...e,file:'@guide',lines:[{title:'JT',time:'18:00'}]},[],{}).lines.length,1);
assert.equal(ctx.previewProgram({...e,file:'music.mp3'},[],{}).kind,'audio');
assert.equal(ctx.previewProgram({...e,file:'@missing'},[],{}),null);
console.log('Preview programme mapping OK');

assert.equal(ctx.previewProgram({...e,file:'@blue'},[],{}).analogTarget,'blue');
