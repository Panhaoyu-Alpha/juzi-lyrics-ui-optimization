(function(){
  'use strict';
  function normalized(value){return String(value||'').normalize('NFKC').toLowerCase().replace(/[\s·•._-]+/g,'').trim();}
  function titleKey(value){return normalized(String(value||'').replace(/\s*[([]\s*(?:feat\.?|ft\.?|featuring)\s+[^)\]]+[)\]]/ig,''));}
  function artists(value){return String(value||'').split(/[,，、/&;；]+/).map(normalized).filter(Boolean);}
  function overlaps(a,b){return artists(a).some(value=>artists(b).includes(value));}
  function candidates(songs,media){
    const title=titleKey(media.title);
    const found=songs.filter(song=>[song.title,...(song.aliases||[])].some(name=>titleKey(name)===title));
    const exact=found.filter(song=>overlaps(song.artist,media.artist));
    return {items:exact.length?exact:found,confident:exact.length===1};
  }
  function validPacket(packet,token,now=Date.now()){
    if(!packet||packet.type!=='taskbarlyrics-state'||packet.version!==1||packet.engine!=='TaskbarLyrics'||packet.token!==token)return false;
    if(!/^[a-f0-9]{32}$/i.test(packet.epoch||'')||!Number.isSafeInteger(packet.sequence)||packet.sequence<1||!Number.isFinite(packet.sentAt)||Math.abs(now-packet.sentAt)>10000)return false;
    const media=packet.media;
    if(!media||typeof media.connected!=='boolean'||typeof media.playing!=='boolean'||typeof media.timelineValid!=='boolean')return false;
    if(!['title','artist','source'].every(key=>typeof media[key]==='string'&&media[key].length<=512))return false;
    if(!Number.isFinite(media.capturedAt)||Math.abs(now-media.capturedAt)>6000)return false;
    if(media.timelineValid && (!Number.isFinite(media.position)||!Number.isFinite(media.duration)||media.position<0||media.duration<=0||media.duration>86400||media.position>media.duration+3||!Number.isFinite(Date.parse(media.lastUpdatedUtc))||new Date(media.lastUpdatedUtc).getUTCFullYear()<2000||Date.parse(media.lastUpdatedUtc)>now+5000))return false;
    return true;
  }
  window.JuziTaskbarLogic={normalized,titleKey,artists,candidates,validPacket};
  const host=window.JuziMediaHost;
  if(!host||host.remote)return;
  const settings=document.querySelector('#settings');
  if(!settings)return;
  const START_LEAD=.5;
  const panel=document.createElement('details');panel.className='taskbarSync';
  panel.innerHTML=`<summary>${juziIcon('equalizer')} 酷狗音乐同步 · TaskbarLyrics</summary>
    <label class="syncSwitch">启用同步<input id="kgSyncEnabled" type="checkbox"></label>
    <p id="kgSyncStatus" role="status">已关闭，使用原有手动模式</p>
    <div id="kgSyncOptions" hidden>
      <p class="syncHint">直接使用 TaskbarLyrics 的 Windows 媒体会话与时间轴引擎。</p>
      <a href="downloads/juzi-taskbarlyrics-bridge-1.0.0.zip">下载 Windows 连接器</a>
      <label for="kgSyncCode">连接码（复制到电脑连接器）</label>
      <div class="syncRow"><input id="kgSyncCode" readonly aria-label="连接码"><button id="kgSyncCopy" type="button">复制</button></div>
      <label for="kgSyncMode">同步方式</label>
      <select id="kgSyncMode">
        <option value="auto">自动跟随（无进度时从头估算）</option>
        <option value="estimate">从头估算（自动开始）</option>
        <option value="recognize">仅自动识别歌曲</option>
      </select>
      <p class="syncHint">自动开始时提前 0.5 秒，暂停/继续不会重复累加。</p>
      <p id="kgSyncSong" class="syncHint">等待连接器提供歌曲信息</p>
      <p id="kgSyncMatch" class="syncHint"></p>
      <div id="kgSyncCandidates"></div>
      <div class="syncRow"><button id="kgSyncManual" type="button">人工接管</button><button id="kgSyncResume" type="button">恢复同步</button></div>
      <div id="kgSyncEstimate" hidden>
        <p class="syncHint">从头播放的歌曲会自动开始滚动。中途接入或在酷狗拖动后，可用下面的按钮校准。</p>
        <div class="syncRow"><button id="kgSyncAlign" type="button">以当前歌词进度估算</button><button id="kgSyncZero" type="button">从头估算</button></div>
      </div>
      <label>同步偏移 <span class="syncOffset"><button id="kgSyncMinus" type="button">−0.1s</button><output id="kgSyncOffset">+0.0s</output><button id="kgSyncPlus" type="button">+0.1s</button></span></label>
      <details class="syncDiagnostics"><summary>原始／外推进度诊断</summary><pre id="kgSyncDiagnostics"></pre></details>
      <button id="kgSyncOff" type="button">关闭同步</button>
    </div>`;
  settings.insertBefore(panel,document.querySelector('#closeSettings'));
  const element=id=>panel.querySelector('#'+id);
  const enabledInput=element('kgSyncEnabled'),modeInput=element('kgSyncMode');
  const status=element('kgSyncStatus'),match=element('kgSyncMatch');
  let token=localStorage.getItem('juzi_taskbar_pair_v1');
  if(!/^[a-f0-9]{32}$/i.test(token||'')){token=crypto.randomUUID().replaceAll('-','');localStorage.setItem('juzi_taskbar_pair_v1',token);}
  let mode=localStorage.getItem('juzi_taskbar_mode_v1')||'auto';
  if(!['auto','estimate','recognize'].includes(mode))mode='auto';
  modeInput.value=mode;
  let offset=Number(localStorage.getItem('juzi_taskbar_offset_v1'))||0;
  offset=Math.max(-30,Math.min(30,offset));
  let enabled=false,takeover=false,transport=null,lastMedia=null,lastArrival=0;
  let epoch='',sequence=0,loadedKey='',loadedArtist='',loadedSongKey='',busy=false,generation=0,lastSentAt=0;
  let estimateReady=false,leadApplied=false,temporarilyBlocked=false,renderedCandidates='',notice='',wasConnected=false;
  const choices=new Map();
  const sourceTitle=media=>normalized(media.source)+'|'+titleKey(media.title);
  const songKey=song=>normalized(song.title)+'|'+normalized(song.artist);
  const mediaKey=media=>sourceTitle(media)+'|'+artists(media.artist).sort().join(',');
  const text=(id,value)=>{element(id).textContent=value;};
  function paint(){
    element('kgSyncOptions').hidden=!enabled;
    element('kgSyncEstimate').hidden=mode!=='estimate'&&!(mode==='auto'&&lastMedia?.connected&&!lastMedia.timelineValid);
    text('kgSyncOffset',(offset>=0?'+':'')+offset.toFixed(1)+'s');
    element('kgSyncCode').value=host.room()+'.'+token;
    element('kgSyncResume').disabled=!enabled||!lastMedia?.connected;
    element('kgSyncManual').disabled=!enabled||takeover;
    if(!enabled){status.textContent='已关闭，使用原有手动模式';return;}
    if(takeover){status.textContent='人工接管中 · '+(notice||'已暂停自动驱动')+'；外部状态不会覆盖操作';return;}
    if(temporarilyBlocked){status.textContent='自动同步保持开启 · 当前抽奖或本地音频流程暂缓跟随，结束后自动继续';return;}
    if(!lastMedia?.connected||Date.now()-lastArrival>4000){status.textContent=notice||'等待 Windows 连接器连接';return;}
    if(mode==='recognize'){status.textContent='已连接 · 仅识别歌曲，歌词进度手动控制';return;}
    if(mode==='estimate'){status.textContent=estimateReady?'估算同步中 · 暂停/继续跟随酷狗':'已连接 · 正在自动载入并从头估算';return;}
    status.textContent=lastMedia.timelineValid?'已连接 · 使用 TaskbarLyrics 时间轴同步':
      (estimateReady?'自动从头估算中 · 暂停/继续跟随酷狗':'已连接 · 正在自动载入并从头估算');
  }
  function manual(reason='手动操作',explicit=false){
    // Existing player hooks also fire for programmatic playback and remote
    // commands. Only the dedicated takeover button may leave automatic mode.
    if(!enabled||takeover||!explicit)return;
    takeover=true;notice=reason;generation++;host.release();paint();
  }
  window.JuziExternalSync={manual};
  function disconnect(){
    generation++;transport?.end();transport=null;host.release();
    lastMedia=null;epoch='';sequence=0;lastArrival=0;lastSentAt=0;wasConnected=false;
  }
  function setEnabled(value){
    enabled=value;enabledInput.checked=value;takeover=false;notice='';
    disconnect();loadedKey='';loadedArtist='';loadedSongKey='';estimateReady=false;leadApplied=false;temporarilyBlocked=false;
    if(value){
      transport=host.transport();
      transport.on('connect',()=>{notice='等待连接器提供状态';paint();});
      transport.on('close',()=>{notice='网页连接已断开，手动操作仍可使用';host.release();paint();});
      transport.on('message',(_,raw)=>{
        if(!enabled||typeof raw!=='string'||raw.length>12000)return;
        let packet;try{packet=JSON.parse(raw);}catch{return;}
        if(!validPacket(packet,token))return;
        if(packet.sentAt<lastSentAt)return;
        // A relay reconnect is not evidence that the music restarted.
        if(packet.epoch!==epoch){epoch=packet.epoch;sequence=0;generation++;}
        if(packet.sequence<=sequence)return;
        sequence=packet.sequence;lastSentAt=packet.sentAt;lastArrival=Date.now();lastMedia=packet.media;if(!takeover)notice='';
        text('kgSyncSong',lastMedia.connected?lastMedia.title+' · '+lastMedia.artist+' · '+(lastMedia.playing?'播放中':'已暂停'):'未找到所选播放器的媒体会话');
        text('kgSyncDiagnostics','引擎：TaskbarLyrics / '+(lastMedia.strategy||'')+'\n来源：'+lastMedia.source+
          '\n原始位置：'+lastMedia.rawPosition+'s\n上游外推：'+lastMedia.extrapolatedPosition+'s\n上游选中：'+lastMedia.selectedPosition+
          's\n上报时间：'+lastMedia.lastUpdatedUtc+'\n有效时间轴：'+(lastMedia.timelineValid?'是':'否'));
        if(!lastMedia.connected){host.release();estimateReady=false;wasConnected=false;temporarilyBlocked=false;}
        paint();schedule();
      });
    }
    paint();
  }
  function showCandidates(items,media){
    const key=mediaKey(media)+'|'+items.map(s=>s.id||s.title+s.artist).join(',');
    if(key===renderedCandidates)return;
    renderedCandidates=key;const list=element('kgSyncCandidates');list.replaceChildren();
    items.slice(0,8).forEach(song=>{
      const button=document.createElement('button');button.type='button';button.textContent=song.title+' · '+song.artist;
      const identity=mediaKey(media);
      button.onclick=()=>{if(lastMedia&&mediaKey(lastMedia)===identity){choices.set(identity,song);renderedCandidates='';schedule();}};
      list.append(button);
    });
  }
  async function apply(media,ticket){
    if(!media.connected||takeover||!enabled||Date.now()-lastArrival>4000)return;
    if(host.snapshot().busy){temporarilyBlocked=true;host.release();paint();return;}
    temporarilyBlocked=false;
    const current=host.snapshot(),key=sourceTitle(media);
    let chosen=choices.get(mediaKey(media));
    const result=candidates(host.songs(),media);
    if(!chosen && result.confident)chosen=result.items[0];
    // A later second artist is metadata enrichment, not another track start.
    const sameLoaded=loadedKey===key&&overlaps(loadedArtist,media.artist)&&current.available&&songKey(current)===loadedSongKey;
    if(sameLoaded){chosen=host.songs().find(s=>s.title===current.title&&s.artist===current.artist)||chosen;}
    if(!chosen){
      match.textContent=result.items.length?'找到候选，请选择对应版本':'本地歌词库没有匹配歌曲，保留当前歌词';
      showCandidates(result.items,media);host.release();return;
    }
    const sameSong=current.available&&current.title===chosen.title&&current.artist===chosen.artist;
    const changed=loadedKey!==''&&loadedKey!==key&&wasConnected;
    if(changed||!sameSong){estimateReady=false;leadApplied=false;}
    if(!sameSong){
      match.textContent='正在载入歌词…';
      const allowed=()=>enabled&&!takeover&&ticket===generation&&lastMedia&&sourceTitle(lastMedia)===key&&!host.snapshot().busy;
      const loaded=await host.load(chosen,allowed);
      if(!allowed())return;
      if(!loaded){match.textContent='这首歌的本地歌词无法载入，保留手动控制';return;}
    }
    if(!enabled||takeover||ticket!==generation||lastMedia!==media)return;
    loadedKey=key;loadedArtist=media.artist;loadedSongKey=songKey(chosen);wasConnected=true;
    match.textContent='歌词匹配：'+chosen.title+' · '+chosen.artist;
    element('kgSyncCandidates').replaceChildren();renderedCandidates='';
    if(mode==='auto'&&media.timelineValid){
      if(media.playing)leadApplied=true;
      host.clock(Math.max(0,media.position+offset+(leadApplied?START_LEAD:0)),media.playing);
      estimateReady=true;
    }else if(mode==='estimate'||mode==='auto'){
      if(changed||!estimateReady||!sameSong){estimateReady=true;leadApplied=media.playing;host.align(Math.max(0,offset+(leadApplied?START_LEAD:0)));}
      if(media.playing&&!leadApplied){host.align(Math.max(0,host.snapshot().time+START_LEAD+Math.min(0,offset)));leadApplied=true;}
      host.playing(media.playing);
    }else host.release();
    paint();
  }
  async function schedule(){
    if(busy)return;
    busy=true;
    try{
      let media;
      do{media=lastMedia;if(media)await apply(media,generation);}while(lastMedia!==media&&enabled&&!takeover);
    }catch(error){match.textContent='同步暂不可用：'+error.message;host.release();}
    finally{busy=false;}
  }
  enabledInput.onchange=()=>setEnabled(enabledInput.checked);
  element('kgSyncOff').onclick=()=>setEnabled(false);
  element('kgSyncManual').onclick=()=>manual('已主动接管',true);
  element('kgSyncResume').onclick=()=>{takeover=false;notice='';generation++;paint();schedule();};
  element('kgSyncCopy').onclick=async()=>{
    const input=element('kgSyncCode');
    try{await navigator.clipboard.writeText(input.value);notice='';text('kgSyncCopy','已复制');}
    catch{input.focus();input.select();text('kgSyncCopy','请复制选中内容');}
    setTimeout(()=>text('kgSyncCopy','复制'),1500);
  };
  modeInput.onchange=()=>{
    generation++;mode=modeInput.value;host.release();
    localStorage.setItem('juzi_taskbar_mode_v1',mode);paint();schedule();
  };
  function adjustOffset(delta){
    offset=Math.round(Math.max(-30,Math.min(30,offset+delta))*10)/10;
    localStorage.setItem('juzi_taskbar_offset_v1',String(offset));
    if((mode==='estimate'||(mode==='auto'&&!lastMedia?.timelineValid))&&estimateReady&&!takeover)host.align(host.snapshot().time+delta);
    paint();schedule();
  }
  element('kgSyncMinus').onclick=()=>adjustOffset(-.1);
  element('kgSyncPlus').onclick=()=>adjustOffset(.1);
  function align(fromZero){
    if(!enabled||!lastMedia?.connected||host.snapshot().busy||!host.snapshot().available)return;
    takeover=false;notice='';generation++;estimateReady=true;
    if(fromZero){
      leadApplied=lastMedia.playing;
      host.align(Math.max(0,offset+(leadApplied?START_LEAD:0)));
    }else leadApplied=true;
    host.playing(lastMedia.playing);paint();schedule();
  }
  element('kgSyncAlign').onclick=()=>align(false);
  element('kgSyncZero').onclick=()=>align(true);
  setInterval(()=>{
    if(enabled&&lastArrival&&Date.now()-lastArrival>4000){
      host.release();lastMedia=null;wasConnected=false;temporarilyBlocked=false;generation++;
      notice='连接器已断开，保留当前歌词和手动控制';paint();
    }
  },1000);
  window.addEventListener('pagehide',()=>{transport?.end();host.release();});
  // Enabling is intentionally session-local; reloading always starts in manual mode.
  paint();
})();
