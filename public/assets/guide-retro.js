'use strict';
// Same normalized timeline as tools/broadcast-continuity.py.
function rtfaGuideState(elapsed,length,total){
 const t=Math.max(0,Math.min(1,elapsed/Math.max(1,length)));
 const clamp=x=>Math.max(0,Math.min(1,x));
 const smooth=x=>{x=clamp(x);return x*x*(3-2*x);};
 const move=smooth((t-.18)/.12),out=smooth((t-.74)/.12);
 const corner=move*(1-out),pages=Math.max(1,Math.ceil(total/7));
 const progress=clamp((t-.32)/.39)*pages;
 const page=Math.min(pages-1,Math.floor(progress)),n=Math.min(7,Math.max(0,total-page*7));
 const local=progress-page;
 return {corner,logoOpacity:smooth(t/.07)*(1-smooth((t-.97)/.03)),heading:move*(1-out),page,count:n?Math.min(n,Math.floor(local*n*1.6)+1):0,rowsOpacity:smooth((t-.30)/.04)*(1-smooth((t-.71)/.04)),outro:smooth((t-.85)/.05)*(1-smooth((t-.97)/.03))};
}
if(typeof module!=='undefined')module.exports={rtfaGuideState};
