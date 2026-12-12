'use strict';
const $=id=>document.getElementById(id);
const mediaGroups={"Information":["JT","Flash info","Météo du Front","Reportage","Interview","Communiqué"],"Divertissement":["Émission","Jeu télévisé","Magazine","Talk-show","Humour"],"Musique":["Clip musical","Morceau audio","Concert","Variétés","Session DJ"],"Fiction":["Film","Téléfilm","Série","Dessin animé"],"Culture et sport":["Documentaire","Histoire","Découverte","Sport","Archives"],"Publicité":["Publicité","Autopromotion","Sponsoring"],"Continuité":["Générique d'ouverture","Générique de fermeture","Générique d'émission","Jingle","Bande-annonce","Interlude"],"Secours":["Programme de remplacement","Boucle d'attente","Autre"]};
const categories=Object.values(mediaGroups).flat();
const zone='Europe/Paris';
const dateFmt=new Intl.DateTimeFormat('fr-FR',{timeZone:zone,dateStyle:'short',timeStyle:'medium'});
const clockFmt=new Intl.DateTimeFormat('fr-FR',{timeZone:zone,hour:'2-digit',minute:'2-digit',second:'2-digit'});
const isoFmt=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
let liveProgram=null,editing=null,templates=[];
let csrf='',revision='',entries=[],media=[],dirty=false,authenticated=false,noticeTimer,clockDelta=0,pending=false;
function localInput(date){const p=Object.fromEntries(isoFmt.formatToParts(date).map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute+':'+p.second;}
function parisInstant(value){
  const wanted=value.length===16?value+':00':value;
  const naive=Date.parse(wanted+'Z');if(!Number.isFinite(naive))throw Error('Date invalide');
  const matches=[-2,-1,0,1,2].map(h=>naive+h*3600000).filter(t=>localInput(new Date(t))===wanted);
  if(matches.length!==1)throw Error(matches.length?'Heure ambiguë lors du changement d’heure : choisir une autre heure.':'Cette heure locale n’existe pas à Paris.');
  return new Date(matches[0]).toISOString();
}
function duration(s){if(s===null||s===undefined)return '—';const n=Math.round(s);return [Math.floor(n/3600),Math.floor(n/60)%60,n%60].map(x=>String(x).padStart(2,'0')).join(':');}
function notify(text,error=false){$('notice').textContent=text;$('notice').className=error?'error':'';$('notice').style.display='block';clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>$('notice').style.display='none',6500);}
function button(label,fn){const b=document.createElement('button');b.type='button';b.textContent=label;b.addEventListener('click',fn);return b;}
function cell(tr,value){const td=document.createElement('td');if(value instanceof Node)td.append(value);else td.textContent=value;tr.append(td);return td;}
function showLogin(){if($('operatorName'))$('operatorName').textContent='';authenticated=false;csrf='';$('workspace').hidden=true;$('login').hidden=false;$('logout').hidden=true;}
function showWorkspace(){authenticated=true;$('workspace').hidden=false;$('login').hidden=true;$('logout').hidden=false;}
async function api(action,options={}){
  const headers={'X-RTFA-Request':'regie',...(options.headers||{})};
  if(csrf)headers['X-CSRF-Token']=csrf;
  const res=await fetch('/api/regie?action='+encodeURIComponent(action)+(options.query?'&'+new URLSearchParams(options.query):''),{cache:'no-store',...options,headers});
  const data=await res.json().catch(()=>({error:'Réponse serveur illisible (HTTP '+res.status+')'}));
  if(!res.ok){if(res.status===401&&action!=='login')showLogin();const err=Error(data.error||'Erreur HTTP '+res.status);err.status=res.status;throw err;}
  return data;
}
function setDirty(value){dirty=value;$('dirty').textContent=value?'Modifications non publiées':'Conducteur synchronisé';$('publish').disabled=!value||pending;}
function renderEntries(){
  entries.sort((a,b)=>Date.parse(a.start)-Date.parse(b.start));renderTimeline();$('entries').replaceChildren();$('entryCount').textContent=entries.length;
  for(const [i,e] of entries.entries()){
    const tr=document.createElement('tr');cell(tr,dateFmt.format(new Date(e.start)));cell(tr,dateFmt.format(new Date(Date.parse(e.start)+e.duration*1000)));cell(tr,e.title);cell(tr,duration(e.duration));
    const td=cell(tr,'');td.append(button('Modifier',()=>{if(pending||timelineLocked(e)){if(timelineLocked(e))notify('Horaire protégé : recalculer la grille dans Traffic Studio',true);return;}if(editing&&editing!==e&&!confirm('Abandonner cette modification ?'))return; $('pick').value=e.file;$('start').value=localInput(new Date(e.start));$('title').value=e.title;$('duration').value=e.duration;$('entryOffset').value=e.offset||0;$('entryFade').value=e.fade||0;editing=e;$('entrySubmit').textContent='Enregistrer la modification';$('cancelEntry').hidden=false;$('title').focus();notify('Modifier les champs puis enregistrer.');}),button('Retirer',()=>{if(pending||timelineLocked(e)){if(timelineLocked(e))notify('Horaire protégé : recalculer la grille dans Traffic Studio',true);return;}if(editing===e)cancelEntryEdit();entries.splice(i,1);setDirty(true);renderEntries();}));
    $('entries').append(tr);
  }
  if(!entries.length){const tr=document.createElement('tr');const td=cell(tr,'Aucun programme planifié — la mire reste à l’antenne.');td.colSpan=5;$('entries').append(tr);}
  trafficViews();if(typeof playoutRender==='function')playoutRender();
}
function renderMedia(){
  const selected=$('pick').value;$('pick').replaceChildren();
  const blank=new Option('Sélectionner un média','');$('pick').add(blank);$('pick').add(new Option('Horloge analogique','@clock'));$('pick').add(new Option('Présentation quotidienne (modifier un bloc généré)','@guide'));
  for(const m of media)$('pick').add(new Option(m.title+' · '+duration(m.duration),m.file));
  if(media.some(m=>m.file===selected)||['@clock','@guide'].includes(selected))$('pick').value=selected;
  $('mediaCount').textContent=media.length;$('mediaList').replaceChildren();
  const term=$('filter').value.toLowerCase();
  for(const m of media.filter(m=>(m.title+' '+m.category+' '+m.file).toLowerCase().includes(term))){
    const tr=document.createElement('tr');cell(tr,m.title);cell(tr,m.category);cell(tr,duration(m.duration));cell(tr,(m.bytes/1048576).toFixed(1)+' Mio');const td=cell(tr,'');td.append(button('Fiche technique',()=>mediaTechnical(m)));
    td.append(button('Voir',()=>{const v=$('preview');v.hidden=false;v.src='/media/'+encodeURIComponent(m.file);v.play().catch(()=>{});}),button('Métadonnées',()=>{const f=$('metadata');f.hidden=false;for(const k of ['file','title','category','duration'])f.elements.namedItem(k).value=m[k]??'';}));
    td.append(button('Supprimer',()=>run(async()=>{if(!confirm('Supprimer définitivement ce média ?'))return;await api('delete',{method:'POST',body:new URLSearchParams({file:m.file})});await load({keepDraft:dirty});notify('Média supprimé');})));$('mediaList').append(tr);
  }
}
async function load({keepDraft=false}={}){
  const data=await api('state');csrf=data.csrf;media=data.media;
  templates=data.templates||[];renderTemplates();if(!keepDraft){resetTimelineHistory();cancelEntryEdit();entries=data.entries;revision=data.revision;setDirty(false);}
  clockDelta=data.serverTime*1000-Date.now();$('limit').textContent='Limite PHP : '+data.uploadLimit;
  previewLoadBrand(data.branding);showWorkspace();renderAccounts(data);renderMedia();if(typeof advertisingRender==='function')advertisingRender();renderEntries();renderOperations(data);renderStudio(data);trafficMedia();catalogueRender(data);identityPreviewLoad(data.branding);musicLoad();studioLoad(data);productionRender(data);if(typeof rerunFilters==='function')rerunFilters();playoutRender();if(!keepDraft&&typeof recoveryLoad==='function')recoveryLoad();
}
async function run(fn){if(pending)return;pending=true;$('publish').disabled=true;try{await fn();}catch(e){notify(e.message,true);}finally{pending=false;$('publish').disabled=!dirty;}}
$('loginForm').addEventListener('submit',e=>{e.preventDefault();run(async()=>{const f=e.currentTarget||$('loginForm');await api('login',{method:'POST',body:new FormData(f)});f.reset();await load();notify('Régie ouverte');});});
$('logout').onclick=()=>run(async()=>{if((dirty||editing)&&!confirm('Abandonner les modifications non publiées ?'))return;await api('logout',{method:'POST'});previewPause();resetTimelineHistory();cancelEntryEdit();setDirty(false);showLogin();});
$('refresh').onclick=()=>run(async()=>{if((dirty||editing)&&!confirm('Abandonner le brouillon local ?'))return;await load();notify('Conducteur actualisé');});
$('pick').onchange=()=>{const m=media.find(m=>m.file===$('pick').value);if(m){$('title').value=m.title;$('duration').value=m.duration??'';}};
$('start').value=localInput(new Date(Date.now()+300000));
$('chain').onclick=()=>{const end=Math.max(Date.now(),...entries.map(e=>Date.parse(e.start)+e.duration*1000));$('start').value=localInput(new Date(Math.ceil(end/1000)*1000));};
$('addEntry').onsubmit=e=>{e.preventDefault();if(pending)return;try{
  const entry={file:$('pick').value,title:$('title').value.trim(),start:parisInstant($('start').value),duration:Number($('duration').value),offset:Number($('entryOffset').value),fade:Number($('entryFade').value)};
  if(entry.file==='@guide'){if(editing?.file!=='@guide')throw Error('Créer la présentation depuis Traffic Studio');entry.lines=editing.lines;}if(!entry.title||!entry.file||!Number.isFinite(entry.duration)||entry.duration<=0||!Number.isFinite(entry.offset)||entry.offset<0||!Number.isFinite(entry.fade)||entry.fade<0||entry.fade>5||entry.fade*2>entry.duration)throw Error('Compléter les champs et vérifier le fondu');const selectedMedia=media.find(m=>m.file===entry.file);if(selectedMedia?.duration&&entry.offset+entry.duration>selectedMedia.duration+0.001)throw Error('Point de sortie au-delà de la durée du média');
  const start=Date.parse(entry.start),end=start+entry.duration*1000;
  if(entries.some(p=>p!==editing&&start<Date.parse(p.start)+p.duration*1000&&end>Date.parse(p.start)))throw Error('Chevauchement : le créneau est déjà occupé');
  if(editing){const i=entries.indexOf(editing);if(i<0)throw Error('Créneau modifié entre-temps');entries[i]=entry;}else entries.push(entry);cancelEntryEdit();setDirty(true);renderEntries();$('start').value=localInput(new Date(Math.ceil(end/1000)*1000));notify('Programme ajouté au brouillon');
}catch(err){notify(err.message,true);}};
$('publish').onclick=()=>run(async()=>{if(editing)throw Error('Terminer ou annuler la modification en cours');if(!dirty)return;const qc=playoutChecks();if(qc.errors.length)throw Error('Publication bloquée : '+qc.errors[0]);const direct=currentOperator.role==='director';if(!confirm((direct?'Publier ce conducteur sur La Première ? ':'Soumettre ce conducteur au directeur ? ')+qc.warnings.length+' avertissement(s).'))return;await api(direct?'schedule':'schedule-submit',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({entries,revision})});if(direct){await load();recoveryClear();}notify(direct?'Conducteur publié':'Conducteur soumis, hors antenne');});
$('filter').oninput=renderMedia;
for(const id of ['uploadCategory','editCategory']){for(const [group,list] of Object.entries(mediaGroups)){const g=document.createElement('optgroup');g.label=group;for(const c of list)g.append(new Option(c,c));$(id).append(g);}$(id).value='Autre';}
$('upload').elements.namedItem('media').onchange=e=>{
  const file=e.target.files[0];if(!file)return;const f=$('upload');if(!f.elements.namedItem('title').value)f.elements.namedItem('title').value=file.name.replace(/\.(webm|mp4|mkv|avi|mp3|wav|flac|ogg)$/i,'');
  if(e.target.files.length===1&&/\.avi$/i.test(file.name)){f.elements.namedItem('duration').value='';aviDuration(file).then(d=>{if(f.elements.namedItem('media').files[0]===file&&!f.elements.namedItem('duration').value)f.elements.namedItem('duration').value=d;}).catch(()=>{});return;}
  if(e.target.files.length>1){f.elements.namedItem('title').value='Import multiple';f.elements.namedItem('duration').value=1;return;}if(/\.(mp3|wav|flac|ogg)$/i.test(file.name))f.elements.namedItem('category').value='Morceau audio';const v=document.createElement(/\.(mp3|wav|flac|ogg)$/i.test(file.name)?'audio':'video');v.preload='metadata';const url=URL.createObjectURL(file);v.onloadedmetadata=()=>{if(Number.isFinite(v.duration))f.elements.namedItem('duration').value=Math.floor(v.duration*10)/10;URL.revokeObjectURL(url);};v.onerror=()=>URL.revokeObjectURL(url);v.src=url;
};

