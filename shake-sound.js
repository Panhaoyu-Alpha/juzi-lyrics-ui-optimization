/* Local shake feedback only; audio failure must never prevent a hit from being sent. */
(function(root){
 'use strict';const AudioEngine=root.AudioContext||root.webkitAudioContext,key='juzi_shakeSound',asset=new URL('assets/shake-tick.wav',document.currentScript.src).href;
 let enabled=true,context=null,buffer=null,loading=null,last=-Infinity,played=0,error='',button=null;const sources=new Set();
 try{enabled=localStorage.getItem(key)!=='false';}catch(e){error='无法保存音效偏好';}
 const bytes=fetch(asset).then(r=>{if(!r.ok)throw Error('音效加载失败');return r.arrayBuffer();}).catch(e=>{error=e.message;return null;});
 function paint(){if(!button)return;button.textContent=enabled?'音效：开':'音效：关';button.setAttribute('aria-pressed',String(enabled));button.setAttribute('aria-label',enabled?'关闭摇动音效':'开启摇动音效');}
 async function arm(){
  if(!enabled||!AudioEngine)return false;
  try{if(!context||context.state==='closed'){context=new AudioEngine();buffer=null;loading=null;}if(context.state!=='running')void context.resume().catch(e=>{error=e.message;});
   loading ||= bytes.then(data=>data?context.decodeAudioData(data.slice(0)):null).then(data=>{buffer=data;return !!data;}).catch(e=>{error=e.message;return false;});
   return await loading;
  }catch(e){error=e.message;return false;}
 }
 function stop(){for(const source of sources){try{source.stop();}catch(e){error=e.message;}source.disconnect();}sources.clear();last=-Infinity;}
 function hit(){
  const now=performance.now();if(!enabled||document.hidden||!buffer||context?.state!=='running'||now-last<180)return false;
  last=now;try{const source=context.createBufferSource(),gain=context.createGain();source.buffer=buffer;let level=1;
  try{
    const prefs=JSON.parse(localStorage.getItem('juzi_mixer'));
    if(prefs?.muted)level=0;
    else if(Number.isInteger(prefs?.volume))level=Math.min(1,Math.max(0,prefs.volume/100));
  }catch{}
  gain.gain.value=.38*level;source.connect(gain).connect(context.destination);source.onended=()=>{sources.delete(source);source.disconnect();gain.disconnect();};sources.add(source);source.start();played++;return true;}catch(e){error=e.message;return false;}
 }
 function setEnabled(value){enabled=!!value;try{localStorage.setItem(key,String(enabled));}catch(e){error='无法保存音效偏好';}if(enabled)void arm();else stop();paint();}
 function mount(parent){button=document.createElement('button');button.type='button';button.className='shakeSoundToggle';button.onclick=()=>setEnabled(!enabled);parent.append(button);paint();}
 document.addEventListener('pointerdown',()=>{if(button?.offsetParent&&enabled)void arm();},{passive:true});
 document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});
 root.addEventListener('pagehide',()=>{stop();if(context)void context.close().catch(e=>{error=e.message;});},{once:true});
 root.JuziShakeSound={mount,arm,hit,stop,setEnabled,inspect:()=>({enabled,ready:!!buffer,running:context?.state==='running',played,error})};
})(window);
