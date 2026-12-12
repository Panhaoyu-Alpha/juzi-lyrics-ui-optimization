(function(){
 'use strict';
 function pcm8k(chunks,rate,seconds=10){
  const total=chunks.reduce((n,c)=>n+c.length,0),input=new Float32Array(total);let offset=0;
  for(const chunk of chunks){input.set(chunk,offset);offset+=chunk.length;}
  const count=seconds*8000,buffer=new ArrayBuffer(count*2),view=new DataView(buffer),ratio=rate/8000;
  for(let i=0;i<count;i++){const start=Math.floor(i*ratio),end=Math.min(input.length,Math.floor((i+1)*ratio));let sum=0;for(let n=start;n<end;n++)sum+=input[n];const value=Math.max(-1,Math.min(1,end>start?sum/(end-start):0));view.setInt16(i*2,Math.round(value*(value<0?32768:32767)),true);}
  return buffer;
 }
 function timingConflict(candidates){
  const positions=candidates.filter(s=>['origin','recommend'].includes(s.source)&&s.timeoffset!==null&&s.timeoffset!==undefined&&Number.isFinite(Number(s.timeoffset))).map(s=>Number(s.timeoffset)*.064);
  return positions.length>1&&Math.max(...positions)-Math.min(...positions)>8;
 }
 function audioError(e){
  if(e.juziAudio)return e;
  const name=e.name||'Error',raw=e.message||'';
  let message=name==='NotAllowedError'?'请允许麦克风权限，并检查系统的“麦克风访问”开关':
   name==='NotFoundError'||name==='OverconstrainedError'?'没有找到可用的音频输入，请重新选择系统默认输入或检查外接声卡':
   name==='NotReadableError'||/Could not start audio source/i.test(raw)?'无法启动麦克风：请结束通话、录音或其它页面的收音，再点重试。安卓安装版请更新至1.4.1':raw;
  const error=new Error(message||'音频输入启动失败');error.name=name;error.juziAudio=true;return error;
 }
 let microphoneQueue=Promise.resolve(),releasedAt=0;
 window.JuziBrowserAudioLogic={pcm8k,timingConflict,audioError};
 const sync=window.JuziKugouSync,host=window.JuziMediaHost;
 class BrowserAudio{
  constructor(){this.inputKind=localStorage.getItem('juzi_browser_kind_v1')==='display'&&navigator.mediaDevices?.getDisplayMedia?'display':'microphone';this.epoch=crypto.randomUUID().replaceAll('-','');this.sequence=0;this.enabled=false;this.recording=false;this.track=null;this.playId='';this.version=0;this.position=0;this.anchor=performance.now();this.playing=false;this.devices=[];this.selected=localStorage.getItem('juzi_browser_input_v1')||'default';this.generation=0;this.lastAttempt=0;this.phase='idle';this.message='本网页音频输入已就绪，点击允许录音或一键识别';this.elapsed=0;this.permissionKnown=false;this.device=localStorage.getItem('juzi_browser_mid_v1')||crypto.randomUUID().replaceAll('-','');localStorage.setItem('juzi_browser_mid_v1',this.device);}
  start(){this.timer=setInterval(()=>{this.power();this.emit();if(this.enabled&&!this.recording&&Date.now()-this.lastAttempt>18000&&(!this.waitingForForeground||document.visibilityState==='visible'))this.capture().catch(()=>{});},500);this.emit();}
  power(){window.JuziAudioPower?.set(this,!this.closed&&!!(this.enabled||this.recording||this.starting));}
  value(){return Math.min(this.track?.duration||86400,Math.max(0,this.position+(this.playing?(performance.now()-this.anchor)/1000:0)));}
  emit(){(this.receive||sync?.receiveBrowser)?.({epoch:this.epoch,sequence:++this.sequence,sent_at:Date.now()/1000,command_id:this.commandId||'',audio:{kind:'browser',inputKind:this.inputKind,devices:this.devices,selected:{id:this.selected,name:this.devices.find(d=>d.id===this.selected)?.name||'系统默认音频输入'}},recognition:{phase:this.phase,message:this.message,elapsed:this.elapsed,seconds:10,attempt:this.generation},state:{enabled:this.enabled,track:this.track,play_id:this.playId,position:this.value(),playing:this.playing&&this.value()<(this.track?.duration||86400),version:this.version,reason:this.message}});}
  async prepare(){
   const live=this.stream?.getAudioTracks().some(t=>t.readyState==='live');
   if((this.appBackground||document.visibilityState==='hidden')&&!live){this.waitingForForeground=true;throw new Error('后台音频输入暂不可用，返回页面后会尝试恢复');}
   if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia)throw new Error('当前浏览器不能录音，请使用 HTTPS 网站或受支持的浏览器');
   const activated=!navigator.userActivation||navigator.userActivation.isActive;
   const Audio=window.AudioContext||window.webkitAudioContext;
   if(this.context?.state==='closed'){this.context=null;this.workletReady=false;}
   if(document.visibilityState==='hidden'&&this.context?.state!=='running'){this.waitingForForeground=true;throw new Error('系统暂停了后台音频，返回页面后会尝试恢复');}
   this.context??=new Audio();await this.context.resume();
   if(!this.permissionKnown&&!activated)throw new Error('请先在采音手机上点击“允许录音并刷新输入”');
   if(!this.stream?.getAudioTracks().some(t=>t.readyState==='live')){
    this.releaseStream();await this.openInput();
   }
   await this.context.resume();this.permissionKnown=true;this.waitingForForeground=false;await this.listDevices().catch(()=>{});
   return this.stream;
  }
  async openInput(){
   const generation=this.generation;
   if(this.opening){if(this.openingGeneration===generation)return this.opening;await this.opening.catch(()=>{});}
   const check=()=>{if(generation!==this.generation||this.closed)throw new DOMException('录音请求已取消','AbortError');};
   const wait=ms=>new Promise(r=>setTimeout(r,ms));
   const job=microphoneQueue.then(async()=>{
    check();if(this.stream?.getAudioTracks().some(t=>t.readyState==='live'))return this.stream;
    if(this.inputKind==='display'){
     if(!navigator.mediaDevices.getDisplayMedia)throw new Error('此浏览器不支持共享音频，请选择麦克风或外接输入');
     let stream;
     try{stream=await navigator.mediaDevices.getDisplayMedia({video:true,audio:{suppressLocalAudioPlayback:false},systemAudio:'include'});check();
      if(!stream.getAudioTracks().length)throw new Error('没有共享声音，请在浏览器弹窗勾选“共享音频”，或改用麦克风 / 外接输入');
      this.stream=stream;
      for(const track of stream.getTracks())track.addEventListener('ended',()=>{if(this.stream!==stream)return;this.halt();this.message='共享声音已结束，点击一键识别重新选择共享';this.emit();},{once:true});
      return stream;
     }catch(e){stream?.getTracks().forEach(t=>t.stop());throw audioError(e);}
    }
    if(releasedAt)await wait(Math.max(0,350-(performance.now()-releasedAt)));check();
    let selected=this.selected,last;
    for(let attempt=0;attempt<3;attempt++){
     check();const source=selected==='default'?{}:{deviceId:{exact:selected}};
     const audio=attempt===0?{...source,echoCancellation:false,noiseSuppression:false,autoGainControl:false,channelCount:1}:selected==='default'?true:source;
     try{
      const stream=await navigator.mediaDevices.getUserMedia({audio,video:false});
      try{check();}catch(e){stream.getTracks().forEach(t=>t.stop());releasedAt=performance.now();throw e;}
      this.stream=stream;
      if(selected!==this.selected){this.selected=selected;localStorage.setItem('juzi_browser_input_v1',selected);this.inputNotice='原输入已不可用，已切回系统默认输入';}
      return stream;
     }catch(e){
      check();last=e;
      if(e.name==='NotAllowedError'||e.name==='SecurityError')throw audioError(e);
      if(!['NotReadableError','NotFoundError','OverconstrainedError','AbortError'].includes(e.name)&&!/Could not start audio source/i.test(e.message||''))throw audioError(e);
      if((e.name==='NotFoundError'||e.name==='OverconstrainedError')&&selected!=='default')selected='default';
      if(attempt<2)await wait(650);
     }
    }
    throw audioError(last);
   });
   microphoneQueue=job.catch(()=>{});this.opening=job;this.openingGeneration=generation;
   try{return await job;}finally{if(this.opening===job)this.opening=null;}
  }
  async listDevices(){const inputs=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='audioinput'&&d.deviceId&&d.deviceId!=='default');this.devices=[{id:'default',name:'系统默认音频输入'},...inputs.map((d,i)=>({id:d.deviceId,name:d.label||`音频输入 ${i+1}`}))];this.emit();return this.devices;}
  releaseStream(keep=false){if(this.stream&&!keep){this.stream.getTracks().forEach(t=>t.stop());releasedAt=performance.now();this.stream=null;}this.node?.disconnect();this.node=null;this.source?.disconnect();this.source=null;this.silent?.disconnect();this.silent=null;}
  async authorize(){const generation=this.generation;try{await this.prepare();this.message=this.inputNotice||'输入设备已读取，可选择手机麦克风或 Type-C 声卡';this.emit();}catch(e){throw audioError(e);}finally{if(generation===this.generation&&!this.recording&&!this.enabled)this.releaseStream();}}
  async control(action,extra={},id){
   this.commandId=id;
   if(action==='enable'){this.starting=true;this.power();try{await this.prepare();this.enabled=true;this.lastAttempt=0;this.capture().catch(()=>{});}finally{this.starting=false;this.power();}}
   else if(action==='disable'){this.enabled=false;if(!this.oneShot){this.generation++;this.recording=false;this.abort?.abort();this.releaseStream();this.phase='idle';this.message='自动识别已关闭，可单次识别';}}
   else if(action==='once'){this.generation++;this.recording=false;this.abort?.abort();this.releaseStream(this.inputKind==='display');this.starting=true;this.power();try{await this.prepare();this.capture(true).catch(()=>{});}finally{this.starting=false;this.power();}}
   else if(action==='calibrate'&&this.track){this.position=Number.isFinite(extra.position)?extra.position:this.value();this.anchor=performance.now();if(typeof extra.playing==='boolean')this.playing=extra.playing;this.track.timing_reliable=true;this.version++;this.message='已保留人工校准';}
   else if(action==='source'){
    const value=String(extra.deviceId);if(!this.devices.some(d=>d.id===value))throw new Error('该输入设备当前不可用，请刷新来源');
    this.generation++;this.abort?.abort();this.recording=false;this.releaseStream();this.selected=value;localStorage.setItem('juzi_browser_input_v1',value);this.track=null;this.playId='';this.phase='idle';this.message='已切换音频输入';this.lastAttempt=0;
   }else if(action==='input-kind'){
    if(!['microphone','display'].includes(extra.kind))throw new Error('无效收音方式');
    this.halt();this.inputKind=extra.kind;localStorage.setItem('juzi_browser_kind_v1',extra.kind);this.track=null;this.playId='';this.message='已切换网页收音方式';
   }else if(action==='devices-refresh')await this.listDevices();
   this.emit();
   this.power();
  }
  async capture(oneShot=false){
   if(this.recording)return;const generation=++this.generation;this.recording=true;this.power();this.oneShot=oneShot;this.lastAttempt=Date.now();let captureStartedAt=0,captureStartedPerf=0,matchTimer=null,timedOut=false;
   try{
    const stream=await this.prepare();if(generation!==this.generation)return;
    if(!this.workletReady){await this.context.audioWorklet.addModule('/audio-capture-worklet.js');this.workletReady=true;}
    const source=this.source=this.context.createMediaStreamSource(stream),node=this.node=new AudioWorkletNode(this.context,'juzi-capture');
    const chunks=[];let peak=0,frames=0;
    node.port.onmessage=event=>{const chunk=event.data;if(chunk instanceof Float32Array){
     if(!frames){captureStartedPerf=performance.now()-chunk.length/this.context.sampleRate*1000;captureStartedAt=Date.now()-chunk.length/this.context.sampleRate*1000;}
     chunks.push(chunk);frames+=chunk.length;for(const value of chunk)peak=Math.max(peak,Math.abs(value));
    }};
    const silent=this.silent=this.context.createGain();silent.gain.value=0;source.connect(node);node.connect(silent);silent.connect(this.context.destination);
    const deadline=performance.now()+15000;this.phase='recording';this.message='正在采集所选音频输入';
    while(frames<this.context.sampleRate*10){
     if(generation!==this.generation)return;
     if(performance.now()>deadline)throw new Error('音频输入不足10秒，请检查设备或保持页面在前台');
     this.elapsed=Math.min(10,frames/this.context.sampleRate);await new Promise(r=>setTimeout(r,50));
    }
    this.releaseStream(this.enabled);if(generation!==this.generation)return;
    if(peak<.001)throw new Error('没有采集到明显声音，请检查 Type-C 输入或麦克风来源');
    this.phase='matching';this.message='正在云端识曲';this.elapsed=10;this.emit();const requestAbort=new AbortController();this.abort=requestAbort;matchTimer=setTimeout(()=>{timedOut=true;requestAbort.abort();},35000);
    const response=await fetch('/api/audio/recognize',{method:'POST',headers:{'Content-Type':'application/octet-stream','X-Juzi-Audio-Format':'pcm-s16le-8000','X-Juzi-Device':this.device},body:pcm8k(chunks,this.context.sampleRate),signal:this.abort.signal});
    const value=await response.json();if(generation!==this.generation)return;if(!response.ok)throw new Error(value.error||'云端识曲失败');
    const songs=value.candidates||[],timed=songs.filter(s=>['origin','recommend'].includes(s.source)&&s.timeoffset!==null&&s.timeoffset!==undefined&&Number.isFinite(Number(s.timeoffset)));
    timed.sort((a,b)=>(window.JuziKugouLogic.favorites.includes(a.artist)?0:4)+( /live|现场|演唱会/i.test(a.title)?1:0)-(window.JuziKugouLogic.favorites.includes(b.artist)?0:4)-( /live|现场|演唱会/i.test(b.title)?1:0));
    const song=timed[0]||songs.find(s=>s.title);this.phase='done';this.message=song?'本网页识曲完成，已补算耗时':'这段音频未识别到歌曲，请换一段重试';
    if(song){
     const identity=window.JuziKugouLogic.base(song.title);
     if(this.track?.identity!==identity){
      const conflict=timingConflict(timed.filter(s=>window.JuziKugouLogic.base(s.title)===identity));
      const reliable=!conflict&&timed.includes(song);
      this.track={identity,title:song.title,artist:song.artist,duration:song.duration,candidates:songs,capture_started_at:captureStartedAt,source_artist:song.artist,timing_reliable:reliable,timing_mode:reliable?'fingerprint':'estimated-from-capture'};
      this.position=(reliable?Number(song.timeoffset)*.064:0)+(performance.now()-captureStartedPerf)/1000;
      this.anchor=performance.now();this.playing=true;this.playId=crypto.randomUUID().replaceAll('-','');this.version++;
      if(!reliable)this.message='已识出歌曲，正在从本次收音起点估算计时；位置未确认，可手动校准';
     }else{
      this.track.candidates=songs;this.message='同一首歌已更新识曲信息，保留现有进度与人工校准';
     }
    }
   }catch(e){if(generation===this.generation&&(e.name!=='AbortError'||timedOut)){this.phase='error';this.message=timedOut?'识曲请求超时，返回前台检查网络后可重试':audioError(e).message;}}
   finally{clearTimeout(matchTimer);if(generation===this.generation){this.recording=false;this.releaseStream(this.enabled);this.emit();this.power();}}
  }
  halt(){this.enabled=false;this.starting=false;this.generation++;this.recording=false;this.abort?.abort();this.releaseStream();this.phase='idle';this.message='本机收音已停止，保留当前歌词';this.emit();this.power();}
  close(){this.closed=true;clearInterval(this.timer);this.halt();this.context?.close();}
 }
 window.JuziBrowserAudio=BrowserAudio;
 if(!sync||!host||host.remote)return;
 const panel=document.getElementById('kugouAudioPanel');
 const modes=document.createElement('div');modes.innerHTML=`<label style="display:block;font-size:14px;margin-top:12px">采音方式<select id="juziAudioMode" style="width:100%;padding:10px;margin:8px 0;font:inherit;background:#29211b;color:#fff;border:1px solid #67452b;border-radius:8px"><option value="browser">当前网页收音 · 无需连接器</option></select></label><div id="juziBrowserInputs" hidden><select id="juziInputKind" aria-label="网页收音方式" style="width:100%;margin-bottom:10px"><option value="microphone">麦克风 / 外接音频输入</option><option value="display">共享电脑 / 标签页声音</option></select><button id="juziAllowAudio" type="button" style="width:100%;min-height:44px">允许录音并刷新输入</button><select id="juziBrowserInput" aria-label="手机音频输入" style="width:100%;padding:10px;margin-top:8px;background:#29211b;color:#fff;font:inherit"><option value="default">系统默认音频输入</option></select><p id="juziInputHint" class="syncHint">接入 Type-C 声卡后刷新列表。若未单独列出，可选择系统默认输入，并在系统中选择外接设备。此模式使用麦克风或外接音频输入，不是其它 App 的内部录音。收音时自动保持亮屏，后台尽力运行；系统限制时回到前台恢复。10秒录音会发送给酷狗识曲。</p><button id="juziBrowserOnce" type="button" style="width:100%;min-height:50px;background:#f36b0a;color:#fff;font-size:17px;border:0;border-radius:10px">一键识别并同步歌词</button><button id="juziStopAudio" type="button" style="width:100%;min-height:42px;margin-top:8px">停止收音</button></div>`;
 panel.querySelector('#kugouAudioOptions').prepend(modes);const mode=modes.querySelector('#juziAudioMode'),inputs=modes.querySelector('#juziBrowserInputs'),select=modes.querySelector('#juziBrowserInput'),hint=modes.querySelector('#juziInputHint');let driver=null;
 function paintInputs(){if(!driver)return;const old=select.value;select.replaceChildren();for(const device of driver.devices.length?driver.devices:[{id:'default',name:'系统默认音频输入'}]){const option=document.createElement('option');option.value=device.id;option.textContent=device.name;select.append(option);}select.value=driver.selected||old;}
 function chooseMode(value){mode.value=value;inputs.hidden=value!=='browser';if(value==='browser'){driver=new BrowserAudio();sync.useBrowserDriver(driver);driver.start();}else{sync.useBrowserDriver(null);driver=null;}localStorage.setItem('juzi_audio_mode_v1',value);document.getElementById('kugouAudioConnect').hidden=value==='browser';document.getElementById('kugouAudioCode').closest('details').hidden=value==='browser';panel.querySelector('#kugouAudioOptions .syncHint').textContent=value==='browser'?'这台设备自己收音、识曲和显示歌词，不需要电脑或连接器。收音时保持亮屏，后台运行受系统限制。':'采集 Windows 电脑播放的声音，约每 18 秒识别一次。';}
 mode.onchange=()=>chooseMode(mode.value);
 modes.querySelector('#juziAllowAudio').onclick=async()=>{try{await driver.authorize();paintInputs();hint.textContent=driver.message;}catch(e){hint.textContent=e.name==='NotAllowedError'?'请在浏览器允许录音权限':e.message;}};
 select.onchange=()=>driver?.control('source',{deviceId:select.value}).catch(e=>hint.textContent=e.message);
 modes.querySelector('#juziBrowserOnce').onclick=()=>sync.recognizeOnce();
 const kind=modes.querySelector('#juziInputKind');
 if(!navigator.mediaDevices?.getDisplayMedia){kind.querySelector('[value="display"]').disabled=true;kind.querySelector('[value="display"]').hidden=true;}
 function paintKind(){kind.value=driver?.inputKind||'microphone';const sharing=kind.value==='display';select.hidden=sharing;modes.querySelector('#juziAllowAudio').hidden=sharing;}
 kind.onchange=()=>{sync.setEnabled(false);driver.control('input-kind',{kind:kind.value}).then(paintKind).catch(e=>hint.textContent=e.message);};
 modes.querySelector('#juziStopAudio').onclick=()=>{sync.setEnabled(false);driver?.halt();};
 panel.querySelector('summary').textContent='识曲设置';
 document.querySelector('#audioSyncPanel')?.setAttribute('hidden','');
 document.querySelector('#kgSyncEnabled')?.closest('details')?.setAttribute('hidden','');
 chooseMode('browser');paintKind();
 if(new URLSearchParams(location.search).has('standalone')){
  const requested=(new URLSearchParams(location.search).get('listenTargets')||'').split(',').filter(id=>/^[A-Z0-9_-]{4,32}$/.test(id)).slice(0,12);
  if(requested.length)host.linkScreens(requested);
 }
 function leavePage(){
  if(!driver)return;
  driver.appBackground=true;
  if(driver.enabled||driver.recording)driver.message='正在尝试后台识曲；系统限制时返回页面会恢复';driver.emit();
 }
 function returnPage(){if(driver){driver.appBackground=false;driver.waitingForForeground=false;if(driver.enabled&&!driver.recording)driver.lastAttempt=0;driver.power();}}
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')leavePage();else returnPage();});
 window.addEventListener('juzi-app-hidden',leavePage);
 window.addEventListener('juzi-app-visible',returnPage);
 navigator.mediaDevices?.addEventListener?.('devicechange',()=>{if(driver?.permissionKnown)driver.listDevices().then(paintInputs).catch(()=>{});});
})();
