'use strict';
function musicBuild(pool,options,random=Math.random){
 const {start,seconds,title,intro,outro,fade,order='random',repeat=false}=options;
 if(!Number.isFinite(start)||start%1000!==0||!Number.isInteger(seconds)||seconds<60||seconds>21600||typeof title!=='string'||!title.trim()||title.length>160||!Number.isFinite(fade)||fade<0||fade>5)throw Error('Paramètres musicaux invalides');
 const valid=m=>m&&/^[a-zA-Z0-9_-]+\.(mp4|webm|mkv|mp3|wav|flac|ogg)$/.test(m.file)&&Number.isFinite(Number(m.duration))&&m.duration>=1;
 if((intro&&!valid(intro))||(outro&&!valid(outro)))throw Error('Générique invalide');
 const candidates=[...new Map(pool.filter(valid).filter(m=>m.file!==intro?.file&&m.file!==outro?.file).map(m=>[m.file,m])).values()];
 if(order==='alphabetical')candidates.sort((a,b)=>a.title.localeCompare(b.title,'fr'));else if(order==='random')for(let i=candidates.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[candidates[i],candidates[j]]=[candidates[j],candidates[i]];}
 let cursor=start,budget=seconds-Math.ceil(intro?.duration||0)-Math.ceil(outro?.duration||0),tracks=0;
 if(budget<1)throw Error('Les génériques occupent tout le créneau');
 const result=[];
 function add(m,kind){const len=Math.ceil(m.duration*1000)/1000;const actual=Math.floor(len);if(actual<1)return;result.push({title:(title+' — '+kind+' : '+m.title).slice(0,200),file:m.file,start:new Date(cursor).toISOString(),duration:actual,fade:Math.min(fade,actual/2)});cursor+=actual*1000;}
 if(intro)add(intro,'Ouverture');
 for(const m of candidates){const len=Math.ceil(m.duration);if(len>budget)continue;add(m,'Musique');budget-=len;tracks++;}
 if(repeat&&tracks){let last=result.at(-1)?.file;while(budget>=1&&result.length<5000){const fit=candidates.filter(m=>Math.ceil(m.duration)<=budget);if(!fit.length)break;const choices=fit.filter(m=>m.file!==last);const pool=choices.length?choices:fit;const m=order==='random'?pool[Math.floor(random()*pool.length)]:pool[0];add(m,'Musique');budget-=Math.ceil(m.duration);last=m.file;tracks++;}}
 if(!tracks)throw Error('Aucun morceau entier ne tient dans le créneau');
 if(outro)add(outro,'Fermeture');
 return {entries:result,tracks,remaining:seconds-(cursor-start)/1000};
}
let musicSelection=new Set(),musicGenerated=null;
function musicVisible(){const q=norm($('musicFilter').value);return media.filter(m=>Number(m.duration)>=1&&($('musicCategory').value===''||m.category===$('musicCategory').value)&&norm(m.title+' '+m.category).includes(q));}
function musicRender(){const root=$('musicTracks');root.replaceChildren();for(const m of musicVisible()){const label=document.createElement('label'),check=document.createElement('input');check.type='checkbox';check.checked=musicSelection.has(m.file);check.onchange=()=>{if(check.checked)musicSelection.add(m.file);else musicSelection.delete(m.file);musicGenerated=null;};label.append(check,document.createTextNode(m.title+' · '+duration(m.duration)));root.append(label);}}
function musicLoad(){for(const id of ['musicIntro','musicOutro']){const el=$(id),old=el.value;el.replaceChildren(new Option('Aucun',''));for(const m of media.filter(m=>Number(m.duration)>=1))el.add(new Option(m.title,m.file));el.value=old;}if(!$('musicStart').value)$('musicStart').value=localInput(new Date(entries[0]?.start||Date.now()));musicRender();}
$('musicFilter').oninput=musicRender;$('musicCategory').onchange=musicRender;
$('musicAll').onclick=()=>{for(const m of musicVisible())musicSelection.add(m.file);musicGenerated=null;musicRender();};
$('musicNone').onclick=()=>{musicSelection.clear();musicGenerated=null;musicRender();};
for(const id of ['musicTitle','musicStart','musicDuration','musicIntro','musicOutro','musicFade','musicOrder','musicRepeat'])$(id).addEventListener('change',()=>musicGenerated=null);
$('musicGenerate').onclick=()=>{try{musicGenerated=musicBuild(media.filter(m=>musicSelection.has(m.file)),{start:Date.parse(parisInstant($('musicStart').value)),seconds:Number($('musicDuration').value)*60,title:$('musicTitle').value.trim(),intro:media.find(m=>m.file===$('musicIntro').value),outro:media.find(m=>m.file===$('musicOutro').value),fade:Number($('musicFade').value),order:$('musicOrder').value,repeat:$('musicRepeat').checked});$('musicResult').replaceChildren();for(const e of musicGenerated.entries){const li=document.createElement('li');li.textContent=clockFmt.format(new Date(e.start))+' · '+e.title+' · '+duration(e.duration);$('musicResult').append(li);}$('musicReport').textContent=musicGenerated.tracks+' morceaux, '+duration(musicGenerated.remaining)+' restant dans le créneau.';}catch(e){musicGenerated=null;notify(e.message,true);}};
$('musicApply').onclick=()=>{try{if(!timelineCanEdit()||!musicGenerated)throw Error('Générer une émission avant insertion');const next=[...entries,...musicGenerated.entries].sort((a,b)=>Date.parse(a.start)-Date.parse(b.start));if(next.length>5000)throw Error('Conducteur trop volumineux');for(let i=1;i<next.length;i++)if(Date.parse(next[i].start)<Date.parse(next[i-1].start)+next[i-1].duration*1000)throw Error('Conflit avec un bloc existant');timelineCommit(next);musicGenerated=null;notify('Émission musicale ajoutée au brouillon');}catch(e){notify(e.message,true);}};
