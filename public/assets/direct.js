'use strict';
const video=document.getElementById('liveVideo'),status=document.getElementById('liveStatus'),backup=document.getElementById('backup'),url='/live/index.m3u8';
const embedded=new URLSearchParams(location.search).get('embed')==='1';document.body.classList.toggle('embed',embedded);
let hls=null,timer=null,generation=0,attempt=0,backupMode=false;
function stop(){generation++;clearTimeout(timer);if(hls){hls.destroy();hls=null;}video.pause();video.removeAttribute('src');video.load();}
function fail(message){if(backupMode)return;status.textContent=message+' — reconnexion automatique';clearTimeout(timer);timer=setTimeout(connect,Math.min(30000,2000*2**Math.min(attempt++,4)));}
function connect(){
 stop();backupMode=false;backup.hidden=true;backup.removeAttribute('src');video.hidden=false;status.textContent='Connexion au direct…';const g=generation;
 if(video.canPlayType('application/vnd.apple.mpegurl')){video.src=url;video.load();}
 else if(window.Hls?.isSupported()){hls=new Hls({enableWorker:false,liveSyncDurationCount:3,liveMaxLatencyDurationCount:7});hls.on(Hls.Events.ERROR,(_,data)=>{if(g===generation&&data.fatal)fail('Flux momentanément indisponible');});hls.loadSource(url);hls.attachMedia(video);}
 else{status.textContent='HLS non pris en charge par ce navigateur. Utiliser le lecteur de secours.';return;}
 video.play().catch(()=>{if(g===generation)status.textContent='Toucher Lecture pour démarrer le direct';});
}
video.addEventListener('playing',()=>{attempt=0;clearTimeout(timer);status.textContent='En direct';});
video.addEventListener('waiting',()=>{if(!backupMode)status.textContent='Mise en mémoire tampon…';});
video.addEventListener('error',()=>{if(!backupMode&&video.getAttribute('src'))fail('Flux momentanément indisponible');});
document.getElementById('goLive').onclick=()=>{attempt=0;connect();};
document.getElementById('useBackup').onclick=()=>{backupMode=true;stop();video.hidden=true;backup.hidden=false;backup.src='/player.html?embed=1';status.textContent='Lecteur de secours — diffusion programmée';};
window.addEventListener('online',()=>{if(!backupMode)connect();});
window.addEventListener('pagehide',stop);
window.addEventListener('pageshow',e=>{if(e.persisted&&!backupMode)connect();});
connect();
