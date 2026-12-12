/* Folia is isolated on its own origin; only metadata, timed lyrics and transport cross this bridge. */
(()=>{
 'use strict';
 const host=window.JuziMediaHost;if(!host||host.remote)return;
 const ORIGIN=location.hostname==='127.0.0.1'&&location.port==='8788'?'http://127.0.0.1:8789':'https://juzi-folia.pages.dev',PROTOCOL='juzi-folia-v1';
 let frame=null,panel=null,active=false,session='',sequence=0,received=0,lastAt=0,track=null,state=null,loading=false,loaded='',generation=0,lastPeerSync=0;
 const entry=document.querySelector('#foliaBtn');if(!entry)return;
 const send=(type,extra={})=>frame?.contentWindow?.postMessage({protocol:PROTOCOL,session,sequence:++sequence,type,...extra},ORIGIN);
 function status(text){const el=document.querySelector('#foliaStatus');if(el)el.textContent=text;}
 function command(type,value){
  if(!active||!frame)return false;
  if(type==='seek'&&Number.isFinite(value))send('seek',{position:Math.max(0,Math.min(duration(),value))});
  else if(type==='play'||type==='pause')send(type);
  else return false;
  return true;
 }
 function duration(){return Number.isFinite(state?.duration)&&state.duration>0?state.duration:Math.max(0,...(track?.lyrics||[]).map(line=>line.t))+3;}
 function stop(){
  if(!frame)return;
  send('pause');active=false;generation++;host.clock(host.snapshot().time,false);host.release();
  frame.remove();frame=null;panel.hidden=true;track=null;state=null;loaded='';loading=false;
  entry.textContent='♫';entry.dataset.label='Folia 音乐播放';
 }
 function open(){
  if(frame){panel.hidden=false;return;}
  if(!panel){
   panel=document.createElement('section');panel.id='foliaPanel';panel.hidden=true;
   panel.setAttribute('aria-label','Folia 音乐播放');
   panel.innerHTML='<header><div><strong>Folia <small>音乐播放</small></strong><span id="foliaStatus" role="status">正在打开…</span></div><nav><a href="'+ORIGIN+'/juzi-source.html" target="_blank" rel="noopener">开源说明</a><button id="foliaStage" type="button">返回歌词舞台</button><button id="foliaStop" type="button">关闭音乐 ✕</button></nav></header>';
   document.body.append(panel);
   panel.querySelector('#foliaStage').onclick=()=>{panel.hidden=true;};
   panel.querySelector('#foliaStop').onclick=stop;
  }
  window.JuziMusicOutput?.stop();window.JuziKugouSync?.setEnabled(false);window.JuziAudioSync?.setEnabled(false);
  const kg=document.querySelector('#kgSyncEnabled');if(kg?.checked){kg.checked=false;kg.dispatchEvent(new Event('change'));}
  session=Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('');
  sequence=0;received=0;active=true;lastAt=performance.now();
  frame=document.createElement('iframe');frame.title='Folia 音乐搜索与播放';
  frame.allow='autoplay; fullscreen';
  const url=new URL(ORIGIN);url.search=new URLSearchParams({juziOrigin:location.origin,juziSession:session,skipStartup:'1'});
  frame.src=url.href;panel.append(frame);panel.hidden=false;
  frame.onload=()=>send('connect');
  entry.dataset.label='返回 Folia 音乐';
 }
 async function update(){
  if(!active||loading||!state||!track)return;
  const signature=JSON.stringify(track),token=generation;
  if(loaded!==signature){
   loading=true;
   try{
    await host.foliaTrack(track,duration());
    if(token!==generation||!active)return;
    loaded=signature;
   }catch(error){status('歌词同步失败，请重新打开音乐');console.warn('[Folia] Lyrics sync failed',error);return;}
   finally{if(token===generation)loading=false;}
  }
  if(active&&token===generation&&loaded===JSON.stringify(track)){
   const elapsed=state.playing?Math.min(1,(performance.now()-lastAt)/1000):0;
   host.clock(state.position+elapsed,state.playing,duration());
   if(performance.now()-lastPeerSync>1000){host.syncPlayback();lastPeerSync=performance.now();}
  }else if(active)void update();
 }
 window.addEventListener('message',event=>{
  if(event.origin!==ORIGIN||event.source!==frame?.contentWindow||!active)return;
  const data=event.data;
  if(!data||data.protocol!==PROTOCOL||data.session!==session||!Number.isSafeInteger(data.sequence)||data.sequence<=received)return;
  received=data.sequence;
  if(data.type==='ready'){send('connect');return;}
  if(data.type==='error'){status('播放未开始，请在 Folia 内点击播放');return;}
  if(data.type!=='state'||!Number.isFinite(data.payload?.position)||typeof data.payload.playing!=='boolean')return;
  const next=data.payload;
  if(next.track){
   const t=next.track;
   if(typeof t.title!=='string'||typeof t.artist!=='string'||!Array.isArray(t.lyrics)||t.lyrics.length>10000||t.lyrics.some(line=>!Number.isFinite(line.t)||typeof line.text!=='string'))return;
   track=t;
  }
  state=next;lastAt=performance.now();
  status(track?.title?(track.title+(track.lyrics.length?' · 歌词已同步':' · 暂无同步歌词')):'搜索歌曲，或导入本地音乐');
  void update();
 });
 const timer=setInterval(()=>{
  if(!active||!state)return;
  if(performance.now()-lastAt>3000){host.clock(host.snapshot().time,false);status('音乐连接暂断，正在等待恢复');}
 },1000);
 entry.addEventListener('click',open);
 window.addEventListener('pagehide',()=>{clearInterval(timer);send('pause');});
 window.JuziFolia={get active(){return active;},duration,command,stop,
  remote(data){
   if(!active)return false;
   const position=state?.position||0;
   if(data.type==='playpause')return command(state?.playing?'pause':'play');
   if(data.type==='set-playing')return command(data.payload?.playing?'play':'pause');
   if(data.type==='seek-position')return command('seek',data.payload?.position);
   if(data.type==='seek')return command('seek',duration()*Number(data.payload?.value)/100);
   if(data.type==='seek-back'||data.type==='seek-forward')return command('seek',position+(data.type==='seek-back'?-.5:.5));
   if(data.type==='sync-playback')return true;
   if(['clear','play-song','play-playlist-song','lucky-play'].includes(data.type))stop();
   return false;
  }
 };
})();