let activeUpload=null,stopUpload=false;
$('uploadCancel').onclick=()=>{stopUpload=true;};
function uploadPost(action,fields){return api(action,{method:'POST',body:fields instanceof FormData?fields:new URLSearchParams(fields)});}
async function aviDuration(file){
 const view=new DataView(await file.slice(0,1048576).arrayBuffer());
 const tag=p=>String.fromCharCode(...new Uint8Array(view.buffer,p,4));
 if(view.byteLength<12||tag(0)!=='RIFF'||tag(8)!=='AVI ')throw Error('AVI invalide : '+file.name);
 function scan(start,end,depth){for(let p=start;p+8<=end;){const n=view.getUint32(p+4,true),next=p+8+n+(n%2);if(tag(p)==='avih'&&n>=40&&p+28<=end){const d=view.getUint32(p+8,true)*view.getUint32(p+24,true)/1000000;if(d>=0.1&&d<=86400)return Math.floor(d*10)/10;}if(tag(p)==='LIST'&&n>=4&&p+12<=end&&tag(p+8)==='hdrl'&&depth===0){const d=scan(p+12,Math.min(p+8+n,end),1);if(d)return d;}if(next>end)break;p=next;}return 0;}
 const d=scan(12,view.byteLength,0);if(!d)throw Error('Durée AVI inconnue : '+file.name+' (saisir la durée manuellement ou convertir en MP4)');return d;
}
function batchDuration(file){if(/\.avi$/i.test(file.name))return aviDuration(file);return new Promise((resolve,reject)=>{const v=document.createElement(/\.(mp3|wav|flac|ogg)$/i.test(file.name)?'audio':'video'),url=URL.createObjectURL(file);let timer;const finish=(error)=>{clearTimeout(timer);const d=v.duration;v.removeAttribute('src');v.load();URL.revokeObjectURL(url);error||!Number.isFinite(d)?reject(Error('Durée illisible ou codec incompatible (convertir en MP4 si nécessaire) : '+file.name)):resolve(Math.floor(d*10)/10);};v.preload='metadata';v.onloadedmetadata=()=>finish(false);v.onerror=()=>finish(true);timer=setTimeout(()=>finish(true),15000);v.src=url;});}
$('upload').onsubmit=e=>{e.preventDefault();run(async()=>{
 const f=$('upload'),p=$('progress'),files=Array.from(f.elements.namedItem('media').files);if(!files.length)throw Error('Choisir des fichiers');stopUpload=false;let done=0;for(const file of files){if(stopUpload)break;const multi=files.length>1;const detected=multi||/\.mkv$/i.test(file.name)?await batchDuration(file):Number(f.elements.namedItem('duration').value);if(!Number.isFinite(detected)||detected<=0)throw Error('Durée illisible : '+file.name);
 if(!file||file.size<4||file.size>1073741824)throw Error('Choisir un média de 1 Gio maximum');
 // Fingerprint the selected file before using a locally stored resume token.
 const sample=await file.slice(0,65536).arrayBuffer(),tail=await file.slice(Math.max(0,file.size-65536)).arrayBuffer();
 const signature=new Uint8Array(sample.byteLength+tail.byteLength);signature.set(new Uint8Array(sample));signature.set(new Uint8Array(tail),sample.byteLength);
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',signature)),n=>n.toString(16).padStart(2,'0')).join('');
 const key='rtfa-upload:'+file.size+':'+hash;
 const format=file.name.split('.').pop().toLowerCase();if(!['webm','mp4','mkv','avi','mp3','wav','flac','ogg'].includes(format))throw Error('Format non accepté');
 const fields={format,title:multi?file.name.replace(/\.[^.]+$/,'').slice(0,200):f.elements.namedItem('title').value,category:multi&&/\.(mp3|wav|flac|ogg)$/i.test(file.name)?'Morceau audio':f.elements.namedItem('category').value,duration:String(detected),size:String(file.size)};
 let saved=null;try{saved=JSON.parse(localStorage.getItem(key));}catch{}
 p.hidden=false;p.value=0;$('uploadCancel').hidden=false;
 try{
  let state;
  if(saved&&saved.id&&JSON.stringify(saved.fields)===JSON.stringify(fields)){
   try{state=await uploadPost('upload-status',{id:saved.id});if(state.size!==file.size)throw Error('Taille différente');activeUpload=saved.id;}catch{activeUpload=null;}
  }
  if(!activeUpload){const d=await uploadPost('upload-begin',fields);activeUpload=d.id;state=d;try{localStorage.setItem(key,JSON.stringify({id:d.id,fields}));}catch{}}
  let offset=state.offset;
  while(offset<file.size&&!stopUpload){
   const form=new FormData();form.set('id',activeUpload);form.set('offset',String(offset));form.set('chunk',file.slice(offset,offset+524288),'chunk.bin');
   try{const d=await uploadPost('upload-chunk',form);offset=d.offset;}
   catch(err){if(!authenticated)throw err;const d=await uploadPost('upload-status',{id:activeUpload});if(d.offset<=offset)throw err;offset=d.offset;}
   p.value=100*offset/file.size;$('uploadStatus').textContent=(offset/1048576).toFixed(1)+' / '+(file.size/1048576).toFixed(1)+' Mio';
  }
  if(stopUpload){notify('Import suspendu : sélectionner le même fichier et les mêmes métadonnées pour reprendre.');return;}
  const finished=await uploadPost('upload-finish',{id:activeUpload});if(finished.processing==='pending')notify('Import reçu : préparation MP4 automatique en attente');try{localStorage.removeItem(key);}catch{}done++;$('uploadStatus').textContent=done+'/'+files.length+' importés';
 }finally{activeUpload=null;p.hidden=true;$('uploadCancel').hidden=true;}}
 if(done===files.length)f.reset();await load({keepDraft:dirty||!!editing});notify(done+'/'+files.length+' médias importés');
});};
$('metadata').onsubmit=e=>{e.preventDefault();run(async()=>{await api('metadata',{method:'POST',body:new FormData($('metadata'))});$('metadata').hidden=true;await load({keepDraft:dirty});notify('Métadonnées enregistrées');});};
$('cancelEdit').onclick=()=>$('metadata').hidden=true;
document.querySelectorAll('nav button').forEach(b=>b.onclick=()=>{document.querySelectorAll('nav button').forEach(n=>n.classList.toggle('selected',n===b));document.querySelectorAll('.tab').forEach(s=>s.hidden=s.id!==b.dataset.tab);if(b.dataset.tab==='monitor'&&!$('monitorFrame').getAttribute('src'))$('monitorFrame').src='/player.html?embed=1&monitor=1';});
window.addEventListener('beforeunload',e=>{if(dirty||editing){e.preventDefault();e.returnValue='';}});
async function monitor(){
  try{const r=await fetch('/api/antenne',{cache:'no-store'});if(!r.ok)throw Error();const d=await r.json();clockDelta=d.serverTime*1000-Date.now();const p=d.program;liveProgram=p;$('onair').textContent=p?'● EN DIFFUSION':d.mode==='mire'?'● MIRE FORCÉE':'● HORS ANTENNE';$('onair').classList.toggle('active',!!p);$('current').textContent=p?p.title:'Mire';
  const g=await fetch('/api/programmes',{cache:'no-store'});if(g.ok){const q=await g.json();const n=q.programmes.find(e=>Date.parse(e.start)>Date.now()+clockDelta);$('next').textContent=n?n.title+' · '+clockFmt.format(new Date(n.start)):'—';}
  }catch{$('onair').textContent='● ANTENNE INDISPONIBLE';$('onair').classList.remove('active');}
}
setInterval(()=>$('clock').textContent=clockFmt.format(new Date(Date.now()+clockDelta)),250);
setInterval(monitor,10000);monitor();
// Wait for the deferred workspace modules before restoring the operator session.
document.addEventListener('DOMContentLoaded',()=>{
 load().catch(e=>{showLogin();if(e.message!=='Connexion requise')notify(e.message,true);});
},{once:true});

