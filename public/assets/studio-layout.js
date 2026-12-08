'use strict';
(()=>{
 const desk=$('studioDesk'),workspace=desk.querySelector('.studioWorkspace');
 const defaults={left:220,right:220,track:70,bin:true,inspector:true};
 let layout={...defaults};
 try{const saved=JSON.parse(localStorage.getItem('rtfa-studio-layout-v1')||'{}');for(const key of ['left','right','track'])if(Number.isFinite(saved[key]))layout[key]=saved[key];for(const key of ['bin','inspector'])if(typeof saved[key]==='boolean')layout[key]=saved[key];}catch{}
 const clamp=(n,min,max)=>Math.round(Math.max(min,Math.min(max,n)));
 function apply(save=true){
  layout.left=clamp(layout.left,140,420);layout.right=clamp(layout.right,160,420);layout.track=clamp(layout.track,42,110);
  desk.style.setProperty('--studio-left',layout.left+'px');desk.style.setProperty('--studio-right',layout.right+'px');desk.style.setProperty('--studio-track',layout.track+'px');
  desk.classList.toggle('no-bin',!layout.bin);desk.classList.toggle('no-inspector',!layout.inspector);
  $('studioToggleBin').setAttribute('aria-pressed',String(layout.bin));$('studioToggleInspector').setAttribute('aria-pressed',String(layout.inspector));
  for(const [id,key,min,max] of [['studioLeftDivider','left',140,420],['studioRightDivider','right',160,420],['studioTimelineDivider','track',42,110]]){const el=$(id);el.setAttribute('aria-valuemin',min);el.setAttribute('aria-valuemax',max);el.setAttribute('aria-valuenow',layout[key]);}
  if(save)try{localStorage.setItem('rtfa-studio-layout-v1',JSON.stringify(layout));}catch{}
 }
 function bind(id,key,sign,vertical=false){
  const el=$(id);let origin=null;
  el.addEventListener('pointerdown',e=>{if(e.button!==0)return;e.preventDefault();origin={at:vertical?e.clientY:e.clientX,value:layout[key]};el.setPointerCapture(e.pointerId);});
  el.addEventListener('pointermove',e=>{if(!origin||!el.hasPointerCapture(e.pointerId))return;layout[key]=origin.value+sign*((vertical?e.clientY:e.clientX)-origin.at)/(vertical?5:1);apply(false);});
  const end=()=>{if(origin){origin=null;apply();if(authenticated)renderInteractiveTimeline();}};
  el.addEventListener('pointerup',end);el.addEventListener('pointercancel',end);el.addEventListener('lostpointercapture',end);
  el.addEventListener('keydown',e=>{const delta=vertical?(e.key==='ArrowDown'?1:e.key==='ArrowUp'?-1:0):(e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0);if(!delta)return;e.preventDefault();layout[key]+=sign*delta*(vertical?4:20);apply();if(authenticated)renderInteractiveTimeline();});
 }
 bind('studioLeftDivider','left',1);bind('studioRightDivider','right',-1);bind('studioTimelineDivider','track',1,true);
 $('studioToggleBin').onclick=()=>{layout.bin=!layout.bin;apply();renderInteractiveTimeline();};
 $('studioToggleInspector').onclick=()=>{layout.inspector=!layout.inspector;apply();renderInteractiveTimeline();};
 $('studioResetLayout').onclick=()=>{layout={...defaults};apply();renderInteractiveTimeline();};
 function focus(on){desk.classList.toggle('studio-focused',on);document.body.classList.toggle('studio-focus-active',on);$('studioFocus').textContent=on?'Quitter le mode montage':'Mode montage';$('studioFocus').setAttribute('aria-pressed',String(on));requestAnimationFrame(()=>{if(authenticated)renderInteractiveTimeline();});}
 $('studioFocus').onclick=()=>focus(!desk.classList.contains('studio-focused'));
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&desk.classList.contains('studio-focused')&&!document.fullscreenElement)focus(false);});
 document.querySelectorAll('nav button').forEach(b=>b.addEventListener('click',()=>focus(false)));
 let previousWidth=0;const observer=new ResizeObserver(()=>{const w=desk.clientWidth;if(w&&w!==previousWidth){previousWidth=w;if(authenticated)renderInteractiveTimeline();}});observer.observe(desk);
 apply(false);
})();
