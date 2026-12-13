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

  async function setArtwork(song) {
    const request = ++version;
    const covers = document.querySelectorAll('.nowPlaying .coverArt,.mdTrack .coverArt');
    for (const cover of covers) cover.replaceChildren();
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
      const colors = paletteFromCover(image);
      for (const cover of covers) cover.append(image.cloneNode());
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
    row.innerHTML = '<span>液态玻璃<small>本机控件显示背景折射与触摸高光</small></span><input type="checkbox" role="switch" id="mdLiquidGlass">';
    target?.prepend(row);
    const input = row.querySelector('input');
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = '/liquid-glass.css?v=20261213.1';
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
        const glass = await import('./liquid-glass.js?v=20261213.1');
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

  function compactTransport() {
    const compact = matchMedia('(max-width:880px) and (min-height:541px)');
    const play = byId('playBtn'), back = byId('backBtn'), forward = byId('forwardBtn');
    const timeline = document.querySelector('#controls .timeline');
    const layout = () => {
      if (compact.matches) {
        timeline.prepend(back);
        timeline.append(forward);
      } else {
        play.before(back);
        play.after(forward);
      }
    };
    compact.addEventListener('change', layout);
    layout();
  }

  document.addEventListener('DOMContentLoaded', () => {
    decorateSettings();
    liquidGlassPreference();
    if (!byId('controls')) return;
    playerArtwork();
    compactTransport();
    byId('closeSearch').innerHTML=icon('arrow');
  }, {once:true});
})();
