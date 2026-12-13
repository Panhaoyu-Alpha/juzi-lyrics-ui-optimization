// A backing track belongs to one song on this device. Never send the file to peers.
(() => {
  const $=id=>document.getElementById(id);
  if(!$('soundBtn')||window.JuziMediaHost.remote)return;
  const mixer=document.createElement('dialog');
  mixer.id='soundDesk';
  mixer.setAttribute('aria-label','伴奏与音量');
  mixer.innerHTML=`
    <div class="deskHeading"><h2>伴奏与音量</h2><button aria-label="关闭" id="soundClose">${juziIcon('close')}</button></div>
    <p id="soundSong"></p><p role="status" id="soundStatus"></p>
    <div id="onlineDesk">
      <label>在线音源<select id="deskProvider"><option value="kugou">酷狗音乐</option><option value="qq">QQ 音乐</option><option value="netease">网易云音乐</option></select></label>
      <div class="deskRow"><button id="connectMusic">扫码连接</button><button data-source="music">原曲</button><button data-source="accompany">伴奏</button><button data-source="off">关闭</button></div>
      <img hidden id="connectQR" alt="音乐平台登录二维码"><small id="onlineHint"></small>
    </div>
    <div class="deskRow"><button id="attachSound">${juziIcon('music')} 导入本地伴奏</button><button id="detachSound">移除</button></div>
    <small>请先选歌，再导入对应的音频。文件仅在本机当前歌曲生效，切歌或刷新后释放。</small>
    <label for="appVolume">应用音量 <output id="soundValue"></output></label>
    <input type="range" id="appVolume" min="0" max="100" step="1">
    <div class="deskRow"><button id="muteSound">静音</button><button id="testSound">测试音</button><button id="playSound">播放</button></div>`;
  document.body.append(mixer);
  const volume=$('appVolume'),picker=$('audioFile');
  let stored={};
  try{stored=JSON.parse(localStorage.getItem('juzi_mixer'))||{};}catch{}
  volume.value=Number.isInteger(stored.volume)?stored.volume:100;
  let muted=stored.muted===true, generation=0, test, message='';
  function apply(){
    audio.volume=volume.valueAsNumber/100;
    audio.muted=muted;
    $('soundValue').textContent=volume.value+'%';
    $('muteSound').textContent=muted?'取消静音':'静音';
    $('muteSound').setAttribute('aria-pressed',String(muted));
    if(test)test.gain.value=level();
    try{localStorage.setItem('juzi_mixer',JSON.stringify({muted,volume:volume.valueAsNumber}));}catch{}
  }
  const level=()=>muted?0:volume.valueAsNumber/100;
  const source=()=>audio.dataset.file||(hasAudio()?(audio.dataset.provider||'在线音频'):window.JuziFolia?.active?'Folia 外部播放器':'纯歌词 · 尚未添加伴奏');
  const music=window.JuziMusicOutput;
  let ownLogin=false;
  function online(){
    if(!music||!mixer.open)return;
    const s=music.outputState(),qr=$('connectQR');
    $('deskProvider').value=s.platform;
    $('connectMusic').hidden=s.connected;
    $('connectMusic').textContent=s.qrImage?'取消扫码':'扫码连接';
    qr.hidden=!s.qrImage;
    if(s.qrImage&&qr.getAttribute('src')!==s.qrImage)qr.src=s.qrImage;
    if(!s.qrImage)qr.removeAttribute('src');
    $('onlineHint').textContent=audio.dataset.file&&s.mode==='off'?'正在使用本地伴奏。选择在线版本可切换音源。':s.status||'';
    mixer.querySelectorAll('[data-source]').forEach(b=>{
      b.hidden=b.dataset.source==='accompany'&&s.platform!=='kugou';
      b.disabled=!s.connected&&b.dataset.source!=='off';
      b.setAttribute('aria-pressed',String(s.mode===b.dataset.source));
    });
  }
  $('deskProvider').onchange=e=>{ownLogin=false;music.action('platform',e.target.value);};
  $('connectMusic').onclick=()=>{ownLogin=!music.outputState().qrImage;music.action(ownLogin?'login':'cancel-login');};
  mixer.querySelectorAll('[data-source]').forEach(b=>b.onclick=()=>{
    message='';music.action('mode',b.dataset.source);
  });
  window.addEventListener('juzi-music-account-change',online);
  mixer.addEventListener('close',()=>{if(ownLogin)music.action('cancel-login');ownLogin=false;});
  function paint(){
    $('soundSong').textContent=current.title||'请先选歌';
    $('soundStatus').textContent=message||source();
    $('detachSound').hidden=!audio.dataset.file;
    $('attachSound').disabled=!current.title||!!window.JuziFolia?.active;
    $('playSound').textContent=isPlaying()?'暂停':'播放';
    $('playSound').disabled=!current.title;
  }
  function notice(text){message=text;paint();}
  function open(){
    message='';paint();
    if(!mixer.open)mixer.showModal();online();
    volume.dispatchEvent(new Event('input',{bubbles:true}));
  }
  $('soundBtn').onclick=open;
  $('soundClose').onclick=()=>mixer.close();
  $('muteSound').onclick=()=>{muted=!muted;apply();};
  volume.oninput=e=>{if(e.isTrusted&&volume.valueAsNumber>0)muted=false;apply();};
  $('testSound').onclick=async()=>{
    if(!level())return notice('请取消静音并调高应用音量');
    try{
      if(!test){
        const ctx=new AudioContext();
        test=ctx.createGain();test.gain.value=level();test.connect(ctx.destination);
      }
      const ctx=test.context;await ctx.resume();
      const osc=ctx.createOscillator(),env=ctx.createGain(),t=ctx.currentTime;
      osc.frequency.value=523;
      env.gain.setValueAtTime(0,t);env.gain.linearRampToValueAtTime(.12,t+.02);env.gain.exponentialRampToValueAtTime(.0001,t+.55);
      osc.connect(env).connect(test);osc.start();osc.stop(t+.6);notice('已播放测试音 · '+source());
    }catch{notice('无法开启音频设备，请检查本机声音输出');}
  };
  $('playSound').onclick=()=>{message='';togglePlay();paint();};
  $('attachSound').onclick=()=>picker.click();
  $('detachSound').onclick=()=>{
    ++generation;
    const t=getCurTime(),resume=isPlaying();
    detachAudio();virtTime=Math.min(t,getDuration());
    if(resume)startVirt();
    updateUI();message='';paint();online();
  };
  picker.onchange=async()=>{
    const file=picker.files[0];picker.value='';
    if(!file||!current.title)return;
    const seq=++generation,song=current,url=URL.createObjectURL(file);
    const next=new Audio();
    notice('正在读取 '+file.name);
    try{
      await new Promise((resolve,reject)=>{
        const timer=setTimeout(reject,15000);
        next.oncanplay=()=>{clearTimeout(timer);resolve();};
        next.onerror=()=>{clearTimeout(timer);reject();};
        next.preload='auto';next.src=url;
      });
      if(!Number.isFinite(next.duration)||next.duration<=0)throw Error();
      if(seq!==generation||song!==current||window.JuziFolia?.active)return;
      const position=getCurTime(),resume=isPlaying();
      window.JuziExternalSync?.manual('导入本地伴奏');
      window.JuziMusicOutput?.stop();
      stopVirt();cancelNextSong();
      next.dataset.file=file.name;
      next.currentTime=resume&&position<next.duration?position:0;
      adoptPreparedAudio(next);
      next.onerror=()=>{if(audio===next&&hasAudio())notice('伴奏读取失败，请重新选择文件');};
      message='';updateUI();paint();online();publishPlayerState(true);broadcastPeerPlaybackNow();
      if(resume)doPlay();
    }catch{if(seq===generation)notice('音频无法解码，请选择本机支持的 MP3、M4A 或 WAV 文件');}
    finally{if(audio!==next){next.removeAttribute('src');next.load();URL.revokeObjectURL(url);}}
  };
  let refresh;
  mixer.addEventListener('close',()=>clearInterval(refresh));
  $('soundBtn').addEventListener('click',()=>{clearInterval(refresh);refresh=setInterval(paint,350);});
  window.JuziSound={level,notice,source,open:()=>$('soundBtn').click()};
  apply();
})();
