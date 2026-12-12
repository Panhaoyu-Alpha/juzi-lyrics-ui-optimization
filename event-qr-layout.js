/* Direct manipulation of the existing host QR node; links and room state stay authoritative. */
(function(){
 'use strict';const card=document.querySelector('.qrBox'),qr=document.getElementById('qr');if(!card||!qr)return;
 const storageKey='juzi_eventQRLayout_v1';let saved={},mode='',layout=null,gesture=null,frame=0,lastParent=null;
 try{saved=JSON.parse(localStorage.getItem(storageKey)||'{}');if(!saved||typeof saved!=='object')saved={};}catch(e){console.warn('二维码布局偏好未读取',e.message);}
 const wrap=document.createElement('div');wrap.className='eventQRHandleFrame';qr.before(wrap);wrap.append(qr);
 for(const corner of ['nw','ne','sw','se']){const dot=document.createElement('button');dot.type='button';dot.className='eventQRResize';dot.dataset.corner=corner;dot.setAttribute('aria-label',({nw:'左上',ne:'右上',sw:'左下',se:'右下'})[corner]+'角等比缩放二维码');dot.title='拖动等比缩放；方向键微调大小';wrap.append(dot);}
 const tools=document.createElement('div');tools.className='eventQRLayoutTools';tools.innerHTML='<span class="eventQRDragLabel" title="拖动移动二维码">⠿ 拖动 · 拉角缩放</span><button type="button" class="eventQRReset" title="恢复默认位置和大小">归位</button>';card.prepend(tools);
 function bounds(){
  const stage=document.querySelector('.liveShakeStage:not([hidden])');if(stage){const r=stage.getBoundingClientRect(),toolbar=stage.querySelector('.lsToolbar'),t=toolbar?.getBoundingClientRect();return {left:r.left+10,top:r.top+8,right:r.right-10,bottom:Math.min(r.bottom-8,t?.height?t.top-8:r.bottom-8)};}
  return {left:10,top:8,right:innerWidth-10,bottom:innerHeight-8};
 }
 function limit(value){
  const b=bounds(),extra=Math.max(70,card.getBoundingClientRect().height-qr.getBoundingClientRect().height),maximum=Math.max(80,Math.min(900,b.right-b.left,b.bottom-b.top-extra)),minimum=Math.min(120,maximum);
  const size=Math.max(minimum,Math.min(maximum,value.size)),height=size+extra;
  return {size,x:Math.max(b.left,Math.min(b.right-size,value.x)),y:Math.max(b.top,Math.min(b.bottom-height,value.y))};
 }
 function paint(value){layout=limit(value);card.classList.add('eventQRFloat');card.style.setProperty('--event-qr-size',layout.size+'px');card.style.setProperty('--event-qr-x',layout.x+'px');card.style.setProperty('--event-qr-y',layout.y+'px');}
 function persist(){if(!layout)return;saved[mode]={x:layout.x/innerWidth,y:layout.y/innerHeight,size:layout.size/Math.min(innerWidth,innerHeight)};try{localStorage.setItem(storageKey,JSON.stringify(saved));}catch(e){console.warn('二维码布局偏好未保存',e.message);}}
 function fitDefault(){
  if(layout)return;const stage=card.closest('.liveShakeStage'),content=stage?.querySelector('.lsContent'),recent=stage?.querySelector('.lsRecent');let max=330;
  if(content&&content.offsetHeight){const extras=card.getBoundingClientRect().height-qr.getBoundingClientRect().height,rows=recent?.offsetHeight?recent.offsetHeight+14:0;max=Math.min(420,content.clientHeight-rows-extras-8,innerWidth*.35);}
  else max=Math.min(330,innerWidth*.72,innerHeight*.46);
  card.style.setProperty('--event-qr-default-size',Math.max(90,max)+'px');
 }
 function reset(){gesture=null;layout=null;delete saved[mode];try{localStorage.setItem(storageKey,JSON.stringify(saved));}catch(e){console.warn('二维码布局偏好未保存',e.message);}card.classList.remove('eventQRFloat','eventQREditing');for(const key of ['--event-qr-size','--event-qr-x','--event-qr-y'])card.style.removeProperty(key);fitDefault();}
 tools.querySelector('button').onclick=reset;tools.querySelector('button').addEventListener('pointerup',e=>{if(e.pointerType==='touch'||e.pointerType==='pen'){e.preventDefault();reset();}});
 function refresh(){frame=0;const next=document.getElementById('drawMode')?.value||'default',parent=card.parentElement,changed=mode!==next;if(changed){mode=next;layout=null;card.classList.remove('eventQRFloat');card.style.removeProperty('--event-qr-size');const stored=saved[mode];if(stored&&[stored.x,stored.y,stored.size].every(Number.isFinite))paint({x:stored.x*innerWidth,y:stored.y*innerHeight,size:stored.size*Math.min(innerWidth,innerHeight)});}
  lastParent=parent;if(layout)paint(layout);else fitDefault();
 }
 const schedule=()=>{if(!frame)frame=requestAnimationFrame(refresh);};
 function start(e){
  if(e.button!==undefined&&e.button!==0)return;const handle=e.target.closest('[data-corner]'),draggable=handle||e.target.closest('#qr,.eventQRDragLabel');if(!draggable)return;
  e.preventDefault();e.stopPropagation();const r=card.getBoundingClientRect(),q=qr.getBoundingClientRect();if(!layout)paint({x:r.left,y:r.top,size:q.width});
  gesture={id:e.pointerId,x:e.clientX,y:e.clientY,initial:{...layout},corner:handle?.dataset.corner};card.classList.add('eventQREditing');card.setPointerCapture(e.pointerId);
 }
 function move(e){if(!gesture||e.pointerId!==gesture.id)return;e.preventDefault();const {initial,corner}=gesture,dx=e.clientX-gesture.x,dy=e.clientY-gesture.y;
  if(!corner){paint({x:initial.x+dx,y:initial.y+dy,size:initial.size});return;}
  const sx=corner.includes('w')?-1:1,sy=corner.includes('n')?-1:1,delta=(sx*dx+sy*dy)/2,raw=limit({x:initial.x,y:initial.y,size:initial.size+delta}),change=raw.size-initial.size;
  paint({size:raw.size,x:initial.x+(sx<0?-change:0),y:initial.y+(sy<0?-change:0)});
 }
 function end(e){if(!gesture||gesture.id!==e.pointerId)return;gesture=null;card.classList.remove('eventQREditing');if(card.hasPointerCapture(e.pointerId))card.releasePointerCapture(e.pointerId);persist();}
 card.addEventListener('pointerdown',start);card.addEventListener('pointermove',move);card.addEventListener('pointerup',end);card.addEventListener('pointercancel',end);
 wrap.addEventListener('keydown',e=>{if(!e.target.matches('[data-corner]')||!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key))return;e.preventDefault();const r=card.getBoundingClientRect(),q=qr.getBoundingClientRect();paint({x:layout?.x??r.x,y:layout?.y??r.y,size:(layout?.size??q.width)+(['ArrowUp','ArrowRight'].includes(e.key)?8:-8)});persist();});
 window.addEventListener('resize',schedule);document.getElementById('drawMode')?.addEventListener('change',schedule);
 new MutationObserver(()=>{if(card.parentElement!==lastParent)schedule();}).observe(document.body,{childList:true,subtree:true});
 new MutationObserver(schedule).observe(document.body,{attributes:true,attributeFilter:['class']});
 schedule();window.JuziEventQRLayout={reset,inspect:()=>({mode,custom:!!layout,...layout})};
})();
