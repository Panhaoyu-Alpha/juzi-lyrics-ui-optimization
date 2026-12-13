// Reparent the real buttons. Playback, pairing and gesture handlers stay attached.
document.addEventListener('DOMContentLoaded',()=>{
  if(window.JuziMediaHost.remote)return;
  const $=id=>document.getElementById(id);
  const menu=document.querySelector('.moreMenu'),tools=document.querySelector('.stageTools');
  const android=document.documentElement.dataset.platform==='android';
  const compact=matchMedia('(max-width:880px)');
  const key='juzi_quick_tools_v1';
  const pins=document.createElement('div');
  pins.id='quickPins';pins.setAttribute('aria-label','常用工具');pins.setAttribute('role','group');
  $('controls').append(pins);
  const settings=document.createElement('details');
  settings.id='quickSettings';settings.className='jSettingsGroup';
  settings.innerHTML='<summary>自定义控制栏</summary><div class="jSettingsContent"><p>开启放在一级，关闭收进「更多」。播放、退出和设置保留在原位。</p></div>';
  const content=settings.lastChild;
  $('settings').append(settings);
  const records=[];
  let prefs={};
  try{prefs=JSON.parse(localStorage.getItem(key))||{};}catch{}
  function save(){
    try{localStorage.setItem(key,JSON.stringify(prefs));}catch{}
  }
  function group(name,rows,concert=false){
    const title=document.createElement('h3');
    title.textContent=name;content.append(title);
    for(const [id,text,initial,mirrorId] of rows){
      const button=$(id),mirror=mirrorId&&$(mirrorId);
      if(!button||button.hidden&&id!=='csWall')continue;
      const home=document.createComment(id);
      button.before(home);
      const row=document.createElement('label');
      const toggle=document.createElement('input');
      toggle.type='checkbox';toggle.id='primary-'+id;toggle.setAttribute('role','switch');
      row.append(text,toggle);content.append(row);
      toggle.onchange=()=>{prefs[id]=toggle.checked;save();apply();};
      if(!button.title)button.title=text;
      if(!button.hasAttribute('aria-label'))button.setAttribute('aria-label',text);
      if(!concert){
        for(const child of [...button.childNodes]){
          if(child.nodeType!==Node.TEXT_NODE||!child.textContent.trim())continue;
          const span=document.createElement('span');child.before(span);span.append(child);
        }
        if(!button.querySelector('span')){
          const span=document.createElement('span');span.className='secondaryLabel';span.textContent=text;button.append(span);
        }
        button.addEventListener('click',()=>{if(menu.open)menu.close();},true);
      }
      records.push({id,button,home,toggle,initial,concert,mirror});
    }
  }
  group('播放器',[
    ['hideBtn','隐藏控制栏',true],['lockBtn','锁定控制栏',true],
    ['remoteBtn','手机遥控',true],['eventLuckyBtn','观众互动',true],['fullBtn','全屏',true],
    ['concertBtn','音乐节提词',false,'winConcert'],['soundBtn','伴奏与音量',false,'winSound'],
    ['playlistBtn','按歌手点歌',false,'winSingers'],['luckyBtn','歌单抽奖',false,'winRaffle'],
    ['foliaBtn','Folia 音乐播放',false],['clearBtn','清空歌词',false]
  ]);
  group('音乐节提词',[
    ['csDark','黑场',true],['csPrev','后退 5 秒',true],['csFwd','前进 5 秒',true],
    ['csSound','伴奏与音量',true],['csPicture','更换背景',true],['csWall','观众弹幕',true],
    ['csLock','锁定控制栏',true],['csHide','隐藏控制栏',true]
  ],true);
  const reset=document.createElement('button');
  reset.type='button';reset.id='quickReset';reset.textContent='恢复默认布局';
  reset.onclick=()=>{prefs={};save();apply();};
  content.append(reset);
  function more(){
    const hasMore=!!$('csExtras').querySelector('button:not([hidden])');
    $('csMore').hidden=!hasMore;
    if(!hasMore){$('csExtras').hidden=true;$('csMore').setAttribute('aria-expanded','false');}
  }
  let wide;
  function apply(){
    wide=document.body.classList.contains('win-wide');
    for(const {id,button,home,toggle,initial,concert,mirror} of records){
      const primary=typeof prefs[id]==='boolean'?prefs[id]:initial||!!(wide&&mirror);
      toggle.checked=primary;
      if(concert){
        if(primary)home.after(button);
        else $('csExtras').append(button);
        continue;
      }
      if(mirror)mirror.hidden=!primary;
      if(!primary)menu.append(button);
      else if(id==='hideBtn'||id==='lockBtn'){
        if(android&&compact.matches)document.querySelector('.stageBar nav').append(button);
        else tools.querySelector('.moreOpener').before(button);
      }else if(id==='eventLuckyBtn'){
        const anchor=wide?$('winRaffle'):document.querySelector('.stageBar nav i');
        anchor.before(button);
      }else if(initial)home.after(button);
      else if(wide&&mirror)home.after(button);
      else pins.append(button);
      button.classList.toggle('mirroredCommand',!!(primary&&wide&&mirror));
    }
    pins.hidden=!pins.childElementCount;
    more();
  }
  new MutationObserver(more).observe($('csWall'),{attributes:true,attributeFilter:['hidden']});
  new MutationObserver(()=>{
    if(wide!==document.body.classList.contains('win-wide'))apply();
  }).observe(document.body,{attributes:true,attributeFilter:['class']});
  compact.addEventListener('change',apply);
  apply();
});
