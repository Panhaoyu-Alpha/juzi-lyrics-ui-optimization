// Presentation and per-device rehearsal preferences. The transport stays in app.js.
(() => {
  'use strict';
  if (isRemoteMode) return;
  const $ = id => document.getElementById(id);
  const storageKey = 'juzi_rehearsal_v1', positionKey = 'juzi_last_cue_v1';
  function read(key) {
    try { return JSON.parse(localStorage.getItem(key)) || {}; } catch { return {}; }
  }
  const options = {...read(storageKey)};
  const preferences = [
    ['resume','记住播放进度','下次打开时回到上次的本地歌曲，保持暂停。'],
    ['focus','只显示三行歌词','舞台仅保留当前句和前后各一句。'],
    ['count','间奏倒计时','两句相隔 8 秒以上时，在下一句前倒数 5 秒。']
  ];
  const section = document.createElement('details');
  section.className = 'jSettingsGroup practiceOptions';
  section.innerHTML = '<summary>排练助手</summary><div class="jSettingsContent"></div>';
  for (const [key, name, detail] of preferences) {
    const label = document.createElement('label');
    label.innerHTML = '<span>'+name+'<small>'+detail+'</small></span><input type="checkbox" role="switch" id="practice-'+key+'">';
    const input = label.querySelector('input');
    input.checked = options[key]===true;
    input.onchange = () => {
      options[key] = input.checked;
      try {
        localStorage.setItem(storageKey,JSON.stringify(options));
        if (!options.resume) localStorage.removeItem(positionKey);
      } catch {}
      document.body.classList.toggle('threeLines',options.focus===true);
      savedSecond = -1;
      updateUI();
    };
    section.lastChild.append(label);
  }
  document.body.classList.toggle('threeLines',options.focus===true);
  document.addEventListener('DOMContentLoaded',()=>{
    const menu=document.querySelector('.moreMenu');
    const tools=document.querySelector('.stageTools');
    for(const [id,media] of [['hideBtn','(max-width:460px),(max-width:880px) and (min-height:541px)'],['lockBtn','(max-width:880px) and (min-height:541px),(max-height:540px) and (orientation:landscape),(max-width:359px)']]){
      const button=$(id), label=document.createTextNode(button.title.replace(' (L)',''));
      const screen=matchMedia(media);
      function place(){
        if(screen.matches&&document.documentElement.dataset.platform==='android'){
          button.append(label);menu.append(button);
        }else{
          label.remove();tools.insertBefore(button,tools.querySelector('.moreOpener'));
        }
      }
      button.addEventListener('click',()=>{if(menu.open)menu.close();});
      screen.addEventListener('change',place);
      place();
    }
    $('settings').querySelector('.jSettingsGroup')?.before(section);
  });

  const likes='juzi-favorites';
  function paintLike(){
    const liked=playlists.find(p=>p.id===likes)?.songs.some(s=>s.artist===current.artist&&s.title===current.title);
    const btn=$('likeBtn');
    btn.disabled=!current.title;
    btn.innerHTML=juziIcon(liked?'liked':'heart');
    btn.title=liked?'取消喜欢':'加入喜欢';
    btn.setAttribute('aria-pressed',String(!!liked));
    btn.setAttribute('aria-label',btn.title);
  }
  $('likeBtn').onclick=()=>{
    if(!current.title)return;
    loadPlaylists();
    let list=playlists.find(p=>p.id===likes);
    if(!list){
      list={id:likes,name:'我喜欢的歌',songs:[],mode:'manual',interval:3};
      playlists.unshift(list);
    }
    const index=list.songs.findIndex(s=>s.title===current.title&&s.artist===current.artist);
    if(index===-1)list.songs.push({title:current.title,artist:current.artist});
    else list.songs.splice(index,1);
    savePlaylists();
  };
  window.addEventListener('juzi-playlists',paintLike);
  window.addEventListener('storage',e=>{if(e.key===STORAGE_KEY){loadPlaylists();paintLike();}});
  $('closeSearch').onclick=toggleSearch;
  document.addEventListener('pointerdown',event=>{
    if(!searchPanel.classList.contains('hiddenBar')&&!event.target.closest('#searchPanel,#searchToggleBtn'))toggleSearch();
  });
  function skip(step){
    if(playlistPlaying){if(step===1)nextSong();else prevSong();return;}
    if(!localSongs.length)return;
    const index=localSongs.findIndex(s=>s.artist===current.artist&&s.title===current.title);
    const selected=localSongs[(Math.max(index,step===1?-1:0)+step+localSongs.length)%localSongs.length];
    const resume=isPlaying();
    setLocalTrack(selected).then(ok=>{if(ok!==false&&resume){doPlay();resetHideTimer();}});
  }
  $('prevBtn').onclick=()=>skip(-1);
  $('nextBtn').onclick=()=>skip(1);
  $('backBtn').onclick=()=>seekBy(-5);
  $('forwardBtn').onclick=()=>seekBy(5);
  document.addEventListener('fullscreenchange',()=>{
    $('fullBtn').innerHTML=juziIcon(document.fullscreenElement?'shrink':'full');
  });
  let previous, savedSecond=-1, local=false;
  function update(song,position,duration) {
    if(previous!==song) {
      previous=song;
      savedSecond=-1;
      local=localSongs.some(s=>s.artist===song.artist&&s.title===song.title);
      $('songName').textContent=song.title||'未选择歌曲';
      $('singerName').textContent=song.artist||'搜索歌曲开始播放';
      paintLike();
    }
    if($('elapsed').textContent!==fmt(position))$('elapsed').textContent=fmt(position);
    if($('duration').textContent!==fmt(duration))$('duration').textContent=fmt(duration);
    progress.style.setProperty('--played',progress.value+'%');
    if(options.resume===true&&savedSecond!==Math.floor(position)){
      savedSecond=Math.floor(position);
      try {
        if(local&&duration>0)localStorage.setItem(positionKey,JSON.stringify({title:song.title,artist:song.artist,position}));
        else if(!song.title)localStorage.removeItem(positionKey);
      } catch {}
    }
    let remaining=0;
    if(options.count===true&&isPlaying()&&song.lyrics.length) {
      const t=window.JuziScreenStyle?.displayTime(position)??position;
      const i=song.lyrics.findIndex(cue=>cue.t>t);
      if(i>=0&&song.lyrics[i].t-(song.lyrics[i-1]?.t||0)>=8)
        remaining=Math.ceil(song.lyrics[i].t-t);
    }
    const count=$('cueCount');
    count.hidden=remaining<1||remaining>5;
    if(!count.hidden&&count.textContent!==String(remaining))count.textContent=remaining;
  }
  window.JuziStage={update};
  // A real, paused local cue for a new stage. Never replace a song loaded by a remote or a paired screen.
  const initial=current;
  async function openStage(){
    await catalogReady;
    if(current!==initial||current.title||isPlaying()||syncPeerClients.size||location.hash||
       window.JuziMusicOutput?.enabled()||window.JuziScreenStyle?.role()==='prompter')return;
    const last=options.resume===true?read(positionKey):{};
    const resume=localSongs.find(s=>s.artist===last.artist&&s.title===last.title);
    const song=resume||localSongs.find(s=>s.artist==='Beyond'&&s.title==='海阔天空');
    if(!song)return;
    const lyrics=await loadLocalLRC(song);
    if(current!==initial||!lyrics.length||isPlaying()||syncPeerClients.size)return;
    await setLocalTrack(song,{lyrics,startup:true,position:resume?last.position:50.45});
  }
  document.addEventListener('DOMContentLoaded',openStage);
})();