function renderOperations(data){
  $('modeState').textContent=data.mode==='mire'?'Mode : mire forcée':data.mode==='manual'?'Mode : diffusion manuelle':'Mode : programmation automatique';
  $('forceMire').disabled=data.mode==='mire';$('resumeAuto').disabled=data.mode==='auto';
  $('storageState').textContent=(data.storageBytes/1073741824).toFixed(2)+' Gio de vidéos · '+media.length+' médias';
  const list=$('historyList');list.replaceChildren();
  for(const h of data.history){
    const row=document.createElement('div');row.className='historyRow';const label=document.createElement('span');label.textContent=dateFmt.format(new Date(h.at))+' · '+h.count+' programmes'+(h.actor?' · '+h.actor:'');
    row.append(label,button('Charger le brouillon',()=>run(async()=>{if((dirty||editing)&&!confirm('Remplacer le brouillon actuel ?'))return;const result=await api('history',{method:'POST',body:new URLSearchParams({id:h.id})});cancelEntryEdit();entries=result.entries;revision=result.revision;setDirty(true);renderEntries();document.querySelector('[data-tab="schedule"]').click();notify('Version historique chargée, non publiée');})));list.append(row);
  }
  if(!data.history.length)list.textContent='Aucune version précédente.';
}
for(const [id,mode,msg] of [['forceMire','mire','Interrompre la diffusion et afficher la mire ?'],['resumeAuto','auto','Reprendre le conducteur à son horaire réel ?']]){
  $(id).onclick=()=>run(async()=>{if(!confirm(msg))return;await api('mode',{method:'POST',body:new URLSearchParams({mode})});await load({keepDraft:dirty});await monitor();notify('Mode antenne mis à jour');});
}

