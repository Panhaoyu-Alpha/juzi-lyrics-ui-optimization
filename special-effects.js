(function(){
  const assetBase=new URL('assets/sunset-m/',document.currentScript.src);
  const layers=new Map();
  const names=['arch','fries','burger','drink','happymeal'];
  // Only the second chorus is the McDonald's version; keep the original first chorus clean.
  const choruses=[[169.60,218.33]];
  function remove(container,entry){
    clearTimeout(entry.removeTimer);
    entry.layer.remove();
    if(layers.get(container)===entry)layers.delete(container);
  }
  function render(container,title,artist,time,playing){
    if(!container)return;
    const special=title==='夕阳无限好(M)' && String(artist).includes('陈奕迅');
    const chorus=special && choruses.find(([start,end])=>time>=start && time<end);
    let entry=layers.get(container);
    if(!special){if(entry)remove(container,entry);return;}
    if(!chorus){
      if(entry){
        entry.layer.style.opacity='0';
        if(!entry.removeTimer)entry.removeTimer=setTimeout(()=>remove(container,entry),1000);
      }
      return;
    }
    if(!entry){
      const layer=document.createElement('div');layer.className='sunsetMEffects';layer.setAttribute('aria-hidden','true');
      for(let index=0;index<25;index++){
        const image=document.createElement('img');image.src=new URL(names[index%5]+'.png',assetBase);image.alt='';
        image.style.cssText='--x:'+((index*37)%100)+'%;--size:'+(44+(index*13)%53)+'px;--duration:'+(6+(index%6))+'s;--delay:'+(-(index*1.37)%11)+'s;--spin:'+(index%2?540:-540)+'deg;';
        layer.append(image);
      }
      container.prepend(layer);entry={layer,removeTimer:0};layers.set(container,entry);
      // Commit the transparent entry state, including when seeking into a chorus.
      getComputedStyle(layer).opacity;
    }
    clearTimeout(entry.removeTimer);entry.removeTimer=0;
    const layer=entry.layer;
    const ramp=Math.max(0,Math.min(1,(time-chorus[0])/1.8,(chorus[1]-time)/2.4));
    layer.style.opacity=String(ramp*ramp*(3-2*ramp));
    layer.style.setProperty('--effect-height',container.clientHeight+'px');
    layer.classList.toggle('paused',!playing);
  }
  window.JuziEffects={render};
})();
