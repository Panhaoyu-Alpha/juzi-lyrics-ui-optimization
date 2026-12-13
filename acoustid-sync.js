(function(){
  'use strict';
  const norm=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[\s·•._\-，,、/&;；]+/g,'');
  function similarity(a,b){
    a=norm(a);b=norm(b);if(!a||!b)return 0;if(a===b)return 1;
    const aa=new Set([...a].slice(1).map((_,i)=>a.slice(i,i+2))),bb=new Set([...b].slice(1).map((_,i)=>b.slice(i,i+2)));
    return aa.size+bb.size?2*[...aa].filter(x=>bb.has(x)).length/(aa.size+bb.size):0;
  }
  function textScores(song,track){
    const title=Math.max(...[track.title,track.title_simplified].filter(Boolean).map(t=>similarity(song.title,t)));
    const artist=Math.max(...[track.artist,track.artist_simplified].filter(Boolean).map(a=>similarity(song.artist,a)),0);
    return {title,artist};
  }
  function rank(item,track,lines,text=''){
    const scores=textScores(item,track),end=lines.at(-1)?.t||0;
    const length=text.match(/\[length:\s*(\d+):(\d+(?:\.\d+)?)\s*\]/i);
    const full=length?Number(length[1])*60+Number(length[2]):Number(item.duration)||0;
    const duration=full||end,target=Number(track.duration)||0,error=target?Math.abs(target-duration):null;
    // Last lyric timestamp is a lower bound. A short instrumental outro is
    // not evidence of a different version; explicit durations have no allowance.
    const effective=error===null?15:!full&&duration<=target?Math.max(0,error-20):error;
    const versionPenalty=(/\b(?:live|remix)\b|现场|\(m\)/i.test(item.title)&&!/\b(?:live|remix)\b|现场|\(m\)/i.test(track.title)) ? .12 : 0;
    return {...item,lines,text,duration,error,approximateDuration:!full,
      score:.3*scores.title+.15*scores.artist+.5*Math.max(0,1-effective/60)+(item.local ? .05 : 0)-versionPenalty-(error||0)*.0001,
      eligible:scores.title>=.8&&scores.artist>=.65&&lines.length>1&&(error===null||effective<=45)};
  }
  function valid(packet,token,now=Date.now()){
    const s=packet?.state;
    return packet?.type==='juzi-audio-state'&&packet.version===1&&packet.engine==='AcoustID'&&packet.token===token&&
      /^[a-f0-9]{32}$/.test(packet.epoch||'')&&Number.isSafeInteger(packet.sequence)&&packet.sequence>0&&
      Number.isFinite(packet.sent_at)&&Math.abs(now-packet.sent_at*1000)<10000&&s&&typeof s.enabled==='boolean'&&
      Number.isFinite(s.position)&&s.position>=0&&s.position<=86400&&typeof s.playing==='boolean'&&
      Number.isSafeInteger(s.version)&&typeof s.play_id==='string'&&s.play_id.length<=40&&
      (!s.track||(typeof s.track.title==='string'&&s.track.title.length<=512&&typeof s.track.artist==='string'&&s.track.artist.length<=512));
  }
  window.JuziAcoustIDLogic={norm,similarity,textScores,rank,valid};
  const host=window.JuziMediaHost;if(!host||host.remote)return;
  const timing=window.JuziLyricTiming;
  const settings=document.querySelector('#settings');if(!settings)return;
  const panel=document.createElement('details');panel.className='taskbarSync';panel.id='audioSyncPanel';
  panel.innerHTML=`<summary>${juziIcon('equalizer')} 声音识曲 · AcoustID 从头同步</summary>
    <label class="syncSwitch">启用声音识曲同步<input id="audioSyncEnabled" type="checkbox"></label>
    <p id="audioSyncStatus" role="status">已关闭，使用手动播放</p>
    <div id="audioSyncOptions" hidden>
      <p class="syncHint">在播放音乐的 Windows 电脑运行连接器。先开启监听，再从头播歌；本地歌词优先，补算已播放时间，之后可自由微调。</p>
      <div class="syncRow"><button id="audioSyncConnect" type="button">连接本机识曲程序</button><a href="downloads/juzi-auto-sync-0.4.0-source.zip">下载电脑连接器</a></div>
      <details><summary>手动配对 / 更换电脑</summary><div class="syncRow"><input id="audioSyncCode" readonly aria-label="声音同步连接码"><button id="audioSyncCopy" type="button">复制连接码</button></div><p class="syncHint">在电脑识曲程序中粘贴连接码，配对后会记住。</p></details>
      <label><input id="audioSyncOnline" type="checkbox" checked> 同时联网搜索 LRC</label>
      <p id="audioSyncSong" class="syncHint"></p><p id="audioSyncMatch" class="syncHint"></p>
      <div class="syncRow"><button id="audioSyncMinus" type="button">歌词 −0.1秒</button><button id="audioSyncPlus" type="button">歌词 +0.1秒</button><button id="audioSyncZero" type="button">这首从头</button></div>
      <div class="syncRow"><button id="audioSyncPause" type="button">暂停 / 继续</button><button id="audioSyncManual" type="button">保留手动选歌</button></div>
      <div id="audioSyncChoices"></div><button id="audioSyncRetry" type="button">重新匹配歌词</button>
      <p class="syncHint">这是从头计时估算，不是声纹测得的进度。中途拖歌、静音暂停或无间隔切歌后，可用原有进度条和快进按钮校准。</p>
    </div>`;
  settings.insertBefore(panel,document.querySelector('#closeSettings'));
  const el=id=>panel.querySelector('#'+id);
  let token=localStorage.getItem('juzi_audio_pair_v1');
  if(!/^[a-f0-9]{32}$/.test(token||'')){token=crypto.randomUUID().replaceAll('-','');localStorage.setItem('juzi_audio_pair_v1',token);}
  let enabled=false,transport=null,latest=null,arrival=0,epoch='',sequence=0,generation=0;
  let loadedPlay='',attemptedPlay='',seenPlay='',appliedVersion=-1,busy=false,manualHold=false,lastEnable=0,pendingCommand='',suppressUntil=0;
  let manualTimer=null,controller=null;
  el('audioSyncOnline').checked=localStorage.getItem('juzi_audio_online_v1')!=='off';
  const code=()=>host.room()+'.'+token;
  function send(action,extra={}){
    if(!transport?.connected)return '';
    const id=crypto.randomUUID();pendingCommand=id;
    transport.publish('',JSON.stringify({type:'juzi-audio-control',token,command_id:id,sent_at:Date.now()/1000,action,...extra}));return id;
  }
  function calibrate(){
    if(!enabled||!loadedPlay||manualHold)return;
    const s=host.snapshot();if(!s.available)return;
    suppressUntil=Date.now()+1500;send('calibrate',{position:s.time,playing:s.playing});
  }
  function manual(reason){
    if(!enabled||!loadedPlay)return;
    if(/手动选歌|清空歌词/.test(reason)){manualHold=true;generation++;controller?.abort();el('audioSyncStatus').textContent='手动选歌中，下一首识曲后恢复';return;}
    if(/现场抽奖/.test(reason))return;
    suppressUntil=Date.now()+1500;clearTimeout(manualTimer);manualTimer=setTimeout(calibrate,100);
  }
  const priorManual=window.JuziExternalSync?.manual;
  window.JuziExternalSync={manual(reason,...args){priorManual?.(reason,...args);manual(reason);}};
  function setEnabled(value){
    if(!value&&enabled)send('disable');
    generation++;controller?.abort();transport?.end();transport=null;host.release();
    enabled=!!value;el('audioSyncEnabled').checked=enabled;el('audioSyncOptions').hidden=!enabled;
    el('audioSyncCode').value=code();localStorage.setItem('juzi_audio_enabled_v1',enabled?'on':'off');
    latest=null;arrival=0;epoch='';sequence=0;loadedPlay='';attemptedPlay='';seenPlay='';appliedVersion=-1;manualHold=false;pendingCommand='';
    if(!enabled){el('audioSyncStatus').textContent='已关闭，使用手动播放';return;}
    const kg=document.querySelector('#kgSyncEnabled');if(kg?.checked){kg.checked=false;kg.dispatchEvent(new Event('change'));}
    transport=host.transport();
    transport.on('connect',()=>{el('audioSyncStatus').textContent='等待电脑识曲程序，请先连接本机程序';lastEnable=Date.now();send('enable');});
    transport.on('close',()=>{generation++;controller?.abort();el('audioSyncStatus').textContent='中继断开，保留当前歌词及手动操作';});
    transport.on('message',(_,raw)=>{
      if(!enabled||typeof raw!=='string'||raw.length>30000)return;
      let packet;try{packet=JSON.parse(raw);}catch{return;}if(!valid(packet,token))return;
      if(packet.epoch!==epoch){epoch=packet.epoch;sequence=0;}
      if(packet.sequence<=sequence)return;sequence=packet.sequence;latest=timing?timing.stamp(packet):packet;arrival=Date.now();
      if(!packet.state.enabled&&Date.now()-lastEnable>3000){lastEnable=Date.now();send('enable');}
      const track=packet.state.track;
      el('audioSyncSong').textContent=track?[track.title,track.artist,'从头估算 '+packet.state.position.toFixed(1)+' 秒'].join(' · '):'正在听声音，等待识出歌曲…';
      el('audioSyncStatus').textContent=manualHold?'手动选歌中，下一首识曲后恢复':track?'已连接 · '+(packet.state.reason||'从头估算，人工微调保留'):'已连接电脑 · 请从头播放歌曲';
      if(packet.state.play_id&&seenPlay!==packet.state.play_id){seenPlay=packet.state.play_id;attemptedPlay='';manualHold=false;generation++;controller?.abort();}
      schedule();
    });
  }
  async function resolveLyrics(track,signal){
    const local=host.songs().filter(s=>{const x=textScores(s,track);return x.title>=.72&&x.artist>=.5;}).slice(0,15);
    const localRows=await Promise.all(local.map(async item=>{
      try{const text=await host.readLyrics(item);return rank({...item,local:true},track,host.parseLyrics(text),text);}catch{return null;}
    }));
    let onlineRows=[];
    if(el('audioSyncOnline').checked){
      try{
        const result=await host.searchLyrics((track.title_simplified||track.title)+' '+(track.artist_simplified||track.artist),signal);
        const items=(result.results||[]).filter(s=>{const x=textScores(s,track);return x.title>=.75&&x.artist>=.6&&s.hasSynced!==false;});
        items.sort((a,b)=>Math.abs((Number(a.duration)||0)-(track.duration||0))-Math.abs((Number(b.duration)||0)-(track.duration||0)));
        onlineRows=await Promise.all(items.slice(0,4).map(async item=>{
          try{const data=await host.onlineLyrics(item,signal),text=data.syncedLyrics||'';return rank({...item,local:false},track,host.parseLyrics(text),text);}catch{return null;}
        }));
      }catch{if(signal.aborted)throw new Error('已取消旧歌曲匹配');}
    }
    return [...localRows,...onlineRows].filter(Boolean).sort((a,b)=>b.score-a.score||Number(b.local)-Number(a.local));
  }
  async function install(item,play,ticket){
    const allowed=()=>enabled&&ticket===generation&&!manualHold&&latest?.state.play_id===play&&!host.snapshot().busy;
    if(!allowed())return false;
    const song={title:item.title,artist:item.artist,...(item.lrc?{lrc:item.lrc}:{})};
    if(!await host.loadLyrics(song,item.text,allowed)||!allowed())return false;
    const s=latest.state;
    host.align(timing?timing.target(latest,play,'acoustid'):s.position);host.playing(s.playing);
    timing?.mark(play,'acoustid');
    loadedPlay=play;appliedVersion=s.version;
    calibrate();
    el('audioSyncMatch').textContent='已载入：'+item.title+' · '+(item.local?'本地LRC':'联网LRC')+' · 时间差 '+(item.error===null?'未知':item.error.toFixed(1)+'秒')+(item.approximateDuration?'（按歌词末行参考）':'');
    return true;
  }
  async function apply(){
    const packet=latest,s=packet?.state;if(!enabled||!s?.enabled||!s.track||!s.play_id||manualHold)return;
    if(host.snapshot().busy){el('audioSyncStatus').textContent='当前演出流程暂缓自动切换，仍可手动操作';return;}
    if(loadedPlay!==s.play_id){
      if(attemptedPlay===s.play_id)return;
      attemptedPlay=s.play_id;
      const ticket=generation;controller?.abort();controller=new AbortController();
      const timeout=setTimeout(()=>controller?.abort(),10000);
      el('audioSyncMatch').textContent='按歌名、歌手和时间筛选本地及联网歌词…';
      let items;try{items=await resolveLyrics(s.track,controller.signal);}finally{clearTimeout(timeout);}
      if(!enabled||ticket!==generation||latest?.state.play_id!==s.play_id)return;
      el('audioSyncChoices').replaceChildren();
      items.slice(0,5).forEach(item=>{
        const button=document.createElement('button');button.type='button';button.textContent=item.title+' · '+item.artist+' · '+(item.local?'本地':'联网')+' · 时间差 '+(item.error?.toFixed(1)??'?')+'秒';
        button.onclick=()=>install(item,s.play_id,generation);el('audioSyncChoices').append(button);
      });
      const chosen=items.find(x=>x.eligible);
      if(!chosen){el('audioSyncMatch').textContent='未找到足够接近的同步歌词，请选候选或手动选歌';return;}
      await install(chosen,s.play_id,ticket);return;
    }
    if(s.version!==appliedVersion){
      appliedVersion=s.version;
      if(packet.command_id===pendingCommand){pendingCommand='';return;}
      if(Date.now()<suppressUntil)return;
      host.align(timing?timing.position(packet):s.position);host.playing(s.playing);
    }
  }
  async function schedule(){
    if(busy)return;busy=true;
    try{await apply();}catch(e){if(enabled)el('audioSyncMatch').textContent='歌词匹配暂不可用：'+e.message;}
    finally{busy=false;}
  }
  el('audioSyncEnabled').onchange=()=>setEnabled(el('audioSyncEnabled').checked);
  document.querySelector('#kgSyncEnabled')?.addEventListener('change',e=>{if(e.target.checked&&enabled)setEnabled(false);});
  el('audioSyncConnect').onclick=()=>window.open('http://127.0.0.1:18766/#pair='+encodeURIComponent(code()),'_blank','noopener');
  el('audioSyncCopy').onclick=async()=>{try{await navigator.clipboard.writeText(code());el('audioSyncCopy').textContent='已复制';}catch{el('audioSyncCode').select();}};
  el('audioSyncOnline').onchange=()=>localStorage.setItem('juzi_audio_online_v1',el('audioSyncOnline').checked?'on':'off');
  const adjust=delta=>{if(!host.snapshot().available)return;host.align(Math.max(0,host.snapshot().time+delta));calibrate();};
  el('audioSyncMinus').onclick=()=>adjust(-.1);el('audioSyncPlus').onclick=()=>adjust(.1);
  el('audioSyncZero').onclick=()=>{if(host.snapshot().available){host.align(0);host.playing(true);calibrate();}};
  el('audioSyncPause').onclick=()=>{if(host.snapshot().available){host.playing(!host.snapshot().playing);calibrate();}};
  el('audioSyncManual').onclick=()=>{manualHold=!manualHold;el('audioSyncManual').textContent=manualHold?'恢复本次自动同步':'保留手动选歌';if(!manualHold){loadedPlay='';generation++;schedule();}};
  el('audioSyncRetry').onclick=()=>{manualHold=false;loadedPlay='';attemptedPlay='';generation++;controller?.abort();schedule();};
  timing?.mount(el('audioSyncOptions'),'acoustid',({delta})=>{
    if(!enabled||!loadedPlay||manualHold||document.querySelector('#kgSyncEnabled')?.checked)return;
    host.align(Math.max(0,host.snapshot().time-delta));timing.mark(loadedPlay,'acoustid');calibrate();
  });
  setInterval(()=>{if(enabled&&arrival&&Date.now()-arrival>5000)el('audioSyncStatus').textContent='识曲连接暂断，当前歌词继续，仍可手动校准';},1000);
  window.addEventListener('pagehide',()=>transport?.end());
  window.JuziAudioSync={setEnabled,manual,calibratePeer:()=>manual('设备同步校准')};
  setEnabled(localStorage.getItem('juzi_audio_enabled_v1')==='on');
})();
