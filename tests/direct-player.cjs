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

async function behavioral(){
 const elements={},timers=new Map();let seq=0,now=0,healthy=false,playError=null;
 function el(id){return elements[id]??={hidden:false,src:'',events:{},readyState:0,addEventListener(n,f){this.events[n]=f},pause(){},load(){},removeAttribute(n){delete this[n]},getAttribute(n){return this[n]},canPlayType(){return 'maybe'},play(){return playError?Promise.reject(playError):Promise.resolve()}}}
 const env=vm.createContext({document:{getElementById:el,body:{classList:{toggle(){}}}},location:{search:''},URLSearchParams,AbortController,window:{addEventListener(){}},console:{warn(){}},Date:{now:()=>now},Math,setTimeout(f,d){timers.set(++seq,{f,d});return seq},clearTimeout(i){timers.delete(i)},fetch:async()=>({status:healthy?200:503,text:async()=>healthy?'#EXTM3U\\n#EXTINF:6,\\n/seg.ts':'#EXTM3U\\n'})});
 vm.runInContext(s,env);
 const flush=async()=>{for(let i=0;i<12;i++)await Promise.resolve()};
 await flush();
 now=61000;
 await vm.runInContext('connect()',env);await flush();
 assert.equal(el('backup').hidden,false);
 assert.equal(el('backup').src,'/player.html?embed=1&modern=1');
 healthy=true;playError={name:'NotAllowedError'};
 await vm.runInContext('connect()',env);await flush();
 assert.equal(el('backup').hidden,false,'autoplay denial must preserve fallback');
 playError=null;
 await vm.runInContext('connect()',env);await flush();
 el('liveVideo').events.playing();
 assert.equal(el('backup').hidden,true);
 assert.equal(el('liveBadge').textContent,'● DIRECT HLS');
 el('useBackup').onclick();
 assert.equal(el('backup').hidden,false);
 assert.equal(timers.size,0,'manual fallback must not reconnect');
}
behavioral().then(()=>console.log('Direct recovery behavior OK')).catch(e=>{console.error(e);process.exitCode=1});