function renderTimeline(){renderInteractiveTimeline();}
function renderStudio(data){
 const select=$('takeFile'),old=select.value;select.replaceChildren(new Option('Choisir un média',''));
 for(const m of media)if(m.duration>0)select.add(new Option(m.title,m.file));if(media.some(m=>m.file===old))select.value=old;
 $('guideAudioStatus').textContent=data.branding.guideAudio?'Musique publiée':'Aucune musique publiée';const brand=$('brandingForm');for(const [k,v] of Object.entries({guideColor:'#ffffff',guideAccent:'#f2d89b',clockColor:'#ebebeb',clockAccent:'#b53838',continuityBg:'#141b35',guideFont:'eurostile',clockStyle:'classic',guideSize:100,clockSize:85,guideVolume:80,clockVolume:55}))brand.elements.namedItem(k).value=data.branding[k]??v;for(const k of ['name','logo','ticker'])brand.elements.namedItem(k).value=data.branding[k]??'';brand.elements.namedItem('position').value=data.branding.position||'top-right';brand.elements.namedItem('width').value=data.branding.width||12;for(const [k,v] of Object.entries({mireAudio:'silent',mireFrequency:1000,mireRadio:'',mireVolume:15}))brand.elements.namedItem(k).value=data.branding[k]??v;for(const [id,key] of [['identityLogo','logoImage'],['identityMire','mireImage']]){const img=$(id),value=data.branding[key];img.hidden=!value;if(value)img.src='/api/identity/'+encodeURIComponent(value);else img.removeAttribute('src');}
 const list=$('newsList');list.replaceChildren();
 for(const n of Object.values(data.news).sort((a,b)=>b.updated.localeCompare(a.updated))){const row=document.createElement('div');row.className='historyRow';const label=document.createElement('span');label.textContent=n.kind+' · '+n.title+' · '+n.status;row.append(label,button('Ouvrir',()=>{for(const k of ['id','title','kind','status','script'])$('newsForm').elements.namedItem(k).value=n[k];}));list.append(row);}
 const audit=$('auditList');audit.replaceChildren();for(const n of data.audit){const row=document.createElement('div');row.className='historyRow';row.textContent=dateFmt.format(new Date(n.at))+' · '+(n.actor||'Ancien système')+' · '+n.event+' · '+n.detail;audit.append(row);}
}
$('takeFile').onchange=()=>{const m=media.find(m=>m.file===$('takeFile').value);if(!m)return;const f=$('takeForm');f.elements.namedItem('title').value=m.title;f.elements.namedItem('duration').value=m.duration;$('takePreview').src='/media/'+encodeURIComponent(m.file);};
$('takeForm').onsubmit=e=>{e.preventDefault();run(async()=>{if(!confirm('Interrompre le conducteur et diffuser ce média ?'))return;await api('take',{method:'POST',body:new FormData($('takeForm'))});await load({keepDraft:dirty});await monitor();notify('Média envoyé à l’antenne');});};
$('brandingForm').onsubmit=e=>{e.preventDefault();run(async()=>{const overlay=$('brandingForm').elements.namedItem('analogVideo').files[0];if(overlay&&overlay.size>209715200)throw Error('Vidéo de superposition limitée à 200 Mio');if(!confirm('Publier cet habillage sur l’antenne ?'))return;const form=new FormData($('brandingForm'));let id=null;try{if(overlay){form.delete('analogVideo');const begin=new FormData();begin.set('size',String(overlay.size));id=(await api('overlay-begin',{method:'POST',body:begin})).id;let offset=0;while(offset<overlay.size){const chunk=new FormData();chunk.set('id',id);chunk.set('offset',String(offset));chunk.set('chunk',overlay.slice(offset,offset+524288),'chunk.bin');const d=await api('overlay-chunk',{method:'POST',body:chunk});if(d.offset<=offset||d.offset>overlay.size)throw Error('Position d’import invalide');offset=d.offset;$('analogStatus').textContent='Import : '+Math.floor(100*offset/overlay.size)+' %';}form.set('analogUpload',id);}await api('branding',{method:'POST',body:form});}catch(err){if(id){const cancel=new FormData();cancel.set('id',id);await api('overlay-cancel',{method:'POST',body:cancel}).catch(()=>{});}throw err;}$('brandingForm').reset();await load({keepDraft:dirty||!!editing});notify('Habillage publié');});};
$('newsForm').onsubmit=e=>{e.preventDefault();run(async()=>{const d=await api('news-save',{method:'POST',body:new FormData($('newsForm'))});$('newsForm').elements.namedItem('id').value=d.id;await load({keepDraft:dirty});notify('Sujet enregistré');});};
$('newStory').onclick=()=>$('newsForm').reset();
$('prompter').onclick=()=>{const w=window.open('','_blank');if(!w){notify('Autoriser les fenêtres contextuelles',true);return;}w.opener=null;w.document.title='RTFA — Téléprompteur';const body=w.document.body;body.style.cssText='background:#000;color:#fff;font:42px/1.6 sans-serif;padding:7vw;white-space:pre-wrap';body.textContent=$('newsForm').elements.namedItem('script').value;};
setInterval(()=>{$('remaining').textContent=liveProgram?'Temps restant : '+duration(Math.max(0,liveProgram.end-(Date.now()+clockDelta)/1000)):'Hors programmes';},250);

