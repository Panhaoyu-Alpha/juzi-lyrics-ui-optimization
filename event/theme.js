// Event pages are separate documents. Share preferences and the player's palette.
(() => {
  if (document.documentElement.dataset.platform !== 'android') return;
  const body=document.body;
  const syncPalette=()=>{
    if(parent===window)return;
    try {
      const source=parent.getComputedStyle(parent.document.body);
      for(const key of ['--j-accent','--md-on-primary','--md-surface','--md-surface-high']){
        body.style.setProperty(key,source.getPropertyValue(key));
      }
    } catch {}
  };
  syncPalette();
  try {
    if(parent!==window)new MutationObserver(syncPalette).observe(parent.document.body,{attributes:true,attributeFilter:['style']});
  } catch {}
  let unmount, version=0;
  async function sync(){
    const id=++version;
    unmount?.();
    unmount=null;
    const enabled=localStorage.getItem('juzi_liquid_glass_v1')==='true';
    body.classList.toggle('liquid-glass',enabled);
    body.classList.toggle('lsGlass',enabled);
    if(!enabled)return;
    let prefs;
    try{prefs=JSON.parse(localStorage.getItem('juzi_glass_tuning_v1'));}catch{}
    for(const prefix of ['--ls-','--glass-']){
      body.style.setProperty(prefix+'opacity',1-(prefs?.transparency??97)/100);
      body.style.setProperty(prefix+'blur',(prefs?.blur??2)+'px');
    }
    body.style.setProperty('--glass-colors','contrast('+(prefs?.contrast??100)+'%) saturate('+(prefs?.saturation??150)+'%)');
    const {mountGlass}=await import('../liquid-glass.js?v=20261213.12');
    if(id===version)unmount=mountGlass(prefs||{});
  }
  window.addEventListener('storage',e=>{
    if(['juzi_liquid_glass_v1','juzi_glass_tuning_v1'].includes(e.key))sync();
  });
  sync();
})();
