// WinUI 3 navigation and command surfaces for the browser host.
// Keep a single instance of each transport, pairing and settings command.
(() => {
  if (document.documentElement.dataset.platform !== 'h5') return;
  const icon = window.juziIcon;
  const byId = id => document.getElementById(id);
  const body = document.body;

  function command(id, glyph, name, title = name) {
    const button = document.createElement('button');
    button.type = 'button';
    button.id = id;
    button.title = title;
    button.setAttribute('aria-label', name);
    button.innerHTML = icon(glyph) + '<span></span>';
    button.lastChild.textContent = name;
    return button;
  }
  function decorateSettings() {
    const symbols = {'排练助手':'headphones','显示与歌词':'screen','音乐与伴奏':'music','背景与画面':'image','识曲与同步':'mic','高级选项':'tune'};
    document.querySelectorAll('.jSettingsGroup>summary').forEach(summary=>{
      const name = summary.textContent.trim();
      summary.insertAdjacentHTML('afterbegin',icon(symbols[name]||'tune'));
      summary.insertAdjacentHTML('beforeend',icon('down','winExpand'));
    });
  }
  function setupPlayer() {
    body.classList.add('win-player');
    byId('playlistPanel').querySelector('.playlistTitle').lastChild.textContent=' 歌手点歌';
    const bar = document.querySelector('.stageBar');
    const title = document.createElement('div');
    title.className = 'winTitle';
    const toggle = command('winNavToggle','nav','切换导航栏');
    toggle.setAttribute('aria-controls','winNav');
    bar.prepend(title);
    title.append(toggle,byId('logoBg'));

    const pane = document.createElement('nav');
    pane.id = 'winNav';
    pane.setAttribute('aria-label','主导航');
    bar.after(pane);
    const playing = command('winPlaying','now','正在播放','返回当前歌词');
    const singers = command('winSingers','singers','歌手点歌','按歌手点歌 (P)');
    const concert = command('winConcert','screen','音乐节提词','音乐节提词 (F8)');
    const sound = command('winSound','equalizer','伴奏与音量','伴奏与音量');
    const raffle = command('winRaffle','dice','歌单抽奖');
    const shortcuts = command('winShortcuts','keyboard','快捷键','快捷键与连接');
    const section = document.createElement('div');
    section.className='winSection';
    section.textContent='现场工具';
    const spacer = document.createElement('div');
    spacer.className = 'winSpacer';
    pane.append(playing,singers,section,concert,sound,raffle,spacer,shortcuts);
    shortcuts.hidden=byId('helpBtn').hidden;
    for(const [button, source] of [[concert,'concertBtn'],[sound,'soundBtn'],[singers,'playlistBtn'],[raffle,'luckyBtn'],[shortcuts,'helpBtn']]){
      button.addEventListener('click',()=>byId(source).click());
    }
    // Return the original controls to the compact header/footer on small displays,
    // prompters and LED outputs. Placeholders retain the correct keyboard order.
    const moved = [
      [byId('myPlaylistBtn'),section],
      [byId('eventLuckyBtn'),raffle],
      [byId('settingsBtn'),null]
    ].map(([button,before])=>{
      const home=document.createComment(button.id);
      button.before(home);
      return {button,home,before};
    });
    const settings = byId('settings');
    const settingsText = document.createElement('span');
    settingsText.textContent = '设置';
    byId('settingsBtn').append(settingsText);
    const wide = matchMedia('(min-width: 800px) and (min-height: 480px)');
    const compact = matchMedia('(max-width: 1023px)');
    let preference;
    try {preference = localStorage.getItem('juzi_win_nav') || null;} catch {}
    function refreshPane(){
      const enabled = wide.matches && !body.matches('.led-fixed-mode,.screen-prompter');
      if (body.classList.contains('win-wide')!==enabled) {
        body.classList.toggle('win-wide',enabled);
        for (const {button,home,before} of moved) {
          if(enabled)pane.insertBefore(button,before);
          else home.after(button);
        }
      }
      const mini = preference ? preference==='mini' : compact.matches;
      body.classList.toggle('win-mini',mini);
      toggle.setAttribute('aria-expanded', String(!mini));
      toggle.title = mini?'展开导航栏':'收起导航栏';
    }
    toggle.onclick=()=>{
      preference=body.classList.contains('win-mini')?'open':'mini';
      try{localStorage.setItem('juzi_win_nav',preference);}catch{}
      refreshPane();
    };
    wide.addEventListener('change',refreshPane);
    compact.addEventListener('change',refreshPane);
    new MutationObserver(refreshPane).observe(body,{attributes:true,attributeFilter:['class']});
    refreshPane();

    const panels = new Map([
      [byId('playlistPanel'),singers], [byId('myPlaylistPanel'),byId('myPlaylistBtn')],
      [byId('settings'),byId('settingsBtn')], [byId('luckyOverlay'),raffle],
      [byId('eventLuckyHostPanel'),byId('eventLuckyBtn')]
    ]);
    const pages = new Map([
      [byId('playlistPanel'),closePlaylist], [byId('myPlaylistPanel'),closeMyPlaylist],
      [settings,()=>settings.classList.add('hidden')]
    ]);
    const isShown=panel=>!panel.classList.contains('hidden')&&
      (panel===settings||!pages.has(panel)||panel.classList.contains('show'));
    function closePages(except){
      for(const [page,close] of pages)if(page!==except && isShown(page))close();
    }
    function highlight(changes=[]){
      const opened=changes.findLast(change=>pages.has(change.target)&&isShown(change.target))?.target;
      if(opened){
        closePages(opened);
        showControls();
      }
      let selected=playing;
      for (const [panel,button] of panels) {
        const visible=isShown(panel);
        button.setAttribute('aria-expanded',String(visible));
        if(visible)selected=button;
      }
      pane.querySelector('[aria-current]')?.removeAttribute('aria-current');
      selected.setAttribute('aria-current','page');
      const shown=Array.from(pages.keys()).some(isShown);
      byId('stage').inert=shown;
      if(!shown&&body.classList.contains('win-page'))resetHideTimer();
      body.classList.toggle('win-page',shown);
    }
    const observer=new MutationObserver(highlight);
    for(const [panel,button] of panels){
      observer.observe(panel,{attributes:true,attributeFilter:['class']});
      button.setAttribute('aria-controls',panel.id);
    }
    highlight();
    playing.onclick=()=>{
      closePages();
      if(!byId('playingListPanel').classList.contains('hidden'))byId('closePlayingList').click();
      if(!byId('remotePairPanel').classList.contains('hidden'))byId('closeRemotePair').click();
      showControls();
      scrollLyrics();
      byId('stage').focus({preventScroll:true});
    };
    for (const id of ['hideBtn','lockBtn','searchToggleBtn','eventLuckyBtn','luckyBtn','clearBtn']) {
      byId(id).addEventListener('click',()=>closePages(),true);
    }
    byId('stage').tabIndex=-1;
    document.addEventListener('pointerdown',e=>{
      if(!body.classList.contains('win-wide')&&!settings.classList.contains('hidden')&&!e.target.closest('#settings,#settingsBtn,dialog,.fontImportDialog')){
        byId('closeSettings').click();
      }
    });
    document.addEventListener('keydown',e=>{
      if(!e.target.closest('#winNav,.stageBar,.controlRow')||!['ArrowDown','ArrowUp','ArrowLeft','ArrowRight'].includes(e.key))return;
      if(e.target.closest('#winNav')){
        e.preventDefault();
        const items=Array.from(pane.querySelectorAll('button:not([hidden])'));
        const step=['ArrowDown','ArrowRight'].includes(e.key)?1:-1;
        items[(items.indexOf(e.target)+step+items.length)%items.length]?.focus();
      }
    },true);
    pane.addEventListener('click',showControls);
    new ResizeObserver(()=>requestAnimationFrame(scrollLyrics)).observe(byId('stage'));
    setupFontFlyout();
    setupSearch();
  }

  function setupSearch(){
    const input=byId('filterInput');
    const list=byId('localList');
    const panel=byId('searchPanel');
    const trigger=byId('searchToggleBtn');
    trigger.setAttribute('aria-controls',panel.id);
    const update=()=>trigger.setAttribute('aria-expanded',String(!panel.classList.contains('hiddenBar')));
    new MutationObserver(update).observe(panel,{attributes:true,attributeFilter:['class']});
    update();
    panel.addEventListener('keydown',e=>{
      if (e.ctrlKey || e.isComposing || e.altKey || e.metaKey) return;
      const item=e.target.closest('#localList button');
      if(!item && e.target!==input)return;
      if(e.key==='Enter'&&e.target===input){
        e.preventDefault();
        list.querySelector('button.result,button.onlineLrcItem')?.click();
        return;
      }
      if(!['ArrowDown','ArrowUp'].includes(e.key))return;
      e.preventDefault();
      const items=Array.from(list.querySelectorAll('button:not(:disabled)'));
      const next=items.indexOf(item)+(e.key==='ArrowDown'?1:-1);
      (next<0?input:items[Math.min(next,items.length-1)])?.focus();
    });
    document.addEventListener('keydown',e=>{
      if(!e.ctrlKey||e.altKey||e.key.toLowerCase()!=='k'||document.querySelector('dialog[open]'))return;
      e.preventDefault();
      if(panel.classList.contains('hiddenBar'))trigger.click();
      else input.select();
    });
    trigger.title='搜索歌曲、歌手或拼音首字母 (Ctrl+K)';
    trigger.querySelector('kbd').textContent='Ctrl+K';
  }

  function setupFontFlyout(){
    const size=byId('fontSize');
    const open=command('winFont','size','歌词字号');
    open.setAttribute('aria-haspopup','dialog');
    open.setAttribute('aria-controls','winSizeFlyout');
    byId('lockBtn').before(open);
    const flyout=document.createElement('dialog');
    flyout.id='winSizeFlyout';
    flyout.setAttribute('aria-label','歌词字号');
    flyout.innerHTML='<label for="winSize">歌词字号<output for="winSize"></output></label><div><input aria-label="歌词字号" type="range" id="winSize" min="20" max="180"></div>';
    const slider=flyout.querySelector('input');
    const value=flyout.querySelector('output');
    const minus=command('winSmaller','less','缩小字号');
    const plus=command('winLarger','plus','放大字号');
    slider.before(minus);
    slider.after(plus);
    body.append(flyout);
    function sync(){
      value.textContent=size.value+' px';
      slider.value=size.value;
      minus.disabled=size.value===size.min;
      plus.disabled=size.value===size.max;
    }
    function setSize(val){
      size.value=val;
      size.dispatchEvent(new Event('input',{bubbles:true}));
      size.dispatchEvent(new Event('change',{bubbles:true}));
      sync();
    }
    minus.onclick=()=>setSize(Number(size.value)-2);
    plus.onclick=()=>setSize(Number(size.value)+2);
    slider.oninput=()=>setSize(slider.value);
    open.onclick=()=>{sync();flyout.showModal();slider.focus();};
    flyout.addEventListener('click',e=>{
      const rect=flyout.getBoundingClientRect();
      if(e.target===flyout&&(e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom))flyout.close();
    });
    flyout.addEventListener('close',()=>{open.focus({preventScroll:true});resetHideTimer();});
  }

  document.addEventListener('DOMContentLoaded',()=>{
    decorateSettings();
    if(!document.querySelector('.remoteApp')&&byId('stage'))setupPlayer();
  });
})();
