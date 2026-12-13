// Projection is a view of the same transport. It never starts a second playback clock.
(() => {
  const $=id=>document.getElementById(id);
  if(!$('concertBtn')||window.JuziMediaHost.remote)return;
  const view=document.createElement('dialog');
  view.id='concertStage';
  view.setAttribute('aria-label','音乐节提词');
  const button=(id,icon,label)=>`<button id="cs${id}" title="${label}" aria-label="${label}">${juziIcon(icon)}</button>`;
  view.innerHTML=`
    <div id="csScene">
      <div id="csImage"></div>
      <div id="csSky"><div id="csLanes"></div><aside id="csEntry" hidden><div id="csCode"></div><b></b></aside></div>
      <div id="csLyrics"><div id="csLine"></div><div id="csNext"></div></div>
      <div id="csCount"></div>
    </div>
    <div id="csBar">
      <div><label id="csScale"><span>小</span><input type="range" id="csSize" min="35" max="100" value="100" step="1" aria-label="提词字号"><span>大</span></label><button id="csDark">黑场</button></div>
      <div>${button('Prev','rew','后退 5 秒')}${button('Play','play','播放')}${button('Fwd','fwd','前进 5 秒')}<time></time></div>
      <div>${button('Sound','equalizer','伴奏与音量')}${button('Picture','image','更换背景')}<button id="csWall">弹幕</button>${button('Lock','lock','锁定控制栏')}${button('Hide','down','隐藏控制栏')}<button id="csMore" aria-label="更多提词工具" aria-expanded="false" hidden>${juziIcon('more')}</button>${button('Close','close','退出提词')}</div>
    </div>
    <div id="csExtras" hidden></div>
    ${button('Unlock','unlock','解锁控制栏')}
    <section id="csSettings" hidden>
      <div class="deskHeading"><h2></h2>${button('Done','close','收起面板')}</div>
      <div id="csBackdrop">
        <div class="deskRow"><button id="csFile">上传背景图</button><button id="csReset">纯黑背景</button></div>
        <div id="csGallery"></div>
        <label>背景亮度 <input type="range" min="10" max="100" id="csOpacity"></label>
      </div>
      <div id="csAudience">
        <label>接收现场弹幕<input type="checkbox" role="switch" id="csEnable"></label>
        <p id="csHint"></p>
        <div id="csModeration" hidden>
          <label>直接上屏（跳过审核）<input type="checkbox" role="switch" id="csDirect"></label>
          <div class="deskRow"><button id="csHold">暂停上屏</button><button id="csClear">清空弹幕</button></div>
          <small>待审内容仅在此面板显示。投屏时请留意观众也能看到此面板。</small>
          <div id="csPending"></div>
        </div>
      </div>
    </section>`;
  document.body.append(view);
  const field=$('csSettings'),scene=$('csScene'),frame=$('eventLuckyHostFrame');
  const enabled=$('csEnable'),entry=()=>frame.contentWindow?.JuziAudienceEntry;
  const pending=[],queue=[],lanes=$('csLanes');
  const block=$('disableCheers'),slider=$('csSize');
  const sizeKey='juzi_concert_scale',blockKey='juzi_concert_block_cheers';
  let held=false,lastLink='',timer,hide,owned=false,nextLaunch=0;
  const accepting=()=>view.open&&!block.checked&&enabled.checked;
  function review(){
    $('csWall').textContent='弹幕'+(pending.length?' '+pending.length:'');
    $('csPending').replaceChildren(...pending.map(item=>{
      const row=document.createElement('div'),text=document.createElement('span');
      text.textContent=item;
      row.append(text);
      for(const label of ['上屏','拒绝']){
        const action=document.createElement('button');
        action.textContent=label;
        action.onclick=()=>{
          if(label==='上屏')queue.push(item);
          pending.splice(pending.indexOf(item),1);review();
        };
        row.append(action);
      }
      return row;
    }));
  }
  window.JuziConcert={accepting,receive(name,text){
    if(!accepting()||queue.length+pending.length>=30)return false;
    const item=Array.from(String(name||'观众')).slice(0,10).join('')+' · '+text;
    if($('csDirect').checked)queue.push(item);
    else{pending.push(item);review();}
    return true;
  }};
  function launch(){
    if(held||!queue.length||scene.classList.contains('black')||performance.now()<nextLaunch)return;
    const slot=[0,1,2].find(i=>!lanes.querySelector('[data-lane="'+i+'"]'));
    if(slot===undefined)return;
    const item=document.createElement('span');
    item.dataset.lane=slot;item.style.top=(slot*33)+'%';
    item.textContent=queue.shift();lanes.append(item);
    const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
    const motion=item.animate(reduced?[{opacity:1},{opacity:1}]:[
      {transform:'translateX('+lanes.clientWidth+'px)'},{transform:'translateX(-100%)'}
    ],{duration:reduced?6000:8500,easing:'linear'});
    motion.onfinish=()=>item.remove();
    nextLaunch=performance.now()+900;
  }
  $('csHold').onclick=()=>{
    held=!held;
    $('csHold').textContent=held?'恢复上屏':'暂停上屏';
    for(const a of lanes.getAnimations({subtree:true}))held?a.pause():a.play();
  };
  $('csClear').onclick=()=>{
    pending.length=queue.length=0;lanes.replaceChildren();review();
  };
  function connection(){
    const api=entry();
    const offline=api?.origins?.length===0&&/^(localhost|127\.0\.0\.1)$/.test(location.hostname);
    const apk=/JuziRemote/.test(navigator.userAgent);
    const link=api?.link;
    const ready=accepting()&&api?.connected()&&!offline;
    const hint=!accepting()?'开启后，观众可扫码发送弹幕。默认逐条审核，退出提词自动关闭。':
      offline?'请用 Start-Festival.cmd 启动，并连接与观众相同的局域网。':
      !ready?'正在连接互动房间…':apk?'同版本 App → 观众入场 → 输入房间码 '+api.room:link;
    if($('csHint').textContent!==hint)$('csHint').textContent=hint;
    $('csEntry').hidden=!ready;
    if(ready&&link!==lastLink){
      lastLink=link;
      $('csCode').replaceChildren();
      if(!apk){
        const qr=qrcode(0,'M');
        qr.addData(link);qr.make();
        const image=new Image();
        image.alt='扫码发送弹幕';
        image.src=qr.createDataURL(6,24);
        $('csCode').append(image);
      }
      $('csEntry').querySelector('b').textContent=(apk?'观众入场 ':'发弹幕 ')+api.room;
    }
  }
  enabled.onchange=()=>{
    if(accepting()){
      frame.loading='eager';
      if(frame.src==='about:blank')frame.src=frame.dataset.src;
    }else{
      $('csClear').click();$('csDirect').checked=false;
      if(held)$('csHold').click();
    }
    $('csModeration').hidden=!accepting();
    connection();entry()?.refresh();
  };
  function applyBlock(disabled){
    block.checked=disabled;
    $('csWall').hidden=disabled;
    if(!disabled)return;
    if(!field.hidden&&!$('csAudience').hidden)panel();
    enabled.checked=false;
    enabled.onchange();
    $('csCode').replaceChildren();lastLink='';
  }
  block.onchange=()=>{
    applyBlock(block.checked);
    try{localStorage.setItem(blockKey,String(block.checked));}catch{}
  };
  window.addEventListener('storage',e=>{
    if(e.key===blockKey)applyBlock(e.newValue==='true');
  });
  try{
    applyBlock(localStorage.getItem(blockKey)==='true');
    slider.value=localStorage.getItem(sizeKey)||'100';
  }catch{}
  const bg=$('bgImageLayer');
  function syncImage(){
    $('csImage').style.backgroundImage=bg.style.backgroundImage;
    $('csImage').style.opacity=bg.style.opacity;
    $('csOpacity').value=Math.round(100*(Number(bg.style.opacity)||.8));
  }
  new MutationObserver(syncImage).observe(bg,{attributes:true,attributeFilter:['style']});
  $('csFile').onclick=()=>JuziStageBackdrop.choose();
  $('csReset').onclick=()=>JuziStageBackdrop.set('');
  $('csOpacity').oninput=e=>JuziStageBackdrop.opacity(e.target.valueAsNumber);
  for(const n of ['01','02','03','04','05','06']){
    const tile=document.createElement('button');
    tile.setAttribute('aria-label','背景 '+n);
    tile.style.backgroundImage='url("assets/backgrounds/thumb-'+n+'.webp")';
    tile.onclick=()=>JuziStageBackdrop.set('assets/backgrounds/preset-'+n+'.png');
    $('csGallery').append(tile);
  }
  function fit(){
    if(!view.open)return;
    // Measure at full size first so long and short lines scale by the same factor.
    const lyrics=$('csLyrics');
    lyrics.style.setProperty('--factor','1');
    let maxNext=Infinity;
    for(const line of [$('csLine'),$('csNext')]){
      let low=6,high=Math.min(maxNext,Math.round(line.clientHeight*.86));
      while(high>low){
        const px=Math.ceil((low+high)/2);
        line.style.fontSize=px+'px';
        if(line.scrollWidth>line.clientWidth+1||line.scrollHeight>line.clientHeight+1)high=px-1;
        else low=px;
      }
      maxNext=Math.ceil(low*.8);
      line.style.fontSize='max(6px, calc('+low+'px * var(--factor,1)))';
    }
    lyrics.style.setProperty('--factor',slider.valueAsNumber/100);
  }
  new ResizeObserver(fit).observe($('csLyrics'));
  function size(){
    const scale=slider.valueAsNumber;
    const shift=(100-scale)/65;
    const lyrics=$('csLyrics');
    lyrics.style.setProperty('--offset',shift*19+'%');
    lyrics.style.setProperty('--factor',String(scale/100));
    slider.setAttribute('aria-valuetext',scale+'%');
    slider.title='提词字号 '+scale+'%';
    $('csScale').dataset.value=scale+'%';
  }
  slider.oninput=()=>{size();chrome();};
  slider.onchange=()=>{try{localStorage.setItem(sizeKey,slider.value);}catch{}};
  function preset(value){
    slider.value=value;
    slider.dispatchEvent(new Event('input',{bubbles:true}));
    slider.onchange();
  }
  function tick(){
    const pos=getCurTime(),t=window.JuziScreenStyle?.displayTime(pos)??pos;
    const lines=current.lyrics;
    let index=0;
    while(index<lines.length&&lines[index].t<=t)index++;
    const cue=lines[index-1],next=lines[index];
    const active=cue?.text||current.title||'请先选歌',after=next?.text||'';
    if($('csLine').textContent!==active||$('csNext').textContent!==after){
      $('csLine').textContent=active;$('csNext').textContent=after;fit();
    }
    const remain=Math.ceil(next?.t-t);
    $('csCount').textContent=next&&next.t-(cue?.t||0)>=7&&remain>0&&remain<=5?remain:'';
    const play=$('csPlay'),playing=isPlaying(),label=playing?'暂停':'播放';
    if(play.title!==label){
      play.title=label;play.setAttribute('aria-label',label);play.innerHTML=juziIcon(playing?'pause':'play');
    }
    view.querySelector('time').textContent=fmt(pos)+' / '+fmt(getDuration());
    connection();launch();
  }
  const unlock=$('csUnlock'),extras=$('csExtras');
  function overflow(show){
    extras.hidden=!show;
    $('csMore').setAttribute('aria-expanded',String(show));
    chrome();
  }
  $('csMore').onclick=()=>{
    const open=extras.hidden;
    panel();overflow(open);
  };
  view.addEventListener('click',e=>{
    if(!extras.hidden&&!e.target.closest('#csMore'))overflow(false);
  },true);
  unlock.hidden=true;
  let manualHide=false;
  function conceal(lock){
    panel();clearTimeout(hide);
    manualHide=true;
    view.classList.add('clean');
    $('csBar').inert=true;
    unlock.hidden=!lock;
    if(lock)unlock.focus();
  }
  $('csLock').onclick=()=>conceal(true);
  $('csHide').onclick=()=>conceal(false);
  unlock.onclick=()=>{
    unlock.hidden=true;
    chrome();
  };
  function chrome(){
    if(!unlock.hidden)return;
    manualHide=false;
    $('csBar').inert=false;
    clearTimeout(hide);view.classList.remove('clean');
    if(field.hidden&&extras.hidden)hide=setTimeout(()=>view.classList.add('clean'),3200);
  }
  function panel(id){
    field.hidden=!id||(!field.hidden&&!$(id).hidden);
    $('csBackdrop').hidden=id!=='csBackdrop';$('csAudience').hidden=id!=='csAudience';
    field.querySelector('h2').textContent=id==='csBackdrop'?'舞台背景':'观众弹幕';
    chrome();
  }
  $('csPicture').onclick=()=>panel('csBackdrop');
  $('csWall').onclick=()=>panel('csAudience');
  $('csDone').onclick=()=>panel();
  $('csDark').onclick=()=>$('csDark').setAttribute('aria-pressed',String(scene.classList.toggle('black')));
  $('csSound').onclick=()=>JuziSound.open();
  for(const [id,target] of [['Prev','backBtn'],['Play','playBtn'],['Fwd','forwardBtn']]){
    $('cs'+id).onclick=()=>{$(target).click();tick();};
  }
  view.addEventListener('click',e=>{
    if(!unlock.hidden||e.target.closest('#csHide,#csLock'))return;
    if(manualHide){chrome();return;}
    if(scene.contains(e.target)&&!field.hidden)panel();
    else if(scene.contains(e.target)&&!view.classList.contains('clean'))view.classList.add('clean');
    else chrome();
  });
  view.addEventListener('pointermove',e=>{if(!manualHide&&e.pointerType==='mouse')chrome();});
  view.addEventListener('focusin',e=>{if(e.target!==view)chrome();});
  $('concertBtn').onclick=async()=>{
    if(view.open)return;
    view.showModal();syncImage();preset(slider.value);tick();fit();chrome();timer=setInterval(tick,120);
    if(!document.fullscreenElement&&document.documentElement.requestFullscreen){
      try{await document.documentElement.requestFullscreen();owned=true;}catch{/* Full viewport fallback. */}
    }
  };
  $('csClose').onclick=()=>view.close();
  view.onclose=()=>{
    clearInterval(timer);extras.hidden=true;unlock.hidden=true;panel();clearTimeout(hide);enabled.checked=false;enabled.onchange();
    scene.classList.remove('black');$('csDark').setAttribute('aria-pressed','false');
    if(owned&&document.fullscreenElement)document.exitFullscreen().catch(()=>{});
    owned=false;
  };
  document.addEventListener('fullscreenchange',()=>{if(owned&&!document.fullscreenElement&&view.open)view.close();});
  window.addEventListener('keydown',e=>{
    if((e.target!==slider&&e.target.matches('input,textarea,select,[contenteditable=true]'))||e.altKey||e.ctrlKey||e.metaKey)return;
    if(document.querySelector('dialog[open]:not(#concertStage)'))return;
    if(view.open&&!extras.hidden&&e.key==='Escape'){
      e.preventDefault();e.stopImmediatePropagation();overflow(false);return;
    }
    if(view.open&&!unlock.hidden&&e.key!=='Escape'&&e.key!=='F8'){
      if(!['Tab','Enter',' '].includes(e.key))e.preventDefault();
      e.stopImmediatePropagation();return;
    }
    if(view.open&&['1','2'].includes(e.key)){
      e.preventDefault();e.stopImmediatePropagation();preset(e.key==='1'?100:35);return;
    }
    if(e.target===slider&&['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;
    const action=e.key==='F8'?(view.open?'csClose':'concertBtn'):view.open&&({
      b:'csDark',B:'csDark',' ':'csPlay',ArrowLeft:'csPrev',ArrowRight:'csFwd',Escape:field.hidden?'csClose':'csDone'
    })[e.key];
    if(action){e.preventDefault();e.stopImmediatePropagation();if(!e.repeat)$(action).click();}
  },true);
})();