function cancelEntryEdit(){editing=null;$('entryOffset').value=0;$('entryFade').value=0;$('entrySubmit').textContent='Ajouter';$('cancelEntry').hidden=true;}
$('cancelEntry').onclick=cancelEntryEdit;
$('sourceDay').value=localInput(new Date()).slice(0,10);
$('templateStart').value=localInput(new Date(Date.now()+300000));
function sourceEntries(){const day=$('sourceDay').value;const selected=entries.filter(e=>localInput(new Date(e.start)).slice(0,10)===day);if(!selected.length)throw Error('Aucun programme pour cette journée');return selected;}
function relative(items){const origin=Date.parse(items[0].start);return items.map(e=>({file:e.file,title:e.title,duration:e.duration,sourceOffset:e.offset||0,fade:e.fade||0,lines:e.lines||[],offset:(Date.parse(e.start)-origin)/1000}));}
function insertRelative(items){if(editing)throw Error('Terminer la modification en cours');const start=Date.parse(parisInstant($('templateStart').value));const next=items.map(e=>({file:e.file,title:e.title,duration:e.duration,offset:e.sourceOffset||0,fade:e.fade||0,lines:e.lines||[],start:new Date(start+e.offset*1000).toISOString()}));if(entries.length+next.length>5000)throw Error('Limite du conducteur');const all=[...entries,...next].sort((a,b)=>Date.parse(a.start)-Date.parse(b.start));for(let i=1;i<all.length;i++)if(Date.parse(all[i].start)<Date.parse(all[i-1].start)+all[i-1].duration*1000)throw Error('Chevauchement : aucun changement effectué');entries=all;setDirty(true);renderEntries();notify(next.length+' programmes ajoutés au brouillon');}
$('copyDay').onclick=()=>run(async()=>insertRelative(relative(sourceEntries())));
function renderTemplates(){const select=$('templatePick'),old=select.value;select.replaceChildren(new Option('Sélectionner un modèle',''));for(const t of templates)select.add(new Option(t.name+' · '+t.entries.length+' programmes',t.id));if(templates.some(t=>t.id===old))select.value=old;}
$('saveTemplate').onclick=()=>run(async()=>{const items=sourceEntries();const name=prompt('Nom du modèle de soirée');if(!name)return;await api('template-save',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,entries:items})});await load({keepDraft:dirty||!!editing});notify('Modèle enregistré');});
$('applyTemplate').onclick=()=>run(async()=>{const t=templates.find(t=>t.id===$('templatePick').value);if(!t)throw Error('Choisir un modèle');insertRelative(t.entries);});
$('deleteTemplate').onclick=()=>run(async()=>{const t=templates.find(t=>t.id===$('templatePick').value);if(!t||!confirm('Supprimer ce modèle ?'))return;await api('template-delete',{method:'POST',body:new URLSearchParams({id:t.id})});await load({keepDraft:dirty});notify('Modèle supprimé');});

