/* ===== 连接层：MQTT兼容shim（内部走Cloudflare Worker WebSocket，不依赖EMQX） ===== */
// Only the opt-in Windows shortcut joins the same server as the packaged Android app.
const pairedDesktop=location.hostname==='127.0.0.1'&&new URLSearchParams(location.search).get('relay')==='juzi';
const JUZI_RELAY_HOST=pairedDesktop?'juzi-lyrics.pages.dev':location.host;
function createMqttShim(room){
  const obj={ connected:false };
  const listeners={};
  let ws=null, closed=false, reconnectTimer=null, retry=0, gen=0;
  function emit(ev){ (listeners[ev]||[]).forEach(cb=>{try{cb();}catch(e){console.error(e);}}); }
  function schedule(){
    retry++;
    const delay=Math.min(1000*retry,8000);
    clearTimeout(reconnectTimer);
    reconnectTimer=setTimeout(connectWs,delay);
  }
  function connectWs(){
    // 修复：建新连接前彻底废弃旧连接（摘掉事件、close），防止僵尸连接残留在中继房间
    if(ws){
      try{
        ws.onopen=null; ws.onmessage=null; ws.onerror=null; ws.onclose=null;
        if(ws.readyState===0||ws.readyState===1) ws.close();
      }catch(e){}
    }
    const myGen=++gen;
    const proto=pairedDesktop||location.protocol==='https:'?'wss:':'ws:';
    const wsurl=proto+'//'+JUZI_RELAY_HOST+'/ws?room='+encodeURIComponent(room);
    try{ ws=new WebSocket(wsurl); }catch(e){ if(myGen===gen)schedule(); return; }
    ws.onopen=()=>{ if(myGen!==gen)return; retry=0; obj.connected=true; emit('connect'); if(!isRemoteMode&&room===getFixedRoomId())requestPeerSnapshot(); };
    ws.onmessage=(e)=>{
      if(myGen!==gen)return;
      (listeners['message']||[]).forEach(cb=>{try{cb('juzi/'+room+'/x',e.data);}catch(err){console.error(err);}});
    };
    ws.onerror=()=>{ if(myGen!==gen)return; emit('error'); };
    ws.onclose=()=>{
      if(myGen!==gen)return;
      obj.connected=false;
      emit('close');
      if(!closed) schedule();
    };
  }
  obj.connecting=()=>ws?.readyState===WebSocket.CONNECTING;
  obj.on=function(ev,cb){ (listeners[ev]||(listeners[ev]=[])).push(cb); };
  obj.subscribe=function(){};
  obj.publish=function(topic,msg){
    if(ws && ws.readyState===1){ try{ ws.send(msg); }catch(e){} }
  };
  obj.end=function(){ closed=true;obj.connected=false; clearTimeout(reconnectTimer); if(ws){ try{ ws.onopen=null; ws.onmessage=null; ws.onerror=null; ws.onclose=null; ws.close(); }catch(e){} } };
  obj.reconnect=function(){if(closed)return;clearTimeout(reconnectTimer);obj.connected=false;connectWs();};
  connectWs();
  return obj;
}
// 遥控器模式检测提前（主机端初始化要用它做守卫）
const requestedRoom=new URLSearchParams(location.search).get('remote');
let isRemoteMode=requestedRoom!==null;
if(isRemoteMode&&!/^[a-z0-9_-]{4,32}$/i.test(requestedRoom))location.replace('remote.html');

let audio=document.querySelector('#audio');
const playBtn=document.querySelector('#playBtn'), progress=document.querySelector('#progress');
const titleEl=document.querySelector('#nowTitle'), timeEl=document.querySelector('#time');
const lyricsTrack=document.querySelector('#lyricsTrack');
const lyricsViewport=document.querySelector('.lyricsViewport');
const localListEl=document.querySelector('#localList');
const filterInput=document.querySelector('#filterInput');
const playlistPanel=document.querySelector('#playlistPanel');
const playlistOverlay=document.querySelector('#playlistOverlay');
const singerScroll=document.querySelector('#singerScroll');
const playlistSongs=document.querySelector('#playlistSongs');
const closePlaylistBtn=document.querySelector('#closePlaylist');
const playlistBtn=document.querySelector('#playlistBtn');
let currentSinger=null;
const controls=document.querySelector('#controls');
const showControlsBtn=document.querySelector('#showControlsBtn');
const stage=document.querySelector('#stage');
const searchPanel=document.querySelector('#searchPanel');
const appEl=document.querySelector('#app');
const logoBg=document.querySelector('#logoBg');
const seekFeedback=document.querySelector('#seekFeedback');
let isLocked=false;
let current={title:'',lyrics:[]}, localSongs=[];
let virtTime=0, virtTimer=null, virtPlaying=false;
let endScreenTimer=null;
// 更新结束画面时间
setInterval(()=>{
  if(isRemoteMode)return;
  const now=new Date();
  const h=String(now.getHours()).padStart(2,'0');
  const m=String(now.getMinutes()).padStart(2,'0');
  const endT=document.querySelector('#endTime');
  if(endT)endT.textContent=h+':'+m;
  const days=['日','一','二','三','四','五','六'];
  const endD=document.querySelector('#endDate');
  if(endD)endD.textContent=now.getFullYear()+'年'+(now.getMonth()+1)+'月'+now.getDate()+'日 星期'+days[now.getDay()];
},1000);
let hideTimer=null, seekFbTimer=null;
let wakeLock=null,wakeGeneration=0;

/* ===== 全屏歌名渐隐 ===== */
const titleSplash=document.querySelector('#titleSplash');
const titleSplashSong=document.querySelector('#titleSplashSong');
const titleSplashArtist=document.querySelector('#titleSplashArtist');
let titleSplashTimer=null;
let titleSplashHideTimer=null;
let titleSplashEnabled=true;
let lastSplashTitle='';

/* ===== 我的歌单系统 ===== */
const myPlaylistBtn=document.querySelector('#myPlaylistBtn');
const myPlaylistPanel=document.querySelector('#myPlaylistPanel');
const myPlaylistOverlay=document.querySelector('#myPlaylistOverlay');
const closeMyPlaylistBtn=document.querySelector('#closeMyPlaylist');
const mpListView=document.querySelector('#mpListView');
const mpEditView=document.querySelector('#mpEditView');
const mpAddView=document.querySelector('#mpAddView');
const mpList=document.querySelector('#mpList');
const mpEditSongs=document.querySelector('#mpEditSongs');
const mpAddList=document.querySelector('#mpAddList');
const mpPlaylistName=document.querySelector('#mpPlaylistName');
const mpPlayMode=document.querySelector('#mpPlayMode');
const mpInterval=document.querySelector('#mpInterval');
const mpAddFilter=document.querySelector('#mpAddFilter');

let playlists=[]; // {id, name, songs:[{artist,title}], mode:'manual'|'auto', interval:3}
let currentPlaylist=null, editingPlaylist=null;
let currentSongIndex=0;
let playlistPlaying=false;
let autoNextTimer=null;
const STORAGE_KEY='juzi_playlists';

/* 设备检测：手机/电脑 */
(function detectDevice(){
  const ua=navigator.userAgent;
  const isMobile=/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua)
    || (navigator.maxTouchPoints>0 && window.innerWidth<1024);
  if(isMobile){
    document.documentElement.classList.add('is-mobile');
  }else{
    document.documentElement.classList.add('is-desktop');
  }
  // 所有设备默认收起搜索面板
  document.querySelector('#searchPanel').classList.add('hiddenBar');
})();

function fmt(t){if(!isFinite(t))return '00:00';let m=Math.floor(t/60),s=Math.floor(t%60);return String(m).padStart(2,'0')+':'+String(s).padStart(2,'0')}
function parseLRC(text){
  if(typeof text!=='string')return [];
  const out=[],lines=text.split(/\r?\n/);
  const offset=Number(text.match(/\[offset:([+-]?\d+)\]/i)?.[1]||0)/1000;
  for(const line of lines){
    const ms=[...line.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
    const lyric=line.replace(/\[[^\]]+\]/g,'').trim();
    for(const m of ms){ if(lyric) out.push({t:Math.max(0,Math.round((Number(m[1])*60+Number(m[2])-offset)*1000)/1000),text:lyric}); }
  }
  return out.sort((a,b)=>a.t-b.t);
}
function onlineLrcCacheKey(song){
  const artist=String(song?.artist||'').trim().toLocaleLowerCase();
  const title=String(song?.title||'').trim().toLocaleLowerCase();
  return 'juzi_online_lrc_v1:'+encodeURIComponent(artist+'|||'+title);
}
function saveOnlineLrcCache(song,text){try{localStorage.setItem(onlineLrcCacheKey(song),text);}catch(e){}}
async function searchOnlineLrcCandidates(query,signal){
  const params=new URLSearchParams({q:query,title:query});
  let response=await fetch('/api/lrc/search?'+params,{signal,headers:{Accept:'application/json'}});
  if(response.status===404){
    const url=new URL('https://lrclib.net/api/search');url.searchParams.set('q',query);
    response=await fetch(url,{signal,headers:{'Lrclib-Client':'JuziLyricsWeb/1.0 (https://juzi-lyrics.pages.dev)',Accept:'application/json'}});
    if(!response.ok)throw new Error(response.status===429?'LRCLIB 正在限流，请稍后再搜。':'在线歌词搜索暂不可用。');
    const rows=await response.json();
    return {results:Array.isArray(rows)?rows.slice(0,20).map(item=>({source:'lrclib',id:String(item.id||''),title:item.trackName||item.name||'',artist:item.artistName||'',album:item.albumName||'',duration:Number(item.duration)||0,instrumental:!!item.instrumental,hasSynced:!!item.syncedLyrics,hasPlain:!!item.plainLyrics})):[],errors:[{source:'netease',message:'静态模式无法访问网易云搜索'}]};
  }
  const type=response.headers.get('content-type')||'';
  if(!type.includes('application/json'))throw new Error('在线歌词搜索服务暂不可用。');
  const payload=await response.json();
  if(!response.ok)throw new Error(payload.error||'在线歌词搜索失败。');
  return payload;
}
async function fetchOnlineLrcCandidate(item,signal){
  const params=new URLSearchParams({source:item.source,id:item.id});
  let response=await fetch('/api/lrc/lyrics?'+params,{signal,headers:{Accept:'application/json'}});
  if(response.status===404&&item.source==='lrclib')response=await fetch('https://lrclib.net/api/get/'+encodeURIComponent(item.id),{signal,headers:{Accept:'application/json'}});
  if(!response.ok)throw new Error(response.status===429?'歌词源正在限流，请稍后再试。':'这个版本的歌词暂时无法获取。');
  return response.json();
}
function setupOnlineLrcSearch({input,toggle,list,renderLocal,onCandidate}){
  if(!input||!toggle||!list)return;
  let timer=null,seq=0,controller=null,candidateController=null;
  const clearOnline=()=>{if(timer){clearTimeout(timer);timer=null;}seq++;if(controller){controller.abort();controller=null;}if(candidateController){candidateController.abort();candidateController=null;}list.querySelectorAll('.onlineLrcGroup').forEach(node=>node.remove());};
  const appendStatus=(message,isError=false)=>{
    const group=document.createElement('div');group.className='onlineLrcGroup';
    const line=document.createElement('div');line.className='onlineLrcStatus'+(isError?' error':'');line.textContent=message;group.appendChild(line);list.appendChild(group);
  };
  const startSearch=async query=>{
    const clean=String(query||'').trim();
    if(!toggle.checked)return;
    if(clean.length<2){if(clean)appendStatus('再输入一点关键词即可联网搜索。');return;}
    const token=++seq,active=new AbortController();controller=active;
    appendStatus('正在搜索 LRCLIB 和网易云…');
    try{
      const payload=await searchOnlineLrcCandidates(clean,active.signal);
      if(active.signal.aborted||token!==seq)return;
      const group=document.createElement('div');group.className='onlineLrcGroup';
      const heading=document.createElement('div');heading.className='onlineLrcHeading';heading.textContent='联网歌词候选';group.appendChild(heading);
      const items=Array.isArray(payload.results)?payload.results:[];
      if(!items.length){
        const failed=(payload.errors||[]).map(error=>error.source==='lrclib'?'LRCLIB':'网易云').join('、');
        const empty=document.createElement('div');empty.className='onlineLrcStatus';empty.textContent=failed?'暂无结果，'+failed+'暂时不可用。':'没有找到在线候选，试试缩短关键词。';group.appendChild(empty);
      }
      items.forEach(item=>{
        const row=document.createElement('button');row.type='button';row.className='onlineLrcItem';
        const song=document.createElement('span');song.className='onlineLrcTitle';song.textContent=(item.title||'未命名歌曲')+' — '+(item.artist||'未知歌手');
        const meta=document.createElement('span');meta.className='onlineLrcMeta';
        meta.textContent=(item.source==='lrclib'?'LRCLIB':'网易云')+' · '+(item.hasSynced?'有时间轴':item.hasPlain?'纯文本':'点选获取');
        row.append(song,meta);row.addEventListener('click',async()=>{
          if(row.classList.contains('loading'))return;
          if(candidateController)candidateController.abort();
          const lyricController=new AbortController();candidateController=lyricController;
          const priorMeta=meta.textContent;row.classList.add('loading');meta.textContent='正在获取歌词…';
          try{
            const lyrics=await fetchOnlineLrcCandidate(item,lyricController.signal);
            if(lyricController.signal.aborted||token!==seq)return;
            const text=lyrics.syncedLyrics||'';const lines=parseLRC(text);
            if(!lines.length){meta.textContent=lyrics.plainLyrics?'只有纯文本歌词，没有时间轴，无法同步播放。':'这个版本暂无可播放的 LRC 歌词。';row.classList.remove('loading');return;}
            const track={title:item.title||clean,artist:item.artist||''};
            saveOnlineLrcCache(track,text);
            row.classList.add('selected');
            await onCandidate({item,track,text,lines},row,meta);
          }catch(error){
            if(error.name==='AbortError')return;
            meta.textContent=error.message||'获取歌词失败，请重试。';row.classList.remove('loading');
          }finally{
            row.classList.remove('loading');
            if(lyricController.signal.aborted)meta.textContent=priorMeta;
            if(candidateController===lyricController)candidateController=null;
          }
        });
        group.appendChild(row);
      });
      const prior=list.querySelector('.onlineLrcGroup');if(prior)prior.remove();
      list.appendChild(group);
    }catch(error){
      if(error.name==='AbortError'||token!==seq)return;
      const prior=list.querySelector('.onlineLrcGroup');if(prior)prior.remove();
      appendStatus(error.message||'联网搜索失败，请稍后再试。',true);
    }finally{if(controller===active)controller=null;}
  };
  const refresh=()=>{
    clearOnline();
    renderLocal(input.value);
    if(toggle.checked){timer=setTimeout(()=>{timer=null;startSearch(input.value);},450);}
  };
  input.addEventListener('input',refresh);
  toggle.addEventListener('change',refresh);
}
function hasAudio(){return !!audio.getAttribute('src');}
function getCurTime(){return hasAudio()?audio.currentTime:virtTime;}
let eventSongEnd=0;
function getDuration(){
  if(window.JuziFolia?.active)return window.JuziFolia.duration();
  if(eventSongEnd)return eventSongEnd;
  if(hasAudio()&&isFinite(audio.duration))return audio.duration;
  if(Number.isFinite(current.duration)&&current.duration>0)return current.duration;
  if(current.lyrics.length)return current.lyrics[current.lyrics.length-1].t+3;
  return 0;
}

/* ===== 歌词渲染 + 平滑向上滚动 ===== */
function buildLyrics(){
  const viewH=lyricsViewport.clientHeight;
  if(!current.lyrics.length){
    // Resizing during a press must not detach the button before click.
    const label=current.title?'暂无歌词，重新选歌':'选择歌曲';
    const existing=lyricsTrack.querySelector('#chooseTrack');
    if(existing && existing.textContent===label)return;
    lyricsTrack.innerHTML='<div class="emptyStage"><img class="welcomeLogo" src="assets/logo.png" width="1076" height="414" alt="桔子好声音"><button type="button" id="chooseTrack">'+juziIcon('search')+label+'</button></div>';
    lyricsTrack.querySelector('button').onclick=()=>{if(searchPanel.classList.contains('hiddenBar'))toggleSearch();};
    lyricsTrack.style.transform='none';
    return;
  }
  let html=current.lyrics.map((l,i)=>{
    const text=String(l.text).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
    return `<div class="lyricLine" data-idx="${i}" tabindex="0" role="button" title="双击跳到这句歌词">${text}</div>`;
  }).join('');
  html+='<div class="lyricSpacer" style="height:'+(viewH/2)+'px"></div>';
  lyricsTrack.innerHTML=html;
}
function scrollLyrics(){
  window.JuziEffects?.render(lyricsViewport,current.title,current.artist,getCurTime(),isPlaying());
  if(!current.lyrics.length||dragState.dragging&&dragState.moved)return;
  const t=window.JuziScreenStyle?.displayTime(getCurTime())??getCurTime();
  let idx=0;
  for(let i=0;i<current.lyrics.length;i++){if(current.lyrics[i].t<=t)idx=i;else break;}
  const lines=lyricsTrack.children;
  const active=lines[idx];
  if(!active?.classList.contains('active')){
    lyricsTrack.querySelectorAll('.active,.near').forEach(n=>n.classList.remove('active','near'));
    active?.classList.add('active');
    if(idx>0)lines[idx-1].classList.add('near');
    if(idx+1<current.lyrics.length)lines[idx+1].classList.add('near');
  }
  if(active){
    const targetY=Math.max(lyricsViewport.clientHeight*.12,lyricsViewport.clientHeight*.5-active.offsetHeight/2);
    const ty=-(active.offsetTop)+targetY;
    lyricsTrack.style.transform=`translateY(${ty}px)`;
  }
}
function updateUI(){
  const dur=getDuration(), cur=getCurTime();
  progress.value=dur?(cur/dur*100):0;
  const label=fmt(cur)+' / '+fmt(dur);
  if(timeEl.textContent!==label)timeEl.textContent=label;
  progress.setAttribute('aria-valuetext',label);
  window.JuziStage?.update(current,cur,dur);
  scrollLyrics();
}

/* ===== 虚拟时钟（纯歌词模式） ===== */
function revealLyrics(){
  clearTimeout(endScreenTimer);endScreenTimer=null;
  document.querySelector('#endScreen').classList.remove('show');
  lyricsViewport.style.opacity='1';
}
function scheduleEndScreen(){
  clearTimeout(endScreenTimer);
  const endedTrack=current;
  endScreenTimer=setTimeout(()=>{
    endScreenTimer=null;
    // An old song's delayed end screen must never hide the next song.
    if(current!==endedTrack||isPlaying()||getCurTime()<getDuration()-.05)return;
    document.querySelector('#endScreen').classList.add('show');
    lyricsViewport.style.opacity='0';
  },10000);
}
function paintPlay(playing){
  const label=playing?'暂停':'播放';
  playBtn.innerHTML=juziIcon(playing?'pause':'play');
  playBtn.setAttribute('aria-label',label);
  playBtn.title=label+' (空格)';
}
paintPlay(false);
function startVirt(){
  revealLyrics();
  if(virtTimer||!getDuration())return;
  virtPlaying=true; paintPlay(true);
  let last=performance.now();
  virtTimer=setInterval(()=>{
    const now=performance.now();
    virtTime+=(now-last)/1000; last=now;
    const dur=getDuration();
    if(virtTime>=dur && dur>0){
      virtTime=dur;
      if(eventSongEnd){stopVirt();updateUI();endEventSong("ended");return;}
      // 10秒后显示结束画面
      scheduleEndScreen();
      stopVirt();
      showControls();
      scheduleNextSong();
    }
    updateUI();
  },80);
}
function stopVirt(){
  if(virtTimer){clearInterval(virtTimer);virtTimer=null;}
  virtPlaying=false; paintPlay(false);
  window.JuziEffects?.render(lyricsViewport,current.title,current.artist,getCurTime(),false);
  document.getElementById('cueCount')?.setAttribute('hidden','');
  releaseScreenOn();
}
function isPlaying(){return hasAudio()?!audio.paused:virtPlaying;}
function doPlay(){
  cancelNextSong();
  if(!syncInRemoteCall)syncRemoteUntil=0;
  window.JuziExternalSync?.manual("播放歌词");
  const eventPanel=document.querySelector('#eventLuckyHostPanel');
  if(eventPanel && !eventPanel.classList.contains('hidden')){
    const host=document.querySelector('#eventLuckyHostFrame')?.contentWindow;
    if(host?.requestSongPlayback?.())return;
  }

  // 隐藏结束画面
  revealLyrics();
  if(!hasAudio()&&!getDuration()){
    if(!current.title&&searchPanel.classList.contains('hiddenBar'))toggleSearch();
    return;
  }
  if(hasAudio()){audio.play().catch(error=>{
    if(!isPlaying())releaseScreenOn();
    if(error.name!=='AbortError')window.JuziSound?.notice('播放失败，请检查音源或重新导入伴奏');
  });}
  else{
    if(!eventSongEnd && virtTime>=getDuration()-0.5)virtTime=0;
    startVirt();
  }
  keepScreenOn();
}
function togglePlay(){
  if(window.JuziFolia?.remote({type:'playpause'}))return;
  if(!syncInRemoteCall)syncRemoteUntil=0;
  window.JuziExternalSync?.manual("暂停/继续歌词");
  if(isPlaying()){
    if(hasAudio())audio.pause();else stopVirt();
    showControls();
    return;
  }
  if(window.JuziMusicOutput?.playCurrent())return;
  doPlay();resetHideTimer();
}
function seekBy(sec){
  cancelNextSong();
  if(window.JuziFolia?.active){window.JuziFolia.command('seek',getCurTime()+sec);return;}
  if(!syncInRemoteCall)syncRemoteUntil=0;
  window.JuziExternalSync?.manual("调整歌词进度");
  endEventSong('changed');
  revealLyrics();

  if(hasAudio()){
    audio.currentTime=Math.max(0,Math.min(audio.duration||0,audio.currentTime+sec));
  }else{
    virtTime=Math.max(0,Math.min(getDuration(),virtTime+sec));
    updateUI();
  }
}

// Cue seeking reuses the normal transport and never changes play/pause state.
function seekToLyric(position){
  if(!current.lyrics.length||!Number.isFinite(position)||position<0)return false;
  seekBy(Math.min(getDuration(),position)-getCurTime());
  updateUI();publishPlayerState(true);broadcastPeerPlaybackNow();
  return true;
}

/* ===== 屏幕常亮（防止手机息屏） ===== */
async function keepScreenOn(){
  try{
    if(navigator.wakeLock&&(!wakeLock||wakeLock.released)){
      const generation=++wakeGeneration;
      const lock=await navigator.wakeLock.request('screen');
      if(generation===wakeGeneration)wakeLock=lock;else await lock.release();
    }
  }catch(e){}
}
function releaseScreenOn(){
  wakeGeneration++;
  if(wakeLock){try{wakeLock.release();}catch(e){}wakeLock=null;}
}
// 页面从后台切回前台时重新请求常亮
document.addEventListener('visibilitychange',()=>{
  if(!document.hidden && isPlaying()){keepScreenOn();}
});

