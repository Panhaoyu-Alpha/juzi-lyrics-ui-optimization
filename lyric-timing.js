(function(){
 'use strict';
 const KEY='juzi_lyrics_delay_v1';let owner='';
 const stored=key=>{try{return localStorage.getItem(key);}catch{return null;}};
 const save=(key,value)=>{try{localStorage.setItem(key,value);}catch{}};
 const delay=()=>Math.max(0,Math.min(10,Number(stored(KEY))||0));
 function stamp(packet,now=performance.now()){Object.defineProperty(packet,'_receivedPerf',{value:now,configurable:true});return packet;}
 function position(packet,now=performance.now()){
  const elapsed=Number.isFinite(packet?._receivedPerf)?Math.max(0,(now-packet._receivedPerf)/1000):0;
  return Math.max(0,Number(packet?.state?.position)||0)+(packet?.state?.playing?elapsed:0);
 }
 function applied(play,kind){
  try{const value=JSON.parse(stored('juzi_delay_play_'+kind)||'null');return value?.play===play?Number(value.delay)||0:0;}catch{return 0;}
 }
 function target(packet,play,kind,now=performance.now()){return Math.max(0,position(packet,now)+applied(play,kind)-delay());}
 function mark(play,kind){owner=kind;save('juzi_delay_play_'+kind,JSON.stringify({play,delay:delay()}));}
 function aligned(play){return stored('juzi_aligned_play')===play;}
 function markAligned(play){save('juzi_aligned_play',play);}
 function offsetConflict(track){
  const positions=(track?.candidates||[]).filter(s=>['origin','recommend'].includes(s.source)&&s.timeoffset!==null&&s.timeoffset!==undefined&&Number.isFinite(Number(s.timeoffset))).map(s=>Number(s.timeoffset)*.064);
  return positions.length>1&&Math.max(...positions)-Math.min(...positions)>8;
 }
 function setDelay(value){
  value=Number(value);if(!Number.isFinite(value))throw new Error('请输入有效延后秒数');
  value=Math.round(Math.max(0,Math.min(10,value))*10)/10;
  const previous=delay();save(KEY,String(value));
  window.dispatchEvent(new CustomEvent('juzi-delay-change',{detail:{value,delta:value-previous}}));
 }
 function mount(container,kind,onChange,isActive=()=>owner===kind){
  const field=document.createElement('label');field.className='syncDelay';
  field.innerHTML=`<span>所有歌曲统一延后 <output id="${kind}DelayValue"></output></span><input id="${kind}Delay" type="range" min="0" max="10" step="0.1" aria-label="所有歌曲统一延后"><small>歌词偏快时调大；会记住，不会随重复识别累加。</small>`;
  field.style.cssText='display:block!important;padding:10px 0;';
  const input=field.querySelector('input'),output=field.querySelector('output');input.style.cssText='width:100%;accent-color:#f36b0a;min-height:36px';
  const paint=()=>{input.value=delay();output.textContent=delay().toFixed(1)+' 秒';};
  input.oninput=()=>{if(isActive())owner=kind;setDelay(input.value);};
  window.addEventListener('juzi-delay-change',event=>{paint();if(owner===kind&&event.detail.delta)onChange(event.detail);});
  container.append(field);paint();
 }
 window.JuziLyricTiming={claim:kind=>{owner=kind;},stamp,position,target,mark,setDelay,delay,mount,aligned,markAligned,offsetConflict,owner:()=>owner};
})();