let currentOperator=null;
function allowed(action){return !!currentOperator&&(currentOperator.rights.includes('*')||currentOperator.rights.includes(action));}
function renderAccounts(data){
 currentOperator=data.user;
 const rights=currentOperator.rights;
 const allowed=a=>rights.includes('*')||rights.includes(a);
 $('operatorName').textContent=currentOperator.name;
 $('profileInfo').textContent=currentOperator.name+' · '+currentOperator.role+(currentOperator.username?' · '+currentOperator.username:' · Mot de passe administré depuis le terminal');
 $('passwordForm').hidden=!currentOperator.username;
 $('publish').textContent=currentOperator.role==='director'?'Publier le conducteur':'Soumettre pour validation';
 const tabRights={reviews:'schedule',reruns:'schedule',advertising:'advertising-save',production:'production-save',catalogue:'catalogue-save',supervision:null,schedule:'schedule',library:'metadata',monitor:null,operations:'mode',newsroom:'news-save',identity:'branding',audit:'*',accounts:'*',profile:null};
 for(const b of document.querySelectorAll('nav button[data-tab]')){
  const right=tabRights[b.dataset.tab];b.hidden=b.dataset.tab==='broadcast'?!['director','operator','technician','programmer'].includes(currentOperator.role):b.dataset.tab==='supervision'?!['director','operator','technician'].includes(currentOperator.role):!!right&&!allowed(right);
 }
 const selected=document.querySelector('nav button.selected');if(selected?.hidden)document.querySelector('[data-tab="monitor"]').click();
 for(const el of $('takeForm').elements)el.disabled=!allowed('take');
 if(currentOperator.role==='journalist'){
  for(const opt of $('newsForm').elements.namedItem('status').options)opt.disabled=!['draft','review'].includes(opt.value);
 }else for(const opt of $('newsForm').elements.namedItem('status').options)opt.disabled=false;
 const list=$('accountList');list.replaceChildren();
 for(const u of data.accounts||[]){
  const row=document.createElement('div');row.className='historyRow';const label=document.createElement('span');label.textContent=u.name+' · '+u.username+' · '+u.role+' · '+(u.enabled?'Actif':'Désactivé');
  row.append(label,button('Modifier',()=>{const f=$('accountForm');for(const k of ['username','name','role'])f.elements.namedItem(k).value=u[k];f.elements.namedItem('password').value='';f.elements.namedItem('enabled').checked=u.enabled;f.elements.namedItem('username').readOnly=true;}));list.append(row);
 }
}
$('newAccount').onclick=()=>{$('accountForm').reset();$('accountForm').elements.namedItem('username').readOnly=false;};
$('accountForm').onsubmit=e=>{e.preventDefault();run(async()=>{if(!confirm('Enregistrer ce compte et ses droits ?'))return;await api('account-save',{method:'POST',body:new FormData($('accountForm'))});$('newAccount').click();await load({keepDraft:dirty||!!editing});notify('Compte enregistré');});};
$('passwordForm').onsubmit=e=>{e.preventDefault();run(async()=>{await api('password',{method:'POST',body:new FormData($('passwordForm'))});$('passwordForm').reset();showLogin();notify('Mot de passe modifié. Reconnecte-toi.');});};

