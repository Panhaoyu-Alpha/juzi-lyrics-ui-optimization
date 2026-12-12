/* Remote singer display: local preferences are independent; double-tap explicitly seeks. */
(function () {
  'use strict';
  const KEY = 'juzi_remoteSinger_v1';
  let instance = null;
  const themes = ['warm', 'white', 'soft', 'day'];
  const clamp = (v, low, high, fallback) => Number.isFinite(Number(v)) ? Math.min(high, Math.max(low, Number(v))) : fallback;
  window.JuziRemotePrompter = {
    active: () => Boolean(instance),
    mount(transport) {
      if (instance || !transport) return;
      const panel = document.querySelector('.rLyrics'), viewport = panel?.querySelector('.rLyricViewport');
      if (!viewport) return;
      instance = panel;
      window.JuziExpandedLyrics = true;
      let saved = {};
      try { saved = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch {}
      const prefs = { lyricColor: window.JuziLyricColors.valid(saved.lyricColor)?saved.lyricColor:'', fontSize: clamp(saved.fontSize, 24, 160, 40), theme: themes.includes(saved.theme) ? saved.theme : 'warm', lead: clamp(saved.lead, 0, 5, 0) };
      panel.classList.add('rSinger');
      panel.setAttribute('aria-label', '歌手提词');
      panel.querySelector('.rLyricTrack').hidden = true;
      const controls = document.createElement('details');
      controls.className = 'rSingerSettings';
      controls.innerHTML = '<summary>提词设置</summary><div class="rSingerPreferences"><label>本机字号 <output data-size-label></output><input type="range" min="24" max="160" step="2" aria-label="Remote 提词字号" data-size></label><label>配色<select aria-label="Remote 提词配色" data-theme><option value="warm">黑底 · 暖黄</option><option value="white">黑底 · 白字</option><option value="soft">深灰 · 黄字</option><option value="day">白底 · 黑字</option></select></label><label>歌词提前 <output data-lead-label></output><input type="range" min="0" max="5" step="0.1" aria-label="Remote 歌词提前秒数" data-lead></label><button type="button" data-reset>重置提前量</button><small>只调整这台 Remote 的提词显示，不改变音频或大屏进度。</small></div>';
      panel.querySelector('.rLyricToolbar').after(controls);
      const colorPicker=window.JuziLyricColors.mount(controls.querySelector('.rSingerPreferences'),style=>{prefs.lyricColor=style.lyricColor;persist();paint();});
      const scroll = document.createElement('div'), track = document.createElement('div'), resume = document.createElement('button');
      scroll.className = 'rSingerScroll'; scroll.tabIndex = 0; scroll.setAttribute('aria-label', '歌手滚动歌词');
      track.className = 'rSingerTrack'; scroll.append(track); viewport.append(scroll);
      resume.className = 'rSingerResume'; resume.type = 'button'; resume.textContent = '回到当前句'; resume.hidden = true; viewport.append(resume);
      let cues = [], nodes = [], version = '', state = null, anchor = 0, lastAt = 0, active = -2, manual = false, room = '', requestAt = -Infinity, pending = new Map(), latency = .04, frame = 0, disconnected = false, wake = null, acquiring = false, fadeAt = 0;
      const title = panel.querySelector('#rLyricTitle'), status = panel.querySelector('#rLyricStatus');
      const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch {} };
      const keyOf = d => String(d?.title || '') + '\n' + String(d?.artist || '');
      const currentNode = () => nodes[active] || nodes[0];
      function focus(instant = false) {
        if (manual) return;
        const node = currentNode(); if (!node) return;
        const band = node.offsetHeight > scroll.clientHeight * .7 ? scroll.clientHeight * .12 : Math.max(scroll.clientHeight * .10, scroll.clientHeight * .34 - node.offsetHeight / 2);
        scroll.scrollTo({ top: Math.max(0, node.offsetTop - band), behavior: instant || matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
      }
      function paint() {
        panel.dataset.singerTheme = prefs.theme;
        window.JuziLyricColors.apply(panel,prefs);colorPicker.paint('prompter',prefs);
        panel.style.setProperty('--remote-singer-size', prefs.fontSize + 'px');
        controls.querySelector('[data-size]').value = prefs.fontSize;
        controls.querySelector('[data-size-label]').textContent = prefs.fontSize + 'px';
        controls.querySelector('[data-theme]').value = prefs.theme;
        controls.querySelector('[data-lead]').value = prefs.lead;
        controls.querySelector('[data-lead-label]').textContent = prefs.lead.toFixed(1) + ' 秒';
        requestAnimationFrame(() => focus(true));
      }
      function empty(text) {
        const node = document.createElement('div'); node.className = 'rSingerEmpty'; node.textContent = text;
        track.replaceChildren(node); nodes = []; active = -2; scroll.scrollTop = 0; manual = false; resume.hidden = true;
      }
      function build(lines) {
        cues = (Array.isArray(lines) ? lines : []).filter(l => Number.isFinite(l?.t) && l.t >= 0 && typeof l.text === 'string' && l.text.trim()).map(l => ({ t: l.t, text: l.text })).sort((a, b) => a.t - b.t);
        track.replaceChildren();
        nodes = cues.map((cue, i) => { const n = document.createElement('div'); n.className = 'rSingerCue'; n.dataset.cueIndex = i; n.tabIndex = 0; n.setAttribute('role', 'button'); n.title = '双击跳到这句歌词'; n.textContent = cue.text; track.append(n); return n; });
        active = -2; manual = false; resume.hidden = true; fadeAt = 0; panel.classList.remove('rSingerEnded');
        if (!nodes.length) empty(state?.title ? '这首歌暂无同步歌词' : '请选择歌曲');
      }
      function request() {
        const probe = performance.now();
        if (probe - requestAt < 800) return;
        requestAt = probe; pending.set(probe, probe);
        for (const t of pending.keys()) if (probe - t > 10000) pending.delete(t);
        window.JuziRemoteHost.send('expanded-lyrics-request', { probe });
      }
      async function keepAwake() {
        if (wake || acquiring || document.hidden || !state?.playing || !panel.classList.contains('is-fullscreen') || !navigator.wakeLock) return;
        acquiring = true;
        try {
          const lock = await navigator.wakeLock.request('screen');
          if (!state?.playing || document.hidden || !panel.classList.contains('is-fullscreen')) await lock.release();
          else { wake = lock; lock.addEventListener('release', () => { if (wake === lock) wake = null; }); }
        } catch {} finally { acquiring = false; }
      }
      function syncAwake() { if (!state?.playing || document.hidden || !panel.classList.contains('is-fullscreen')) { wake?.release().catch(() => {}); wake = null; } else keepAwake(); }
      function receive(_topic, raw) {
        let d; try { d = JSON.parse(String(raw)); } catch { return; }
        if (d.type === 'expanded-lyrics') {
          if (state && d.version !== keyOf(state)) return;
          if (Number.isFinite(d.probe) && pending.has(d.probe)) { const rtt = (performance.now() - pending.get(d.probe)) / 1000; pending.delete(d.probe); if (rtt >= 0 && rtt < 2) latency = Math.min(.4, rtt / 2); }
          version = String(d.version || ''); build(d.timeline);
        }
        if (d.type === 'timeUpdate' && Number.isFinite(d.position)) {
          state = d; anchor = performance.now(); lastAt = anchor; disconnected = false;
          title.textContent = d.title ? [d.title, d.artist].filter(Boolean).join(' · ') : '歌手提词';
          if (keyOf(d) !== version && cues.length) { cues = []; version = ''; empty(d.title ? '正在同步歌词…' : '请选择歌曲'); }
          if (keyOf(d) !== version) request();
          syncAwake();
        }
      }
      transport.on('message', receive);
      transport.on('connect', () => { disconnected = false; requestAt = -Infinity; request(); });
      transport.on('close', () => { disconnected = true; });
      transport.on('change', rows => {
        const id = rows.find(r => r.primary)?.id || '';
        if (room && id !== room) { state = null; cues = []; version = ''; pending.clear(); empty('正在连接提词屏…'); title.textContent = '歌手提词'; requestAt = -Infinity; request(); syncAwake(); }
        room = id;
      });
      room = transport.snapshot?.().find(r => r.primary)?.id || '';
      controls.querySelector('[data-size]').oninput = e => { prefs.fontSize = clamp(e.target.value, 24, 160, 40); persist(); paint(); };
      controls.querySelector('[data-theme]').onchange = e => { if (themes.includes(e.target.value)){prefs.theme = e.target.value;prefs.lyricColor='';} persist(); paint(); };
      controls.querySelector('[data-lead]').oninput = e => { prefs.lead = clamp(e.target.value, 0, 5, 0); persist(); paint(); };
      controls.querySelector('[data-reset]').onclick = () => { prefs.lead = 0; persist(); paint(); };
      const browseReturn=window.JuziLyricCueSeek?.autoFollow(scroll,{isBrowsing:()=>manual,onReturn(){manual=false;resume.hidden=true;focus();}});
      function takeOver() { if(!manual)scroll.scrollTo({top:scroll.scrollTop,behavior:'instant'});manual = true; resume.hidden = false; browseReturn?.activity(); }
      scroll.addEventListener('pointerdown', takeOver, { passive: true }); scroll.addEventListener('wheel', takeOver, { passive: true });
      scroll.addEventListener('keydown', e => { if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(e.key)) takeOver(); });
      resume.onclick = () => { manual = false; resume.hidden = true; focus(); };
      window.JuziLyricCueSeek?.bind(scroll,{
        selector:'.rSingerCue',enabled:()=>!disconnected&&transport.connected&&performance.now()-lastAt<3500&&keyOf(state)===version,
        resolve:row=>({position:cues[Number(row.dataset.cueIndex)]?.t,version}),
        onSeek:position=>{window.JuziRemoteHost.send('seek-position',{position});manual=false;resume.hidden=true;return true;}
      });
      const observer = new ResizeObserver(() => { track.style.setProperty('--remote-singer-pad', scroll.clientHeight / 2 + 'px'); requestAnimationFrame(() => focus(true)); }); observer.observe(scroll);
      document.fonts.ready.then(() => focus(true)); document.fonts.addEventListener('loadingdone', () => focus(true));
      document.addEventListener('visibilitychange', () => { if (!document.hidden) { requestAt = -Infinity; request(); } syncAwake(); });
      const fullObserver = new MutationObserver(syncAwake); fullObserver.observe(panel, { attributes: true, attributeFilter: ['class'] });
      function draw() {
        if (state) {
          const now = performance.now(), age = (now - anchor) / 1000, stale = disconnected || now - lastAt > 3500;
          const position = Math.max(0, Math.min(Number(state.duration) > 0 ? state.duration : Infinity, state.position + (state.playing ? Math.min(3.5, age) + latency : 0)) + prefs.lead);
          if (cues.length && keyOf(state) === version) {
            let index = -1; for (let i = 0; i < cues.length; i++) { if (cues[i].t <= position) index = i; else break; }
            if (index !== active) {
              const instant = active === -2 || Math.abs(index - active) > 2; active = index;
              nodes.forEach((n, i) => { n.classList.toggle('is-current', i === active); n.classList.toggle('is-past', i < active); if (i === active) n.setAttribute('aria-current', 'true'); else n.removeAttribute('aria-current'); }); focus(instant);
            }
            // The audio/virtual clock stops at its duration. Wait ten real seconds after the end.
            const ended = !state.playing && state.duration > 0 && state.position >= state.duration - .05;
            if (ended) { if (!fadeAt) fadeAt = now; } else { fadeAt = 0; }
            panel.classList.toggle('rSingerEnded', Boolean(fadeAt && now - fadeAt >= 10000));
          }
          const text = stale ? '连接中断，等待同步' : state.playing ? '播放中' : state.title ? '已暂停' : '等待选歌';
          if (status.textContent !== text) status.textContent = text;
        }
        frame = requestAnimationFrame(draw);
      }
      empty('连接后自动显示歌词'); paint(); request(); draw();
      window.addEventListener('pagehide', e => { wake?.release().catch(() => {}); wake = null; if (!e.persisted) { cancelAnimationFrame(frame); observer.disconnect(); fullObserver.disconnect(); } });
    }
  };
})();
