(function(root){
 'use strict';
 const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
 let measurer;const textCache=new Map(),PADDING=3;
 function textLayout(element,aspect=16/9){
  if(!measurer){measurer=document.createElement('div');measurer.setAttribute('aria-hidden','true');measurer.style.cssText='all:initial;position:fixed;left:-20000px;top:0;visibility:hidden;pointer-events:none;display:block;width:max-content;white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.15;letter-spacing:normal;padding:0;border:0;';document.body.append(measurer);}
  const wrapWidth=Math.max(8,Math.min(1274,(element.wrapW||element.w||.45)*1280));
  const key=JSON.stringify([element.text,element.font,element.fontWeight,element.fontSize,wrapWidth]);let measured=textCache.get(key);
  if(!measured){measurer.style.maxWidth=wrapWidth+'px';measurer.style.fontFamily=element.font||'system-ui';measurer.style.fontWeight=String(element.fontWeight||400);measurer.style.fontSize=(element.fontSize||40)+'px';measurer.textContent=element.text||'\u200b';const box=measurer.getBoundingClientRect(),range=document.createRange();range.selectNodeContents(measurer);const ink=range.getBoundingClientRect();measured={width:Math.max(1,ink.width),height:Math.max(1,ink.height),offsetX:ink.left-box.left,offsetY:ink.top-box.top,wrapWidth,padding:PADDING};range.detach();textCache.set(key,measured);if(textCache.size>512)textCache.delete(textCache.keys().next().value);}
  return {...measured,w:(measured.width+PADDING*2)/1280,h:(measured.height+PADDING*2)*aspect/1280};
 }
 function clearTextCache(){textCache.clear();}
 function fontSize(start,w,h){return clamp(Math.round((start.fontSize||40)*Math.sqrt(w/start.w*h/start.h)),12,160);}
 function resize(start,edge,dx,dy,aspect=1){
  let x=start.x,y=start.y,w=start.w,h=start.h;
  if(edge.length===2){
   const east=edge.includes('e'),south=edge.includes('s');
   const fixedX=east?x:x+w,fixedY=south?y:y+h;
   const pw=w*aspect,ph=h;
   const proposed=1+(pw*(east?dx:-dx)*aspect+ph*(south?dy:-dy))/(pw*pw+ph*ph);
   const minimum=start.type==='text'?.001:.03;
   const min=Math.max(minimum/w,minimum/h),max=Math.min((east?1-fixedX:fixedX)/w,(south?1-fixedY:fixedY)/h);
   const scale=clamp(proposed,Math.min(min,max),max);w*=scale;h*=scale;
   x=east?fixedX:fixedX-w;y=south?fixedY:fixedY-h;
  }else{
   if(edge==='e')w=clamp(w+dx,.03,1-x);
   if(edge==='w'){const right=x+w;w=clamp(w-dx,.03,right);x=right-w;}
   if(edge==='s')h=clamp(h+dy,.03,1-y);
   if(edge==='n'){const bottom=y+h;h=clamp(h-dy,.03,bottom);y=bottom-h;}
  }
  const patch={x,y,w,h};if(start.type==='text')patch.fontSize=fontSize(start,w,h);return patch;
 }
 const api={resize,fontSize,textLayout,clearTextCache};if(typeof module==='object'&&module.exports)module.exports=api;else root.JuziStageGeometry=api;
})(typeof globalThis!=='undefined'?globalThis:this);
