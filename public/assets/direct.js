'use strict';
function manifestReady(response,body){return response===200&&/^#EXTM3U(?:\r?\n)/.test(body)&&/^#EXTINF:/m.test(body);}
const video=document.getElementById('liveVideo'),status=document.getElementById('liveStatus'),backup=document.getElementById('backup'),url='/live/index.m3u8',badge=document.getElementById('liveBadge');
const embedded=new URLSearchParams(location.search).get('embed')==='1';document.body.classList.toggle('embed',embedded);
let hls=null,timer=null,generation=0,backupMode=false,probe=null;
function stop(){generation++;clearTimeout(timer);if(probe){probe.abort();probe=null;}if(hls){hls.destroy();hls=null;}video.pause();video.removeAttribute('src');video.load();}
function useBackup(message){
 if(backupMode)return;backupMode=true;stop();video.hidden=true;backup.hidden=false;backup.src='/player.html?embed=1&modern=1';status.textContent=message||'Antenne web — lecture du conducteur';badge.textContent='● ANTENNE WEB';
}
async function connect(){
 stop();backupMode=false;backup.hidden=true;backup.removeAttribute('src');video.hidden=false;status.textContent='Connexion à l’antenne…';badge.textContent='CONNEXION';const g=generation;
 if(!video.canPlayType('application/vnd.apple.mpegurl')&&!window.Hls?.isSupported()){useBackup('Antenne web — lecture compatible');return;}
 probe=new AbortController();const timeout=setTimeout(()=>probe?.abort(),6000);
 try{const response=await fetch(url,{cache:'no-store',signal:probe.signal});const body=await response.text();if(g!==generation)return;if(!manifestReady(response.status,body)){useBackup('Antenne web — flux IPTV indisponible');return;}}
 catch{if(g===generation)useBackup('Antenne web — flux IPTV indisponible');return;}
 finally{clearTimeout(timeout);if(g===generation)probe=null;}
 if(g!==generation)return;
 timer=setTimeout(()=>{if(g===generation&&video.readyState<2)useBackup('Antenne web — délai de connexion dépassé');},15000);
 if(video.canPlayType('application/vnd.apple.mpegurl')){video.src=url;video.load();}
 else{hls=new Hls({enableWorker:false,liveSyncDurationCount:3,liveMaxLatencyDurationCount:7});hls.on(Hls.Events.ERROR,(_,data)=>{if(g===generation&&data.fatal)useBackup('Antenne web — interruption IPTV');});hls.loadSource(url);hls.attachMedia(video);}
 video.play().catch(()=>{if(g===generation){status.textContent='Toucher Lecture pour démarrer';}});
}
video.addEventListener('playing',()=>{clearTimeout(timer);badge.textContent='● DIRECT HLS';status.textContent='En direct';});
video.addEventListener('waiting',()=>{if(!backupMode)status.textContent='Mise en mémoire tampon…';});
video.addEventListener('error',()=>{if(!backupMode&&video.getAttribute('src'))useBackup('Antenne web — interruption IPTV');});
document.getElementById('goLive').onclick=connect;
document.getElementById('useBackup').onclick=()=>useBackup('Antenne web — lecture du conducteur');
window.addEventListener('online',()=>{if(!backupMode)connect();});
window.addEventListener('pagehide',stop);
window.addEventListener('pageshow',e=>{if(e.persisted&&!backupMode)connect();});
connect();