let supervisionBusy=false;
async function supervision(){
 if(!authenticated||!currentOperator||!['director','operator','technician'].includes(currentOperator.role)||$('supervision').hidden||supervisionBusy)return;
 supervisionBusy=true;
 try{
  const d=await api('supervision'),a=d.audience,h=d.health;
  $('audConnected').textContent=a.connected;
  $('audPlaying').textContent=a.states.playing;
  $('audTrouble').textContent=a.states.buffering+a.states.error;
  $('audEmbed').textContent=a.sources.embed;
  const list=$('healthList');list.replaceChildren();
  for(const [k,v] of [['PHP',h.php],['Mode antenne',h.mode],['Programmes',h.scheduleCount],['Médias manquants',h.missingMedia.length?h.missingMedia.join(', '):'Aucun'],['Espace libre du système de fichiers',typeof h.diskFree==='number'?(h.diskFree/1073741824).toFixed(1)+' Gio':'Indisponible'],['Dernière sauvegarde',h.lastBackup?dateFmt.format(new Date(h.lastBackup*1000)):'Aucune'],['Version',h.release?.slice(0,12)||'Développement']]){
   const row=document.createElement('div');row.className='historyRow';row.textContent=k+' : '+v;list.append(row);
  }
  const canvas=$('audChart'),ctx=canvas.getContext('2d'),w=canvas.width,ht=canvas.height,history=a.history.filter(x=>x.at>=a.at-86400),peak=Math.max(1,...history.map(x=>x.connected),a.connected);
  ctx.clearRect(0,0,w,ht);ctx.fillStyle='#111a25';ctx.fillRect(0,0,w,ht);ctx.strokeStyle='#566477';ctx.fillStyle='#b9cddd';ctx.font='13px sans-serif';
  for(let i=0;i<=4;i++){const y=15+(ht-40)*i/4;ctx.beginPath();ctx.moveTo(45,y);ctx.lineTo(w-10,y);ctx.stroke();ctx.fillText(String(Math.round(peak*(1-i/4))),5,y+4);}
  ctx.strokeStyle='#d9b66b';ctx.lineWidth=2;ctx.beginPath();let last=null;for(const sample of history){const x=45+(w-55)*(sample.at-(a.at-86400))/86400,y=15+(ht-40)*(1-sample.connected/peak);if(last===null||sample.at-last>120)ctx.moveTo(x,y);else ctx.lineTo(x,y);last=sample.at;}ctx.stroke();
  $('audHistory').textContent=history.length+' échantillons sur 24 h · pic observé : '+Math.max(0,...history.map(x=>x.connected))+' · les périodes sans mesure restent vides.';
 }catch(e){notify(e.message,true);}finally{supervisionBusy=false;}
}
$('refreshSupervision').onclick=supervision;
document.querySelector('[data-tab="supervision"]').addEventListener('click',supervision);
setInterval(supervision,30000);
