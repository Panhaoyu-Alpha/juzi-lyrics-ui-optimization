function createShakeSound(wx){
 let enabled=true,context=null,last=-Infinity,played=0,error='';
 try{enabled=wx.getStorageSync('juzi_shakeSound')!==false;}catch(e){error='无法读取音效偏好';}
 function arm(){
  if(!enabled||context||typeof wx.createInnerAudioContext!=='function')return !!context;
  try{if(wx.setInnerAudioOption)wx.setInnerAudioOption({mixWithOther:true,obeyMuteSwitch:true,fail:e=>{error=e.errMsg||'音效设置未完成';}});
   context=wx.createInnerAudioContext();context.autoplay=false;context.loop=false;context.obeyMuteSwitch=true;context.volume=.24;context.src='/assets/shake-tick.wav';
   context.onError(e=>{error=e.errMsg||'音效暂不可用';});return true;
  }catch(e){error=e.message;return false;}
 }
 function hit(now=Date.now()){
  if(!enabled||now-last<180||!arm())return false;
  try{last=now;context.stop();context.play();played++;return true;}catch(e){error=e.message;return false;}
 }
 function pause(){last=-Infinity;if(context)try{context.stop();}catch(e){error=e.message;}}
 return {arm,hit,pause,get enabled(){return enabled;},setEnabled(value){enabled=!!value;try{wx.setStorageSync('juzi_shakeSound',enabled);}catch(e){error='无法保存音效偏好';}if(enabled)arm();else pause();},destroy(){pause();if(context){context.destroy();context=null;}},inspect:()=>({enabled,played,error})};
}
module.exports={createShakeSound};