/* ===== 双击快进快退反馈 ===== */
function showSeekFeedback(sec){
  if(seekFbTimer){clearTimeout(seekFbTimer);}
  seekFeedback.textContent = sec>0 ? `+${sec}s` : `${sec}s`;
  seekFeedback.classList.remove('hidden');
  seekFeedback.style.animation='none';
  seekFeedback.offsetHeight; // 触发重排
  seekFeedback.style.animation='';
  seekFbTimer=setTimeout(()=>{seekFeedback.classList.add('hidden');},800);
}

/* ===== 控制栏+歌单 自动隐藏 ===== */
function setControlsVisible(visible){
  controls.classList.toggle('hiddenBar',!visible);
  if(!visible) searchPanel.classList.add('hiddenBar');
  document.body.classList.toggle('controlsHidden',!visible);
}
function showControls(){
  if(isLocked)return;
  setControlsVisible(true);
  resetHideTimer();
}
function toggleSearch(){
  searchPanel.classList.toggle('hiddenBar');
  if(!searchPanel.classList.contains('hiddenBar')){
    // 确保搜索栏在视口顶部，聚焦输入框，歌单滚到顶部
    window.scrollTo(0,0);
    if(!localListEl.childElementCount)renderLocalList(filterInput.value);
    localListEl.scrollTop=0;
    setTimeout(()=>{if(!searchPanel.classList.contains('hiddenBar'))filterInput.focus();},100);
  }else{
    filterInput.blur();resetHideTimer();
  }
}
function hideControls(){
  if(document.body.matches('.win-page,.mdAlbumMode'))return;
  if(isPlaying()&&searchPanel.classList.contains('hiddenBar')&&!controls.querySelector(':focus-visible')&&!document.querySelector('dialog[open]')){
    setControlsVisible(false);
  }
}
function resetHideTimer(){
  if(hideTimer)clearTimeout(hideTimer);
  if(!isPlaying()||isLocked)return;
  hideTimer=setTimeout(hideControls,3000);
}
function hideNow(){
  setControlsVisible(false);
  if(hideTimer)clearTimeout(hideTimer);
}
stage.addEventListener('click',()=>{if(!dragJustEnded)showControls();});
stage.addEventListener('touchstart',()=>{if(!dragJustEnded)showControls();},{passive:true});
controls.addEventListener('click',e=>{e.stopPropagation();showControls();});
controls.addEventListener('touchstart',e=>{e.stopPropagation();showControls();},{passive:true});
showControlsBtn?.addEventListener('click',e=>{e.stopPropagation();showControls();});
document.querySelector('#endScreen')?.addEventListener('pointerdown',()=>showControls(),{passive:true});

/* ===== 拖动歌词调整进度（优化版：rAF节流+缓存高亮行） ===== */
let dragState={dragging:false,startY:0,startTime:0,lastY:0,moved:false,pendingY:0};
let dragJustEnded=false;
const DRAG_SENSITIVITY=0.05;
const DRAG_THRESHOLD=8;
let lastDragIdx=-1; // 缓存上次高亮行索引，避免每次都遍历所有行
let rafId=null; // requestAnimationFrame id

function onDragStart(y){
  if(!current.lyrics.length)return;
  dragState.dragging=true;
  lyricsTrack.style.transition='none';
  dragState.startY=y;
  dragState.lastY=y;
  dragState.pendingY=y;
  dragState.moved=false;
  dragState.startTime=getCurTime();
  lastDragIdx=Number(lyricsTrack.querySelector('.active')?.dataset.idx??-1);
  if(hideTimer)clearTimeout(hideTimer);
  if(rafId){cancelAnimationFrame(rafId);rafId=null;}
}

function doDragUpdate(){
  rafId=null;
  if(!dragState.dragging||!dragState.moved)return;
  const y=dragState.pendingY;
  const delta=(dragState.startY-y)*DRAG_SENSITIVITY;
  let newTime=dragState.startTime+delta;
  newTime=Math.max(0,Math.min(getDuration(),newTime));
  // 预览歌词位置
  const t=newTime;
  let idx=0;
  for(let i=0;i<current.lyrics.length;i++){if(current.lyrics[i].t<=t)idx=i;else break;}
  // 只改变化的行，不遍历所有
  if(idx!==lastDragIdx){
    const lines=lyricsTrack.children;
    // 清除旧高亮（只清相邻几行，不清所有）
    if(lastDragIdx>=0){
      for(let di=-1;di<=1;di++){
        const oldLine=lines[lastDragIdx+di];
        if(oldLine&&oldLine.classList.contains('lyricLine')){
          oldLine.classList.remove('active','near');
        }
      }
    }
    // 设置新高亮
    for(let di=-1;di<=1;di++){
      const line=lines[idx+di];
      if(line&&line.classList.contains('lyricLine')){
        if(di===0)line.classList.add('active');
        else line.classList.add('near');
      }
    }
    lastDragIdx=idx;
    // 滚动到当前行
    const active=lines[idx];
    if(active){
      const targetY=Math.max(lyricsViewport.clientHeight*.12,lyricsViewport.clientHeight*.5-active.offsetHeight/2);
      const ty=-(active.offsetTop)+targetY;
      lyricsTrack.style.transform=`translateY(${ty}px)`;
    }
  }
  seekFeedback.classList.remove('hidden');
  seekFeedback.textContent=`${fmt(newTime)}`;
  dragState.lastY=y;
}

function onDragMove(y){
  if(!dragState.dragging)return;
  if(Math.abs(y-dragState.startY)>DRAG_THRESHOLD)dragState.moved=true;
  if(!dragState.moved)return;
  window.JuziExternalSync?.manual("滑动歌词");
  dragState.pendingY=y;
  dragState.lastY=y; // 手势结束时总是使用最新坐标，不丢 rAF 间隔内的最后位移
  // 用requestAnimationFrame节流，每帧只更新一次
  if(!rafId){
    rafId=requestAnimationFrame(doDragUpdate);
  }
}

function onDragEnd(){
  if(!syncInRemoteCall)syncRemoteUntil=0;
  if(!dragState.dragging)return;
  const wasMoved=dragState.moved;
  dragState.dragging=false;
  lyricsTrack.style.transition='transform 0.3s ease-out';
  if(rafId){cancelAnimationFrame(rafId);rafId=null;}
  seekFeedback.classList.add('hidden');
  if(wasMoved){
    cancelNextSong();
    endEventSong('changed');

    const delta=(dragState.startY-dragState.lastY)*DRAG_SENSITIVITY;
    let newTime=dragState.startTime+delta;
    newTime=Math.max(0,Math.min(getDuration(),newTime));
    if(window.JuziFolia?.active){window.JuziFolia.command('seek',newTime);dragJustEnded=true;setTimeout(()=>{dragJustEnded=false;},350);return;}
    if(hasAudio()){audio.currentTime=newTime;}
    else{virtTime=newTime;updateUI();}
    const sel=document.querySelector('#fontSize');
    if(sel)applyFontSize(sel.value);
    dragJustEnded=true;
    setTimeout(()=>{dragJustEnded=false;},350);
  }
  resetHideTimer();
}
// 触摸事件
lyricsViewport.addEventListener('touchstart',e=>{onDragStart(e.touches[0].clientY);},{passive:true});
lyricsViewport.addEventListener('touchmove',e=>{e.preventDefault();onDragMove(e.touches[0].clientY);},{passive:false});
lyricsViewport.addEventListener('touchend',onDragEnd);
// 鼠标事件（桌面端）
lyricsViewport.addEventListener('mousedown',e=>{onDragStart(e.clientY);});
window.addEventListener('mousemove',e=>{onDragMove(e.clientY);});
window.addEventListener('mouseup',onDragEnd);

/* iOS高度自适应：地址栏显示/隐藏时重新计算可视高度 */
function fixIOSHeight(){
  if(isRemoteMode)return;
  const mainEl=document.querySelector('main');
  if(!mainEl)return;
  const h=window.visualViewport?.height||window.innerHeight;
  document.documentElement.style.setProperty('--app-height',h+'px');
  mainEl.style.removeProperty('height');mainEl.style.removeProperty('max-height');
}
window.addEventListener('resize',fixIOSHeight);
window.visualViewport?.addEventListener('resize',fixIOSHeight);
if(!isRemoteMode)new ResizeObserver(()=>{
  const spacer=lyricsTrack.querySelector('.lyricSpacer');
  if(spacer)spacer.style.height=lyricsViewport.clientHeight/2+'px';
  scrollLyrics();
}).observe(lyricsViewport);
window.addEventListener('orientationchange',()=>{setTimeout(fixIOSHeight,300);});
fixIOSHeight();

/* 双击左侧快退0.2秒，双击右侧快进0.2秒，带反馈 */
stage.addEventListener('dblclick',e=>{
  e.preventDefault();
  const isLeft=e.clientX<window.innerWidth/2;
  const delta=isLeft?-0.2:0.2;
  seekBy(delta);
  showSeekFeedback(delta);
  showControls();
});
window.JuziLyricCueSeek?.bind(lyricsTrack,{
  selector:'.lyricLine',enabled:()=>window.JuziScreenStyle?.role()!=='prompter',
  resolve:row=>({position:current.lyrics[Number(row.dataset.idx)]?.t,version:current.lyrics}),
  onSeek:seekToLyric
});

