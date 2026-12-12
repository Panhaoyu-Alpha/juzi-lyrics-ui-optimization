(function(){
 'use strict';
 const host=window.JuziMediaHost,Audio=window.JuziBrowserAudio;
 if(!host||!Audio)return;
 const isId=value=>typeof value==='string'&&/^[a-f0-9]{32}$/.test(value);
 function valid(message){
  const p=message?.payload,s=p?.packet?.state;
  return message.type==='kugou-remote-audio'&&isId(p.device)&&isId(p.id)&&Number.isFinite(p.sentAt)&&Math.abs(Date.now()-p.sentAt)<10000&&
   isId(p.packet?.epoch)&&Number.isSafeInteger(p.packet.sequence)&&p.packet.sequence>0&&s&&typeof s.enabled==='boolean'&&
   typeof s.playing==='boolean'&&Number.isFinite(s.position)&&s.position>=0&&s.position<=86400&&Number.isSafeInteger(s.version)&&
   typeof s.play_id==='string'&&s.play_id.length<=40&&(!s.track||(isId(s.play_id)&&typeof s.track.title==='string'&&s.track.title.length<=512&&typeof s.track.artist==='string'&&s.track.artist.length<=512&&Array.isArray(s.track.candidates)&&s.track.candidates.length<=20));
 }
 window.JuziRemoteAudioLogic={valid};
 if(!host.remote){
  const sync=window.JuziKugouSync;if(!sync)return;
  const wire=host.transport();let proxy=null,previousMode='windows';
  function showRemoteMode(){
   const select=document.querySelector('#juziAudioMode');if(!select)return;
   if(select.value!=='remote')previousMode=select.value;
   if(!select.querySelector('[value="remote"]')){const option=document.createElement('option');option.value='remote';option.textContent='遥控手机收音 · 本机显示歌词';option.disabled=true;select.append(option);}
   select.value='remote';document.querySelector('#juziBrowserInputs').hidden=true;document.querySelector('#kugouAudioConnect').hidden=true;
   document.querySelector('#kugouAudioOptions .syncHint').textContent='遥控手机负责收音，本机匹配并显示歌词。更换采音方式可切回本机收音。';
  }
  function restoreMode(){const select=document.querySelector('#juziAudioMode');if(select?.value==='remote'){select.value=previousMode;select.dispatchEvent(new Event('change'));}}
  wire.on('message',(_,raw)=>{
   if(typeof raw!=='string'||raw.length>50000)return;let m;try{m=JSON.parse(raw);}catch{return;}
   if(m.type==='kugou-remote-audio-stop'&&proxy?.device===m.payload?.device&&Number.isFinite(m.payload.sentAt)&&Math.abs(Date.now()-m.payload.sentAt)<10000){if(sync.isBrowserDriver(proxy))sync.useBrowserDriver(null);proxy=null;restoreMode();return;}
   if(!valid(m))return;const {device,packet}=m.payload;
   if(proxy?.device===device&&(!sync.isBrowserDriver(proxy)||(proxy.epoch===packet.epoch&&packet.sequence<=proxy.inputSequence)))return;
   if(!proxy||proxy.device!==device){
    const next={device,epoch:packet.epoch,inputSequence:0,sequence:0,packet:null,position:0,anchor:performance.now(),lastSeen:0,
     value(){return Math.max(0,this.position+(this.packet?.state.playing?(performance.now()-this.anchor)/1000:0));},
     emit(){if(!this.packet||Date.now()-this.lastSeen>6000||!sync.isBrowserDriver(this))return;sync.receiveBrowser({...this.packet,sequence:++this.sequence,command_id:this.commandId||'',audio:{...this.packet.audio,kind:'remote-browser',owner:this.device,playId:this.packet.state.play_id},state:{...this.packet.state,position:this.value()}});},
     control(action,extra={},id){
      this.commandId=id;
      if(action==='calibrate'&&this.packet){this.position=extra.position;this.anchor=performance.now();this.packet.state={...this.packet.state,playing:extra.playing,version:this.packet.state.version+1,track:{...this.packet.state.track,timing_reliable:true}};this.emit();}
      else if(['enable','disable','once','source','devices-refresh'].includes(action))wire.publish('',JSON.stringify({type:'kugou-source-control',room:host.room(),device:this.device,action,extra,sentAt:Date.now()}));
     },
     close(){clearInterval(this.timer);wire.publish('',JSON.stringify({type:'kugou-source-control',room:host.room(),device:this.device,action:'disable',epoch:this.packet?.epoch,attempt:this.packet?.recognition?.attempt,sentAt:Date.now()}));}
    };
    sync.useBrowserDriver(next);proxy=next;showRemoteMode();next.timer=setInterval(()=>next.emit(),500);
   }
   const fresh=!proxy.packet||proxy.packet.state.play_id!==packet.state.play_id;
   const old=proxy.packet?.state;
   if(fresh){proxy.position=packet.state.position;proxy.anchor=performance.now();}
   proxy.packet={...packet,state:fresh?{...packet.state}:{...packet.state,playing:old.playing,version:old.version,track:old.track?{...old.track,candidates:packet.state.track?.candidates||old.track.candidates}:null}};
   proxy.epoch=packet.epoch;proxy.inputSequence=packet.sequence;proxy.lastSeen=Date.now();proxy.emit();
  });
  window.addEventListener('pagehide',()=>{proxy?.close();wire.end();});return;
 }
 const remote=window.JuziRemoteHost;if(!remote)return;
 const listeners=[];let active=false,forwarding=false,driver=null,lastPacket=null,lastForward=0,lastKey='',error='';
 function notify(){listeners.forEach(fn=>fn());}
 function forward(force=false){
  if(!active||!forwarding||!lastPacket||!remote.transport.connected)return;
  const key=[lastPacket.state.play_id,lastPacket.recognition.phase,lastPacket.recognition.attempt].join(':');
  if(!force&&Date.now()-lastForward<1000&&key===lastKey)return;
  remote.send('kugou-remote-audio',{id:crypto.randomUUID().replaceAll('-',''),device:driver.device,sentAt:Date.now(),packet:lastPacket});lastForward=Date.now();lastKey=key;
 }
 function ensure(){
  if(driver)return;
  driver=new Audio();driver.receive=packet=>{lastPacket=packet;forward();notify();};driver.start();
 }
 async function run(action,extra={}){
  ensure();error='';
  if(['once','enable'].includes(action)&&!remote.transport.connected){error='请先连接要显示歌词的主机';notify();return;}
  if(['once','enable'].includes(action))forwarding=true;
  try{await driver.control(action,extra);}
  catch(e){error=e.name==='NotAllowedError'?'请在这台手机上允许麦克风权限':e.message;if(action==='enable')driver.enabled=false;notify();throw e;}
 }
 function stop(){
  forwarding=false;
  if(driver){driver.halt();remote.send('kugou-remote-audio-stop',{device:driver.device,sentAt:Date.now()});}
  notify();
 }
 const api=window.JuziRemoteAudio={
  activate(value=true){if(!value)stop();active=!!value;localStorage.setItem('juzi_remote_capture_v1',active?'local':'host');if(active)ensure();notify();},
  async authorize(){ensure();if(driver.inputKind==='display'){notify();return;}error='';try{await driver.authorize();}catch(e){error=e.name==='NotAllowedError'?'请在这台手机上允许麦克风权限':e.message;}notify();},
  once:()=>run('once'),
  automatic(value){return value?run('enable'):(stop(),Promise.resolve());},
  source:value=>run('source',{deviceId:value}),
  kind:value=>run('input-kind',{kind:value}),
  refresh:()=>driver?.listDevices().catch(e=>{error=e.message;notify();}),
  stop,onChange(fn){listeners.push(fn);},
  snapshot:()=>({active,forwarding,automatic:!!driver?.enabled,phase:driver?.phase||'idle',error,packet:lastPacket,permission:!!driver?.permissionKnown}),
 };
 remote.transport.on('message',(_,raw)=>{
  let m;try{m=JSON.parse(raw);}catch{return;}
  if(m.type==='kugou-source-control'&&active&&driver&&m.device===driver.device&&m.room===remote.room()&&Number.isFinite(m.sentAt)&&Math.abs(Date.now()-m.sentAt)<10000){
   if(m.epoch&&(m.epoch!==driver.epoch||m.attempt<driver.generation))return;
   if(m.action==='disable')stop();else if(driver.permissionKnown)run(m.action,m.extra).catch(()=>{});else{error='请先在本机允许录音，再开始识别';notify();}return;
  }
  if(m.type!=='kugou-remote-state'||!active||!driver?.track||m.audio?.owner!==driver.device||m.audio?.playId!==driver.playId||!Number.isFinite(m.player?.position)||!Number.isFinite(m.sentAt)||Math.abs(Date.now()-m.sentAt)>10000)return;
  // The host is authoritative after installation and manual calibration. No
  // second independent lyric clock runs in the remote, and feedback is not resent.
  if(m.player.available){driver.position=m.player.position;driver.anchor=performance.now();driver.playing=!!m.player.playing;}
 });
 remote.transport.on('connect',()=>forward(true));
 function hidden(){if(!driver)return;driver.appBackground=true;if(driver.enabled||driver.recording)driver.message='正在尝试后台识曲；系统限制时返回页面会恢复';notify();}
 function visible(){if(driver){error='';driver.appBackground=false;driver.waitingForForeground=false;if(driver.enabled&&!driver.recording)driver.lastAttempt=0;driver.power();notify();}}
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')hidden();else visible();});
 window.addEventListener('juzi-app-hidden',hidden);window.addEventListener('juzi-app-visible',visible);
 window.addEventListener('pagehide',()=>{stop();driver?.close();});
 navigator.mediaDevices?.addEventListener?.('devicechange',()=>{if(driver?.permissionKnown)driver.listDevices().catch(()=>{});});
 if(localStorage.getItem('juzi_remote_capture_v1')==='local')api.activate();
})();
