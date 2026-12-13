// Android presentation only. Reuse the same native inputs, commands, and player state.
(() => {
  if (document.documentElement.dataset.platform !== 'android') return;
  const byId = id => document.getElementById(id);
  const icon = window.juziIcon;
  const themeColor = document.querySelector('meta[name="theme-color"]');
  let version = 0, overrides = [];
  function applyPalette(colors) {
    const surface = document.body.style;
    for (const name of overrides) surface.removeProperty(name);
    overrides = Object.keys(colors);
    for (const [name, value] of Object.entries(colors)) surface.setProperty(name, value);
    themeColor?.setAttribute('content', colors['--md-surface'] || '#171310');
    const primary = colors['--j-accent'] || '#ffb783';
    const wave = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 14" width="30" height="14"><path d="M-15 7 Q-7.5 15 0 7 T15 7 T30 7 T45 7" stroke="'+primary+'" fill="none" stroke-width="4"/></svg>';
    surface.setProperty('--wave', 'url("data:image/svg+xml,'+encodeURIComponent(wave)+'")');
  }

  // Accept actual track artwork only. Never fetch a photo or a default background for color sampling.
  function coverURL(song) {
    const path = song?.cover || song?.coverUrl || song?.picUrl || song?.album?.picUrl;
    if (typeof path !== 'string' || !path.trim()) return '';
    try {
      const url = new URL(path, location.href);
      if (url.origin===location.origin && url.pathname.startsWith('/assets/')) return url.href;
      if (!/(^|\.)(music\.126\.net|kgimg\.com|y\.gtimg\.cn)$/.test(url.hostname)) return '';
      if (url.protocol==='http:') url.protocol='https:';
      return url.protocol==='https:' && !url.username && !url.password && !url.port ? url.href : '';
    } catch { return ''; }
  }

  // Keep only decoded palettes, never retain full-resolution cover bitmaps.
  const palettes = new Map();
  let updatePlayer = () => {};
  async function setArtwork(song) {
    updatePlayer();
    const request = ++version;
    const covers = () => document.querySelectorAll('.nowPlaying .coverArt,.mdTrack .coverArt,.mdAlbum .coverArt,.mdBackdrop,.glassSampleImage');
    for (const cover of covers()) cover.replaceChildren();
    applyPalette({});
    const url = coverURL(song);
    if (!url) return;
    try {
      const image = new Image();
      image.alt = '';
      image.crossOrigin = 'anonymous';
      image.referrerPolicy = 'no-referrer';
      image.src = url;
      const [{paletteFromCover}] = await Promise.all([import('./assets/material-palette.js'), image.decode()]);
      if (request !== version) return;
      const colors = palettes.get(url) || paletteFromCover(image);
      palettes.delete(url);
      palettes.set(url,colors);
      if (palettes.size>20) palettes.delete(palettes.keys().next().value);
      // The optional glass preview may have mounted during image.decode().
      for (const cover of covers()) cover.replaceChildren(image.cloneNode());
      applyPalette(colors);
    } catch {
      // An unavailable or unreadable image keeps the brand palette set above.
    }
  }
  window.JuziMaterial = {setArtwork};

  function decorateSettings() {
    const icons = {'排练助手':'equalizer','显示与歌词':'screen','音乐与伴奏':'music',
      '背景与画面':'image','识曲与同步':'mic','高级选项':'tune'};
    document.querySelectorAll('.jSettingsGroup > summary').forEach(row => {
      row.insertAdjacentHTML('afterbegin', icon(icons[row.textContent.trim()] || 'settings','mdLeading'));
      row.insertAdjacentHTML('beforeend', icon('down','mdChevron'));
    });
  }

  function playerArtwork() {
    const menu = document.querySelector('dialog.moreMenu');
    const name = byId('songName'), artist = byId('singerName');
    const header = document.createElement('div');
    header.className = 'mdTrack';
    header.innerHTML = '<div class="coverArt"></div><div class="credits"><strong></strong><span></span></div>';
    menu.firstElementChild.after(header);
    const update = () => {
      header.querySelector('strong').textContent = name.textContent;
      header.querySelector('span').textContent = artist.textContent;
    };
    new MutationObserver(update).observe(document.querySelector('.nowPlaying .credits'),{childList:true,subtree:true});
    update();
  }

  // This preference belongs to the display in use, never to the paired host.
  function liquidGlassPreference() {
    const key = 'juzi_liquid_glass_v1';
    const target = byId('logoToggle')?.closest('.jSettingsContent') || byId('rSettingsPanel');
    const row = document.createElement('label');
    row.className = 'mdGlassSetting';
    row.innerHTML = '<span>液态玻璃<small>控件透出背景，底栏可滑动切换</small></span><input type="checkbox" role="switch" id="mdLiquidGlass">';
    if (!byId('controls')) row.querySelector('small').textContent='本机控件显示背景折射与触摸高光';
    target?.prepend(row);
    const input = row.querySelector('input');
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = '/liquid-glass.css?v=20261213.11';
    let stop, change = 0;
    const apply = async enabled => {
      const token = ++change;
      input.checked = enabled;
      document.body.classList.toggle('liquid-glass',enabled);
      stop?.();
      stop = null;
      if (!enabled) return;
      if (!css.isConnected) document.head.append(css);
      try {
        const glass = await import('./liquid-glass.js?v=20261213.11');
        if (token===change) stop = glass.mountGlass();
      } catch { /* The translucent CSS layer also works without SVG filters. */ }
    };
    input.addEventListener('change',()=>{
      try { localStorage.setItem(key,String(input.checked)); } catch {}
      apply(input.checked);
    });
    window.addEventListener('storage',event=>{
      if (event.key===key || event.key===null) apply(event.newValue==='true');
    });
    try { apply(localStorage.getItem(key)==='true'); } catch { apply(false); }
  }

  // Keep the original panel buttons and shortcuts, including their paired-screen
  // handlers. In a short landscape window they return to their toolbar slots.
  function playerNavigation() {
    const media = matchMedia('(max-width:880px) and (min-height:541px)');
    const nav = document.createElement('nav');
    nav.className='mdTabs';
    nav.setAttribute('aria-label','播放器导航');
    const destinations = [
      ['播放','disc',null,null,null],
      ['歌词','lyrics',null,null,null],
      ['歌单','list','myPlaylistBtn','myPlaylistPanel','closeMyPlaylist'],
      ['设置','settings','settingsBtn','settings','closeSettings']
    ];
    const items = destinations.map(([label,glyph,id,panelId,closeId],index)=>{
      const button = id ? byId(id) : document.createElement('button');
      const slot = document.createComment('Android '+label);
      if (id) button.before(slot);
      else {
        button.type='button';
        button.innerHTML=icon(glyph);
        button.setAttribute('aria-label',label);
        button.id=index===0 ? 'mdPlayerTab' : 'mdLyricsTab';
      }
      const caption=document.createElement('span');
      caption.className='mdTabLabel';
      caption.textContent=label;
      return {button,slot,caption,panel:byId(panelId),close:byId(closeId)};
    });
    byId('app').append(nav);
    const album = document.createElement('button');
    album.type='button';
    album.className='mdAlbum';
    album.setAttribute('aria-label','查看歌词');
    album.innerHTML='<span class="coverArt"></span>';
    byId('stage').append(album);
    const backdrop = document.createElement('div');
    backdrop.className='mdBackdrop';
    backdrop.setAttribute('aria-hidden','true');
    byId('app').prepend(backdrop);
    album.onclick=()=>items[1].button.click();
    const menu=document.querySelector('dialog.moreMenu');
    const seekButtons=['backBtn','forwardBtn'].map(id=>{
      const button=byId(id), slot=document.createComment('Android '+id);
      button.before(slot);
      const label=document.createTextNode(button.title);
      button.addEventListener('click',()=>{if(menu.open)menu.close();});
      return {button,slot,label};
    });
    let view=0;
    // A playlist becomes active before its first animation frame and
    // stops handling input as soon as its exit transition starts.
    const isOpen = ({panel}) => panel?.matches(':not(.hidden):not([inert])');
    function sync() {
      if (nav.hidden) return;
      const panel=items.findIndex(isOpen);
      const index=panel>=0 ? panel : view;
      if (nav.dataset.selected===String(index)) return;
      nav.dataset.selected=String(index);
      items.forEach(({button},i)=>{
        if (index===i) button.setAttribute('aria-current','page');
        else button.removeAttribute('aria-current');
      });
    }
    updatePlayer=()=>{
      const cover=!nav.hidden && view===0 && !!current.title;
      document.body.classList.toggle('mdAlbumMode',cover);
      for(const {button,slot,label} of seekButtons) {
        if(cover && button.parentElement!==menu) {
          button.append(label);
          menu.append(button);
        } else if(!cover && button.parentElement===menu) {
          label.remove();
          slot.after(button);
        }
      }
      sync();
    };
    const panels=new MutationObserver(sync);
    for(const {panel} of items) if(panel) panels.observe(panel,{attributes:true,attributeFilter:['class','inert']});
    nav.addEventListener('click',event=>{
      const target=event.target.closest('button');
      const index=items.findIndex(item=>item.button===target);
      if(index<0)return;
      const selected=items[index];
      if(byId('playlistPanel').classList.contains('show')) byId('closePlaylist').click();
      for(const item of items) if(item!==selected && isOpen(item)) item.close.click();
      if (isOpen(selected)) event.stopPropagation();
      if (!selected.panel) {
        view=index;
        updatePlayer();
        showControls();
        if(!current.title) byId('playlistBtn').click();
      }
    },true);

    // Match the regular portrait player's 220/600 ms width response. Audio
    // actions use Juzi's existing handlers without waiting for the animation.
    const transport=document.querySelector('.transport');
    let release;
    transport.addEventListener('click',event=>{
      const button=event.target.closest('#playBtn,#prevBtn,#nextBtn');
      if(!button || !document.body.classList.contains('mdAlbumMode'))return;
      clearTimeout(release);
      transport.dataset.pressed=button.id;
      release=setTimeout(()=>delete transport.dataset.pressed,button.id==='playBtn'?220:600);
    });
    const layout=()=>{
      const enabled=media.matches && !document.body.matches('.led-fixed-mode,.screen-prompter');
      if (nav.hidden===!enabled && nav.dataset.ready) return;
      nav.hidden=!enabled;
      nav.dataset.ready='true';
      for (const {button,slot,caption} of items) {
        if(enabled){
          button.append(caption);
          nav.append(button);
        } else {
          caption.remove();
          button.removeAttribute('aria-current');
          if (slot.isConnected) slot.after(button);
        }
      }
      nav.removeAttribute('data-selected');
      document.body.classList.toggle('mdTabbed',enabled);
      updatePlayer();
    };
    new MutationObserver(layout).observe(document.body,{attributes:true,attributeFilter:['class']});
    media.addEventListener('change',layout);
    layout();
  }

  document.addEventListener('DOMContentLoaded', () => {
    decorateSettings();
    if (byId('controls')) {
      playerArtwork();
      playerNavigation();
      byId('closeSearch').innerHTML=icon('arrow');
    }
    liquidGlassPreference();
  }, {once:true});
})();