/* ===== 加载本地歌曲 ===== */
async function loadLocalLRC(song){
  // 兜底：lrc为空或路径不存在时，自动按 歌手 - 歌名.lrc 找文件
  const matching=localSongs.find(track=>track.title===song.title && track.artist===song.artist);
  const paths=new Set([song.lrcText,song.lrc,matching?.lrc,'lrc/'+song.artist+' - '+song.title+'.lrc']);
  for(const p of paths){
    if(!p||typeof p!=='string')continue;
    if(p.includes('\n')||/^\[\d+:/.test(p)){
      const lines=parseLRC(p);
      if(lines.length)return lines;
      continue;
    }
    try{
      const resp=await fetch(p,{cache:'no-cache'});
      if(!resp.ok)throw new Error('HTTP '+resp.status);
      const parsed=parseLRC(await resp.text());
      if(parsed.length)return parsed;
    }catch(e){console.warn('LRC加载失败:',p,e);}
  }
  try{return parseLRC(localStorage.getItem(onlineLrcCacheKey(song))||'');}catch(e){return [];}
}
async function setLocalTrack(song,options={}){
  if(!options.startup&&!options.musicOutput&&!options.externalSync&&!options.syncApply){const forwarded=window.JuziScreenLinks?.routeTrack(song,options);if(forwarded)return forwarded;}
  if(!options.startup&&!options.musicOutput&&!options.externalSync&&!options.syncApply&&window.JuziMusicOutput?.enabled())return window.JuziMusicOutput.requestTrack(song,options);
  window.JuziMusicOutput?.beforeTrackChange(options);
  if(!options.externalSync)window.JuziFolia?.stop();
  if(!options.externalSync&&!options.startup)window.JuziExternalSync?.manual("手动选歌");
  endEventSong('changed');
  revealLyrics();

  cancelNextSong();
  stopVirt(); virtTime=0;
  current={title:song.title,artist:song.artist,lyrics:[],duration:options.duration||0};
  const pendingTrack=current;
  window.JuziMaterial?.setArtwork(song);
  window.JuziEffects?.render(lyricsViewport,current.title,current.artist,0,false);
  titleEl.textContent=current.title;
  detachAudio();
  paintPlay(false);
  buildLyrics();
  const incomingLyrics=Array.isArray(options.lyrics)?options.lyrics:await loadLocalLRC(song);
  if(current!==pendingTrack)return false;
  current.lyrics=incomingLyrics;
  if(options.startup)virtTime=Math.max(0,Math.min(Number(options.position)||0,getDuration()));
  buildLyrics(); updateUI();
  window.JuziMusicOutput?.trackChanged();
  document.querySelector('#eventLuckyHostFrame')?.contentWindow?.controlJuziEvent?.({type:'remote-connect'});
  // 选完歌自动收起搜索栏（所有设备）
  searchPanel.classList.add('hiddenBar');
  showControls();
  // 切歌立刻显示全屏歌名
  if(!options.startup&&current.title&&current.title!==lastSplashTitle){
    showTitleSplash(current.title,current.artist);
  }
  return true;
}

/* ===== 本地歌单 ===== */
function renderLocalList(filter=''){
  const f=filter.trim().toLowerCase();
  const list=f?localSongs.filter(s=>[s.title,s.artist,s._py,...(s.aliases||[])].join(' ').toLowerCase().includes(f)):localSongs;
  if(!list.length){localListEl.innerHTML='<div class="resultMeta" style="padding:10px 0;color:#888">没有匹配的歌曲。</div>';return;}
  const rows=document.createDocumentFragment();
  for(const s of list){
    const row=document.createElement('button');row.type='button';row.className='result';
    row.innerHTML=juziIcon('music')+'<span class="resultTitle"></span><span class="resultMeta"></span>';
    row.querySelector('.resultTitle').textContent=s.title;
    row.querySelector('.resultMeta').textContent=s.artist;
    row.onclick=()=>{
      stopPlaylist();
      setLocalTrack(s);
    };
    rows.appendChild(row);
  }
  localListEl.replaceChildren(rows);
}
async function loadLocalSongs(){
  try{
    const resp=await fetch('data/songs.json');
    if(!resp.ok)throw new Error('HTTP '+resp.status);
    localSongs=await resp.json();
    if(!isRemoteMode){
      filterInput.placeholder='搜索 '+localSongs.length+' 首歌曲、歌手或拼音首字母';
      if(!searchPanel.classList.contains('hiddenBar'))renderLocalList(filterInput.value);
    }
  }catch(e){
    localListEl.innerHTML='<div class="resultMeta" style="padding:10px 0;color:#f36b0a">歌单加载失败，请检查网络并刷新页面</div>';
  }
}

/* ===== 歌单面板（按歌手点歌） ===== */
// 有头像的主要歌手白名单
const SINGER_WITH_AVATAR = ["陈奕迅","容祖儿","杨千嬅","邓紫棋","周柏豪","侧田","梁静茹","张惠妹","林俊杰","王菲","蔡依林","孙燕姿","郑秀文","陈慧娴","吴雨霏","五月天","张敬轩","A-Lin","谢安琪","周杰伦"];
function getSingerList(){
  const map=Object.create(null);
  for(const s of localSongs){
    if(!s.artist)continue;
    if(!map[s.artist])map[s.artist]=0;
    map[s.artist]++;
  }
  return Object.entries(map).sort((a,b)=>b[1]-a[1]).map(([name,count])=>({name,count}));
}

function renderSingers(){
  const singers=getSingerList();
  if(!currentSinger && singers.length)currentSinger=singers[0].name;
  singerScroll.innerHTML='';
  for(const s of singers){
    const item=document.createElement('button');
    item.type='button';
    item.setAttribute('aria-pressed',String(currentSinger===s.name));
    item.className='singerItem'+(currentSinger===s.name?' active':'');
    item.innerHTML='<div class="singerName"></div><div class="singerCount"></div>';
    item.firstChild.textContent=s.name;item.lastChild.textContent=s.count+'首';
    const avatar=document.createElement(SINGER_WITH_AVATAR.includes(s.name)?'img':'span');
    avatar.className='singerAvatar';
    if(avatar.tagName==='IMG'){avatar.alt='';avatar.src='assets/singers/'+s.name+'.jpg';}
    else avatar.textContent=s.name[0];
    item.prepend(avatar);
    item.onclick=()=>selectSinger(s.name);
    singerScroll.appendChild(item);
  }
}
singerScroll?.addEventListener('wheel',event=>{
  if(event.ctrlKey||event.shiftKey||event.deltaX||!event.deltaY)return;
  const before=singerScroll.scrollLeft;
  singerScroll.scrollLeft+=event.deltaY*(event.deltaMode===1?16:1);
  if(singerScroll.scrollLeft!==before)event.preventDefault();
},{passive:false});

function selectSinger(name){
  currentSinger=name;
  // 更新歌手选中状态
  document.querySelectorAll('.singerItem').forEach(el=>{
    const selected=el.querySelector('.singerName').textContent===name;
    el.classList.toggle('active',selected);
    el.setAttribute('aria-pressed',String(selected));
  });
  renderPlaylistSongs();
}

function renderPlaylistSongs(){
  playlistSongs.scrollTop=0;
  if(!currentSinger){
    playlistSongs.innerHTML='<div class="playlistEmpty">请选择一位歌手</div>';
    return;
  }
  const songs=localSongs.filter(s=>s.artist===currentSinger);
  if(!songs.length){
    playlistSongs.innerHTML='<div class="playlistEmpty">该歌手暂无歌曲</div>';
    return;
  }
  playlistSongs.innerHTML='';
  songs.forEach((s,i)=>{
    const item=document.createElement('button');
    item.className='playlistSongItem';
    item.innerHTML=`<div class="songIdx">${i+1}</div><div class="songInfo"><div class="songTitle">${s.title}</div><div class="songArtist">${s.artist}</div></div><div class="songPlay">${juziIcon('play')}</div>`;
    item.onclick=()=>{
      stopPlaylist();setLocalTrack(s);
      closePlaylist();
    };
    playlistSongs.appendChild(item);
  });
}

async function openPlaylist(){
  playlistPanel.classList.add('show');
  playlistOverlay.classList.add('show');
  playlistPanel.removeAttribute('inert');
  playlistOverlay.removeAttribute('inert');
  playlistPanel.classList.remove('hidden');
  playlistOverlay.classList.remove('hidden');
  if(!localSongs.length){
    playlistSongs.textContent='正在加载曲库…';
    await catalogReady;
    if(!localSongs.length)await loadLocalSongs();
    if(!playlistPanel.classList.contains('show'))return;
    if(!localSongs.length){playlistSongs.textContent='曲库加载失败，请重新打开重试';return;}
  }
  renderSingers();
  renderPlaylistSongs();
  singerScroll.querySelector('.active')?.scrollIntoView({block:'nearest',inline:'nearest'});
}

function closePlaylist(){
  playlistPanel.setAttribute('inert','');
  playlistOverlay.setAttribute('inert','');
  playlistPanel.classList.remove('show');
  playlistOverlay.classList.remove('show');
  setTimeout(()=>{
    if(playlistPanel.classList.contains('show'))return;
    playlistPanel.classList.add('hidden');
    playlistOverlay.classList.add('hidden');
  },350);
}

/* ===== 全屏歌名渐隐 ===== */
function showTitleSplash(title,artist){
  if(!titleSplashEnabled)return;
  lastSplashTitle=title||'';
  titleSplashSong.textContent=title||'';
  titleSplashArtist.textContent=artist||'';
  titleSplash.classList.remove('hidden','hide');
  if(titleSplashTimer)clearTimeout(titleSplashTimer);
  if(titleSplashHideTimer)clearTimeout(titleSplashHideTimer);
  // 显示时长：和倒计时一致，最少2.5秒
  const showTime=2500;
  titleSplashTimer=setTimeout(()=>{
    titleSplash.classList.add('hide');
    titleSplashHideTimer=setTimeout(()=>{titleSplash.classList.add('hidden');titleSplashHideTimer=null;},800);
  },showTime);
}

/* ===== 我的歌单：存储 ===== */
function storedArray(key){
  try{
    const data=JSON.parse(localStorage.getItem(key));
    return Array.isArray(data)?data:[];
  }catch{return [];}
}
function loadPlaylists(){
  playlists=storedArray(STORAGE_KEY).filter(p=>p&&Array.isArray(p.songs));
}
function savePlaylists(){
  localStorage.setItem(STORAGE_KEY,JSON.stringify(playlists));
  window.dispatchEvent(new Event('juzi-playlists'));
}

/* ===== 我的歌单：面板控制 ===== */
let myPlaylistFrame, myPlaylistCloseTimer;
function openMyPlaylist(){
  clearTimeout(myPlaylistCloseTimer);
  cancelAnimationFrame(myPlaylistFrame);
  loadPlaylists();
  renderPlaylistList();
  showMpView('list');
  myPlaylistPanel.removeAttribute('inert');
  myPlaylistOverlay.removeAttribute('inert');
  myPlaylistPanel.classList.remove('hidden');
  myPlaylistOverlay.classList.remove('hidden');
  myPlaylistFrame=requestAnimationFrame(()=>{
    myPlaylistPanel.classList.add('show');
    myPlaylistOverlay.classList.add('show');
  });
}
function closeMyPlaylist(){
  cancelAnimationFrame(myPlaylistFrame);
  clearTimeout(myPlaylistCloseTimer);
  myPlaylistPanel.setAttribute('inert','');
  myPlaylistOverlay.setAttribute('inert','');
  myPlaylistPanel.classList.remove('show');
  myPlaylistOverlay.classList.remove('show');
  myPlaylistCloseTimer=setTimeout(()=>{
    myPlaylistPanel.classList.add('hidden');
    myPlaylistOverlay.classList.add('hidden');
  },350);
}
function showMpView(view){
  mpListView.classList.toggle('hidden',view!=='list');
  mpEditView.classList.toggle('hidden',view!=='edit');
  mpAddView.classList.toggle('hidden',view!=='add');
}

/* ===== 我的歌单：列表渲染 ===== */
function renderPlaylistList(){
  mpList.innerHTML='';
  if(!playlists.length){
    mpList.innerHTML='<div style="text-align:center;color:#555;padding:40px;font-size:14px">还没有歌单，点击上方"新建歌单"创建</div>';
    return;
  }
  playlists.forEach((pl,idx)=>{
    const item=document.createElement('div');
    item.className='mpListItem';
    item.innerHTML=`
      <div class="mpListItemInfo">
        <div class="mpListItemName"></div>
        <div class="mpListItemMeta">${pl.songs.length}首 · ${pl.mode==='auto'?'自动':'手动'} · 间隔${pl.interval??3}秒</div>
      </div>
      <div class="mpListItemActions">
        <button class="mpBtn small primary" data-act="play" aria-label="播放歌单">${juziIcon('play')}</button>
        <button class="mpBtn small" data-act="edit" aria-label="编辑歌单">${juziIcon('edit')}</button>
        <button class="mpBtn small danger" data-act="delete" aria-label="删除歌单">${juziIcon('trash')}</button>
      </div>`;
    item.querySelector('.mpListItemName').textContent=pl.name;
    item.querySelector('[data-act="play"]').onclick=e=>{e.stopPropagation();playPlaylist(idx);};
    item.querySelector('[data-act="edit"]').onclick=e=>{e.stopPropagation();editPlaylist(idx);};
    item.querySelector('[data-act="delete"]').onclick=e=>{
      e.stopPropagation();
      if(confirm(`确定删除歌单"${pl.name}"？`)){
        playlists.splice(idx,1);
        savePlaylists();
        renderPlaylistList();
      }
    };
    mpList.appendChild(item);
  });
}

/* ===== 我的歌单：新建/编辑 ===== */
function newPlaylist(){
  const name=prompt('请输入歌单名称：','新歌单');
  if(!name)return;
  const pl={id:Date.now(),name:name.trim(),songs:[],mode:'auto',interval:3};
  playlists.push(pl);
  savePlaylists();
  editPlaylist(playlists.length-1);
}
function editPlaylist(idx){
  editingPlaylist=playlists[idx];
  mpPlaylistName.value=editingPlaylist.name;
  mpPlayMode.value=editingPlaylist.mode||'manual';
  mpInterval.value=editingPlaylist.interval??3;
  renderEditSongs();
  showMpView('edit');
}
function renderEditSongs(){
  mpEditSongs.innerHTML='';
  if(!editingPlaylist.songs.length){
    mpEditSongs.innerHTML='<div style="text-align:center;color:#555;padding:30px;font-size:13px">歌单为空，点击"+ 添加歌曲"</div>';
    return;
  }
  editingPlaylist.songs.forEach((s,i)=>{
    const item=document.createElement('div');
    item.className='mpSongItem';
    item.innerHTML=`
      <span class="mpSongIdx">${i+1}</span>
      <div class="mpSongInfo">
        <div class="mpSongTitle">${s.title}</div>
        <div class="mpSongArtist">${s.artist}</div>
      </div>
      <button class="mpSongUp" title="上移">${juziIcon('up')}</button>
      <button class="mpSongDown" title="下移">${juziIcon('down')}</button>
      <button class="mpSongRemove" title="移除">${juziIcon('close')}</button>`;
    item.querySelector('.mpSongUp').onclick=()=>{
      if(i>0){
        [editingPlaylist.songs[i-1],editingPlaylist.songs[i]]=[editingPlaylist.songs[i],editingPlaylist.songs[i-1]];
        savePlaylists();renderEditSongs();
      }
    };
    item.querySelector('.mpSongDown').onclick=()=>{
      if(i<editingPlaylist.songs.length-1){
        [editingPlaylist.songs[i+1],editingPlaylist.songs[i]]=[editingPlaylist.songs[i],editingPlaylist.songs[i+1]];
        savePlaylists();renderEditSongs();
      }
    };
    item.querySelector('.mpSongRemove').onclick=()=>{
      editingPlaylist.songs.splice(i,1);
      savePlaylists();renderEditSongs();
    };
    mpEditSongs.appendChild(item);
  });
}

/* ===== 我的歌单：添加歌曲 ===== */
function openAddSong(){
  mpAddFilter.value='';
  renderAddSongList('');
  showMpView('add');
}
function renderAddSongList(keyword){
  mpAddList.innerHTML='';
  const kw=keyword.trim().toLowerCase();
  const addedKeys=new Set(editingPlaylist.songs.map(s=>s.artist+' - '+s.title));
  const list=kw?localSongs.filter(s=>[s.title,s.artist,s._py,...(s.aliases||[])].join(' ').toLowerCase().includes(kw)):localSongs.slice(0,100);
  list.forEach(s=>{
    const key=s.artist+' - '+s.title;
    const added=addedKeys.has(key);
    const item=document.createElement('div');
    item.className='mpAddItem'+(added?' added':'');
    item.innerHTML=`
      <div class="mpSongInfo">
        <div class="mpSongTitle">${s.title}</div>
        <div class="mpSongArtist">${s.artist}</div>
      </div>
      <span class="addBtn">${juziIcon(added?'check':'plus')}</span>`;
    if(!added){
      item.onclick=()=>{
        editingPlaylist.songs.push({artist:s.artist,title:s.title});
        savePlaylists();
        renderAddSongList(mpAddFilter.value);
      };
    }
    mpAddList.appendChild(item);
  });
}

/* ===== 我的歌单：播放 ===== */
function playPlaylist(idx){
  const pl=playlists[idx];
  if(!pl?.songs.length){alert('歌单为空，请先添加歌曲');return;}
  currentPlaylist={...pl,songs:pl.songs.slice()};
  playingListBtn.style.display='';
  currentSongIndex=0;
  playlistPlaying=true;
  closeMyPlaylist();
  playSongInPlaylist();
}
function cancelNextSong(){
  clearTimeout(autoNextTimer);
  autoNextTimer=null;
}
function stopPlaylist(){
  cancelNextSong();
  playlistPlaying=false;
  playingListBtn.style.display='none';
}
function scheduleNextSong(){
  cancelNextSong();
  if(!playlistPlaying||currentPlaylist?.mode!=='auto')return;
  autoNextTimer=setTimeout(nextSong,(currentPlaylist.interval??3)*1000);
}
async function playSongInPlaylist(){
  cancelNextSong();
  const list=currentPlaylist;
  while(playlistPlaying&&list&&currentSongIndex<list.songs.length){
    const index=currentSongIndex, entry=list.songs[index];
    const match=localSongs.find(s=>s.artist===entry.artist&&s.title===entry.title);
    let cached=[];
    if(!match){
      try{cached=parseLRC(entry.lrcText||localStorage.getItem(onlineLrcCacheKey(entry))||'');}catch{}
      if(!cached.length){currentSongIndex++;continue;}
    }
    const ok=await setLocalTrack(match||entry,match?{}:{lyrics:cached});
    if(ok===false||!playlistPlaying||currentPlaylist!==list||index!==currentSongIndex)return;
    renderPlayingList();
    if(!isPlaying()){doPlay();resetHideTimer();}
    return;
  }
  stopPlaylist();
}
function nextSong(){
  if(!playlistPlaying)return;
  currentSongIndex++;playSongInPlaylist();
}
function prevSong(){
  if(!playlistPlaying)return;
  currentSongIndex=Math.max(0,currentSongIndex-1);
  playSongInPlaylist();
}

/* ===== 我的歌单：扫码导入 ===== */
let scanStream=null, scanRAF=null, scanRunning=false, scanGeneration=0;
const scanModal=document.querySelector('#scanModal');
const scanVideo=document.querySelector('#scanVideo');
const scanCanvas=document.querySelector('#scanCanvas');
const scanCtx=scanCanvas.getContext('2d');
const scanResult=document.querySelector('#scanResult');

function openScan(){
  scanModal.classList.remove('hidden');
  scanResult.textContent='';
  scanResult.className='scanResult';
  // 启动摄像头
  const generation=++scanGeneration;
  if(!navigator.mediaDevices?.getUserMedia){
    scanResult.textContent='无法打开摄像头，请从相册选择二维码';
    return;
  }
  navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'}})
    .then(async stream=>{
      if(generation!==scanGeneration){stream.getTracks().forEach(track=>track.stop());return;}
      scanStream=stream;
      scanVideo.srcObject=stream;
      scanVideo.setAttribute('playsinline',true);
      await scanVideo.play();
      if(generation!==scanGeneration)return;
      scanRunning=true;
      scanLoop();
    })
    .catch(err=>{
      if(generation!==scanGeneration)return;
      scanStream?.getTracks().forEach(track=>track.stop());
      scanResult.textContent='无法访问摄像头：'+err.message;
      scanResult.className='scanResult fail';
    });
}
function closeScan(){
  scanGeneration++;scanRunning=false;
  if(scanRAF)cancelAnimationFrame(scanRAF);
  if(scanStream){
    scanStream.getTracks().forEach(t=>t.stop());
    scanStream=null;
  }
  scanVideo.srcObject=null;
  scanModal.classList.add('hidden');
}
function scanLoop(){
  if(!scanRunning)return;
  if(scanVideo.readyState===scanVideo.HAVE_ENOUGH_DATA){
    scanCanvas.width=scanVideo.videoWidth;
    scanCanvas.height=scanVideo.videoHeight;
    scanCtx.drawImage(scanVideo,0,0,scanCanvas.width,scanCanvas.height);
    const imageData=scanCtx.getImageData(0,0,scanCanvas.width,scanCanvas.height);
    const code=jsQR(imageData.data,imageData.width,imageData.height);
    if(code&&code.data){
      // 识别到二维码
      scanRunning=false;
      handleScanResult(code.data);
      return;
    }
  }
  scanRAF=requestAnimationFrame(scanLoop);
}
function handleScanResult(data){
  // 支持两种格式：URL（含#pl=）或纯文本
  let plData=null;
  const urlMatch=data.match(/#pl=(.+)/);
  if(urlMatch){
    try{
      plData=decodeURIComponent(escape(atob(urlMatch[1])));
    }catch(e){}
  }
  if(!plData&&data.includes('||')){
    plData=data;
  }
  if(!plData){
    scanResult.textContent='未识别到歌单二维码';
    scanResult.className='scanResult fail';
    const generation=scanGeneration;
    setTimeout(()=>{if(generation===scanGeneration&&scanStream){scanRunning=true;scanLoop();}},1500);
    return;
  }
  // 解析歌单
  const parts=plData.split('||');
  const name=parts[0]||'扫码导入歌单';
  const songs=[];
  const matched=[],unmatched=[];
  for(let i=1;i<parts.length;i++){
    const sp=parts[i].split(' - ');
    if(sp.length>=2){
      const artist=sp[0].trim();
      const title=sp.slice(1).join(' - ').trim();
      const match=localSongs.find(s=>s.artist===artist&&s.title===title);
      if(match){songs.push({artist,title});matched.push(artist+' - '+title);}
      else{unmatched.push(artist+' - '+title);}
    }
  }
  if(!songs.length){
    scanResult.textContent='未匹配到任何歌曲';
    scanResult.className='scanResult fail';
    const generation=scanGeneration;
    setTimeout(()=>{if(generation===scanGeneration&&scanStream){scanRunning=true;scanLoop();}},1500);
    return;
  }
  scanRunning=false;
  const generation=++scanGeneration;
  scanStream?.getTracks().forEach(track=>track.stop());
  const pl={id:Date.now(),name,songs,mode:'auto',interval:3};
  playlists.push(pl);
  savePlaylists();
  scanResult.textContent=`✓ 成功导入"${name}"，${songs.length}首`;
  scanResult.className='scanResult ok';
  // 震动反馈（手机）
  if(navigator.vibrate)navigator.vibrate(200);
  setTimeout(()=>{
    if(generation!==scanGeneration)return;
    closeScan();
    renderPlaylistList();
  },1500);
}

/* 相册选择图片识别 */
const scanAlbumInput=document.querySelector('#scanAlbumInput');
document.querySelector('#scanAlbumBtn').onclick=()=>scanAlbumInput.click();
scanAlbumInput.onchange=e=>{
  const file=e.target.files[0];
  if(!file)return;
  const img=new Image(),generation=scanGeneration;
  img.onload=()=>{
    URL.revokeObjectURL(img.src);
    if(scanGeneration!==generation)return;
    const c=document.createElement('canvas');
    const scale=Math.min(1,2048/Math.max(img.width,img.height));
    c.width=img.width*scale;c.height=img.height*scale;
    const cx=c.getContext('2d');
    cx.drawImage(img,0,0,c.width,c.height);
    const imgData=cx.getImageData(0,0,c.width,c.height);
    const code=jsQR(imgData.data,imgData.width,imgData.height);
    if(code&&code.data){
      handleScanResult(code.data);
    }else{
      scanResult.textContent='未在图片中识别到二维码';
      scanResult.className='scanResult fail';
    }
  };
  img.onerror=()=>{
    URL.revokeObjectURL(img.src);
    if(scanGeneration!==generation)return;
    scanResult.textContent='图片加载失败';
    scanResult.className='scanResult fail';
  };
  img.src=URL.createObjectURL(file);
  scanAlbumInput.value='';
};

/* ===== 我的歌单：导出PNG（高分辨率 + 高度自适应 + 完整歌单） ===== */
function exportPlaylistPNG(){
  if(!editingPlaylist)return;
  // 高分辨率，宽度1440，高度根据歌曲数量自适应
  const W=1440;
  const topArea=620; // 顶部logo+标题区域
  const bottomArea=320; // 底部二维码+品牌区域
  const lineH=64; // 每行高度
  const H=topArea + editingPlaylist.songs.length*lineH + bottomArea;

  const canvas=document.createElement('canvas');
  canvas.width=W;canvas.height=H;
  const ctx=canvas.getContext('2d');

  // 背景渐变
  const grad=ctx.createLinearGradient(0,0,0,H);
  grad.addColorStop(0,'#1a1a1a');
  grad.addColorStop(1,'#0a0a0a');
  ctx.fillStyle=grad;
  ctx.fillRect(0,0,W,H);

  // 顶部装饰
  ctx.fillStyle='#f36b0a';
  ctx.fillRect(0,0,W,10);

  // 生成二维码数据
  const plData=editingPlaylist.name+'||'+editingPlaylist.songs.map(s=>s.artist+' - '+s.title).join('||');
  const b64=btoa(unescape(encodeURIComponent(plData)));
  const qrUrl=new URL('/#pl='+b64,location.href).href;

  // 加载logo并绘制
  const logoImg=new Image();
  logoImg.crossOrigin='anonymous';
  logoImg.onload=function(){
    // Logo（顶部居中）
    const logoW=480;
    const logoH=logoW*logoImg.height/logoImg.width;
    ctx.drawImage(logoImg,(W-logoW)/2,100,logoW,logoH);

    // 歌单名称
    ctx.fillStyle='#fff';
    ctx.font='bold 72px sans-serif';
    ctx.textAlign='center';
    ctx.fillText(editingPlaylist.name,W/2,100+logoH+100);

    // 歌曲数量
    ctx.fillStyle='#888';
    ctx.font='40px sans-serif';
    ctx.fillText(editingPlaylist.songs.length+' 首歌曲',W/2,100+logoH+170);

    // 歌曲列表（全部显示）
    ctx.textAlign='left';
    editingPlaylist.songs.forEach((s,i)=>{
      const y=topArea+i*lineH;
      // 序号
      ctx.fillStyle='#f36b0a';
      ctx.font='bold 36px sans-serif';
      ctx.fillText(String(i+1).padStart(2,'0'),120,y);
      // 歌名
      ctx.fillStyle='#ddd';
      ctx.font='38px sans-serif';
      const title=s.title.length>24?s.title.slice(0,24)+'…':s.title;
      ctx.fillText(title,200,y);
      // 歌手
      ctx.fillStyle='#666';
      ctx.font='30px sans-serif';
      ctx.textAlign='right';
      ctx.fillText(s.artist,W-120,y);
      ctx.textAlign='left';
    });

    // 底部品牌
    ctx.fillStyle='#444';
    ctx.font='28px sans-serif';
    ctx.textAlign='center';
    ctx.fillText('桔子好声音 · JUZI HAOSHENGYIN',W/2,H-40);

    // 下载
    const link=document.createElement('a');
    link.download=`${editingPlaylist.name}.png`;
    link.href=canvas.toDataURL('image/png');
    link.click();
  };
  logoImg.onerror=function(){
    // logo加载失败，用文字代替
    ctx.fillStyle='#f36b0a';
    ctx.font='bold 100px sans-serif';
    ctx.textAlign='center';
    ctx.fillText('桔子好声音',W/2,200);
    ctx.fillStyle='#fff';
    ctx.font='bold 72px sans-serif';
    ctx.fillText(editingPlaylist.name,W/2,320);
    ctx.fillStyle='#888';
    ctx.font='40px sans-serif';
    ctx.fillText(editingPlaylist.songs.length+' 首歌曲',W/2,400);
    // 直接下载
    const link=document.createElement('a');
    link.download=`${editingPlaylist.name}.png`;
    link.href=canvas.toDataURL('image/png');
    link.click();
  };
  logoImg.src='assets/logo.png?t='+Date.now();
}

/* ===== 我的歌单：单独导出二维码 ===== */
function exportPlaylistQR(){
  if(!editingPlaylist)return;
  // 生成二维码数据
  const plData=editingPlaylist.name+'||'+editingPlaylist.songs.map(s=>s.artist+' - '+s.title).join('||');
  const b64=btoa(unescape(encodeURIComponent(plData)));
  const qrUrl=new URL('/#pl='+b64,location.href).href;

  // 正方形画布，二维码居中
  const S=1080;
  const canvas=document.createElement('canvas');
  canvas.width=S;canvas.height=S;
  const ctx=canvas.getContext('2d');

  // 背景
  ctx.fillStyle='#111';
  ctx.fillRect(0,0,S,S);

  // 顶部装饰
  ctx.fillStyle='#f36b0a';
  ctx.fillRect(0,0,S,10);

  // 加载logo
  const logoImg=new Image();
  logoImg.crossOrigin='anonymous';
  logoImg.onload=function(){
    // Logo（顶部居中）
    const logoW=360;
    const logoH=logoW*logoImg.height/logoImg.width;
    ctx.drawImage(logoImg,(S-logoW)/2,100,logoW,logoH);

    // 歌单名称
    ctx.fillStyle='#fff';
    ctx.font='bold 56px sans-serif';
    ctx.textAlign='center';
    ctx.fillText(editingPlaylist.name,S/2,100+logoH+80);

    // 提示文字
    ctx.fillStyle='#888';
    ctx.font='32px sans-serif';
    ctx.fillText('扫码导入歌单 · '+editingPlaylist.songs.length+'首',S/2,100+logoH+140);

    // 二维码（居中，大尺寸）
    const qrSize=500;
    const qrX=(S-qrSize)/2;
    const qrY=100+logoH+180;
    // 白色底
    ctx.fillStyle='#fff';
    ctx.fillRect(qrX-20,qrY-20,qrSize+40,qrSize+40);
    // 生成二维码
    try{
      const qr=qrcode(0,'M'); // M级纠错，更易扫
      qr.addData(qrUrl);
      qr.make();
      const modules=qr.getModuleCount();
      const cellSize=qrSize/modules;
      for(let r=0;r<modules;r++){
        for(let c=0;c<modules;c++){
          if(qr.isDark(r,c)){
            ctx.fillStyle='#000';
            ctx.fillRect(qrX+c*cellSize,qrY+r*cellSize,cellSize,cellSize);
          }
        }
      }
    }catch(e){}

    // 底部品牌
    ctx.fillStyle='#444';
    ctx.font='28px sans-serif';
    ctx.textAlign='center';
    ctx.fillText('桔子好声音 · JUZI HAOSHENGYIN',S/2,S-40);

    // 下载
    const link=document.createElement('a');
    link.download=`${editingPlaylist.name}_二维码.png`;
    link.href=canvas.toDataURL('image/png');
    link.click();
  };
  logoImg.onerror=function(){
    // logo加载失败，直接画二维码
    ctx.fillStyle='#f36b0a';
    ctx.font='bold 80px sans-serif';
    ctx.textAlign='center';
    ctx.fillText('桔子好声音',S/2,150);
    ctx.fillStyle='#fff';
    ctx.font='bold 56px sans-serif';
    ctx.fillText(editingPlaylist.name,S/2,250);

    const qrSize=500;
    const qrX=(S-qrSize)/2;
    const qrY=320;
    ctx.fillStyle='#fff';
    ctx.fillRect(qrX-20,qrY-20,qrSize+40,qrSize+40);
    try{
      const qr=qrcode(0,'M');
      qr.addData(qrUrl);
      qr.make();
      const modules=qr.getModuleCount();
      const cellSize=qrSize/modules;
      for(let r=0;r<modules;r++){
        for(let c=0;c<modules;c++){
          if(qr.isDark(r,c)){
            ctx.fillStyle='#000';
            ctx.fillRect(qrX+c*cellSize,qrY+r*cellSize,cellSize,cellSize);
          }
        }
      }
    }catch(e){}

    const link=document.createElement('a');
    link.download=`${editingPlaylist.name}_二维码.png`;
    link.href=canvas.toDataURL('image/png');
    link.click();
  };
  logoImg.src='assets/logo.png?t='+Date.now();
}

/* ===== 事件绑定 ===== */
function detachAudio(){
  delete audio.dataset.file;
  if(!hasAudio())return;
  audio.pause();
  const src=audio.getAttribute('src');
  audio.removeAttribute('src');audio.load();
  if(src.startsWith('blob:'))URL.revokeObjectURL(src);
}
function bindCoreAudio(element){
 element.addEventListener('timeupdate',()=>{if(audio===element&&hasAudio())updateUI();});
 element.addEventListener('play',()=>{if(audio===element){paintPlay(true);resetHideTimer();}});
 element.addEventListener('pause',()=>{if(audio===element&&hasAudio()){paintPlay(false);showControls();releaseScreenOn();updateUI();}});
 element.addEventListener('ended',()=>{if(audio!==element)return;const eventSong=!!eventSongEnd;endEventSong('ended');paintPlay(false);showControls();releaseScreenOn();updateUI();if(!eventSong){scheduleEndScreen();scheduleNextSong();}});
}
bindCoreAudio(audio);
function adoptPreparedAudio(element){
 if(!(element instanceof HTMLAudioElement))throw new Error('音频未准备好');
 const previous=audio;audio=element;element.id='audio';element.volume=previous.volume;element.muted=previous.muted;
 const previousURL=previous.getAttribute('src');
 if(previousURL?.startsWith('blob:'))URL.revokeObjectURL(previousURL);
 previous.replaceWith(element);bindCoreAudio(element);previous.pause();previous.removeAttribute('src');previous.load();
}


playBtn.onclick=togglePlay;
progress.oninput=()=>{
  cancelNextSong();
  window.JuziExternalSync?.manual("拖动进度条");
  endEventSong('changed');
  revealLyrics();

  const dur=getDuration();if(!dur)return;
  const t=Number(progress.value)/100*dur;
  if(hasAudio())audio.currentTime=t;else virtTime=t;
  updateUI();
};
progress.addEventListener('pointerdown',()=>{if(hideTimer)clearTimeout(hideTimer);});
progress.addEventListener('pointerup',resetHideTimer);

document.querySelector('#fullBtn').onclick=e=>{
  e.stopPropagation();
  const isFull=document.fullscreenElement||document.webkitFullscreenElement;
  if(isFull){
    if(document.exitFullscreen)document.exitFullscreen().catch(()=>{});
    else if(document.webkitExitFullscreen)document.webkitExitFullscreen();
  }else{
    const el=document.documentElement;
    if(el.requestFullscreen)el.requestFullscreen().catch(()=>{});
    else if(el.webkitRequestFullscreen)el.webkitRequestFullscreen();
  }
};
// 全屏状态变化时自动隐藏/显示控制栏
document.addEventListener('fullscreenchange',()=>{
  if(document.fullscreenElement||document.webkitFullscreenElement){
    hideNow();
  }else{
    showControls();
  }
});
document.addEventListener('webkitfullscreenchange',()=>{
  if(document.fullscreenElement||document.webkitFullscreenElement){
    hideNow();
  }else{
    showControls();
  }
});
document.querySelector('#hideBtn').onclick=e=>{e.stopPropagation();hideNow();};
document.querySelector('#searchToggleBtn').onclick=e=>{e.stopPropagation();toggleSearch();};
playlistBtn.onclick=e=>{e.stopPropagation();openPlaylist();};
closePlaylistBtn.onclick=closePlaylist;
playlistOverlay.onclick=closePlaylist;
playlistPanel.addEventListener('click',e=>e.stopPropagation());

/* ===== 我的歌单事件绑定 ===== */
myPlaylistBtn.onclick=e=>{e.stopPropagation();openMyPlaylist();};
closeMyPlaylistBtn.onclick=closeMyPlaylist;
myPlaylistOverlay.onclick=closeMyPlaylist;
myPlaylistPanel.addEventListener('click',e=>e.stopPropagation());
function clearCurrentLyrics(skipConfirm=false){
  if(!current.title&&!current.lyrics.length&&!hasAudio()){stopPlaylist();return;}
  if(skipConfirm||confirm('确定清空当前歌词？')){
    window.JuziExternalSync?.manual("清空歌词");
    endEventSong('changed');
    stopPlaylist();window.JuziMusicOutput?.stop();window.JuziFolia?.stop();
    stopVirt();detachAudio();virtTime=0;
    current={title:'',artist:'',lyrics:[]};
    window.JuziMaterial?.setArtwork(null);
    revealLyrics();
    clearTimeout(titleSplashTimer);clearTimeout(titleSplashHideTimer);
    titleSplash.classList.add('hidden','hide');
    lastSplashTitle='';
    titleEl.textContent='未选择歌曲';
    buildLyrics();
    updateUI();
    showControls();
  }
}
document.querySelector('#clearBtn').onclick=e=>{e.stopPropagation();clearCurrentLyrics();};

// 歌单列表
document.querySelector('#newPlaylistBtn').onclick=newPlaylist;
document.querySelector('#scanImportBtn').onclick=openScan;
document.querySelector('#closeScanBtn').onclick=closeScan;

// 歌单编辑
document.querySelector('#mpBackBtn').onclick=()=>{showMpView('list');renderPlaylistList();};
document.querySelector('#mpSaveNameBtn').onclick=()=>{
  if(editingPlaylist){
    editingPlaylist.name=mpPlaylistName.value.trim()||'未命名';
    savePlaylists();
    alert('歌单名称已保存');
  }
};
document.querySelector('#mpAddSongBtn').onclick=openAddSong;
document.querySelector('#mpPlayBtn').onclick=()=>{
  const idx=playlists.findIndex(p=>p.id===editingPlaylist.id);
  if(idx>=0){closeMyPlaylist();playPlaylist(idx);}
};
document.querySelector('#mpExportPngBtn').onclick=exportPlaylistPNG;
document.querySelector('#mpExportQrBtn').onclick=exportPlaylistQR;
document.querySelector('#mpDeleteBtn').onclick=()=>{
  if(editingPlaylist&&confirm(`确定删除歌单"${editingPlaylist.name}"？`)){
    const idx=playlists.findIndex(p=>p.id===editingPlaylist.id);
    if(idx>=0)playlists.splice(idx,1);
    savePlaylists();
    showMpView('list');
    renderPlaylistList();
  }
};
mpPlayMode.onchange=()=>{if(editingPlaylist){editingPlaylist.mode=mpPlayMode.value;savePlaylists();}};
mpInterval.onchange=()=>{if(editingPlaylist){editingPlaylist.interval=mpInterval.value===''?3:Math.max(0,Math.min(30,Math.round(Number(mpInterval.value))));mpInterval.value=editingPlaylist.interval;savePlaylists();}};

// 添加歌曲
document.querySelector('#mpAddBackBtn').onclick=()=>{showMpView('edit');renderEditSongs();};
  setupOnlineLrcSearch({input:filterInput,toggle:document.querySelector('#mainOnlineSearch'),list:localListEl,renderLocal:renderLocalList,onCandidate:({item,track,lines})=>{stopPlaylist();return setLocalTrack({...track,cover:item.cover},{lyrics:lines});}});
  setupOnlineLrcSearch({input:mpAddFilter,toggle:document.querySelector('#playlistOnlineSearch'),list:mpAddList,renderLocal:renderAddSongList,onCandidate:({track})=>{
    if(!editingPlaylist)return;
    const exists=editingPlaylist.songs.some(song=>song.artist===track.artist&&song.title===track.title);
    if(!exists){editingPlaylist.songs.push({artist:track.artist,title:track.title});savePlaylists();renderAddSongList(mpAddFilter.value);}
  }});
filterInput.addEventListener('focus',()=>{if(hideTimer)clearTimeout(hideTimer);});
filterInput.addEventListener('blur',()=>resetHideTimer());

document.querySelector('#settingsBtn').onclick=()=>{document.querySelector('#settings').classList.toggle('hidden');showControls();};
document.querySelector('#closeSettings').onclick=()=>document.querySelector('#settings').classList.add('hidden');
function applyFontSize(val){
  document.documentElement.style.setProperty('--active-size',val+'px');
  // iOS Safari 需要强制重排才能让动态CSS变量生效
  void document.body.offsetHeight;
  // 下一帧重新计算歌词位置，确保字号变化后布局同步
  requestAnimationFrame(()=>scrollLyrics());
}
window.JuziFonts?.bind(document.querySelector('#lyricFontSelect'),document.querySelector('#lyricFontImport'),document.querySelector('#lyricFontStatus'));
const fontSizeSel=document.querySelector('#fontSize');
fontSizeSel.addEventListener('change',e=>{
  applyFontSize(e.target.value);
  const valEl=document.querySelector('#fontSizeVal');
  if(valEl)valEl.textContent=e.target.value;
  localStorage.setItem('juzi_fontSize',e.target.value);
});
fontSizeSel.addEventListener('input',e=>{
  applyFontSize(e.target.value);
  const valEl=document.querySelector('#fontSizeVal');
  if(valEl)valEl.textContent=e.target.value;
});
document.querySelector('#logoToggle').onchange=e=>{
  logoBg.classList.toggle('hide',!e.target.checked);
  localStorage.setItem('juzi_logoShow',e.target.checked);
};
document.querySelector('#logoScale').addEventListener('input',e=>{
  const val=Number(e.target.value);
  document.documentElement.style.setProperty('--logo-scale',val);
  document.querySelector('#logoScaleVal').textContent=val.toFixed(1);
  localStorage.setItem('juzi_logoScale',val);
});
document.querySelector('#titleSplashToggle').onchange=e=>{titleSplashEnabled=e.target.checked;localStorage.setItem('juzi_titleSplash',e.target.checked);};
/* ===== 图片背景（设置中开启，不影响其他功能） ===== */
const bgLayer=document.querySelector('#bgImageLayer');
const bgImageToggle=document.querySelector('#bgImageToggle');
const bgImageUploadBtn=document.querySelector('#bgImageUploadBtn');
const bgImageClearBtn=document.querySelector('#bgImageClearBtn');
const bgImageFile=document.querySelector('#bgImageFile');
const bgOpacitySel=document.querySelector('#bgOpacity');
function applyBgImage(){
  if(!bgLayer)return;
  const enabled=localStorage.getItem('juzi_bgEnabled')==='true';
  const data=localStorage.getItem('juzi_bgImage');
  const opacity=Number(localStorage.getItem('juzi_bgOpacity')||'80');
  bgLayer.style.opacity=opacity/100;
  if(enabled&&data){
    bgLayer.style.backgroundImage='url('+data+')';
    bgLayer.classList.remove('hidden');
    document.body.classList.add('bg-img');
  }else{
    bgLayer.style.backgroundImage='';
    bgLayer.classList.add('hidden');
    document.body.classList.remove('bg-img');
  }
}
if(bgImageToggle)bgImageToggle.onchange=e=>{
  localStorage.setItem('juzi_bgEnabled',e.target.checked);
  applyBgImage();
};
if(bgImageUploadBtn)bgImageUploadBtn.onclick=()=>{if(bgImageFile)bgImageFile.click();};
if(bgImageFile)bgImageFile.onchange=e=>{
  const f=e.target.files[0];
  if(!f)return;
  const reader=new FileReader();
  reader.onload=()=>{
    const img=new Image();
    img.onload=()=>{
      // 压缩到最长边1600px再存base64，避免超出localStorage容量
      const maxSide=1600;
      let w=img.width,h=img.height;
      const scale=Math.min(1,maxSide/Math.max(w,h));
      w=Math.max(1,Math.round(w*scale));
      h=Math.max(1,Math.round(h*scale));
      const cv=document.createElement('canvas');
      cv.width=w;cv.height=h;
      cv.getContext('2d').drawImage(img,0,0,w,h);
      let dataUrl=cv.toDataURL('image/jpeg',0.85);
      try{
        localStorage.setItem('juzi_bgImage',dataUrl);
        localStorage.setItem('juzi_bgEnabled','true');
        if(bgImageToggle)bgImageToggle.checked=true;
        applyBgImage();
        window.JuziNotice?.('背景图已设置');
      }catch(err){
        window.JuziNotice?.('图片太大，无法保存。请换一张更小的图片。');
      }
    };
    img.onerror=()=>window.JuziNotice?.('图片读取失败');
    img.src=reader.result;
  };
  reader.readAsDataURL(f);
  e.target.value='';
};
if(bgImageClearBtn)bgImageClearBtn.onclick=()=>{
  localStorage.removeItem('juzi_bgImage');
  localStorage.setItem('juzi_bgEnabled','false');
  if(bgImageToggle)bgImageToggle.checked=false;
  applyBgImage();
};
if(bgOpacitySel){
  bgOpacitySel.oninput=e=>{
    localStorage.setItem('juzi_bgOpacity',e.target.value);
    const v=document.querySelector('#bgOpacityVal');
    if(v)v.textContent=e.target.value;
    applyBgImage();
  };
  bgOpacitySel.onchange=e=>{localStorage.setItem('juzi_bgOpacity',e.target.value);applyBgImage();};
}

/* ===== 锁定控制栏 ===== */
const unlockBtn=document.querySelector('#unlockBtn');
function publishLockState(){
  if(mqttClient?.connected)mqttClient.publish('juzi/'+roomId+'/state',JSON.stringify({type:'lockState',locked:isLocked}));
}
function setLocked(locked){
  isLocked=Boolean(locked);
  document.body.classList.toggle('controlsLocked',isLocked);
  unlockBtn.classList.toggle('hidden',!isLocked);
  for(const property of ['pointer-events','opacity','transform','max-height','visibility'])controls.style.removeProperty(property);
  if(isLocked)hideNow();else showControls();
  publishLockState();
}
document.querySelector('#lockBtn').onclick=e=>{e.stopPropagation();setLocked(true);};
unlockBtn.onclick=e=>{e.stopPropagation();setLocked(false);};

/* ===== 电脑键盘快捷键 ===== *//* ===== 电脑键盘快捷键 ===== */
document.addEventListener('keydown',e=>{
  if(isRemoteMode||e.defaultPrevented||e.ctrlKey||e.metaKey||e.altKey||e.isComposing||e.target.isContentEditable||e.target.closest('dialog'))return;
  if(e.key==='Escape'){
    if(!scanModal.classList.contains('hidden')){closeScan();return;}
    if(!remotePairPanel.classList.contains('hidden')){closeRemotePairBtn.click();return;}
    if(!playingListPanel.classList.contains('hidden')){hidePlayingList();return;}
    if(!searchPanel.classList.contains('hiddenBar')){toggleSearch();return;}
  }
  // 输入框聚焦时不触发快捷键
  const tag=e.target.tagName;
  if(e.key!=='Escape'&&(tag==='INPUT'||tag==='TEXTAREA'||tag==='SELECT'||(e.key===' '&&tag==='BUTTON'&&e.target.matches(':focus-visible'))))return;

  switch(e.key){
    case ' ':
      e.preventDefault();
      togglePlay();
      break;
    case 'ArrowLeft':
      e.preventDefault();
      seekBy(-0.5);
      break;
    case 'ArrowRight':
      e.preventDefault();
      seekBy(0.5);
      break;
    case 'f':
    case 'F':
      document.querySelector('#fullBtn').click();
      break;
    case 'l':
    case 'L':
      document.querySelector('#lockBtn').click();
      break;
    case 's':
    case 'S':
      document.querySelector('#searchToggleBtn').click();
      break;
    case 'p':
    case 'P':
      openPlaylist();
      break;
    case 'm':
    case 'M':
      openMyPlaylist();
      break;
    case 'c':
    case 'C':
      document.querySelector('#clearBtn').click();
      break;
    case 'Escape':
      // 关闭所有打开的面板
      if(myPlaylistPanel.matches(':not(.hidden):not([inert])'))closeMyPlaylist();
      else if(playlistPanel.matches(':not(.hidden):not([inert])'))closePlaylist();
      else if(!document.querySelector('#settings').classList.contains('hidden'))document.querySelector('#closeSettings').click();
      else if(!scanModal.classList.contains('hidden'))closeScan();
      else if(document.fullscreenElement||document.webkitFullscreenElement){
        if(document.exitFullscreen)document.exitFullscreen().catch(()=>{});
        else if(document.webkitExitFullscreen)document.webkitExitFullscreen();
      }
      break;
  }
});

/* ===== 初始化 ===== */
applyFontSize('38');
loadPlaylists();
const catalogReady=loadLocalSongs();
buildLyrics();
updateUI();

/* ===== 扫码导入歌单（URL hash #pl=base64） ===== */
(async function checkImportFromUrl(){
  const hash=location.hash;
  const m=hash.match(/#pl=(.+)/);
  if(!m||isRemoteMode)return;
  await catalogReady;
  try{
    const decoded=decodeURIComponent(escape(atob(m[1])));
    const parts=decoded.split('||');
    const name=parts[0]||'扫码导入歌单';
    const songs=[];
    const matched=[],unmatched=[];
    for(let i=1;i<parts.length;i++){
      const sp=parts[i].split(' - ');
      if(sp.length>=2){
        const artist=sp[0].trim();
        const title=sp.slice(1).join(' - ').trim();
        const match=localSongs.find(s=>s.artist===artist&&s.title===title);
        if(match){songs.push({artist,title});matched.push(artist+' - '+title);}
        else{unmatched.push(artist+' - '+title);}
      }
    }
    if(songs.length){
      const pl={id:Date.now(),name,songs,mode:'auto',interval:3};
      playlists.push(pl);
      savePlaylists();
      setTimeout(()=>{
        let msg=`已扫码导入歌单"${name}"，共${songs.length}首`;
        if(unmatched.length)msg+=`，${unmatched.length}首未匹配`;
        alert(msg);
        // 清空hash，避免刷新重复导入
        history.replaceState(null,'',location.pathname+location.search);
      },1500);
    }
  }catch(e){console.error('扫码导入失败',e);}
})();

/* ===== 当前播放列表（酷狗风格） ===== */
const playingListBtn=document.querySelector('#playingListBtn');
const playingListPanel=document.querySelector('#playingListPanel');
const playingListOverlay=document.querySelector('#playingListOverlay');
const playingListSongs=document.querySelector('#playingListSongs');
const closePlayingListBtn=document.querySelector('#closePlayingList');
const plTitle=document.querySelector('#plTitle');

function showPlayingList(){
  if(!currentPlaylist||!playlistPlaying)return;
  plTitle.textContent=(currentPlaylist.name||'播放列表')+'（'+currentPlaylist.songs.length+'首）';
  playingListPanel.classList.add('show');playingListPanel.classList.remove('hidden');
  renderPlayingList();
  playingListOverlay.classList.remove('hidden');
}
function hidePlayingList(){
  playingListPanel.classList.remove('show');playingListPanel.classList.add('hidden');
  playingListOverlay.classList.add('hidden');
}
function renderPlayingList(){
  if(!currentPlaylist||playingListPanel.classList.contains('hidden'))return;
  playingListSongs.innerHTML='';
  currentPlaylist.songs.forEach((s,i)=>{
    const item=document.createElement('button');
    item.className='plSongItem'+(i===currentSongIndex?' active':'');
    item.innerHTML='<div><div class="plSongTitle">'+s.title+'</div><div class="plSongArtist">'+s.artist+'</div></div>'+(i===currentSongIndex?'<span style="color:#4fc3f7">'+juziIcon('play')+'</span>':'');
    item.onclick=()=>{
      currentSongIndex=i;
      hidePlayingList();
      playSongInPlaylist();
    };
    playingListSongs.appendChild(item);
  });
  // 滚动到当前歌曲
  const activeEl=playingListSongs.querySelector('.active');
  if(activeEl)activeEl.scrollIntoView({block:'center'});
}
playingListBtn.onclick=e=>{e.stopPropagation();showPlayingList();};
closePlayingListBtn.onclick=e=>{e.stopPropagation();hidePlayingList();};
playingListOverlay.onclick=hidePlayingList;

/* ===== 手机遥控器（MQTT中转） ===== */
const remoteBtn=document.querySelector('#remoteBtn');
const remotePairPanel=document.querySelector('#remotePairPanel');
const closeRemotePairBtn=document.querySelector('#closeRemotePair');
const remoteQRCode=document.querySelector('#remoteQRCode');
const remotePeerIdEl=document.querySelector('#remotePeerId');
const remoteStatusEl=document.querySelector('#remoteStatus');

let mqttClient=null;
let roomId='';
// isRemoteMode 已在文件开头提前检测

function setupMoreMenu(container,buttonIds){
  const opener=document.createElement('button');
  opener.type='button';opener.dataset.glyph='more';opener.title='更多功能';
  opener.setAttribute('aria-label','更多');opener.className='moreOpener';
  const dialog=document.createElement('dialog');dialog.className='moreMenu';
  const close=document.createElement('button');close.type='button';close.setAttribute('aria-label','关闭更多功能');close.dataset.glyph='close';
  close.onclick=()=>dialog.close();dialog.append(close);dialog.setAttribute('aria-label','更多功能');
  for(const id of buttonIds){
    const button=document.getElementById(id);
    if(!button)continue;
    button.addEventListener('click',()=>dialog.close());dialog.append(button);
  }
  document.body.append(dialog);container.append(opener);
  opener.onclick=()=>dialog.showModal();
  dialog.onclick=event=>{if(event.target===dialog)dialog.close();};
}
if(!isRemoteMode)setupMoreMenu(document.querySelector('.stageTools'),['concertBtn','soundBtn','playlistBtn','luckyBtn','foliaBtn','clientDownloadLink','helpBtn','clearBtn']);

// 检查是否是遥控器模式（只认URL带?remote=xxx，主页永远显示播放器）
(function checkRemoteMode(){
  const params=new URLSearchParams(location.search);
  let remoteId=params.get('remote')?.toUpperCase();
  if(!remoteId)return;
  isRemoteMode=true;
  roomId=remoteId;
  // 隐藏所有界面，只显示控制界面
  document.body.innerHTML='';
  const app=document.createElement('div');
  app.className='remoteApp';
  app.style.cssText='display:flex;flex-direction:column;align-items:center;height:100vh;background:#0b0b0b;color:#fff;padding:16px;gap:16px;overflow-y:auto;';
  app.innerHTML=`
    <div class="rMain">
    <h2 style="margin:0 0 8px 0">遥控器</h2>
    <p id="rSong" style="color:#4fc3f7;margin:0;font-size:16px;">等待连接...</p>
    
    <section class="rLyrics" aria-label="实时歌词">
      <div class="rLyricToolbar"><span id="rLyricTitle">实时歌词</span><button id="rLyricFull" type="button" aria-label="全屏看歌词" aria-pressed="false">${juziIcon('full')} 全屏</button></div>
      <div class="rLyricViewport"><div class="rLyricTrack">
        <p id="rLyricPrev" class="rLyricNear"></p>
        <p id="rLyricCurrent" class="rLyricCurrent">等待播放器同步歌词</p>
        <p id="rLyricNext" class="rLyricNear"></p>
      </div></div>
      <span id="rLyricStatus" class="rLyricStatus">正在连接</span>
    </section>
    <!-- 进度条 -->
    <div style="width:100%;max-width:400px;">
      <input type="range" id="rProgress" min="0" max="100" value="0" step="0.1" style="width:100%;">
      <div style="display:flex;justify-content:space-between;font-size:12px;color:#888;">
        <span id="rCurTime">00:00</span>
        <span id="rTotalTime">00:00</span>
      </div>
    </div>
    
    <!-- 播放控制 -->
    <div class="rPlayRow" style="display:flex;gap:20px;align-items:center;margin:10px 0;">
      <button id="rPlay" style="width:80px;height:80px;border-radius:50%;border:none;background:#4fc3f7;color:#000;font-size:32px;cursor:pointer;"></button>
    </div>
    
    <!-- 快进快退 -->
    <div class="rSeekRow" style="display:flex;gap:10px;">
      <button id="rSeekBack" data-cmd="seek-back" style="padding:10px 16px;border-radius:8px;border:none;background:#333;color:#fff;font-size:14px;cursor:pointer;">${juziIcon('back')} 0.5 秒</button>
      <button id="rSeekForward" data-cmd="seek-forward" style="padding:10px 16px;border-radius:8px;border:none;background:#333;color:#fff;font-size:14px;cursor:pointer;">${juziIcon('forward')} 0.5 秒</button>
    </div>
    
    <!-- 字号调整 -->
    <div class="rFontRow" style="display:flex;gap:10px;align-items:center;">
      <button data-cmd="font-down" aria-label="缩小歌词字号" style="width:44px;height:44px;border-radius:8px;border:none;background:#333;color:#fff;font-size:18px;cursor:pointer;">A−</button>
      <span style="color:#888;font-size:14px;">字号 <b id="rFontSizeValue">38</b></span>
      <input id="rFontSize" type="range" min="20" max="180" step="1" value="38" aria-label="歌词字号" style="width:min(42vw,220px);accent-color:#4fc3f7;">
      <button data-cmd="font-up" aria-label="放大歌词字号" style="width:44px;height:44px;border-radius:8px;border:none;background:#333;color:#fff;font-size:18px;cursor:pointer;">A+</button>
    </div>
    
    <!-- 功能按钮 -->
    <div class="rFnGrid" style="display:grid;grid-template-columns:1fr 1fr;gap:8px;width:100%;max-width:400px;margin-top:10px;">
      <button data-cmd="fullscreen" style="padding:12px;border-radius:10px;border:none;background:#333;color:#fff;font-size:14px;cursor:pointer;">${juziIcon('full')} 全屏</button>
      <button data-cmd="lock" style="padding:12px;border-radius:10px;border:none;background:#333;color:#fff;font-size:14px;cursor:pointer;">${juziIcon('lock')} 锁定</button>
      <button data-cmd="clear" style="padding:12px;border-radius:10px;border:none;background:#333;color:#fff;font-size:14px;cursor:pointer;">${juziIcon('trash')} 清空</button>
      <button id="rShowPlaylist" style="padding:12px;border-radius:10px;border:none;background:#333;color:#fff;font-size:14px;cursor:pointer;">${juziIcon('queue')} 播放列表</button>
      <button id="rShowSearch" style="padding:12px;border-radius:10px;border:none;background:#333;color:#fff;font-size:14px;cursor:pointer;">${juziIcon('search')} 搜索</button>
      <button id="rShowSettings" style="padding:12px;border-radius:10px;border:none;background:#333;color:#fff;font-size:14px;cursor:pointer;">${juziIcon('settings')} 设置</button>
      <button id="rShowLucky" style="padding:12px;border-radius:10px;border:none;background:#f36b0a;color:#fff;font-size:14px;cursor:pointer;grid-column:span 2;">${juziIcon('dice')} 歌单抽奖</button>
      <button id="rShowEventLucky" style="padding:12px;border-radius:10px;border:none;background:#a64dff;color:#fff;font-size:14px;cursor:pointer;grid-column:span 2;">${juziIcon('audience')} 观众互动</button>
    </div>
    
    </div>
    <div class="rPanels">
    <!-- 搜索面板（默认隐藏） -->
    <div id="rSearchPanel" style="width:100%;max-width:400px;margin-top:10px;display:none;">
      <div class="remoteOnlineSearchRow"><input id="rSearch" placeholder="搜索歌曲..." style="flex:1;min-width:0;padding:10px;border-radius:8px;border:none;background:#222;color:#fff;font-size:14px;box-sizing:border-box;"><label class="onlineSearchToggle"><input id="rOnlineSearch" type="checkbox"><span>联网</span></label></div>
      <div id="rSearchResults" style="margin-top:8px;max-height:200px;overflow-y:auto;"></div>
      <button id="rPlaySelected" style="width:100%;padding:12px;border-radius:8px;border:none;background:#4fc3f7;color:#000;font-size:15px;font-weight:bold;cursor:pointer;margin-top:8px;">${juziIcon('play')} 播放选中歌曲</button>
    </div>
    
    <!-- 播放列表面板（默认隐藏） -->
    <div id="rPlaylistPanel" style="width:100%;max-width:400px;margin-top:10px;display:none;">
      <div id="rPlaylistSongs" style="max-height:300px;overflow-y:auto;background:#222;border-radius:8px;padding:8px;">
        <p style="color:#888;text-align:center;">正在加载...</p>
      </div>
    </div>
    
    <!-- 设置面板（默认隐藏） -->
    <div id="rSettingsPanel" style="width:100%;max-width:400px;margin-top:10px;display:none;background:#222;border-radius:8px;padding:12px;">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
        <span style="color:#fff;font-size:14px;">显示Logo</span>
        <button data-cmd="toggle-logo" id="rLogoToggle" style="padding:6px 12px;border-radius:6px;border:none;background:#4fc3f7;color:#000;font-size:13px;cursor:pointer;">开</button>
      </div>
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
        <span style="color:#fff;font-size:14px;">Logo大小</span>
        <input type="range" id="rLogoScale" min="0.5" max="3" step="0.1" value="1" style="width:120px;">
      </div>
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
        <span style="color:#fff;font-size:14px;">全屏歌名</span>
        <button data-cmd="toggle-title-splash" id="rTitleSplashToggle" style="padding:6px 12px;border-radius:6px;border:none;background:#444;color:#fff;font-size:13px;cursor:pointer;">关</button>
      </div>
    </div>
    
    <!-- 抽奖面板（完整移植） -->
    <div id="rLuckyPanel" style="width:100%;max-width:400px;margin-top:10px;display:none;">
      <div style="background:#1a1a1a;border-radius:12px;padding:16px;">
        <button id="rLuckyStart" style="width:100%;padding:16px;border-radius:12px;border:none;background:#f36b0a;color:#fff;font-size:18px;font-weight:700;cursor:pointer;margin-bottom:10px;">${juziIcon('dice')} 开始抽奖</button>
        <button id="rLuckyStop" style="width:100%;padding:16px;border-radius:12px;border:none;background:#333;color:#fff;font-size:18px;font-weight:700;cursor:pointer;margin-bottom:10px;display:none;">${juziIcon('stop')} 停止！</button>
        <button id="rLuckyPlay" style="width:100%;padding:16px;border-radius:12px;border:none;background:#4caf50;color:#fff;font-size:18px;font-weight:700;cursor:pointer;margin-bottom:10px;display:none;">${juziIcon('play')} 播放抽中歌曲</button>
        <button id="rLuckyAgain" style="width:100%;padding:14px;border-radius:12px;border:none;background:#f36b0a;color:#fff;font-size:16px;font-weight:700;cursor:pointer;margin-bottom:10px;display:none;">${juziIcon('dice')} 再抽一次</button>
        <div style="display:flex;gap:4px;margin-bottom:12px;">
          <button class="luckyTabBtn active" data-tab="artist" style="flex:1;padding:8px;border-radius:8px;border:none;background:#f36b0a;color:#fff;font-size:12px;cursor:pointer;">按歌手选</button>
          <button class="luckyTabBtn" data-tab="search" style="flex:1;padding:8px;border-radius:8px;border:none;background:#333;color:#fff;font-size:12px;cursor:pointer;">搜索选</button>
          <button class="luckyTabBtn" data-tab="selected" style="flex:1;padding:8px;border-radius:8px;border:none;background:#333;color:#fff;font-size:12px;cursor:pointer;">已选(<span id="selCount">0</span>)</button>

        </div>
        <div id="luckyArtistTab"><div id="luckyArtistGrid" style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-bottom:10px;"></div><div id="luckyArtistSongs" style="display:none;max-height:300px;overflow-y:auto;"></div></div>
        <div id="luckySearchTab" style="display:none;margin-bottom:10px;">
          <div class="remoteOnlineSearchRow"><input id="luckySearchInput" placeholder="搜歌名/歌手/拼音(fssx=富士山下)" style="flex:1;min-width:0;padding:10px;border-radius:8px;border:none;background:#222;color:#fff;font-size:14px;box-sizing:border-box;margin-bottom:8px;"><label class="onlineSearchToggle"><input id="luckyOnlineSearch" type="checkbox"><span>联网</span></label></div>
          <div id="luckySearchResults" style="max-height:300px;overflow-y:auto;"></div>
        </div>
        <div id="luckySelectedTab" style="display:none;">
          <button onclick="luckyClearSelected()" style="width:100%;padding:10px;border-radius:8px;border:none;background:#ff4444;color:#fff;font-size:13px;cursor:pointer;margin-bottom:8px;">${juziIcon('trash')} 清空抽奖列表</button>
          <div style="font-size:13px;color:#888;margin-bottom:8px;">点歌曲可删除，共<span id="selCount2">0</span>首</div>
          <div id="luckySelectedList" style="max-height:300px;overflow-y:auto;"></div>
        </div>

        <button id="rLuckyClose" style="width:100%;padding:12px;border-radius:10px;border:none;background:#333;color:#888;font-size:14px;cursor:pointer;margin-top:10px;">退出抽奖</button>
      </div>
    </div>
    <section id="rEventLuckyPanel" style="width:100%;max-width:400px;margin-top:10px;display:none;background:#171717;border:1px solid #333;border-radius:14px;padding:14px;">
      <h3 class="rInteractionTitle">观众互动</h3>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:10px 0;">
        <button id="rEventEnter" style="min-height:46px;border:0;border-radius:10px;background:#7843ad;color:#fff;font-size:13px;font-weight:700;">打开观众互动</button>
        <button id="rEventExit" style="min-height:46px;border:0;border-radius:10px;background:#333;color:#eee;font-size:13px;font-weight:700;">返回歌词</button>
      </div><div id="rEventStatus" role="status" style="margin:10px 0;color:#999;font-size:13px;">尚未连接主持人</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:12px 0;">
        <label style="font-size:12px;color:#aaa;">互动玩法
          <select id="rEventMode" style="display:block;width:100%;margin-top:6px;padding:10px;border-radius:9px;background:#222;color:#fff;border:1px solid #444;font-size:14px;">
            <option value="song">一首歌的时间</option><option value="auto">倒计时随机揭晓</option><option value="manual">手动停止选中</option><option value="shake" selected>摇一摇挑战赛 · 40 秒</option>
          </select>
        </label>
        <label style="font-size:12px;color:#aaa;">中奖人数
          <input id="rEventCount" type="number" min="1" max="99" step="1" value="1" inputmode="numeric" style="display:block;width:100%;margin-top:6px;padding:10px;border-radius:9px;background:#222;color:#fff;border:1px solid #444;font-size:16px;">
        </label>
      </div>
      <label class="eventOption" data-r-event-auto><input type="checkbox" id="rEventAuto"> 满员自动开奖 <input id="rEventThreshold" aria-label="自动开奖人数" type="number" min="2" max="999" value="10"> 人</label>
      <label class="eventOption" data-r-event-seconds>倒计时秒数 <input id="rEventSeconds" type="number" min="1" max="3600" value="10"></label><label class="eventOption"><input id="rEventExclude" type="checkbox" checked> 排除历史中奖者</label><button id="rRoundCancel" hidden>取消本轮活动</button><button id="rEventStart" style="width:100%;min-height:50px;border:0;border-radius:11px;background:#f36b0a;color:#fff;font-size:16px;font-weight:700;">开始观众互动</button>
      <div class="rShakeActions"><button id="rShakePause" hidden>暂停比赛</button><button id="rShakeEnd" hidden>提前结束并结算</button><button id="rShakeConfirm" hidden>重试确认成绩</button><button id="rShakeReveal" hidden>揭晓获奖者</button><button id="rShakeNext" hidden>下一轮报名</button></div><button id="rSongPause" hidden>暂停 / 继续歌曲</button><button id="rSongCancel" hidden>取消本轮</button><button id="rEventStop" style="width:100%;min-height:50px;margin-top:8px;border:0;border-radius:11px;background:#7536aa;color:#fff;font-size:16px;font-weight:700;">停止并选中当前观众</button>
      <details class="rInteractionTools"><summary>主持工具 <span id="rEventRoomLabel"></span></summary><div class="rInteractionToolsContent">
        <label>房间码 <span class="rEventRoomRow"><input id="rEventRoom" maxlength="16" autocapitalize="characters" aria-label="观众互动房间码"><button id="rEventRoomApply" type="button">更换房间</button></span></label>
        <label>赛事动效 <select id="rEventEffects"><option value="low">低</option><option value="medium">中</option><option value="high">高</option></select></label>
        <label><input id="rEventReduced" type="checkbox"> 减少动态效果</label><label><input id="rEventMuted" type="checkbox" checked> 关闭音效</label>
        <label>音效音量 <input id="rEventVolume" type="range" min="0" max="100" value="25"></label>
        <button id="rEventNewRound" type="button">开放新一轮报名</button><button id="rEventClearVotes" type="button">清空点歌票数</button><button id="rEventClearHistory" type="button">清空中奖记录</button><button id="rEventReset" type="button">重置房间数据</button>
        <small>清空中奖记录可恢复参与资格；重置房间会同时清空报名、成绩和投票。</small>
      </div></details>
      <p style="font-size:11px;color:#777;line-height:1.5;margin:10px 0 0;"><label><input type="checkbox" id="rEventVoting"> 开放观众点歌投票</label></p><button id="rEventSettle" type="button">结算本轮投票</button>
    </section>
    </div>
    <p id="rStatus" style="color:#888;font-size:13px;margin-top:16px;">正在连接...</p>
  `;
  document.body.appendChild(app);

  const remoteLyrics=document.querySelector('.rLyrics');
  const remoteFeedback=document.createElement('div');remoteFeedback.className='rSeekFeedback';remoteFeedback.setAttribute('aria-live','polite');remoteLyrics.append(remoteFeedback);
  let feedbackTimer;
  function showRemoteSeek(button){
    const forward=button.dataset.cmd==='seek-forward';
    remoteFeedback.textContent=(forward?'+':'−')+'0.5 秒';
    remoteFeedback.classList.remove('show');void remoteFeedback.offsetWidth;remoteFeedback.classList.add('show');
    button.animate([{transform:'scale(.94)',background:'#a85c29'},{transform:'scale(1)',background:'#262626'}],{duration:400});
    clearTimeout(feedbackTimer);feedbackTimer=setTimeout(()=>remoteFeedback.classList.remove('show'),700);
  }
  const remoteLyricViewport=document.querySelector('.rLyricViewport');
  const remoteLyricTrack=document.querySelector('.rLyricTrack');
  const remoteFullButton=document.querySelector('#rLyricFull');
  let lastLyricText='',lyricAnimation=null,nativeLyricFull=false,remoteScrollY=0;
  function layoutRemoteLyrics(){
    if(window.JuziRemotePrompter?.active())return;
    const line=document.querySelector('#rLyricCurrent');
      const target=remoteLyricViewport.clientHeight/2-line.offsetTop-line.offsetHeight/2;
      const changed=lastLyricText && lastLyricText!==line.textContent;
      lastLyricText=line.textContent;
      if(changed)lyricAnimation?.cancel();
      remoteLyricTrack.style.transform='translateY('+target+'px)';
      if(changed && !matchMedia('(prefers-reduced-motion: reduce)').matches){
        const step=Math.min(line.offsetHeight+20,80);
        lyricAnimation=remoteLyricTrack.animate([
          {transform:'translateY('+(target+step)+'px)',opacity:.55},
          {transform:'translateY('+target+'px)',opacity:1}
        ],{duration:380,easing:'cubic-bezier(.22,.61,.36,1)'});
      }
  }
  function setRemoteLyricsFull(full){
    if(full)remoteScrollY=window.scrollY;
    remoteLyrics.classList.toggle('is-fullscreen',full);
    document.body.classList.toggle('remoteLyricsFullscreen',full);
    remoteFullButton.innerHTML=full?juziIcon('shrink')+'退出全屏':juziIcon('full')+'全屏';
    remoteFullButton.setAttribute('aria-label',full?'退出歌词全屏':'全屏看歌词');
    remoteFullButton.setAttribute('aria-pressed',String(full));
    layoutRemoteLyrics();
    if(!full)window.scrollTo(0,remoteScrollY);
  }
  remoteFullButton.onclick=async()=>{
    if(remoteLyrics.classList.contains('is-fullscreen')){
      if(document.fullscreenElement===remoteLyrics)await document.exitFullscreen().catch(()=>{});
      nativeLyricFull=false;setRemoteLyricsFull(false);return;
    }
    setRemoteLyricsFull(true);
    if(remoteLyrics.requestFullscreen){
      try{await remoteLyrics.requestFullscreen();nativeLyricFull=true;}catch(error){nativeLyricFull=false;}
    }
  };
  document.addEventListener('fullscreenchange',()=>{
    if(nativeLyricFull && document.fullscreenElement!==remoteLyrics){
      nativeLyricFull=false;setRemoteLyricsFull(false);
    }
  });
  document.addEventListener('keydown',event=>{
    if(event.key==='Escape' && remoteLyrics.classList.contains('is-fullscreen') && !document.fullscreenElement)setRemoteLyricsFull(false);
  });
  const remoteLyricObserver=new ResizeObserver(layoutRemoteLyrics);
  remoteLyricObserver.observe(remoteLyricViewport);
  remoteLyricObserver.observe(document.querySelector('#rLyricCurrent'));
  window.addEventListener('resize',layoutRemoteLyrics);
  window.visualViewport?.addEventListener('resize',layoutRemoteLyrics);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)layoutRemoteLyrics();});
  document.fonts.ready.then(layoutRemoteLyrics);
  layoutRemoteLyrics();

  // 连接MQTT
  // MQTT连接
  mqttClient=window.JuziRemoteGroup.connect(roomId,createMqttShim,{
    onPrimaryChange(id){
      roomId=remoteId=id;
      resetRemotePreview();
      try{
        localStorage.setItem('juzi_remoteRoom',id);
        const url=new URL(location.href);url.searchParams.set('remote',id);history.replaceState(null,'',url);
      }catch(error){}
    }
  });
  const devicePanelHost=document.createElement('div');
  devicePanelHost.className='rDevicePanelHost';
  document.querySelector('#rSong').after(devicePanelHost);
  mqttClient.mount(devicePanelHost);
  document.addEventListener('juzi-remote-resume',()=>mqttClient?.reconnect?.());
  try{localStorage.setItem('juzi_remoteRoom',roomId);}catch(error){}
  function renderRemotePlay(playing){
    const button=document.getElementById('rPlay');
    if(!button.querySelector('svg'))button.innerHTML=juziIcon('play','rPlayIcon')+juziIcon('pause','rPauseIcon');
    button.dataset.playing=String(Boolean(playing));
    button.setAttribute('aria-label',playing?'暂停歌词':'播放歌词');button.title=playing?'暂停歌词':'播放歌词';
  }
  renderRemotePlay(false);
  function resetRemotePreview(){
    nativeLyricSync=false;
    legacySequence++;legacySong='';legacyLines=[];legacyLoading='';
    document.querySelector('#rSong').textContent='等待设备 '+roomId+' 同步…';
    document.querySelector('#rLyricTitle').textContent='实时歌词';
    document.querySelector('#rLyricPrev').textContent='';
    document.querySelector('#rLyricCurrent').textContent='等待播放器同步歌词';
    document.querySelector('#rLyricNext').textContent='';
    document.querySelector('#rProgress').value=0;
    document.querySelector('#rProgress').style.setProperty('--glass-fill','0%');
    document.querySelector('#rCurTime').textContent='00:00';
    document.querySelector('#rTotalTime').textContent='00:00';
    renderRemotePlay(false);
    document.querySelector('#rPlaylistSongs').replaceChildren();
    remotePlayed=[];renderLuckyPlayed();
    document.querySelector('#rLuckyStart').style.display='block';
    for(const id of ['rLuckyStop','rLuckyPlay','rLuckyAgain'])document.getElementById(id).style.display='none';
    window.JuziEffects?.render(remoteLyrics,'','',0,false);
    const lockButton=document.querySelector('[data-cmd="lock"]');
    lockButton.disabled=true;delete lockButton.dataset.locked;
  }
  mqttClient.on('connect',()=>{
    resetRemotePreview();
    document.querySelector('#rStatus').textContent='通道已连接，等待播放器回应…';
    document.querySelector('#rStatus').style.color='#4fc3f7';
    mqttClient.subscribe('juzi/'+roomId+'/state');
    window.remoteAllSongs=[];
    fetch('data/songs.json').then(r=>r.json()).then(songs=>{
      window.remoteAllSongs=songs;
      loadLegacyLyrics();
    }).catch(e=>{
      document.querySelector('#rStatus').textContent='歌单加载失败';
    });
    mqttClient.publish('juzi/'+roomId+'/cmd',JSON.stringify({type:'remote-connected'}));
    // 主动请求已唱列表
    mqttClient.publish('juzi/'+roomId+'/cmd',JSON.stringify({type:'get-played'}));
  });
  let nativeLyricSync=false,legacySong='',legacyLines=[],legacySequence=0;
  let legacyPosition=0,legacyPlaying=false,legacyLoading='';
  function renderLegacyLyrics(){
    if(nativeLyricSync)return;
    let index=0;
    for(let i=0;i<legacyLines.length;i++){if(legacyLines[i].t<=legacyPosition)index=i;else break;}
    document.querySelector('#rLyricPrev').textContent=legacyLines[index-1]?.text||'';
    document.querySelector('#rLyricCurrent').textContent=legacyLines[index]?.text||(legacySong?'正在获取歌词…':'等待播放器发送歌曲');
    document.querySelector('#rLyricNext').textContent=legacyLines[index+1]?.text||'';
    document.querySelector('#rLyricStatus').textContent=legacyLines.length?(legacyPlaying?'播放中':'已暂停'):'';
    layoutRemoteLyrics();
  }
  async function loadLegacyLyrics(){
    if(nativeLyricSync || !legacySong || legacyLoading===legacySong)return;
    const track=(window.remoteAllSongs||[]).find(song=>song.title+' - '+song.artist===legacySong);
    if(!track){
      if((window.remoteAllSongs||[]).length){
        document.querySelector('#rLyricCurrent').textContent='请刷新电脑上的播放器以同步这首歌';
        document.querySelector('#rLyricStatus').textContent='主播放器未发送歌词';
      }
      return;
    }
    const sequence=++legacySequence;
    legacyLoading=legacySong;
    const lines=await loadLocalLRC(track);
    if(sequence!==legacySequence || nativeLyricSync)return;
    legacyLines=lines;renderLegacyLyrics();
    if(!lines.length)document.querySelector('#rLyricCurrent').textContent='歌词未取得，请刷新电脑上的播放器';
  }
  let remotePlayed=storedArray('luckyPlayed');
  mqttClient.on('change',rows=>{
    const preview=rows.find(row=>row.primary);
    if(preview && !preview.online){
      document.querySelector('.rLyrics').classList.add('disconnected');
      document.querySelector('#rStatus').textContent='设备 '+preview.id+' 暂未回应，可在设备列表切换';
      document.querySelector('#rStatus').style.color='#c99868';
    }
  });
  mqttClient.on('message',(topic,msg)=>{
    try{
      const data=JSON.parse(msg.toString());
      if(data.type==='playState'||data.type==='timeUpdate'){
        if(typeof data.playing==='boolean'){legacyPlaying=data.playing;renderRemotePlay(data.playing);}
        document.querySelector('#rStatus').textContent='已同步播放器';
        document.querySelector('#rStatus').style.color='#4fc3f7';
        document.querySelector('.rLyrics').classList.remove('disconnected');
      }
      if(data.type==='playState'){
        document.querySelector('#rLyricTitle').textContent=data.song||'实时歌词';
        legacyPlaying=Boolean(data.playing);
        if(!nativeLyricSync && data.song && data.song!==legacySong){
          legacySequence++;legacySong=data.song;legacyLines=[];legacyLoading='';
          renderLegacyLyrics();loadLegacyLyrics();
        }
        renderRemotePlay(data.playing);
        document.querySelector('#rSong').textContent=data.song||'未知歌曲';
      }
      if(data.type==='lockState'||data.type==='timeUpdate'){
        const button=document.querySelector('[data-cmd="lock"]');
        if(typeof data.locked==='boolean'){
          button.dataset.locked=String(data.locked);
          button.innerHTML=data.locked?juziIcon('unlock')+'解锁':juziIcon('lock')+'锁定';button.disabled=false;
        }
      }
      if(data.type==='timeUpdate'){
        if(Number.isFinite(data.fontSize)){
          document.querySelector('#rFontSize').value=data.fontSize;
          document.querySelector('#rFontSizeValue').textContent=data.fontSize;
        }
        for(const [id,value] of [['rLogoToggle',data.showLogo],['rTitleSplashToggle',data.showTitleSplash]]){
          if(typeof value==='boolean'){
            const button=document.getElementById(id);button.textContent=value?'开':'关';
            button.style.background=value?'#4fc3f7':'#444';button.style.color=value?'#000':'#fff';
          }
        }
        if(data.lyrics){
          nativeLyricSync=true;
          if(!window.JuziExpandedLyrics){
          nativeLyricSync=true;legacySequence++;
          const write=(id,value)=>{const node=document.getElementById(id);if(node.textContent!==value)node.textContent=value;};
          write('rLyricPrev',data.lyrics.previous||'');
          write('rLyricCurrent',data.lyrics.current||(data.title?'这首歌暂无歌词':'请先选择歌曲'));
          write('rLyricNext',data.lyrics.next||'');
          write('rLyricStatus',data.playing?'播放中':'已暂停');
          write('rLyricTitle',data.title||'实时歌词');
          layoutRemoteLyrics();
          window.JuziEffects?.render(remoteLyrics,data.title,data.artist,Number(data.position)||0,data.playing);
          write('rSong',data.title?[data.title,data.artist].filter(Boolean).join(' — '):'未选择歌曲');
          document.querySelector('.rLyrics').classList.remove('disconnected');
          renderRemotePlay(data.playing);
        }
        }
        if(!data.lyrics && !nativeLyricSync){
          if(/^(?:0+:)?0+:0+$/.test(String(data.total||''))){
            legacySequence++;legacySong='';legacyLines=[];legacyLoading='';
          }
          const parts=String(data.cur||'0:0').split(':').map(Number);
          legacyPosition=(parts[0]||0)*60+(parts[1]||0);
          renderLegacyLyrics();loadLegacyLyrics();
          renderRemotePlay(legacyPlaying);
        }
        document.querySelector('#rCurTime').textContent=data.cur||'00:00';
        document.querySelector('#rTotalTime').textContent=data.total||'00:00';
        if(!rDragging){
          const slider=document.querySelector('#rProgress');
          slider.value=data.progress||0;
          slider.style.setProperty('--glass-fill',slider.value+'%');
        }
      }
      if(data.type==='playlistData'){
        const plDiv=document.querySelector('#rPlaylistSongs');
        plDiv.innerHTML='';
        if(!data.songs||data.songs.length===0){
          plDiv.innerHTML='<p style="color:#888;text-align:center;">当前没有歌单</p>';
          return;
        }
        data.songs.forEach((s,i)=>{
          const item=document.createElement('div');
          item.style.cssText='padding:10px;border-bottom:1px solid #333;cursor:pointer;color:#fff;font-size:14px;'+(i===data.current?'color:#4fc3f7;font-weight:bold;':'');
          item.textContent=(i+1)+'. '+s.title+' - '+s.artist;
          item.onclick=()=>{
            sendCmd('play-playlist-song',{index:i});
          };
          plDiv.appendChild(item);
        });
      }
      // 抽奖已唱同步
      if(data.type==='played-list'){
        remotePlayed=data.songs||[];
        renderLuckyPlayed();
      }
      if(data.type==='new-played'){
        remotePlayed.push(data.song);
        // 从抽奖池删除
        const k=luckyKey(data.song);
        luckySelected.delete(k);
        renderLuckySelected();
        renderLuckyPlayed();
        saveLuckyPlayed();
      }
    }catch(e){
      console.error('消息处理错误:',e);
    }
  });
  mqttClient.on('error',()=>{
    document.querySelector('#rStatus').textContent='连接失败，3秒后重连...';
    document.querySelector('#rStatus').style.color='#f44';
  });
  mqttClient.on('close',()=>{
    document.querySelector('.rLyrics').classList.add('disconnected');
    document.querySelector('#rLyricStatus').textContent='已断开，等待重新同步';
    document.querySelector('#rStatus').textContent='连接断开，正在重连...';
    document.querySelector('#rStatus').style.color='#f44';
  });

  let rDragging=false;
  function sendCmd(cmd,payload){
    if(mqttClient&&mqttClient.connected){
      mqttClient.publish('juzi/'+roomId+'/cmd',JSON.stringify({type:cmd,payload:payload||{}}));
    }
  }
  window.JuziRemoteHost={transport:mqttClient,room:()=>roomId,send:sendCmd};

  // 按钮事件
  document.querySelector('#rPlay').onclick=()=>sendCmd('playpause');

  document.querySelectorAll('[data-cmd]').forEach(btn=>{
    btn.onclick=()=>{
      if(btn.dataset.cmd==='seek-back'||btn.dataset.cmd==='seek-forward')showRemoteSeek(btn);
      if(btn.dataset.cmd==='font-up'||btn.dataset.cmd==='font-down'){
        const slider=document.querySelector('#rFontSize');
        slider.value=Math.max(Number(slider.min)||20,Math.min(Number(slider.max)||180,Number(slider.value)+(btn.dataset.cmd==='font-up'?2:-2)));
        document.querySelector('#rFontSizeValue').textContent=slider.value;
      }
      if(btn.dataset.cmd==='lock'){
        if(mqttClient?.connected){
          sendCmd('set-lock',{locked:btn.dataset.locked!=='true'});
          btn.disabled=true;setTimeout(()=>{btn.disabled=false;},1800);
        }
      }else sendCmd(btn.dataset.cmd);
    };
  });

  // 抽奖模式（完整移植独立抽奖）
  let luckySelected=new Map(storedArray('luckyPool').filter(entry=>Array.isArray(entry)&&entry.length===2));
  const LUCKY_ARTISTS=['陈奕迅','容祖儿','杨千嬅','邓紫棋','蔡依林','梁静茹','张惠妹','A-Lin','郭静','徐佳莹','刘若英','孙燕姿','田馥甄','杨丞琳','谢安琪','陈慧娴','郑秀文','吴雨霏','周杰伦','林俊杰'];
  const LUCKY_HOT={
    '陈奕迅':['十年','爱情转移','红玫瑰','富士山下','浮夸','K歌之王','最佳损友','陀飞轮','任我行','苦瓜','单车','你的背包','明年今日','葡萄成熟时','夕阳无限好','人来人往','十面埋伏','绵绵','岁月如歌','好久不见','淘汰'],
    '容祖儿':['心淡','习惯失恋','16号爱人','烟霞','天窗','破相','花千树','隆重登场','争气','痛爱','借过','世上只有','特别嘉宾','我的骄傲','想得太远'],
    '杨千嬅':['可惜我是水瓶座','野孩子','勇','少女的祈祷','再见二丁目','小城大事','处处吻','飞女正传','烈女','姊妹','火鸟'],
    '邓紫棋':['泡沫','后会无期','光年之外','喜欢你','倒数','多远都要在一起'],
    '蔡依林':['倒带','妥协','我知道你很难过','日不落','舞娘','说爱你','玫瑰少年','柠檬草的味道'],
    '梁静茹':['情歌','会呼吸的痛','可惜不是你','勇气','宁夏','崇拜'],
    '张惠妹':['记得','剪爱','听海','我最亲爱的','连名带姓','如果你也听说'],
    'A-Lin':['给我一个理由忘记','有一种悲伤','挚友'],
    '郭静':['下一个天亮','心墙','在树上唱歌'],
    '徐佳莹':['失落沙洲','身骑白马','言不由衷','最初的记忆'],
    '刘若英':['后来','成全','很爱很爱你','为爱痴狂','当爱在靠近'],
    '孙燕姿':['遇见','开始懂了','绿光','天黑黑','我怀念的','逆光'],
    '田馥甄':['小幸运','爱了很久的朋友','你就不要想起我','寂寞寂寞就好','魔鬼中的天使'],
    '杨丞琳':['暧昧','雨爱','左边','带我走','年轮说','不被祝福的幸福'],
    '谢安琪':['喜帖街','钟无艳','年度之歌'],
    '陈慧娴':['千千阙歌','飘雪','夜机','傻女','红茶馆'],
    '郑秀文':['终身美丽','默契','舍不得你','值得','眉飞色舞'],
    '吴雨霏':['吴哥窟','生命树','明知做戏','逼得太紧','我本人','街灯晚餐'],
    '周杰伦':['晴天','七里香','最长的电影','搁浅','枫','说好的幸福呢','等你下课','退后','花海','安静','简单爱','青花瓷','一路向北'],
    '林俊杰':['江南','一千年以后','曹操','小酒窝','修炼爱情','那些你很冒险的梦','背对背拥抱','她说','醉赤壁','记得']
  };
  function luckyKey(s){return s.title+'|||'+s.artist;}
  function renderLuckyArtistGrid(){
    const grid=document.querySelector('#luckyArtistGrid');
    grid.innerHTML='';
    LUCKY_ARTISTS.forEach(a=>{
      const card=document.createElement('div');
      card.style.cssText='text-align:center;cursor:pointer;padding:8px;border-radius:8px;background:#222;';
      card.innerHTML=`<img src="assets/singers/${a}.jpg" onerror="this.style.display='none'" style="width:40px;height:40px;border-radius:50%;object-fit:cover;margin:0 auto 4px;"><div style="font-size:11px;color:#ccc;">${a}</div>`;
      card.onclick=()=>showLuckyArtist(a);
      grid.appendChild(card);
    });
  }
  function showLuckyArtist(a){
    document.querySelector('#luckyArtistGrid').style.display='none';
    const box=document.querySelector('#luckyArtistSongs');
    box.style.display='block';
    box.innerHTML=`<button onclick="backToLuckyArtists()" style="width:100%;padding:8px;border-radius:6px;border:none;background:#333;color:#fff;font-size:12px;cursor:pointer;margin-bottom:8px;">← 返回歌手列表</button><button onclick="luckyAddHot('${a}')" style="width:100%;padding:10px;border-radius:8px;border:none;background:#f36b0a;color:#fff;font-size:13px;font-weight:700;cursor:pointer;margin-bottom:8px;">${juziIcon('fire')} 一键加热门精选</button><button onclick="luckyAddAll('${a}')" style="width:100%;padding:8px;border-radius:6px;border:none;background:#333;color:#aaa;font-size:12px;cursor:pointer;margin-bottom:8px;">全选此歌手所有歌</button>`;
    const list=(window.remoteAllSongs||[]).filter(s=>s.artist===a);
    list.forEach(s=>{
      const k=luckyKey(s);
      const div=document.createElement('div');
      div.style.cssText='padding:10px;border-bottom:1px solid #333;font-size:13px;display:flex;justify-content:space-between;align-items:center;cursor:pointer;';
      div.innerHTML=`<span>${s.title} - ${s.artist}</span><span style="color:#f36b0a;">${luckySelected.has(k)?'✓':'+'}</span>`;
      div.onclick=()=>toggleLuckySelect(s);
      box.appendChild(div);
    });
  }
  window.backToLuckyArtists=()=>{
    document.querySelector('#luckyArtistGrid').style.display='grid';
    document.querySelector('#luckyArtistSongs').style.display='none';
  };
  window.luckyAddHot=(a)=>{
    const hot=LUCKY_HOT[a]||[];
    // 先清掉之前加的这个歌手的歌
    [...luckySelected.keys()].forEach(k=>{
      if(k.endsWith('|||'+a)) luckySelected.delete(k);
    });
    // 先按歌手过滤，再找热门歌，绝对不串
    const artistSongs=(window.remoteAllSongs||[]).filter(s=>s.artist===a);
    artistSongs.forEach(s=>{
      if(hot.includes(s.title)){
        luckySelected.set(luckyKey(s),s);
      }
    });
    renderLuckySelected();
    showLuckyArtist(a);
  };
  window.luckyAddAll=(a)=>{
    (window.remoteAllSongs||[]).filter(s=>s.artist===a).forEach(s=>luckySelected.set(luckyKey(s),s));
    renderLuckySelected();
    showLuckyArtist(a);
  };
  function toggleLuckySelect(s){
    const k=luckyKey(s);
    if(luckySelected.has(k))luckySelected.delete(k);else luckySelected.set(k,s);
    renderLuckySelected();
    // 选完自动清空搜索框，方便下一次搜
    const inp=document.querySelector('#luckySearchInput');
    if(inp)inp.value='';
    const res=document.querySelector('#luckySearchResults');
    if(res)res.innerHTML='<div style="text-align:center;color:#666;padding:30px;font-size:13px;">输入歌名/歌手/拼音搜索</div>';
  }
  function renderLuckySearch(q){
    const f=q.trim().toLowerCase();
    const el=document.querySelector('#luckySearchResults');
    if(!f){el.innerHTML='<div style="text-align:center;color:#666;padding:30px;font-size:13px;">输入歌名/歌手/拼音搜索</div>';return;}
    const results=(window.remoteAllSongs||[]).filter(s=>{
      if([s.title,s.artist,s._py,...(s.aliases||[])].join(' ').toLowerCase().includes(f))return true;
      if(/^[a-z]+$/.test(f)&&s._py&&s._py.startsWith(f))return true;
      return false;
    }).slice(0,50);
    el.innerHTML='';
    results.forEach(s=>{
      const k=luckyKey(s);
      const div=document.createElement('div');
      div.style.cssText='padding:10px;border-bottom:1px solid #333;font-size:13px;display:flex;justify-content:space-between;align-items:center;cursor:pointer;';
      div.innerHTML=`<span>${s.title} - ${s.artist}</span><span style="color:#f36b0a;">${luckySelected.has(k)?'✓':'+'}</span>`;
      div.onclick=()=>toggleLuckySelect(s);
      el.appendChild(div);
    });
  }
  function saveLuckyPool(){
    localStorage.setItem('luckyPool',JSON.stringify(Array.from(luckySelected.entries())));
  }
  function saveLuckyPlayed(){
    localStorage.setItem('luckyPlayed',JSON.stringify(remotePlayed));
  }
  function renderLuckySelected(){
    saveLuckyPool();
    document.querySelector('#selCount').textContent=luckySelected.size;
    document.querySelector('#selCount2').textContent=luckySelected.size;
    const el=document.querySelector('#luckySelectedList');
    el.innerHTML='';
    luckySelected.forEach((s,k)=>{
      const div=document.createElement('div');
      div.style.cssText='padding:10px;border-bottom:1px solid #333;font-size:13px;display:flex;justify-content:space-between;align-items:center;cursor:pointer;';
      div.innerHTML=`<span>${s.title} - ${s.artist}</span><span style="color:#ff6b6b;font-size:12px;">${juziIcon('close')} 删除</span>`;
      div.onclick=()=>{luckySelected.delete(k);renderLuckySelected();};
      el.appendChild(div);
    });
  }
  window.luckyClearSelected=()=>{
    if(confirm('确定清空整个抽奖列表？')){
      luckySelected.clear();
      renderLuckySelected();
    }
  };
  function renderLuckyPlayed(){
    const el=document.querySelector('#luckyPlayedList');
    if(!el)return;
    let html='';
    if(remotePlayed.length===0){
      html='<div style="text-align:center;color:#666;padding:30px;font-size:13px;">还没抽过歌</div>';
    }else{
      remotePlayed.forEach((s,i)=>{
        html+='<div style="padding:10px;border-bottom:1px solid #333;font-size:13px;color:#fff;">'+(i+1)+'. '+s.title+' - '+s.artist+'</div>';
      });
    }
    el.innerHTML=html;
  }
  // tab切换
  document.querySelectorAll('.luckyTabBtn').forEach(btn=>{
    btn.onclick=()=>{
      document.querySelectorAll('.luckyTabBtn').forEach(b=>{b.classList.remove('active');b.style.background='#333';});
      btn.classList.add('active');btn.style.background='#f36b0a';
      const t=btn.dataset.tab;
      document.querySelector('#luckyArtistTab').style.display=t==='artist'?'block':'none';
      document.querySelector('#luckySearchTab').style.display=t==='search'?'block':'none';
      document.querySelector('#luckySelectedTab').style.display=t==='selected'?'block':'none';
      if(t==='selected')renderLuckySelected();
    };
  });
  setupOnlineLrcSearch({input:document.querySelector('#luckySearchInput'),toggle:document.querySelector('#luckyOnlineSearch'),list:document.querySelector('#luckySearchResults'),renderLocal:renderLuckySearch,onCandidate:({track,text})=>toggleLuckySelect({...track,lrcText:text})});
  document.querySelector('#rLuckyStart').onclick=()=>{
    if(luckySelected.size===0){alert('先选歌！');return;}
    const songs=Array.from(luckySelected.values());
    mqttClient.publish('juzi/'+remoteId+'/cmd',JSON.stringify({type:'lucky-start',songs:songs}));
    document.querySelector('#rLuckyStart').style.display='none';
    document.querySelector('#rLuckyStop').style.display='block';
  };
  document.querySelector('#rLuckyStop').onclick=()=>{
    mqttClient.publish('juzi/'+remoteId+'/cmd',JSON.stringify({type:'lucky-stop'}));
    document.querySelector('#rLuckyStop').style.display='none';
    document.querySelector('#rLuckyPlay').style.display='block';
    document.querySelector('#rLuckyAgain').style.display='block';
  };
  document.querySelector('#rLuckyPlay').onclick=()=>{
    mqttClient.publish('juzi/'+remoteId+'/cmd',JSON.stringify({type:'lucky-play'}));
    document.querySelector('#rLuckyPlay').style.display='none';
    document.querySelector('#rLuckyAgain').style.display='none';
    document.querySelector('#rLuckyStart').style.display='block';
  };
  document.querySelector('#rLuckyAgain').onclick=()=>{
    mqttClient.publish('juzi/'+remoteId+'/cmd',JSON.stringify({type:'lucky-start',songs:Array.from(luckySelected.values())}));
    document.querySelector('#rLuckyPlay').style.display='none';
    document.querySelector('#rLuckyAgain').style.display='none';
    document.querySelector('#rLuckyStart').style.display='none';
    document.querySelector('#rLuckyStop').style.display='block';
  };
  document.querySelector('#rLuckyPlay').onclick=()=>{
    mqttClient.publish('juzi/'+remoteId+'/cmd',JSON.stringify({type:'lucky-play'}));
    document.querySelector('#rLuckyPlay').style.display='none';
    document.querySelector('#rLuckyStart').style.display='block';
  };
  // logo大小调节
  document.querySelector('#rLogoScale').oninput=(e)=>{
    sendCmd('set-logo-scale',{value:parseFloat(e.target.value)});
  };

  // 搜索输入
  const searchInput=document.querySelector('#rSearch');
  const searchResults=document.querySelector('#rSearchResults');
  const renderRemoteSearch=q=>{
    q=String(q||'').trim().toLowerCase();
    if(!q){
      searchResults.innerHTML='';
      return;
    }
    // 本地搜索
    const all=window.remoteAllSongs||[];
    if(all.length===0){
      searchResults.innerHTML='<p style="color:#888;text-align:center;">歌单加载中，请稍等...</p>';
      return;
    }
    const results=all.filter(s=>
      [s.title,s.artist,s._py,...(s.aliases||[])].join(' ').toLowerCase().includes(q)
    ).slice(0,20);
    searchResults.innerHTML='';
    if(results.length===0){
      searchResults.innerHTML='<p style="color:#888;text-align:center;">没找到歌曲</p>';
      return;
    }
    results.forEach(s=>{
      const item=document.createElement('div');
      item.style.cssText='padding:10px;border-bottom:1px solid #333;cursor:pointer;color:#fff;font-size:14px;';
      item.textContent=s.title+' - '+s.artist;
      item.className='remoteSongOption';
      item.onclick=()=>{
        searchResults.querySelectorAll('.remoteSongSelected').forEach(d=>{d.style.background='';d.classList.remove('remoteSongSelected');});
        item.style.background='#4fc3f7';
        item.classList.add('remoteSongSelected');
        item.dataset.title=s.title;
        item.dataset.artist=s.artist;
      };
      searchResults.appendChild(item);
    });
  };
  setupOnlineLrcSearch({input:searchInput,toggle:document.querySelector('#rOnlineSearch'),list:searchResults,renderLocal:renderRemoteSearch,onCandidate:({track,text},row)=>{
    searchResults.querySelectorAll('.remoteSongSelected').forEach(d=>{d.style.background='';d.classList.remove('remoteSongSelected');});
    row.dataset.title=track.title;row.dataset.artist=track.artist;row.dataset.lrcText=text;
    row.classList.add('remoteSongSelected');row.style.background='#4fc3f7';
  }});
  // 播放选中歌曲
  document.querySelector('#rPlaySelected').onclick=()=>{
    const selected=document.querySelector('#rSearchResults .remoteSongSelected');
    if(!selected){
      alert('请先选择一首歌曲');
      return;
    }
    sendCmd('play-song',{title:selected.dataset.title,artist:selected.dataset.artist,lrc:selected.dataset.lrc,lrcText:selected.dataset.lrcText||''});
    document.querySelector('#rSearchResults').innerHTML='';
    searchInput.value='';
  };
  // 设置开关状态反馈
  document.querySelector('#rLogoToggle').onclick=function(){
    if(this.textContent==='开'){this.textContent='关';this.style.background='#444';this.style.color='#fff';}
    else{this.textContent='开';this.style.background='#4fc3f7';this.style.color='#000';}
    sendCmd('toggle-logo');
  };
  document.querySelector('#rTitleSplashToggle').onclick=function(){
    if(this.textContent==='开'){this.textContent='关';this.style.background='#444';this.style.color='#fff';}
    else{this.textContent='开';this.style.background='#4fc3f7';this.style.color='#000';}
    sendCmd('toggle-title-splash');
  };
  // 字号滑杆：拖动时实时预览并同步到主机。
  const remoteFontSize=document.querySelector('#rFontSize');
  const remoteFontSizeValue=document.querySelector('#rFontSizeValue');
  remoteFontSize.oninput=()=>{remoteFontSizeValue.textContent=remoteFontSize.value;sendCmd('set-font-size',{value:Number(remoteFontSize.value)});};

  // 通过播放器已有配对控制同站主持台。以主持台回报为准。
  const eventStatus=document.querySelector('#rEventStatus');
  const eventMode=document.querySelector('#rEventMode');
  const eventCount=document.querySelector('#rEventCount');
  const eventVoting=document.querySelector('#rEventVoting');
  const autoDraw=document.querySelector('#rEventAuto');
  const threshold=document.querySelector('#rEventThreshold');
  const settle=document.querySelector('#rEventSettle');
  const eventStart=document.querySelector('#rEventStart');
  const eventStop=document.querySelector('#rEventStop');
  let lastEventState={};
  const eventDrafts=new Map();
  function syncEventNumber(node,value){
    if(value===undefined||value===null)return;
    const draft=eventDrafts.get(node.id);
    if(draft&&(Number(value)===draft.value||Date.now()>draft.until))eventDrafts.delete(node.id);
    if(document.activeElement===node||eventDrafts.has(node.id))return;
    node.value=value;
  }
  function validEventNumbers(){
    for(const id of ['rEventCount','rEventSeconds','rEventThreshold']){
      const node=document.getElementById(id);if(!node||node.disabled)continue;
      if(!node.checkValidity()||!node.value.trim()){
        eventStatus.textContent=id==='rEventCount'?'中奖人数请填写 1–99 的整数':'请填写设置范围内的整数';node.focus();node.reportValidity();return false;
      }
    }
    return true;
  }
  function updateEventPanel(state={}){
    lastEventState=state;
    if(!state.connected||state.ok===false)eventDrafts.clear();
    const ready=Boolean(state.connected && state.visible && mqttClient.connected);
    const busy=state.rolling || state.countdownActive || state.songActive || state.shakeActive;
    eventStatus.textContent=state.visible ? (state.message || '主持台已打开')+' · 可抽 '+(state.available||0)+' 人' : '点“打开观众互动”开始';
    if(state.mode) eventMode.value=state.mode;
    syncEventNumber(document.querySelector('#rEventSeconds'),state.countdownSeconds);
    if(typeof state.excludeWinners==='boolean')document.querySelector('#rEventExclude').checked=state.excludeWinners;
    document.querySelector('#rEventSeconds').disabled=!ready||busy||state.mode!=='auto';
    document.querySelector('#rEventExclude').disabled=!ready||busy;
    document.querySelector('#rRoundCancel').hidden=!busy;
    syncEventNumber(eventCount,state.count);
    autoDraw.checked=Boolean(state.autoDrawEnabled);
    syncEventNumber(threshold,state.threshold);
    autoDraw.disabled=!ready || busy;
    threshold.disabled=!ready || busy || !autoDraw.checked;
    settle.disabled=!ready || !state.canSettle;
    eventVoting.checked=Boolean(state.voting);
    eventMode.disabled=eventCount.disabled=!ready || busy;
    eventVoting.disabled=!ready;
    const shakePhase=state.shakePhase||'idle',isShake=state.mode==='shake';
    document.querySelector('#rShakePause').hidden=!isShake||!['playing','paused'].includes(shakePhase);document.querySelector('#rShakePause').textContent=shakePhase==='paused'?'继续比赛':'暂停比赛';
    document.querySelector('#rShakeEnd').hidden=!isShake||!['playing','paused'].includes(shakePhase);
    document.querySelector('#rShakeConfirm').hidden=!isShake||shakePhase!=='settling'||state.shakeConfirmed;
    document.querySelector('#rShakeReveal').hidden=!isShake||shakePhase!=='settling'||!state.shakeConfirmed;
    document.querySelector('#rShakeNext').hidden=!isShake||shakePhase!=='complete';
    document.querySelectorAll('.rShakeActions button').forEach(b=>b.disabled=!ready);
    document.querySelector('[data-r-event-auto]').hidden=['song','shake'].includes(state.mode);
    document.querySelector('[data-r-event-seconds]').hidden=state.mode!=='auto';
    document.querySelector('#rEventRoomLabel').textContent=state.room?'· '+state.room:'';
    const roomInput=document.getElementById('rEventRoom');if(document.activeElement!==roomInput)roomInput.value=state.room||'';
    document.getElementById('rEventRoomApply').disabled=!ready||busy;document.getElementById('rEventNewRound').disabled=!ready||busy;document.getElementById('rEventClearVotes').disabled=!ready;
    document.getElementById('rEventClearHistory').disabled=!ready||busy||!state.historyCount;
    document.getElementById('rEventReset').disabled=!ready||busy;
    const presentation=state.presentation||{};
    for(const [id,key]of [['rEventEffects','effects'],['rEventReduced','reduced'],['rEventMuted','muted'],['rEventVolume','volume']]){const node=document.getElementById(id);node.disabled=!ready;if(document.activeElement===node||presentation[key]===undefined)continue;if(node.type==='checkbox')node.checked=presentation[key];else node.value=key==='volume'?Math.round(presentation[key]*100):presentation[key];}
    const songMode=state.mode==='song';
    eventStart.textContent=state.songWaiting?'按当前人数开奖':songMode?'播放并开放报名':isShake?'开始比赛':'开始抽奖';
    eventStart.disabled=!ready || busy || (songMode ? (!state.hasSong && !state.songWaiting) : state.mode==='auto'?false:state.available<Math.max(state.mode==='shake'?1:2,Number(eventCount.value)));
    autoDraw.disabled ||= songMode||state.mode==='shake';
    threshold.disabled ||= songMode||state.mode==='shake';
    document.querySelector('#rSongPause').hidden=!state.songActive;
    document.querySelector('#rSongCancel').hidden=!state.songActive && !state.songWaiting;
    eventStop.hidden=!(ready && ((state.rolling && state.mode==='manual') || state.songActive || state.songWaiting));
    eventStop.textContent=(state.songActive||state.songWaiting)?'立即开奖':'停止并选中当前观众';
    document.querySelector('#rEventExit').disabled=!state.visible;
  }
  function eventCommand(type){
    if(['remote-settings','remote-start'].includes(type)&&!validEventNumbers())return;
    if(type==='remote-settings')for(const node of [eventCount,threshold,document.getElementById('rEventSeconds')]){
      eventDrafts.set(node.id,{value:Number(node.value),until:Date.now()+5000});
    }
    sendCmd('event-control',{type,mode:eventMode.value,count:Number(eventCount.value),enabled:eventVoting.checked,autoDrawEnabled:autoDraw.checked,autoDrawThreshold:Number(threshold.value),countdownSeconds:Number(document.querySelector("#rEventSeconds").value),excludeWinners:document.querySelector("#rEventExclude").checked});
  }
  mqttClient.on('message',(_topic,msg)=>{
    const message=JSON.parse(msg.toString());
    if(message.type==='event-state') updateEventPanel(message);
  });
  function confirmInteraction(message){return new Promise(resolve=>{const dialog=document.createElement('dialog');dialog.className='rInteractionConfirm';const text=document.createElement('p'),actions=document.createElement('div'),cancel=document.createElement('button'),yes=document.createElement('button');text.textContent=message;cancel.textContent='取消';yes.textContent='确认';actions.append(cancel,yes);dialog.append(text,actions);document.body.append(dialog);const finish=value=>{dialog.close();dialog.remove();resolve(value);};cancel.onclick=()=>finish(false);yes.onclick=()=>finish(true);dialog.oncancel=e=>{e.preventDefault();finish(false);};dialog.showModal();cancel.focus();});}
  document.getElementById('rEventNewRound').onclick=()=>eventCommand('remote-next-round');
  document.getElementById('rEventRoomApply').onclick=()=>{const room=document.getElementById('rEventRoom').value.trim().toUpperCase();if(!/^[A-Z0-9_-]{4,16}$/.test(room)){eventStatus.textContent='房间码请使用 4–16 位字母、数字或下划线';return;}sendCmd('event-control',{type:'remote-room',room});};
  for(const [id,type,message]of [['rEventClearVotes','remote-clear-votes','清空点歌票数，并重新开放本轮投票？'],['rEventClearHistory','remote-clear-history','清空中奖记录？之前的中奖者会恢复参与资格。'],['rEventReset','remote-reset-room','重置本房间？报名、成绩、投票和中奖记录都会被清空。']])document.getElementById(id).onclick=async()=>{if(await confirmInteraction(message))sendCmd('event-control',{type,confirmed:true});};
  for(const id of ['rEventEffects','rEventReduced','rEventMuted','rEventVolume'])document.getElementById(id).onchange=()=>sendCmd('event-control',{type:'remote-presentation',presentation:{effects:document.getElementById('rEventEffects').value,reduced:document.getElementById('rEventReduced').checked,muted:document.getElementById('rEventMuted').checked,volume:Number(document.getElementById('rEventVolume').value)/100}});

  mqttClient.on('connect',()=>eventCommand('remote-connect'));
  mqttClient.on('close',()=>updateEventPanel());
  updateEventPanel();
  document.querySelector('#rEventEnter').onclick=()=>sendCmd('live-lucky-open');
  document.querySelector('#rEventExit').onclick=()=>sendCmd('live-lucky-close');
  settle.onclick=()=>eventCommand('remote-settle');
  document.querySelector('#rRoundCancel').onclick=()=>eventCommand('remote-cancel');
  eventMode.onchange=eventCount.onchange=autoDraw.onchange=threshold.onchange=document.querySelector('#rEventSeconds').onchange=document.querySelector('#rEventExclude').onchange=()=>eventCommand('remote-settings');
  for(const node of [eventCount,threshold,document.getElementById('rEventSeconds')])node.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();node.blur();}});
  eventVoting.onchange=()=>eventCommand('remote-voting');
  eventStart.onclick=()=>eventCommand('remote-start');
  for(const [id,type]of Object.entries({rShakePause:'remote-shake-pause',rShakeEnd:'remote-shake-end',rShakeConfirm:'remote-shake-confirm',rShakeReveal:'remote-shake-reveal',rShakeNext:'remote-next-round'}))document.getElementById(id).onclick=()=>eventCommand(type);
  document.querySelector('#rSongPause').onclick=()=>eventCommand('song-pause');
  document.querySelector('#rSongCancel').onclick=()=>eventCommand('song-cancel');
  eventStop.onclick=()=>eventCommand('remote-stop');

  // 各面板互斥；切换本机工具不会中断大屏上的抽奖。
  const remotePanels=[
    ['rShowSearch','rSearchPanel'],['rShowPlaylist','rPlaylistPanel'],
    ['rShowSettings','rSettingsPanel'],['rShowLucky','rLuckyPanel'],
    ['rShowEventLucky','rEventLuckyPanel']
  ];
  function selectRemotePanel(id){
    for(const [button,panel] of remotePanels){
      document.getElementById(panel).style.display=panel===id?'block':'none';
      document.getElementById(button).setAttribute('aria-expanded',String(panel===id));
    }
  }
  for(const [button,id] of remotePanels){
    const tab=document.getElementById(button);
    tab.setAttribute('aria-controls',id);
    tab.onclick=()=>{
      const opening=document.getElementById(id).style.display!=='block';
      selectRemotePanel(opening?id:null);
      if(!opening)return;
      if(id==='rPlaylistPanel')sendCmd('get-playlist');
      if(id==='rEventLuckyPanel')eventCommand('remote-connect');
      if(id==='rLuckyPanel'){
        renderLuckyArtistGrid();
        mqttClient.publish('juzi/'+remoteId+'/cmd',JSON.stringify({type:'lucky-open',songs:Array.from(luckySelected.values())}));
      }
      document.getElementById(id).scrollIntoView({block:'nearest'});
    };
  }
  selectRemotePanel(null);
  document.querySelector('#rLuckyClose').onclick=()=>{
    selectRemotePanel(null);
    mqttClient.publish('juzi/'+remoteId+'/cmd',JSON.stringify({type:'lucky-exit'}));
  };

  // 进度条拖动
  const progressBar=document.querySelector('#rProgress');
  progressBar.onpointerdown=()=>{rDragging=true;};
  progressBar.onpointercancel=()=>{rDragging=false;};
  progressBar.onchange=()=>{sendCmd('seek',{value:parseFloat(progressBar.value)});};
  progressBar.onpointerup=()=>{rDragging=false;};
})();
// 固定设备码：生成一次存本地，之后永远不变
function getFixedRoomId(){
  let id=localStorage.getItem('juzi_fixedRoom');
  if(!id){
    id=Math.random().toString(36).slice(2,8).toUpperCase();
    localStorage.setItem('juzi_fixedRoom',id);
  }
  return id;
}
// 确保主机已连接MQTT（页面加载时就自动连接，设备码固定，手机随时可连）
function ensureHostConnected(){
  if(isRemoteMode||mqttClient?.connected||mqttClient?.connecting?.())return;
  // 修复：旧 shim 还在重连中（connected=false）时，先彻底销毁再重建，杜绝僵尸连接
  if(mqttClient){
    try{ mqttClient.end(); }catch(e){}
    mqttClient=null;
  }
  roomId=getFixedRoomId();
  if(remotePeerIdEl)remotePeerIdEl.textContent=roomId;
  remoteStatusEl.textContent='正在连接服务器...';
  mqttClient=createMqttShim(roomId);
  mqttClient.on('connect',()=>{
    remoteStatusEl.textContent='等待手机连接...';
    remoteStatusEl.style.color='#4fc3f7';
    mqttClient.subscribe('juzi/'+roomId+'/cmd');
  });
  mqttClient.on('message',(topic,msg)=>{
    const data=JSON.parse(msg.toString());
    handleRemoteCmd(data);
  });
  mqttClient.on('error',()=>{
    remoteStatusEl.textContent='连接失败，请刷新重试';
    remoteStatusEl.style.color='#f44';
  });
}
// 歌词端：打开配对面板
function getRemotePairingInfo(){
  searchPanel.classList.add('hiddenBar');filterInput.blur();
  ensureHostConnected();roomId=getFixedRoomId();
  return {code:roomId,url:(pairedDesktop?'https://juzi-lyrics.pages.dev':location.origin)+location.pathname+'?remote='+encodeURIComponent(roomId)};
}
if(remoteBtn){
  remoteBtn.onclick=()=>{
    const pairing=getRemotePairingInfo();
    remotePairPanel.classList.remove('hidden');
    remotePeerIdEl.textContent=pairing.code;
    // 生成二维码（码固定，二维码永远有效）
    remoteQRCode.innerHTML='';
    const qr=qrcode(0,'M');
    qr.addData(pairing.url);
    qr.make();
    const modules=qr.getModuleCount();
    const cellSize=Math.floor(180/modules);
    let html='<table style="border:0;margin:0 auto;border-collapse:collapse;">';
    for(let r=0;r<modules;r++){
      html+='<tr style="height:'+cellSize+'px;">';
      for(let c=0;c<modules;c++){
        html+='<td style="width:'+cellSize+'px;border:0;padding:0;'+(qr.isDark(r,c)?'background:#000;':'background:#fff;')+'"></td>';
      }
      html+='</tr>';
    }
    html+='</table>';
    remoteQRCode.innerHTML=html;
  };
  closeRemotePairBtn.onclick=()=>{
    remotePairPanel.classList.add('hidden');
  };
}

