(function(){
 'use strict';
 const track=document.getElementById('lyricsTrack'),view=document.querySelector('.lyricsViewport');
 if(!track||!view||window.JuziMediaHost?.remote)return;
 const context=document.createElement('canvas').getContext('2d');if(!context)return;
 let frame=0,disposed=false;
 function fit(){
  frame=0;if(disposed||window.JuziScreenStyle?.role()==='prompter'||!view.clientWidth)return;
  const base=parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--active-size'))||38;
  const enabled=window.JuziScreenStyle?.state().fitLongLines!==false;
  for(const row of track.querySelectorAll('.lyricLine[data-idx]')){
   const style=getComputedStyle(row),available=row.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight)-2;
   const text=row.textContent||'',spacing=parseFloat(style.letterSpacing)||0;
   for(const [name,factor]of [['active',1],['near',.71],['rest',.58]]){
    const size=base*factor;context.font=style.fontWeight+' '+size+'px '+style.fontFamily;
    // Keep explicit line breaks and existing minimum readable size.
    const measured=context.measureText(text).width+Math.max(0,Array.from(text).length-1)*spacing;
    const chosen=/[\r\n\t]/.test(text)?size:window.JuziPrompterFit.chooseSize(size,available,measured+size*.14,enabled);
    const value=String(Math.floor(chosen/size*1000000)/1000000),property='--stage-fit-'+name;
    if(row.style.getPropertyValue(property)!==value)row.style.setProperty(property,value);
   }
  }
  // Font changes alter line heights; use the player's existing position calculation.
  if(typeof scrollLyrics==='function')scrollLyrics();
 }
 function schedule(){if(!disposed&&!frame)frame=requestAnimationFrame(fit);}
 const sizeObserver=new ResizeObserver(schedule);sizeObserver.observe(view);sizeObserver.observe(track);
 const lyricsObserver=new MutationObserver(schedule);lyricsObserver.observe(track,{childList:true,subtree:true,characterData:true});
 const preferencesObserver=new MutationObserver(schedule);preferencesObserver.observe(document.documentElement,{attributes:true,attributeFilter:['style']});preferencesObserver.observe(document.body,{attributes:true,attributeFilter:['class']});
 window.addEventListener('resize',schedule);document.fonts.ready.then(schedule);document.fonts.addEventListener('loadingdone',schedule);
 window.JuziStageAppearance={schedule};schedule();
 window.addEventListener('pagehide',()=>{disposed=true;if(frame)cancelAnimationFrame(frame);sizeObserver.disconnect();lyricsObserver.disconnect();preferencesObserver.disconnect();window.removeEventListener('resize',schedule);document.fonts.removeEventListener('loadingdone',schedule);},{once:true});
})();
