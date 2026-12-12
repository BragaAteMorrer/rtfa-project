'use strict';
let recoveryBaseline='',recoveryKey='',recoveryLast='',recoveryMuted=false;
function recoverySnapshot(){return {version:1,revision,projectId:studioProjectId,projectRevision:studioOpenedRevision,name:$('planningName').value,slots:trafficDraft,entries,settings:studioSettings(),day:timelineDay};}
function recoveryStorage(){return 'rtfa-draft-v1:'+encodeURIComponent(currentOperator?.username||'principal');}
function recoveryRead(){try{const raw=localStorage.getItem(recoveryKey);return raw?JSON.parse(raw):null;}catch{return null;}}
function recoveryStatus(message){$('recoveryStatus').textContent=message;}
function recoveryLoad(){
 if(!allowed('schedule'))return;
 recoveryKey=recoveryStorage();
 recoveryBaseline=JSON.stringify(recoverySnapshot());recoveryLast=recoveryBaseline;
 const saved=recoveryRead();
 $('recoveryRestore').hidden=!saved;$('recoveryDiscard').hidden=!saved;
 recoveryStatus(saved?'Brouillon local récupérable · '+dateFmt.format(new Date(saved.savedAt)):'Sauvegarde de secours locale activée');
}
function recoverySave(){
 if(!authenticated||!allowed('schedule')||pending||recoveryMuted||!recoveryKey)return;
 const snapshot=recoverySnapshot(),raw=JSON.stringify(snapshot);
 if(raw===recoveryLast||raw===recoveryBaseline)return;
 // Do not overwrite an older recovery until the operator explicitly resolves it.
 if(!$('recoveryRestore').hidden)return;
 try{localStorage.setItem(recoveryKey,JSON.stringify({...snapshot,savedAt:Date.now()}));recoveryLast=raw;recoveryStatus('Secours local enregistré à '+clockFmt.format(new Date()));}catch{recoveryStatus('Sauvegarde locale indisponible : enregistrer le projet sur le serveur.');}
}
function recoveryClear(){
 if(!recoveryKey)return;
 try{localStorage.removeItem(recoveryKey);}catch{}
 $('recoveryRestore').hidden=true;$('recoveryDiscard').hidden=true;
 recoveryBaseline=JSON.stringify(recoverySnapshot());recoveryLast=recoveryBaseline;recoveryStatus('Sauvegarde de secours locale activée');
}
$('recoveryRestore').onclick=()=>run(async()=>{
 if(!allowed('schedule'))return;
 const s=recoveryRead();if(!s||s.version!==1||!Array.isArray(s.entries)||!Array.isArray(s.slots)||s.entries.length>5000||s.slots.length>5000)throw Error('Brouillon local invalide');
 if(s.revision!==revision)throw Error('Le conducteur publié a changé : conserver le brouillon local et ouvrir le projet serveur correspondant. Récupération automatique bloquée.');
 if(!confirm('Restaurer la sauvegarde locale sans modifier l’antenne ?'))return;
 recoveryMuted=true;
 try{entries=structuredClone(s.entries);trafficDraft=structuredClone(s.slots);studioProjectId=s.projectId||'';studioOpenedRevision=s.projectRevision||'';$('planningPick').value=studioProjectId;$('planningName').value=s.name||'';studioApplySettings(s.settings||{});timelineDay=s.day||'';resetTimelineHistory();cancelEntryEdit();setDirty(true);trafficRender();renderEntries();$('recoveryRestore').hidden=true;$('recoveryDiscard').hidden=true;recoveryLast=JSON.stringify(recoverySnapshot());recoveryStatus('Brouillon restauré — non publié.');}finally{recoveryMuted=false;}
});
$('recoveryDiscard').onclick=()=>{if(confirm('Supprimer la sauvegarde locale de secours ?'))recoveryClear();};
setInterval(recoverySave,5000);
window.addEventListener('pagehide',recoverySave);