// 歌词端：处理遥控器指令
function handleRemoteCmd(data){
  syncInRemoteCall=true;try{return handleRemoteCmdInner(data);}finally{
    syncInRemoteCall=false;
    if(['seek-position','seek','seek-forward','seek-back','set-playing','playpause'].includes(data?.type))broadcastPeerPlaybackNow();
  }
}
function handleRemoteCmdInner(data){
  if(!data||!data.type)return;
  if(window.JuziLEDCompensation?.handleRemote(data))return;
  if(window.JuziScreenStyle?.handleRemote(data))return;
  if(window.JuziMusicOutput?.remote(data))return;
  if(window.JuziFolia?.remote(data))return;
  if(data.type==='sync-peers'){configureSyncPeers(data.payload?.members);return;}
  if(data.type==='sync-state-request'){
    const peer=syncPeerClients.get(data.payload?.replyTo);
    if(peer&&current.lyrics.length){let sent=false;const reply=()=>{if(sent||!peer.connected)return;sent=true;peer.publish('',JSON.stringify(peerPlaybackPacket()));};if(peer.connected)reply();else peer.on('connect',reply);}
    return;
  }
  if(data.type==='sync-playback'){applySyncedPlayback(data.payload);return;}
  if(['seek-position','seek','seek-forward','seek-back','set-playing','playpause','play-song','play-playlist-song','clear','prev','next','lucky-play'].includes(data.type)){
    syncRemoteUntil=Date.now()+1500;lastRemoteCommandId=data.commandId||'';
  }
  if(["seek","playpause","set-playing","prev","next","lucky-open","lucky-start","live-lucky-open","clear"].includes(data.type))window.JuziExternalSync?.manual("遥控操作");
  switch(data.type){
    case 'playpause':
      togglePlay();
      if(mqttClient&&mqttClient.connected){
        mqttClient.publish('juzi/'+roomId+'/state',JSON.stringify({
          type:'playState',
          playing:isPlaying(),
          song:current.title+' - '+current.artist
        }));
      }
      break;
    case 'set-playing':
      if(typeof data.payload?.playing==='boolean'){
        if(data.payload.playing && !isPlaying()){doPlay();resetHideTimer();}
        else if(!data.payload.playing && isPlaying())togglePlay();
        publishPlayerState(true);
      }
      break;
    case 'seek-position':
      if(typeof data.payload?.position==='number' && Number.isFinite(data.payload.position)){
        window.JuziExternalSync?.manual('遥控调整歌词进度');
        cancelNextSong();
        endEventSong('changed');revealLyrics();
        const position=Math.max(0,Math.min(getDuration(),data.payload.position));
        if(hasAudio())audio.currentTime=position;else virtTime=position;
        updateUI();publishPlayerState(true);
      }
      break;
    case 'prev':
      document.getElementById('prevBtn').click();
      setTimeout(()=>{
        if(mqttClient&&mqttClient.connected){
          mqttClient.publish('juzi/'+roomId+'/state',JSON.stringify({
            type:'playState',
            playing:isPlaying(),
            song:current.title+' - '+current.artist
          }));
        }
      },500);
      break;
    case 'next':
      document.getElementById('nextBtn').click();
      setTimeout(()=>{
        if(mqttClient&&mqttClient.connected){
          mqttClient.publish('juzi/'+roomId+'/state',JSON.stringify({
            type:'playState',
            playing:isPlaying(),
            song:current.title+' - '+current.artist
          }));
        }
      },500);
      break;
    case 'seek-back':
      seekBy(-0.5);
      break;
    case 'seek-forward':
      seekBy(0.5);
      break;
    case 'seek':
  endEventSong('changed');

      if(Number.isFinite(data.payload?.value)){
        cancelNextSong();
        const time=getDuration()*Math.max(0,Math.min(100,data.payload.value))/100;
        if(hasAudio())audio.currentTime=time;else virtTime=time;
        revealLyrics();updateUI();
      }
      break;
    case 'font-up':
      adjustFontSize(2);
      break;
    case 'font-down':
      adjustFontSize(-2);
      break;
    case 'event-control': {
      const frame=document.querySelector('#eventLuckyHostFrame');
      const active=!document.querySelector('#eventLuckyHostPanel').classList.contains('hidden');
      if(active && frame.contentWindow.controlJuziEvent)frame.contentWindow.controlJuziEvent(data.payload);
      else publishEventState();
      break;
    }
    case 'live-lucky-open':
      setLiveLuckyHostVisible(true);
      break;
    case 'live-lucky-close':
      setLiveLuckyHostVisible(false);
      break;    case 'set-font-size':
      if(data.payload&&Number.isFinite(Number(data.payload.value))){
        const size=Math.max(20,Math.min(180,Math.round(Number(data.payload.value))));
        const sel=document.querySelector('#fontSize');
        if(sel){sel.value=size;applyFontSize(size);const val=document.querySelector('#fontSizeVal');if(val)val.textContent=size;}
      }
      break;
    case 'fullscreen':
      const btn=document.querySelector('#fullBtn');
      if(btn)btn.click();
      break;
    case 'set-lock':
      if(typeof data.payload?.locked==='boolean')setLocked(data.payload.locked);
      break;
    case 'lock':
      setLocked(!isLocked);
      break;
    case 'clear':
      clearCurrentLyrics(true);
      break;
    case 'lucky-open':
      luckyOverlay.classList.remove('hidden');
      document.querySelector('#luckyResult').classList.remove('show');
      document.querySelector('#luckySong').textContent='准备开始';
      document.querySelector('#luckyArtist').textContent='等待手机操作...';
      break;
    case 'lucky-pool':
      luckyPool=data.songs||[];
      break;
    case 'lucky-start':
      luckyOverlay.classList.remove('hidden');
      luckyStartRolling(data.songs||localSongs.slice());
      break;
    case 'lucky-stop':
      luckyStopRolling();
      break;
    case 'lucky-play':
      if(window._luckyResult){
        const s=window._luckyResult;
        // 加入已唱
        luckyPlayed.push(s);
        saveHostPlayed();
        const item=document.createElement('div');
        item.textContent=s.title;
        document.querySelector('#luckyPlayedItems').appendChild(item);
        // 推给遥控器（单个+完整列表都发）
        if(window.mqttClient&&mqttClient.connected){
          mqttClient.publish('juzi/'+roomId+'/state',JSON.stringify({type:'new-played',song:s}));
          mqttClient.publish('juzi/'+roomId+'/state',JSON.stringify({type:'played-list',songs:luckyPlayed}));
        }
        const incomingLrc=s.lrcText||'';const incomingLines=parseLRC(incomingLrc);
        if(incomingLines.length)saveOnlineLrcCache(s,incomingLrc);
        setLocalTrack(s,{...(incomingLines.length?{lyrics:incomingLines}:{}),controllerId:data.controllerId}).then(ok=>{
          if(ok===false)return;
          // 渐隐关闭抽奖
          luckyOverlay.style.transition='opacity 0.8s';
          luckyOverlay.style.opacity='0';
          setTimeout(()=>{
            luckyOverlay.classList.add('hidden');
            luckyOverlay.style.opacity='1';
            luckyOverlay.style.transition='';
          },800);
          doPlay();
        });
      }
      break;
    case 'lucky-exit':
      luckyOverlay.classList.add('hidden');
      clearInterval(luckyRollTimer);
      break;
    case 'get-played':
      mqttClient.publish('juzi/'+roomId+'/state',JSON.stringify({type:'played-list',songs:luckyPlayed}));
      break;

    case 'playlist':
      const pbtn=document.querySelector('#playingListBtn');
      if(pbtn)pbtn.click();
      break;
    case 'search':
      const sbtn=document.querySelector('#searchToggleBtn');
      if(sbtn)sbtn.click();
      break;
    case 'remote-connected':
      publishPlayerState(true);
      remotePairPanel.classList.add('hidden');
      // 主动把当前播放状态推给新连上的遥控器
      if(mqttClient&&mqttClient.connected){
        if(current&&current.title){
          mqttClient.publish('juzi/'+roomId+'/state',JSON.stringify({
            type:'playState',
            playing:isPlaying(),
            song:current.title+' - '+(current.artist||'')
          }));
        }
        if(currentPlaylist&&currentPlaylist.songs.length>0){
          mqttClient.publish('juzi/'+roomId+'/state',JSON.stringify({
            type:'playlistData',
            songs:currentPlaylist.songs.map(s=>({title:s.title,artist:s.artist,lrc:s.lrc,lrcText:s.lrcText})),
            current:playlistPlaying?currentSongIndex:currentPlaylist.songs.findIndex(s=>s.title===current.title&&s.artist===current.artist)
          }));
        }
      }
      break;
    case 'get-all-songs':
      console.log('遥控器请求歌单，当前歌曲数:',localSongs.length);
      if(mqttClient&&mqttClient.connected){
        mqttClient.publish('juzi/'+roomId+'/state',JSON.stringify({
          type:'allSongs',
          songs:localSongs.map(s=>({title:s.title,artist:s.artist,_py:s._py,aliases:s.aliases}))
        }));
      }
      break;
    case 'search-songs':
      const q=(data.payload.query||'').toLowerCase();
      const results=localSongs.filter(s=>
        [s.title,s.artist,s._py,...(s.aliases||[])].join(' ').toLowerCase().includes(q)
      ).slice(0,10);
      console.log('遥控器搜索:',q,'结果数:',results.length);
      if(mqttClient&&mqttClient.connected){
        mqttClient.publish('juzi/'+roomId+'/state',JSON.stringify({
          type:'searchResults',
          results:results
        }));
      }
      break;
    case 'play-song':
      // 优先按lrc路径匹配，找不到再按标题歌手匹配
      let song=null;
      const incomingLrc=data.payload.lrcText||'';
      const incomingLines=parseLRC(incomingLrc);
      if(data.payload.lrc){
        song=localSongs.find(s=>s.lrc===data.payload.lrc);
      }
      if(!song){
        song=localSongs.find(s=>
          s.title===data.payload.title&&s.artist===data.payload.artist
        );
      }
      if(incomingLines.length){
        song=song||{title:data.payload.title||'',artist:data.payload.artist||''};
        saveOnlineLrcCache(song,incomingLrc);
      }
      console.log('遥控器点歌:',data.payload.title,'找到:',!!song);
      if(song){
        stopPlaylist();
        setLocalTrack(song,{...(incomingLines.length?{lyrics:incomingLines}:{}),controllerId:data.controllerId}).then(ok=>{
          if(ok===false)return;
          // 切歌立刻显示全屏歌名
          if(current.title&&current.title!==lastSplashTitle){
            showTitleSplash(current.title,current.artist);
          }
          // 加载完歌词后直接播放
          doPlay();
          resetHideTimer();
        });
      }
      break;
    case 'get-playlist':
      if(!currentPlaylist?.songs.length)mqttClient?.publish('',JSON.stringify({type:'playlistData',songs:[],current:-1}));
      if(currentPlaylist&&currentPlaylist.songs.length>0){
        if(mqttClient&&mqttClient.connected){
          mqttClient.publish('juzi/'+roomId+'/state',JSON.stringify({
            type:'playlistData',
            songs:currentPlaylist.songs.map(s=>({title:s.title,artist:s.artist,lrc:s.lrc,lrcText:s.lrcText})),
            current:playlistPlaying?currentSongIndex:currentPlaylist.songs.findIndex(s=>s.title===current.title&&s.artist===current.artist)
          }));
        }
      }
      break;
    case 'play-playlist-song':
      if(currentPlaylist&&currentPlaylist.songs[data.payload.index]){
        currentSongIndex=Number(data.payload.index);
        playingListBtn.style.display='';
        playlistPlaying=true;
        const s=currentPlaylist.songs[currentSongIndex];
        setLocalTrack(s,{controllerId:data.controllerId}).then(ok=>{
          if(ok===false)return;
          doPlay();
          resetHideTimer();
        });
      }
      break;
    case 'set-logo': {
      const control=document.querySelector('#logoToggle');
      if(control && typeof data.payload?.enabled==='boolean' && control.checked!==data.payload.enabled){
        control.checked=data.payload.enabled;control.dispatchEvent(new Event('change'));
      }
      publishPlayerState(true);break;
    }
    case 'set-title-splash': {
      const control=document.querySelector('#titleSplashToggle');
      if(control && typeof data.payload?.enabled==='boolean' && control.checked!==data.payload.enabled){
        control.checked=data.payload.enabled;control.dispatchEvent(new Event('change'));
      }
      publishPlayerState(true);break;
    }
    case 'toggle-logo':
      const lt=document.querySelector('#logoToggle');
      if(lt){lt.checked=!lt.checked;lt.dispatchEvent(new Event('change'));}
      break;
    case 'set-logo-scale':
      const ls=document.querySelector('#logoScale');
      if(ls){ls.value=data.payload.value;ls.dispatchEvent(new Event('input'));}
      break;
    case 'toggle-title-splash':
      const ts=document.querySelector('#titleSplashToggle');
      if(ts){ts.checked=!ts.checked;ts.dispatchEvent(new Event('change'));}
      break;
  }
}


