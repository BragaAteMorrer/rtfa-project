const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const s=fs.readFileSync('public/assets/direct.js','utf8');const ctx=vm.createContext({});vm.runInContext(s.split('const video=')[0],ctx);
assert.equal(ctx.manifestReady(503,'#EXTM3U\n'),false);
assert.equal(ctx.manifestReady(200,'#EXTM3U\n'),false);
assert.equal(ctx.manifestReady(200,'#EXTM3U\n#EXTINF:6,\n/seg.ts'),true);
assert.equal(ctx.manifestReady(200,'<html>'),false);
console.log('Public direct manifest checks OK');

assert.equal(ctx.retryDelay(0),1000);
assert.equal(ctx.retryDelay(3),8000);
assert.equal(ctx.retryDelay(20),15000);
