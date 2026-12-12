(function(){
 'use strict';
 const owners=new Set();let lock=null,pending=null,lastAttempt=-Infinity,nativeState=null,limited='';
 function active(){return owners.size>0;}
 function native(force=false){
  if(!window.JuziAppPower?.setCapturing)return;
  const value=active();if(!force&&nativeState===value)return;
  try{window.JuziAppPower.setCapturing(value);nativeState=value;}catch{}
 }
 async function sync(force=false){
  native(force);const wanted=active()&&document.visibilityState==='visible';
  if(!wanted){const old=lock;lock=null;if(old&&!old.released)await old.release().catch(()=>{});return;}
  if(lock&&!lock.released||pending||!navigator.wakeLock?.request)return;
  if(!force&&performance.now()-lastAttempt<5000)return;
  lastAttempt=performance.now();
  const job=navigator.wakeLock.request('screen');pending=job;
  try{
   const result=await job;
   if(!active()||document.visibilityState!=='visible'){await result.release().catch(()=>{});return;}
   lock=result;result.addEventListener('release',()=>{if(lock===result)lock=null;});
  }catch{}finally{if(pending===job)pending=null;}
 }
 window.JuziAudioPower={
  set(owner,value){const changed=owners.has(owner)!==!!value;if(value)owners.add(owner);else owners.delete(owner);sync(changed).catch(()=>{});},
  status:()=>({active:active(),screen:!!lock&&!lock.released,native:!!window.JuziAppPower,owners:owners.size,limited}),
  refresh:()=>sync(true)
 };
 document.addEventListener('visibilitychange',()=>sync(true).catch(()=>{}));
 window.addEventListener('juzi-app-visible',()=>sync(true).catch(()=>{}));
 window.addEventListener('juzi-power-ready',()=>{nativeState=null;sync(true).catch(()=>{});});
 window.addEventListener('juzi-audio-stop',()=>{window.JuziRemoteAudio?.stop();window.JuziKugouSync?.stopRecognition();});
 window.addEventListener('juzi-power-error',event=>{limited=String(event.detail||'后台受系统限制');const output=document.querySelector('#rKgNotice')||document.querySelector('#kugouAudioStatus');if(output)output.textContent=limited;});
 window.addEventListener('pagehide',()=>{owners.clear();sync(true).catch(()=>{});});
})();