// A remembered peer mesh keeps selected lyric screens synchronized without an open remote.
let syncInRemoteCall=false,syncRemoteUntil=0,lastRemoteCommandId='',syncPrevious=null,syncApplySerial=0;
const syncPeerClients=new Map();
let syncSequence=0;const syncSession='s'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);const syncReceived=new Map();
function peerPlaybackPacket(){return {type:'sync-playback',payload:{title:current.title,artist:current.artist,lyrics:current.lyrics,duration:getDuration(),position:getCurTime(),playing:isPlaying(),origin:getFixedRoomId(),session:syncSession,sequence:++syncSequence,contentOnly:window.JuziScreenLinks?.mode()==='lyrics'}};}
function broadcastPeerPlaybackNow(){
  if(isRemoteMode)return;
  const packet=JSON.stringify(peerPlaybackPacket());
  for(const c of syncPeerClients.values())if(c.connected)c.publish('',packet);
}
function requestPeerSnapshot(force=false){
  if(isRemoteMode||(!force&&current.lyrics.length)||!mqttClient?.connected)return;
  for(const c of syncPeerClients.values())if(c.connected)c.publish('',JSON.stringify({type:'sync-state-request',payload:{replyTo:getFixedRoomId()}}));
}
function configureSyncPeers(ids){
  if(isRemoteMode)return;
  const own=getFixedRoomId();
  const peers=[...new Set((Array.isArray(ids)?ids:[]).filter(id=>typeof id==='string'&&/^[A-Z0-9_-]{4,32}$/.test(id)&&id!==own))].slice(0,11);
  localStorage.setItem('juzi_syncPeers_v1',JSON.stringify(peers));
  window.JuziScreenLinks?.peersChanged(peers);
  for(const [id,c] of syncPeerClients)if(!peers.includes(id)){c.end();syncPeerClients.delete(id);}
  for(const id of peers)if(!syncPeerClients.has(id)){
    const c=createMqttShim(id);syncPeerClients.set(id,c);
    c.on('connect',()=>{requestPeerSnapshot();c.pairAnnounce?.();});
    c.on('message',(_topic,raw)=>{try{const d=JSON.parse(String(raw));if(d.type==='timeUpdate'){const first=!c.lastHostSeen;c.lastHostSeen=Date.now();c.lastHostState=d;window.JuziScreenLinks?.peerState(id,d);if(first)c.pairAnnounce?.();}}catch{}});
  }
}
async function applySyncedPlayback(state){
  if(isRemoteMode||!state||!Number.isFinite(state.position)||!Array.isArray(state.lyrics))return;
  if(state.origin){
   if(state.origin===getFixedRoomId()||!syncPeerClients.has(state.origin))return;
   const old=syncReceived.get(state.origin);if(old?.session===state.session&&Number(state.sequence)<=old.sequence)return;
   syncReceived.set(state.origin,{session:state.session,sequence:Number(state.sequence)||0});
  }
  const serial=++syncApplySerial;syncRemoteUntil=Date.now()+2000;
  if(!state.title){clearCurrentLyrics(true);return;}
  if(current.title!==state.title||current.artist!==state.artist||(!window.JuziMusicOutput?.ownsAudio()&&JSON.stringify(current.lyrics)!==JSON.stringify(state.lyrics))){
    await setLocalTrack({title:state.title,artist:state.artist},{lyrics:state.lyrics,duration:state.duration,syncApply:true});
    if(serial!==syncApplySerial)return;
  }
  if(state.contentOnly||window.JuziScreenLinks?.mode()==='lyrics'){updateUI();publishPlayerState(true);return;}
  if(Number.isFinite(state.duration)&&state.duration>0)current.duration=state.duration;
  const pos=Math.max(0,Math.min(getDuration(),state.position));
  if(hasAudio())audio.currentTime=pos;else virtTime=pos;
  if(state.playing&&!isPlaying()){syncInRemoteCall=true;try{doPlay();}finally{syncInRemoteCall=false;}}
  else if(!state.playing&&isPlaying()){if(hasAudio())audio.pause();else stopVirt();}
  updateUI();publishPlayerState(true);
  window.JuziAudioSync?.calibratePeer();
}
if(!isRemoteMode){
  try{configureSyncPeers(JSON.parse(localStorage.getItem('juzi_syncPeers_v1')||'[]'));}catch(e){}
  // Trusted local input takes precedence over the short remote echo-suppression window.
  for(const kind of ['pointerdown','keydown','input'])document.addEventListener(kind,e=>{if(e.isTrusted)syncRemoteUntil=0;},true);
  setInterval(()=>{
    if(current.title&&!current.lyrics.length)return;
    const now=performance.now(),position=getCurTime(),playing=isPlaying();
    const next={position,playing,title:current.title,artist:current.artist,at:now};
    const old=syncPrevious;syncPrevious=next;
    if(!old||Date.now()<syncRemoteUntil)return;
    const expected=old.position+(old.playing?(now-old.at)/1000:0);
    if(old.title===next.title&&old.artist===next.artist&&old.playing===playing&&Math.abs(position-expected)<.18)return;
    const packet=JSON.stringify(peerPlaybackPacket());
    for(const [id,c] of syncPeerClients)if(c.connected)c.publish('juzi/'+id+'/cmd',packet);
  },80);
}

