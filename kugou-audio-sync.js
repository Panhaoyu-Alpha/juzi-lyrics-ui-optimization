(function(){
 'use strict';
 const shared=window.JuziAcoustIDLogic;
 const favorites=['陈奕迅','容祖儿','张国荣','卫兰'];
 const simplified=s=>String(s||'').replaceAll('陳奕迅','陈奕迅').replaceAll('容祖兒','容祖儿').replaceAll('張國榮','张国荣').replaceAll('衛蘭','卫兰');
 const base=s=>simplified(s).replace(/[（(][^）)]*[）)]/g,'').trim();
 const live=s=>/\blive\b|现场|演唱会/i.test(String(s||'').replace(/Live For Today/gi,''));
 function sameArtist(a,b){
  const parts=s=>simplified(s).split(/\s*(?:\/|、|&|＆|;|；|,|，|\bfeat\.?\s|\bwith\s)\s*/i).map(shared.norm).filter(Boolean);
  return parts(a).some(name=>parts(b).includes(name));
 }
 function priority(item,track){
  const favorite=favorites.includes(simplified(item.artist)),isLive=live(item.title+' '+item.album);
  return favorite?(isLive?1:0):shared.similarity(item.artist,track.artist)>.65?(isLive?3:2):(isLive?5:4);
 }
 function rank(item,track,lines,text){
  const targets=[{...track,title:base(track.title),artist:simplified(track.source_artist||track.artist)}];
  const best=shared.rank({...item,title:base(item.title),artist:simplified(item.artist)},targets[0],lines,text);
  const title=Math.max(...targets.map(t=>shared.similarity(base(item.title),t.title)));
  const artist=Math.max(...targets.map(t=>shared.similarity(simplified(item.artist),t.artist)));
  const difference=best.error===null?15:best.approximateDuration?Math.max(0,best.error-20):best.error;
  const artistMatches=artist>=.65||sameArtist(item.artist,track.source_artist||track.artist);
  const special=s=>/[（(]\s*m\s*[）)]/i.test(s||'');
  const sameSong=shared.norm(base(item.title))===shared.norm(base(track.title))&&artistMatches&&lines.length>1&&special(item.title)===special(track.title);
  return {...best,...item,lines,text,priority:priority(item,track),versionMismatch:Number(live(item.title+' '+(item.album||''))!==live(track.title+' '+(track.album||''))),difference,sameSong,
   eligible:title>=.8&&artistMatches&&lines.length>1&&(best.error===null||difference<=30)};
 }
 function sort(a,b){return Number(b.eligible)-Number(a.eligible)||a.versionMismatch-b.versionMismatch||(Math.abs(a.difference-b.difference)>3?a.difference-b.difference:Number(b.local)-Number(a.local))||b.score-a.score||a.priority-b.priority;}
 function valid(p,token){const s=p?.state;return p?.type==='juzi-kugou-state'&&p.version===1&&p.engine==='KuGou'&&p.token===token&&/^[a-f0-9]{32}$/.test(p.epoch||'')&&Number.isSafeInteger(p.sequence)&&p.sequence>0&&Number.isFinite(p.sent_at)&&Math.abs(Date.now()-p.sent_at*1000)<10000&&s&&typeof s.enabled==='boolean'&&Number.isFinite(s.position)&&s.position>=0&&s.position<=86400&&typeof s.playing==='boolean'&&Number.isSafeInteger(s.version)&&typeof s.play_id==='string'&&(!s.track||typeof s.track.title==='string'&&typeof s.track.artist==='string');}
 window.JuziKugouLogic={base,rank,sort,priority,valid,favorites};
 const host=window.JuziMediaHost;if(!shared||!host||host.remote)return;
 const timing=window.JuziLyricTiming;
 const settings=document.querySelector('#settings');if(!settings)return;
 const panel=document.createElement('details');panel.className='syncDetails';panel.id='kugouAudioPanel';
 panel.innerHTML=`<summary>${juziIcon('music')} 酷狗听歌识曲 · 歌词定位</summary>
 <label class="syncSwitch">自动收音识曲<input id="kugouAudioEnabled" type="checkbox"></label>
 <p id="kugouAudioStatus" role="status">已关闭</p><div id="kugouAudioOptions" hidden>
 <p class="syncHint">采集这台 Windows 电脑播放的声音，约每 18 秒识别一次。音频片段发送给酷狗，歌词优先匹配本地，也可联网搜索。</p>
 <div class="syncRow"><button id="kugouAudioConnect" type="button">连接本机酷狗识曲程序</button></div>
 <details><summary>手动配对 / 更换电脑</summary><div class="syncRow"><input id="kugouAudioCode" readonly aria-label="酷狗识曲连接码"><button id="kugouAudioCopy" type="button">复制连接码</button></div></details>
 <label><input id="kugouAudioOnline" type="checkbox" checked> 同时联网搜索 LRC</label>
 <p class="syncHint">同名歌词优先陈奕迅、容祖儿、张国荣、卫兰的录音室版，其次 Live；结合歌名、歌手与时长筛选。</p>
 <p id="kugouAudioSong" class="syncHint"></p><p id="kugouAudioMatch" class="syncHint"></p>
 <div class="syncRow"><button id="kugouAudioMinus" type="button">歌词 −0.1秒</button><button id="kugouAudioPlus" type="button">歌词 +0.1秒</button><button id="kugouAudioPause" type="button">暂停 / 继续</button></div>
 <div class="syncRow"><button id="kugouAudioResync" type="button">重新识曲并定位</button><button id="kugouAudioManual" type="button">保留手动选歌</button></div>
 <div id="kugouAudioCandidates" class="syncHint"></div><div id="kugouAudioChoices"></div>
 </div>`;
 const group=document.createElement('section');group.className='taskbarSync syncCompact';
 const quick=document.createElement('div');quick.className='syncQuickbar';quick.innerHTML='<strong>听歌识曲</strong><button id="kugouQuickStart" type="button">开始</button>';
 const auto=panel.querySelector('.syncSwitch');auto.firstChild.textContent='自动';quick.insertBefore(auto,quick.lastChild);group.append(quick,panel);
 const quickError=document.createElement('p');quickError.setAttribute('role','alert');quickError.hidden=true;quickError.style.cssText='font-size:12px;color:#ffb9a1';group.insertBefore(quickError,panel);
 function reportError(message){quickError.textContent=message||'';quickError.hidden=!message;}
 panel.querySelector('summary').textContent='识曲设置';settings.insertBefore(group,document.querySelector('#closeSettings'));
 const compactStyle=document.createElement('style');compactStyle.textContent='.syncQuickbar{display:flex;align-items:center;gap:10px}.syncQuickbar strong{font-size:14px;margin-right:auto}.taskbarSync .syncQuickbar label{margin:0!important;min-height:36px}.taskbarSync .syncQuickbar button{flex:0!important;min-width:64px}.syncCompact>.syncDetails{padding-top:6px}.syncCompact>.syncDetails>summary{font-size:12px;color:#a28c79}';document.head.append(compactStyle);
 const el=id=>document.getElementById(id);
 let token=localStorage.getItem('juzi_kugou_pair_v1');
 if(!/^[a-f0-9]{32}$/.test(token||'')){token=crypto.randomUUID().replaceAll('-','');localStorage.setItem('juzi_kugou_pair_v1',token);}
 let enabled=true,automatic=false,transport=null,latest=null,epoch='',sequence=0,generation=0,loadedPlay='',attemptedPlay='',seenPlay='',appliedVersion=-1,manualHold=false,busy=false,controller=null,pendingCommand='',manualTimer=null,lastArrival=0,lastEnable=0;
 let choices=[],selectedChoice='',choicePlay='',browserDriver=null,refreshAfterRecognition=false;
 const code=()=>host.room()+'.'+token;
 function send(action,extra={}){const id=crypto.randomUUID();pendingCommand=id;if(browserDriver){Promise.resolve(browserDriver.control(action,extra,id)).catch(e=>{el('kugouAudioStatus').textContent=e.message;reportError(e.message);if(action==='enable'){automatic=false;el('kugouAudioEnabled').checked=false;}});return id;}if(!transport?.connected)return '';transport.publish('',JSON.stringify({type:'juzi-kugou-control',token,command_id:id,sent_at:Date.now()/1000,action,...extra}));return id;}
 function calibrate(){if(!enabled||!loadedPlay||manualHold)return;const s=host.snapshot();if(s.available){timing?.markAligned(loadedPlay);send('calibrate',{position:s.time,playing:s.playing});}}
 function manual(reason){if(!enabled||!loadedPlay)return;if(/手动选歌|清空歌词/.test(reason)){manualHold=true;generation++;controller?.abort();el('kugouAudioStatus').textContent='已保留手动选歌，下一首识曲后恢复';return;}if(/现场抽奖/.test(reason))return;clearTimeout(manualTimer);manualTimer=setTimeout(calibrate,100);}
 const previous=window.JuziExternalSync?.manual;
 window.JuziExternalSync={manual(reason,...args){previous?.(reason,...args);manual(reason);}};
 const previousPeer=window.JuziAudioSync?.calibratePeer;
 if(window.JuziAudioSync)window.JuziAudioSync.calibratePeer=()=>{previousPeer?.();manual('设备同步校准');};
 el('kugouAudioOnline').checked=localStorage.getItem('juzi_kugou_online_v1')!=='off';
 function setEnabled(value){
  automatic=!!value;el('kugouAudioEnabled').checked=automatic;el('kugouAudioOptions').hidden=false;el('kugouAudioCode').value=code();localStorage.setItem('juzi_kugou_enabled_v1',automatic?'on':'off');
  if(automatic)claimPlayer();
  if(browserDriver){send(automatic?'enable':'disable');return;}
  if(transport){send(automatic?'enable':'disable');return;}
  transport=host.transport();transport.on('connect',()=>{el('kugouAudioStatus').textContent='等待本机酷狗识曲程序，请点击连接';lastEnable=Date.now();send(automatic?'enable':'disable');});
  transport.on('close',()=>{el('kugouAudioStatus').textContent='连接暂断，当前歌词与手动操作保留';});
  transport.on('message',(_,raw)=>{
   if(browserDriver||!enabled||typeof raw!=='string'||raw.length>50000)return;let p;try{p=JSON.parse(raw);}catch{return;}if(!valid(p,token))return;
   receive(p);
  });
 }
 function receive(p){
   if(p.recognition?.phase==='error')reportError(p.recognition.message);else if(p.recognition?.phase==='recording')reportError('');
   if(timing)timing.stamp(p);
   if(p.state?.track&&p.state.track.timing_reliable===undefined&&timing?.offsetConflict(p.state.track)&&!timing.aligned(p.state.play_id)){
    p.state={...p.state,position:Math.max(0,Number(p.recognition?.elapsed)||Number(p.recognition?.seconds)||10),playing:true,track:{...p.state.track,timing_reliable:false,timing_mode:'estimated-from-capture'},reason:'位置未确认，正在从本次收音起点估算计时，可手动校准'};
   }
   if(refreshAfterRecognition&&p.recognition?.phase==='done'){refreshAfterRecognition=false;loadedPlay='';attemptedPlay='';generation++;controller?.abort();}
   if(p.epoch!==epoch){epoch=p.epoch;sequence=0;}if(p.sequence<=sequence)return;sequence=p.sequence;latest=p;lastArrival=Date.now();
   if(!browserDriver&&!p.state.enabled&&automatic&&Date.now()-lastEnable>2000){lastEnable=Date.now();send('enable');}
   const t=p.state.track;el('kugouAudioSong').textContent=t?`${t.title} · ${t.artist} · ${t.timing_reliable===false?'估算进度':'进度'} ${p.state.position.toFixed(1)} 秒`:'等待酷狗识曲…';
   if(t?.timing_reliable&&loadedPlay===p.state.play_id)el('kugouAudioMatch').textContent=el('kugouAudioMatch').textContent.replace(/ · 估算计时中：.*$/,' · 已校准进度');
   el('kugouAudioStatus').textContent=manualHold?'保留手动选歌':p.recognition?.phase==='error'?p.recognition.message:t?(browserDriver?'本网页识曲 · ':'已连接 · ')+p.state.reason:browserDriver?p.recognition?.message||'本网页收音已就绪':automatic?'已连接电脑 · 正在听歌':'自动识别已关闭，可一键识别';
   if(p.state.play_id&&seenPlay!==p.state.play_id){seenPlay=p.state.play_id;manualHold=false;attemptedPlay='';choices=[];selectedChoice='';generation++;controller?.abort();}
   schedule();
 }
 function claimPlayer(){window.JuziAudioSync?.setEnabled(false);const kg=document.querySelector('#kgSyncEnabled');if(kg?.checked){kg.checked=false;kg.dispatchEvent(new Event('change'));}}
 function recognizeOnce(){reportError('');claimPlayer();manualHold=false;refreshAfterRecognition=true;generation++;controller?.abort();send('once');el('kugouAudioMatch').textContent='正在一键识别，完成后自动选择版本并定位…';}
 function stopRecognition(){
  automatic=false;el('kugouAudioEnabled').checked=false;localStorage.setItem('juzi_kugou_enabled_v1','off');
  refreshAfterRecognition=false;generation++;controller?.abort();
  if(browserDriver?.halt)browserDriver.halt();else send('disable');
 }
 async function resolve(track,signal){
  const names=[...new Set([track.title,...(track.candidates||[]).map(s=>s.title)].map(base))].filter(Boolean);
  const local=host.songs().filter(s=>names.some(t=>shared.similarity(base(s.title),t)>=.72)).slice(0,35);
  const localItems=(await Promise.all(local.map(async item=>{try{const text=await host.readLyrics(item);return rank({...item,local:true},track,host.parseLyrics(text),text);}catch{return null;}}))).filter(Boolean).sort(sort);
  if(localItems.some(item=>item.eligible))return localItems;
  let online=[];
  if(el('kugouAudioOnline').checked){
   const searches=await Promise.all(names.slice(0,3).map(async title=>{try{return (await host.searchLyrics(title,signal)).results||[];}catch{return [];}}));
   const unique=new Map();for(const item of searches.flat()){if(item.hasSynced===false)continue;const key=item.source+'|'+item.id;if(!unique.has(key))unique.set(key,item);}
   const items=[...unique.values()].filter(s=>names.some(t=>shared.similarity(base(s.title),t)>=.75));
   items.sort((a,b)=>priority(a,track)-priority(b,track)||Math.abs((a.duration||0)-track.duration)-Math.abs((b.duration||0)-track.duration));
   online=await Promise.all(items.slice(0,8).map(async item=>{try{const value=await host.onlineLyrics(item,signal),text=value.syncedLyrics||'';return rank({...item,local:false},track,host.parseLyrics(text),text);}catch{return null;}}));
  }
  // If online search times out, the already-loaded local candidates remain usable.
  return [...localItems,...online].filter(Boolean).sort(sort);
 }
 async function install(item,play,ticket){
  const allowed=()=>enabled&&ticket===generation&&!manualHold&&latest?.state.play_id===play&&!host.snapshot().busy;
  if(!allowed())return false;
  if(!await host.loadLyrics({title:item.title,artist:item.artist,duration:latest?.state.track?.duration,...(item.lrc?{lrc:item.lrc}:{})},item.text,allowed)||!allowed())return false;
  const p=latest,s=p.state;
  // The driver already accounts for capture and lookup time. Never reconstruct
  // the clock using another device's wall time or an alternative recording.
  const position=timing?timing.target(p,play,'kugou'):s.position;
  host.align(position);host.playing(s.playing);loadedPlay=play;appliedVersion=s.version;selectedChoice=item.choiceId||'';
  host.syncPlayback?.();
  timing?.mark(play,'kugou');
  if(s.track.timing_reliable!==false)calibrate();
  const alternate=shared.similarity(s.track.source_artist,item.artist)<.65;
  el('kugouAudioMatch').textContent=`已载入：${item.title} · ${item.artist} · ${item.local?'本地 LRC':'联网 LRC'} · 时间差 ${item.error?.toFixed(1)??'未知'}秒${item.approximateDuration?'（歌词末行参考）':''}${alternate?' · 定位来自另一歌手版本，可人工校准':''}`;
  if(s.track.timing_reliable===false)el('kugouAudioMatch').textContent+=' · 估算计时中：从本次收音起点计算，位置未确认，请微调校准';
  if(!item.eligible)el('kugouAudioMatch').textContent+=' · 已自动选择同名同歌手歌词，版本时长待校准，可切换下方版本';
  return true;
 }
 async function apply(){
  const p=latest,s=p?.state;if(!enabled||!s?.track||!s.play_id||manualHold||host.snapshot().busy)return;
  if(loadedPlay!==s.play_id){
   if(attemptedPlay===s.play_id)return;attemptedPlay=s.play_id;const ticket=generation;controller?.abort();controller=new AbortController();
   const timer=setTimeout(()=>controller.abort(),14000);el('kugouAudioMatch').textContent='比较多个识曲候选、本地及联网 LRC…';
   let items;try{items=await resolve(s.track,controller.signal);}finally{clearTimeout(timer);}
   if(ticket!==generation||latest?.state.play_id!==s.play_id)return;
   el('kugouAudioCandidates').textContent='酷狗候选：'+(s.track.candidates||[]).map(c=>c.artist+'《'+c.title+'》').join('；');
   choices=items.slice(0,8).map((item,i)=>({...item,choiceId:s.play_id.slice(0,12)+'-'+i}));choicePlay=s.play_id;
   el('kugouAudioChoices').replaceChildren();choices.forEach(item=>{const b=document.createElement('button');b.type='button';b.textContent=`${item.title} · ${item.artist} · ${item.local?'本地':'联网'} · 时间差 ${item.error?.toFixed(1)??'?'}秒`;b.onclick=()=>install(item,s.play_id,generation);el('kugouAudioChoices').append(b);});
   const chosen=choices.find(i=>i.eligible)||choices.find(i=>i.sameSong&&i.approximateDuration&&i.versionMismatch===0);
   if(!chosen){el('kugouAudioMatch').textContent='已识别歌曲，但候选歌手或歌名不够吻合，请选择下方版本';return;}
   if(!await install(chosen,s.play_id,ticket)&&ticket===generation&&latest?.state.play_id===s.play_id)attemptedPlay='';
   return;
  }
  if(s.version!==appliedVersion){
   appliedVersion=s.version;if(p.command_id===pendingCommand){pendingCommand='';return;}
   const next=timing?timing.target(p,s.play_id,'kugou'):s.position;
   if(Math.abs(next-host.snapshot().time)>8){el('kugouAudioMatch').textContent='新定位跳变较大，已保留当前进度；可用遥控手动校准';return;}
   host.align(next);host.playing(s.playing);host.syncPlayback?.();
  }
 }
 async function schedule(){if(busy)return;busy=true;try{await apply();}catch(e){if(enabled)el('kugouAudioMatch').textContent=e.message;}finally{busy=false;}}
 el('kugouAudioEnabled').onchange=()=>{if(el('kugouAudioEnabled').checked)setEnabled(true);else stopRecognition();};
 el('kugouQuickStart').onclick=()=>{if(automatic||['recording','matching'].includes(latest?.recognition?.phase)||busy)stopRecognition();else recognizeOnce();};
 const quickTimer=setInterval(()=>{const running=automatic||['recording','matching'].includes(latest?.recognition?.phase)||busy;el('kugouQuickStart').textContent=running?'停止':'开始';el('kugouQuickStart').setAttribute('aria-label',running?'停止收音识曲':'开始收音识曲');},200);
 for(const id of ['audioSyncEnabled','kgSyncEnabled'])document.getElementById(id)?.addEventListener('change',e=>{if(e.target.checked&&enabled)setEnabled(false);});
 el('kugouAudioConnect').onclick=()=>window.open('http://127.0.0.1:3268/#pair='+encodeURIComponent(code()),'_blank','noopener');
 el('kugouAudioCopy').onclick=async()=>{try{await navigator.clipboard.writeText(code());el('kugouAudioCopy').textContent='已复制';}catch{el('kugouAudioCode').select();}};
 el('kugouAudioOnline').onchange=()=>localStorage.setItem('juzi_kugou_online_v1',el('kugouAudioOnline').checked?'on':'off');
 const adjust=delta=>{if(host.snapshot().available){host.align(Math.max(0,host.snapshot().time+delta));host.syncPlayback?.();calibrate();}};
 el('kugouAudioMinus').onclick=()=>adjust(-.1);el('kugouAudioPlus').onclick=()=>adjust(.1);
 el('kugouAudioPause').onclick=()=>{if(host.snapshot().available){host.playing(!host.snapshot().playing);calibrate();}};
 el('kugouAudioResync').textContent='一键识别并定位';el('kugouAudioResync').onclick=recognizeOnce;
 el('kugouAudioManual').onclick=()=>{manualHold=!manualHold;el('kugouAudioManual').textContent=manualHold?'恢复自动匹配':'保留手动选歌';if(!manualHold){loadedPlay='';attemptedPlay='';generation++;schedule();}};
 timing?.mount(el('kugouAudioOptions'),'kugou',({delta})=>{
  if(!loadedPlay||manualHold||document.querySelector('#kgSyncEnabled')?.checked)return;
  host.align(Math.max(0,host.snapshot().time-delta));host.syncPlayback?.();timing.mark(loadedPlay,'kugou');calibrate();
 },()=>!!loadedPlay&&!manualHold);
 setInterval(()=>{if(enabled&&lastArrival&&Date.now()-lastArrival>5000)el('kugouAudioStatus').textContent='电脑连接暂断，当前歌词继续，可手动校准';},1000);
 window.addEventListener('pagehide',()=>{clearInterval(quickTimer);transport?.end();browserDriver?.close();});
 window.JuziKugouSync={setEnabled,manual,recognizeOnce,stopRecognition,
  isBrowserDriver:driver=>browserDriver===driver,
  useBrowserDriver(driver){
   if(transport){if(automatic)send('disable');transport.end();transport=null;}
   browserDriver?.close();browserDriver=driver;automatic=false;el('kugouAudioEnabled').checked=false;localStorage.setItem('juzi_kugou_enabled_v1','off');
   latest=null;epoch='';sequence=0;loadedPlay='';attemptedPlay='';seenPlay='';choices=[];selectedChoice='';generation++;controller?.abort();
   if(!driver)setEnabled(false);
  },
  receiveBrowser(packet){if(browserDriver)receive({...packet,token});},
  snapshot(){return {automatic,connected:!!latest&&Date.now()-lastArrival<5000,phase:latest?.recognition?.phase||'idle',recognition:latest?.recognition||{},
   status:el('kugouAudioStatus').textContent,match:el('kugouAudioMatch').textContent,matching:busy,
   audio:latest?.audio||{devices:[],selected:{id:-1,name:'跟随 Windows 默认输出'}},delay:timing?.delay()||0,selectedVersion:selectedChoice,
   versions:choices.map(i=>({id:i.choiceId,title:i.title,artist:i.artist,album:i.album||i.recognition?.album||'',duration:i.duration,approximate:!!i.approximateDuration,local:!!i.local,error:i.error,live:live(i.title+' '+i.album)}))};},
  async remote(action,payload={}){
   if(action==='automatic'&&typeof payload.enabled==='boolean')setEnabled(payload.enabled);
   else if(action==='once')recognizeOnce();
   else if(action==='stop')stopRecognition();
   else if(action==='source'&&(Number.isInteger(payload.deviceId)||typeof payload.deviceId==='string'))send('source',{deviceId:payload.deviceId});
   else if(action==='sources-refresh')send('devices-refresh');
   else if(action==='delay'&&Number.isFinite(Number(payload.seconds))){if(loadedPlay&&!manualHold)timing?.claim('kugou');timing?.setDelay(payload.seconds);}
   else if(action==='version') {const item=choices.find(i=>i.choiceId===payload.versionId);if(item&&choicePlay===latest?.state.play_id)await install(item,choicePlay,generation);}
  }
 };
 setEnabled(localStorage.getItem('juzi_kugou_enabled_v1')==='on');
})();
