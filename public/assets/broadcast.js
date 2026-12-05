'use strict';
const broadcastLabels={unprepared:'Aucune fenêtre HLS préparée',stale:'Conducteur modifié — nouvelle préparation nécessaire',suspended:'Flux suspendu par une intervention antenne',scheduled:'Fenêtre prête — en attente de son heure de début',expired:'Fenêtre terminée',warming:'Initialisation de la playlist',ready:'Fenêtre HLS active'};
async function broadcastRefresh(){
 try{const d=await api('broadcast-status');$('broadcastState').textContent=broadcastLabels[d.state]||'État inconnu';$('broadcastWindow').textContent=d.start?dateFmt.format(new Date(d.start*1000))+' → '+dateFmt.format(new Date(d.end*1000))+' · '+d.segments+' segments':'';}
 catch(e){$('broadcastState').textContent=e.message;}
}
$('broadcastRefresh').onclick=broadcastRefresh;
$('broadcastCopy').onclick=async()=>{try{await navigator.clipboard.writeText($('broadcastUrl').value);notify('Lien copié');}catch{$('broadcastUrl').select();notify('Sélection du lien : Ctrl+C');}};
$('broadcastStart').value=localInput(new Date(Math.ceil(Date.now()/60000)*60000+1800000));
$('broadcastCommand').onclick=()=>{try{
 const iso=parisInstant($('broadcastStart').value),hours=Number($('broadcastHours').value);
 if(!Number.isFinite(hours)||hours<.1||hours>24)throw Error('Durée entre 0,1 et 24 heures');
 $('broadcastCommandText').value='python tools/broadcast-sync.py --host kapi9449@chips.o2switch.net --start "'+iso+'" --hours '+hours+' --mire mire.png'+($('broadcastStatic').checked?' --allow-static-continuity':'');
}catch(e){notify(e.message,true);}};
document.querySelector('[data-tab="broadcast"]').addEventListener('click',broadcastRefresh);
setInterval(()=>{if(authenticated&&!$('broadcast').hidden)broadcastRefresh();},15000);
