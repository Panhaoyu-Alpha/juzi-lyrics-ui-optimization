(function(root){
 'use strict';
 function chooseSize(base,available,measured,enabled=true){
  if(!enabled||![base,available,measured].every(Number.isFinite)||base<=0||available<=0||measured<=available)return base;
  const floor=Math.max(24,base*.85),candidate=Math.floor(base*available/measured*100)/100;
  return candidate>=floor?Math.min(base,candidate):base;
 }
 const api={chooseSize};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.JuziPrompterFit=api;
})(typeof window==='undefined'?globalThis:window);
