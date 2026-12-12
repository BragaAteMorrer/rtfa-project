'use strict';
async function reviewsRefresh(){
 const d=await api('schedule-reviews'),root=$('reviewList');root.replaceChildren();$('reviewDetail').replaceChildren();
 for(const r of d.reviews){const row=document.createElement('div');row.className='historyRow';const label=document.createElement('span');label.textContent=r.at+' · '+r.actor+' · '+r.count+' programmes · '+r.status;row.append(label);
 if(currentOperator.role==='director'&&r.status==='pending')row.append(button('Examiner',()=>run(async()=>{
 const result=await api('schedule-review-detail',{query:{id:r.id}});const detail=$('reviewDetail');detail.replaceChildren();const title=document.createElement('h3');title.textContent='Conducteur soumis par '+r.actor;detail.append(title);
 const list=document.createElement('ol');for(const e of result.review.entries){const li=document.createElement('li');li.textContent=dateFmt.format(new Date(e.start))+' · '+e.title+' · '+duration(e.duration)+' · '+e.file;list.append(li);}detail.append(list);
 for(const [action,label] of [['schedule-approve','Approuver et publier'],['schedule-reject','Refuser']])detail.append(button(label,()=>run(async()=>{if(!confirm(label+' ?'))return;await api(action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:r.id})});await reviewsRefresh();notify('Décision enregistrée');})));
 })));root.append(row);}
 if(!d.reviews.length)root.textContent='Aucune demande.';
}
$('reviewRefresh').onclick=()=>run(reviewsRefresh);
document.querySelector('[data-tab="reviews"]').addEventListener('click',()=>run(reviewsRefresh));
