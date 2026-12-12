/* Shared lyric double-click / double-tap recognizer; a swipe is never a tap. */
(function(){
 'use strict';
 window.JuziLyricCueSeek={bind(root,{selector,resolve,onSeek,enabled=()=>true}){
  let contact=null,previous=null,lastCommit=null;
  const point=e=>e.changedTouches?.[0]||e;
  function cue(target){const row=target?.closest?.(selector);if(!row||!root.contains(row))return null;const data=resolve(row);return data&&Number.isFinite(data.position)&&data.position>=0?{row,...data}:null;}
  const same=(a,b)=>a&&b&&a.row===b.row&&a.version===b.version&&a.position===b.position;
  function commit(e,item){
   e.stopPropagation();if(e.cancelable)e.preventDefault();
   if(!enabled()||!item)return;
   const now=performance.now();if(e.type==='dblclick'&&lastCommit?.touch&&same(item,lastCommit)&&now-lastCommit.at<500)return;
   if(onSeek(item.position)===false)return;
   lastCommit={...item,at:now,touch:e.type==='pointerup'||e.type==='touchend'};previous=null;
   item.row.classList.add('is-seek-target');setTimeout(()=>item.row.classList.remove('is-seek-target'),220);
  }
  function down(e){
   if(e.isPrimary===false||e.touches?.length>1){contact=null;previous=null;return;}
   if(e.pointerType==='mouse'||e.button>0)return;
   const item=cue(e.target),p=point(e);contact=item?{...item,x:p.clientX,y:p.clientY,top:root.scrollTop,at:performance.now(),moved:false}:null;
  }
  function move(e){if(!contact)return;const p=point(e);if(Math.hypot(p.clientX-contact.x,p.clientY-contact.y)>10){contact.moved=true;previous=null;}}
  function up(e){
   const start=contact;contact=null;if(!start)return;
   const p=point(e),item=cue(e.target),now=performance.now();
   if(start.moved||Math.hypot(p.clientX-start.x,p.clientY-start.y)>10||Math.abs(root.scrollTop-start.top)>8||now-start.at>350||!same(start,item)||!enabled()){previous=null;return;}
   if(same(previous,item)&&now-previous.at<=330&&Math.hypot(p.clientX-previous.x,p.clientY-previous.y)<28){commit(e,item);return;}
   previous={...item,x:p.clientX,y:p.clientY,at:now};
  }
  const cancel=()=>{contact=null;previous=null;};
  if(window.PointerEvent){root.addEventListener('pointerdown',down,{passive:true});root.addEventListener('pointermove',move,{passive:true});root.addEventListener('pointerup',up);root.addEventListener('pointercancel',cancel,{passive:true});}
  else{root.addEventListener('touchstart',down,{passive:true});root.addEventListener('touchmove',move,{passive:true});root.addEventListener('touchend',up);root.addEventListener('touchcancel',cancel,{passive:true});}
  root.addEventListener('scroll',()=>{if(contact&&Math.abs(root.scrollTop-contact.top)>8){contact.moved=true;previous=null;}},{passive:true});
  root.addEventListener('dblclick',e=>{const item=cue(e.target);if(item)commit(e,item);});
  root.addEventListener('keydown',e=>{if(e.repeat||!['Enter',' '].includes(e.key))return;const item=cue(e.target);if(item)commit(e,item);});
 },autoFollow(root,{isBrowsing,onReturn,delay=2000}){
  let timer=0,held=false;
  const clear=()=>{clearTimeout(timer);timer=0;};
  function activity(){clear();if(!held&&isBrowsing())timer=setTimeout(()=>{timer=0;if(!held&&isBrowsing())onReturn();},delay);}
  function down(){held=true;clear();}
  function up(){held=false;activity();}
  if(window.PointerEvent){root.addEventListener('pointerdown',down,{passive:true});root.addEventListener('pointerup',up,{passive:true});root.addEventListener('pointercancel',up,{passive:true});window.addEventListener('pointerup',up,{passive:true});window.addEventListener('pointercancel',up,{passive:true});}
  else{root.addEventListener('touchstart',down,{passive:true});root.addEventListener('touchend',up,{passive:true});root.addEventListener('touchcancel',up,{passive:true});root.addEventListener('mousedown',down,{passive:true});window.addEventListener('mouseup',up,{passive:true});}
  root.addEventListener('scroll',activity,{passive:true});root.addEventListener('wheel',activity,{passive:true});root.addEventListener('keydown',activity);
  window.addEventListener('pagehide',clear,{passive:true});
  return {activity,clear};
 }};
})();