// 只发送当前歌词及相邻两句，切歌、暂停与重连均以主播放器状态为准。
let remoteStateSignature='', remoteStateSentAt=0;
function publishPlayerState(force=false){
  if(isRemoteMode || !mqttClient?.connected)return;
  const duration=getDuration(), position=getCurTime();
  const nextIndex=current.lyrics.findIndex(line=>line.t>position);
  const index=Math.max(0,nextIndex<0?current.lyrics.length-1:nextIndex-1);
  const state={
    type:'timeUpdate',commandId:lastRemoteCommandId,locked:isLocked,playing:isPlaying(),
    screenRole:window.JuziScreenStyle?.role()||'stage',
    screenStyle:window.JuziScreenStyle?.state?.()||null,
    ledCompensation:window.JuziLEDCompensation?.state?.()||null,
    musicOutput:window.JuziScreenLinks?.sharedMusicState()||window.JuziMusicOutput?.state?.()||null,
    title:current.title||'',artist:current.artist||'',position:position,duration,
    fontSize:Number(document.querySelector('#fontSize')?.value)||38,
    showLogo:Boolean(document.querySelector('#logoToggle')?.checked),
    showTitleSplash:Boolean(document.querySelector('#titleSplashToggle')?.checked),
    cur:fmt(position),total:fmt(duration),
    progress:duration?Math.min(100,Math.max(0,position/duration*100)):0,
    lyrics:{
      previous:current.lyrics[index-1]?.text||'',
      current:current.lyrics[index]?.text||'',
      next:current.lyrics[index+1]?.text||''
    }
  };
  const signature=JSON.stringify({...state,progress:Math.floor(state.progress)});
  if(!force && signature===remoteStateSignature && Date.now()-remoteStateSentAt<1000)return;
  remoteStateSignature=signature;remoteStateSentAt=Date.now();
  mqttClient.publish('juzi/'+roomId+'/state',JSON.stringify(state));
}
setInterval(publishPlayerState,250);

