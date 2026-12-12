'use strict';
function manifestReady(response,body){return response===200&&/^#EXTM3U(?:\r?\n)/.test(body)&&/^#EXTINF:/m.test(body);}
function retryDelay(attempt){return Math.min(15000,1000*2**Math.min(4,attempt));}
const video=document.getElementById('liveVideo'),status=document.getElementById('liveStatus'),backup=document.getElementById('backup'),url='/live/index.m3u8',badge=document.getElementById('liveBadge');
const embedded=new URLSearchParams(location.search).get('embed')==='1';document.body.classList.toggle('embed',embedded);
let hls=null,timer=null,generation=0,backupMode=false,probe=null,retry=null,attempt=0,failureSince=null,manual=false,closed=false,connecting=false;
function stop(){generation++;connecting=false;clearTimeout(timer);timer=null;clearTimeout(retry);retry=null;if(probe){probe.abort();probe=null;}if(hls){hls.destroy();hls=null;}video.pause();video.removeAttribute('src');video.load();}
function supported(){return Boolean(video.canPlayType('application/vnd.apple.mpegurl')||window.Hls?.isSupported());}
function useBackup(message){
 stop();video.hidden=true;backup.hidden=false;
 if(!backupMode){backupMode=true;backup.src='/player.html?embed=1&modern=1';}
 status.textContent=message||'Antenne web — lecture du conducteur';badge.textContent='● ANTENNE WEB';
 if(!manual&&!closed&&supported())scheduleRetry();
}
function scheduleRetry(){if(closed||manual||retry!==null)return;retry=setTimeout(()=>{retry=null;connect();},retryDelay(attempt++)+Math.random()*500);}
function failure(message){
 if(closed||manual)return;
 if(failureSince===null)failureSince=Date.now();
 if(backupMode||Date.now()-failureSince>=60000){useBackup(message);return;}
 status.textContent='Antenne — reconnexion en cours…';scheduleRetry();
}
async function connect(){
 if(closed||manual||connecting)return;
 if(!supported()){useBackup('Antenne web — lecture compatible');return;}
 clearTimeout(retry);retry=null;connecting=true;const g=generation;
 if(!backupMode){status.textContent='Connexion à l’antenne…';badge.textContent='CONNEXION';}
 const controller=new AbortController();probe=controller;const timeout=setTimeout(()=>controller.abort(),10000);
 try{const response=await fetch(url,{cache:'no-store',signal:controller.signal});const body=await response.text();if(g!==generation)return;if(!manifestReady(response.status,body))throw Error('HTTP '+response.status);}
 catch(e){if(g===generation){console.warn('RTFA HLS probe',e);connecting=false;failure('Antenne web — flux IPTV indisponible');}return;}
 finally{clearTimeout(timeout);if(g===generation&&probe===controller)probe=null;}
 if(g!==generation)return;
 // Keep the fallback visible while the replacement stream buffers.
 stop();const current=generation;video.hidden=backupMode;
 timer=setTimeout(()=>{if(current===generation)failure('Antenne web — délai de connexion dépassé');},20000);
 if(video.canPlayType('application/vnd.apple.mpegurl')){video.src=url;video.load();}
 else{hls=new Hls({enableWorker:false,liveSyncDurationCount:3,liveMaxLatencyDurationCount:7});hls.on(Hls.Events.ERROR,(_,data)=>{if(current===generation&&data.fatal){console.warn('RTFA HLS',data.type,data.details);failure('Antenne web — interruption IPTV');}});hls.loadSource(url);hls.attachMedia(video);}
 video.play().catch(e=>{if(current!==generation)return;if(e.name==='NotAllowedError'){clearTimeout(timer);timer=null;status.textContent='Toucher Direct pour démarrer';if(!backupMode)video.hidden=false;}else if(e.name!=='AbortError'){failure('Antenne web — lecture IPTV impossible');}});
}
video.addEventListener('playing',()=>{if(closed||manual)return;clearTimeout(timer);timer=null;clearTimeout(retry);retry=null;attempt=0;failureSince=null;backupMode=false;video.hidden=false;backup.hidden=true;backup.removeAttribute('src');badge.textContent='● DIRECT HLS';status.textContent='En direct';});
video.addEventListener('waiting',()=>{if(!backupMode&&!manual&&!closed){status.textContent='Mise en mémoire tampon…';if(timer===null)timer=setTimeout(()=>{timer=null;failure('Antenne web — interruption IPTV');},15000);}});
video.addEventListener('error',()=>{if(!closed&&!manual&&(video.getAttribute('src')||hls))failure('Antenne web — interruption IPTV');});
document.getElementById('goLive').onclick=()=>{manual=false;attempt=0;failureSince=null;stop();connect();};
document.getElementById('useBackup').onclick=()=>{manual=true;stop();useBackup('Antenne web — lecture du conducteur');};
window.addEventListener('online',()=>{if(!manual&&!closed&&(backupMode||failureSince!==null)){clearTimeout(retry);retry=null;connect();}});
window.addEventListener('pagehide',()=>{closed=true;stop();});
window.addEventListener('pageshow',e=>{if(e.persisted){closed=false;if(!manual)connect();}});
connect();