// 调字号函数
function adjustFontSize(delta){
  const sel=document.querySelector('#fontSize');
  let cur=parseInt(sel.value);
  let next=cur+delta;
  if(next<20)next=20;
  if(next>180)next=180;
  sel.value=next;
  applyFontSize(next);
  // 更新显示
  const valEl=document.querySelector('#fontSizeVal');
  if(valEl)valEl.textContent=next;
  if(window.fontSizeChange)window.fontSizeChange();
}
// 恢复本地保存的设置
(function(){
  if(isRemoteMode)return;
  const fs=localStorage.getItem('juzi_fontSize');
  if(fs){fontSizeSel.value=fs;applyFontSize(fs);const v=document.querySelector('#fontSizeVal');if(v)v.textContent=fs;}
  const ls=localStorage.getItem('juzi_logoShow');
  if(ls!==null){document.querySelector('#logoToggle').checked=ls==='true';logoBg.classList.toggle('hide',ls!=='true');}
  const lsc=localStorage.getItem('juzi_logoScale');
  if(lsc){document.querySelector('#logoScale').value=lsc;document.documentElement.style.setProperty('--logo-scale',lsc);document.querySelector('#logoScaleVal').textContent=Number(lsc).toFixed(1);}
  const ts=localStorage.getItem('juzi_titleSplash');
  if(ts!==null){titleSplashEnabled=ts==='true';document.querySelector('#titleSplashToggle').checked=titleSplashEnabled;}
  // 图片背景恢复
  const bgEn=localStorage.getItem('juzi_bgEnabled');
  if(bgEn!==null&&document.querySelector('#bgImageToggle'))document.querySelector('#bgImageToggle').checked=bgEn==='true';
  const bgOp=localStorage.getItem('juzi_bgOpacity');
  if(bgOp&&document.querySelector('#bgOpacity')){document.querySelector('#bgOpacity').value=bgOp;const bv=document.querySelector('#bgOpacityVal');if(bv)bv.textContent=bgOp;}
  applyBgImage();
})();
/* ===== 抽奖功能 ===== */
let luckyPool=[],luckyRollTimer=null;
let luckyPlayed=storedArray('host_luckyPlayed');
function saveHostPlayed(){
  localStorage.setItem('host_luckyPlayed',JSON.stringify(luckyPlayed));
}
function clearHostPlayed(){
  if(!confirm('确定清空已唱歌单吗？'))return;
  luckyPlayed=[];
  saveHostPlayed();
  document.querySelector('#luckyPlayedItems').innerHTML='';
  if(window.mqttClient&&mqttClient.connected){
    mqttClient.publish('juzi/'+roomId+'/state',JSON.stringify({type:'played-list',songs:luckyPlayed}));
  }
}
const luckyOverlay=document.querySelector('#luckyOverlay');
const luckyBtn=document.querySelector('#luckyBtn');

// 初始化渲染已唱列表
(function(){
  const box=document.querySelector('#luckyPlayedItems');
  if(box){
    luckyPlayed.forEach(s=>{
      const item=document.createElement('div');
      item.textContent=s.title;
      box.appendChild(item);
    });
  }
})();

// 页面加载即自动用固定设备码在线，手机输码/扫码随时可连
if(!isRemoteMode)ensureHostConnected();
if(luckyBtn)luckyBtn.onclick=()=>{
  luckyOverlay.classList.remove('hidden');
  luckyPool=localSongs.slice();
  // 生成抽奖配对二维码
  if(window.mqttClient&&mqttClient.connected){
    const luckyUrl=location.origin+location.pathname+'?lucky='+roomId;
    document.querySelector('#luckySong').textContent='等待手机连接';
    document.querySelector('#luckyArtist').textContent='扫码开始抽奖';
    // 生成二维码
    const qr=qrcode(0,'M');
    qr.addData(luckyUrl);
    qr.make();
    const mods=qr.getModuleCount();
    const size=Math.floor(200/mods);
    let html='<div style="width:200px;height:200px;background:#fff;padding:10px;border-radius:8px;margin:30px auto;"><table style="border:0;margin:0 auto;border-collapse:collapse;">';
    for(let r=0;r<mods;r++){
      html+='<tr style="height:'+size+'px;">';
      for(let c=0;c<mods;c++){
        html+='<td style="width:'+size+'px;'+(qr.isDark(r,c)?'background:#000;':'background:#fff;')+'"></td>';
      }
      html+='</tr>';
    }
    html+='</table></div>';
    document.querySelector('#luckySong').outerHTML='<div id="luckySong">'+html+'</div>';
  }
};
function endEventSong(reason){
  if(!eventSongEnd)return;
  eventSongEnd=0;
  document.querySelector('#eventLuckyHostFrame')?.contentWindow?.eventSongEnded?.(reason);
}
window.eventPlayer={
  snapshot(){
    const next=current.lyrics.findIndex(line=>line.t>getCurTime());
    const index=next<0?current.lyrics.length-1:next-1;
    return {title:current.title,artist:current.artist,available:current.lyrics.length>0,audio:hasAudio(),duration:getDuration(),
      position:getCurTime(),playing:isPlaying(),prev:current.lyrics[index-1]?.text||'',
      line:current.lyrics[index]?.text||'',next:current.lyrics[index+1]?.text||'',
      lyrics:current.lyrics};
  },
  attach(tail){
    const panel=document.querySelector('#eventLuckyHostPanel');
    if(panel.classList.contains('hidden') || !isPlaying() || getCurTime()>=getDuration())return false;
    if(!eventSongEnd)eventSongEnd=getDuration()+(hasAudio()?0:tail);
    return true;
  },
  start(tail){
    if(!current.lyrics.length||!getDuration()||eventSongEnd)return false;
    stopPlaylist();
    eventSongEnd=getDuration()+(hasAudio()?0:tail);
    if(hasAudio())audio.currentTime=0;else{stopVirt();virtTime=0;}
    doPlay();return true;
  },
  pause(){togglePlay();},
  cancel(){if(eventSongEnd){if(hasAudio())audio.pause();else stopVirt();endEventSong('cancel');}}
};
function publishEventState(state={}){
  const visible=!document.querySelector('#eventLuckyHostPanel').classList.contains('hidden');
  if(mqttClient?.connected)mqttClient.publish('juzi/'+roomId+'/state',JSON.stringify({...state,type:'event-state',visible}));
}
function setLiveLuckyHostVisible(show){
  if(show)window.JuziExternalSync?.manual("观众互动");
  const panel=document.querySelector('#eventLuckyHostPanel');
  const frame=document.querySelector('#eventLuckyHostFrame');
  if(!panel||!frame)return;
  if(show&&frame.src==='about:blank')frame.src=frame.dataset.src;
  if(!show)frame.contentWindow.cancelEventSong?.();
  panel.classList.toggle('hidden',!show);
  panel.setAttribute('aria-hidden',show?'false':'true');
  if(show) frame.contentWindow.controlJuziEvent?.({type:'remote-connect'});
  if(!show) publishEventState();
}
const eventLuckyBtn=document.querySelector('#eventLuckyBtn');
const closeEventLuckyHost=document.querySelector('#closeEventLuckyHost');
if(eventLuckyBtn)eventLuckyBtn.onclick=()=>setLiveLuckyHostVisible(true);
if(closeEventLuckyHost)closeEventLuckyHost.onclick=()=>setLiveLuckyHostVisible(false);
document.addEventListener('keydown',e=>{if(e.key==='Escape')setLiveLuckyHostVisible(false);});const luckyCloseBtn=document.querySelector('#luckyCloseBtn');
if(luckyCloseBtn)luckyCloseBtn.onclick=()=>{
  luckyOverlay.classList.add('hidden');
  clearInterval(luckyRollTimer);
};

// 遥控器消息处理抽奖
function luckyStartRolling(songs){
  if(!Array.isArray(songs)||!songs.length)return;
  luckyPool=songs;
  document.querySelector('#luckyResult').classList.remove('show');
  document.querySelector('#luckySong').classList.add('rolling');
  clearInterval(luckyRollTimer);
  luckyRollTimer=setInterval(()=>{
    const s=luckyPool[Math.floor(Math.random()*luckyPool.length)];
    document.querySelector('#luckySong').textContent=s.title;
    document.querySelector('#luckyArtist').textContent=s.artist;
  },80);
}
function luckyStopRolling(){
  clearInterval(luckyRollTimer);
  if(!luckyPool.length)return;
  const finalS=luckyPool[Math.floor(Math.random()*luckyPool.length)];
  document.querySelector('#luckySong').classList.remove('rolling');
  document.querySelector('#luckyResultSong').textContent=finalS.title;
  document.querySelector('#luckyResultArtist').textContent=finalS.artist;
  document.querySelector('#luckyResult').classList.add('show');
  window._luckyResult=finalS;
  if(!isRemoteMode && mqttClient?.connected){
    mqttClient.publish('juzi/'+roomId+'/state',JSON.stringify({type:'lucky-result',song:finalS}));
  }
}
const luckyPlayBtn=document.querySelector('#luckyPlayBtn');
if(luckyPlayBtn)luckyPlayBtn.onclick=()=>{
  const s=window._luckyResult;
  if(s){
    const lines=parseLRC(s.lrcText||'');
    if(lines.length)saveOnlineLrcCache(s,s.lrcText);
    setLocalTrack(s,lines.length?{lyrics:lines}:{}).then(ok=>{
       if(ok===false)return;
      luckyOverlay.classList.add('hidden');
      doPlay();
    });
  }
};
const luckyAgainBtn=document.querySelector('#luckyAgainBtn');
if(luckyAgainBtn)luckyAgainBtn.onclick=()=>{
  document.querySelector('#luckyResult').classList.remove('show');
  luckyStartRolling(luckyPool);
};


// Optional external metadata adapter. All normal manual paths stay unchanged
// until the settings switch is explicitly enabled.
let juziExternalClockOwned=false;
function prepareExternalLyrics(){
  // Once enabled, the external driver owns song changes. A previous playlist
  // timer must not compete with it or force a permanent manual takeover.
  stopPlaylist();
}
window.JuziMediaHost={
  remote:isRemoteMode,
  pairingInfo:getRemotePairingInfo,
  seekToLyric,
  adoptAudio:adoptPreparedAudio,
  room:()=>roomId||getFixedRoomId(),
  transport:()=>createMqttShim(roomId||getFixedRoomId()),
  songs:()=>localSongs,
  syncPlayback:broadcastPeerPlaybackNow,
  requestSnapshot:()=>requestPeerSnapshot(true),
  peerSnapshot:()=>Array.from(syncPeerClients,([id,c])=>({id,channel:c.connected,online:!!c.lastHostSeen&&Date.now()-c.lastHostSeen<8000,musicOutput:c.lastHostState?.musicOutput||null})),
  sendPeer:(id,data)=>{const c=syncPeerClients.get(id);if(c?.connected)c.publish('',JSON.stringify(data));},
  unlinkScreen(id){const c=syncPeerClients.get(id);if(c?.connected)c.publish('',JSON.stringify({type:'sync-peers',payload:{members:[]}}));configureSyncPeers([...syncPeerClients.keys()].filter(x=>x!==id));},
  linkScreens(ids){
    ensureHostConnected();
    const members=[...new Set([this.room(),...(Array.isArray(ids)?ids:[])])].filter(id=>/^[A-Z0-9_-]{4,32}$/.test(id));
    configureSyncPeers(members);
    const announce=()=>{
      for(const [id,c] of syncPeerClients)if(c.connected)c.publish('',JSON.stringify({type:'sync-peers',payload:{members}}));
      if(current.title)broadcastPeerPlaybackNow();else requestPeerSnapshot();
    };
    for(const c of syncPeerClients.values())c.pairAnnounce=announce;
    announce();
  },
  searchLyrics:(query,signal)=>searchOnlineLrcCandidates(query,signal),
  onlineLyrics:(item,signal)=>fetchOnlineLrcCandidate(item,signal),
  parseLyrics:parseLRC,
  async readLyrics(song){
    if(song.lrcText)return song.lrcText;
    if(song.lrc?.includes('\n'))return song.lrc;
    const response=await fetch(song.lrc||'lrc/'+song.artist+' - '+song.title+'.lrc');
    if(!response.ok)throw new Error('本地歌词读取失败');
    return response.text();
  },
  async loadLyrics(song,text,allowed){
    const lyrics=parseLRC(text);
    if(!allowed()||!lyrics.length)return false;
    prepareExternalLyrics();juziExternalClockOwned=false;
    await setLocalTrack(song,{lyrics,externalSync:true,duration:Number(song.duration)||0});
    return allowed();
  },
  snapshot:()=>({title:current.title,artist:current.artist,time:getCurTime(),playing:isPlaying(),available:current.lyrics.length>0,
    busy:!!eventSongEnd||hasAudio()||!luckyOverlay.classList.contains('hidden')}),
  async foliaTrack(track,duration){
    prepareExternalLyrics();
    await setLocalTrack({title:track.title,artist:track.artist},{lyrics:track.lyrics,externalSync:true,duration});
  },
  async load(song,allowed){
    const lyrics=await loadLocalLRC(song);
    if(!allowed()||!lyrics.length)return false;
    prepareExternalLyrics();
    juziExternalClockOwned=false;
    await setLocalTrack(song,{lyrics,externalSync:true});
    return true;
  },
  clock(position,playing,duration){
    if(hasAudio())return;
    if(Number.isFinite(duration)&&duration>0)current.duration=duration;
    prepareExternalLyrics();
    if(virtTimer){clearInterval(virtTimer);virtTimer=null;}
    juziExternalClockOwned=true;
    const wasPlaying=virtPlaying;
    virtTime=Math.max(0,position);virtPlaying=playing;
    paintPlay(playing);
    if(playing&&!wasPlaying)keepScreenOn();
    if(!playing&&wasPlaying)releaseScreenOn();
    const ended=!playing&&getDuration()>0&&virtTime>=getDuration()-.05;
    if(!ended)revealLyrics();else if(!endScreenTimer&&!document.querySelector('#endScreen').classList.contains('show'))scheduleEndScreen();
    updateUI();publishPlayerState(true);
  },
  playing(value){
    prepareExternalLyrics();
    this.release();
    if(value)revealLyrics();
    if(value&&!isPlaying()){startVirt();keepScreenOn();}
    if(!value&&isPlaying())stopVirt();
    updateUI();publishPlayerState(true);
  },
  align(position){
    if(hasAudio())return;
    revealLyrics();
    virtTime=Math.max(0,Math.min(getDuration(),position));updateUI();publishPlayerState(true);
  },
  release(){
    if(!juziExternalClockOwned)return;
    juziExternalClockOwned=false;
    if(virtPlaying)startVirt();
  }
};
