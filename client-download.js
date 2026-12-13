/* Download entry is opt-in; normal playback never creates or opens a download overlay. */
(function(){
  'use strict';
  const triggers=document.querySelectorAll('[data-client-download]');
  const page=document.querySelector('[data-client-download-page]');
  if(!triggers.length&&!page)return;
  function mount(container){
    const panel=document.createElement('section');panel.className='clientDownloads';
    panel.innerHTML=`<header class="clientDownloadHeader"><img src="assets/icons/icon-192.png" width="68" height="68" alt="桔子好声音"><div><h1>桔子好声音</h1><p>手机独立收音识曲 · 歌词显示 · 多屏遥控</p></div></header>
      <div class="clientDownloadGrid"><div class="clientDownloadOptions">
      <article class="clientDownloadCard" data-platform="android"><span class="clientPlatformTag">ANDROID</span><h2>安卓客户端</h2><p>打开即可本机收音识曲，不需要电脑；也可切换遥控其它屏幕。</p><a class="clientDownloadAction" data-android-download href="downloads/juzi-remote-1.6.3.apk" download="juzi-remote-1.6.3.apk">下载安卓版 APK</a><small data-android-version>支持扫码、相册识别和客户端更新</small></article>
      <article class="clientDownloadCard" data-platform="iphone"><span class="clientPlatformTag">iPhone / iPad</span><h2>iPhone 主屏幕版</h2><p>免费添加到主屏幕，点图标就能打开遥控器。</p><a class="clientDownloadAction is-secondary" href="remote.html?install=iphone" target="_blank" rel="noopener">打开 iPhone 安装页</a><details class="clientInstallSteps"><summary>查看安装步骤</summary><ol><li>在 iPhone 的 Safari 打开安装页。</li><li>点分享，选择“添加到主屏幕”；如有“作为网页 App 打开”，保持开启。</li><li>从新图标打开后，首次扫码连接设备。</li></ol></details></article>
      <a class="clientWebRemote" href="remote.html" target="_blank" rel="noopener">直接打开网页版遥控器，无需安装 ${juziIcon('external')}</a>
      </div><details class="clientDownloadQR"><summary>用手机扫码打开</summary><div class="clientDownloadQRCode"></div><p>扫码后选择安卓或 iPhone 安装方式</p></details></div>`;
    container.append(panel);
    const iphone=/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
    if(iphone)panel.querySelector('[data-platform="iphone"]').classList.add('is-recommended');
    else if(/Android/i.test(navigator.userAgent))panel.querySelector('[data-platform="android"]').classList.add('is-recommended');
    const qrBox=panel.querySelector('.clientDownloadQRCode');
    try{
      const qr=qrcode(0,'M');qr.addData(new URL('remote-download.html',location.href).href);qr.make();
      qrBox.innerHTML=qr.createSvgTag({cellSize:5,margin:20,scalable:true});
      qrBox.querySelector('svg').setAttribute('aria-label','手机遥控器安装页面二维码');
      qrBox.querySelector('svg').setAttribute('role','img');
    }catch(error){qrBox.textContent='请在手机浏览器打开本站的 remote-download.html';}
    panel.querySelector('.clientDownloadQR').open=matchMedia('(min-width:700px)').matches;
    const previewLink=panel.querySelector('[data-android-download]');
    if(!/^(?:[a-z0-9-]+\.)?juzi-lyrics(?:-studio)?\.pages\.dev$/i.test(location.hostname)){
      previewLink.href='https://juzi-lyrics.pages.dev/downloads/juzi-remote-1.6.3.apk';
      previewLink.textContent='下载原站 Android 1.6.3';
      panel.querySelector('[data-android-version]').textContent='使用新版界面请安装单独提供的 Android 2.0 测试包。';
      fetch('downloads/juzi-preview.apk',{method:'HEAD',cache:'no-store'}).then(result=>{
        if(!result.ok||!result.headers.get('Content-Type')?.includes('package-archive'))return;
        previewLink.href='downloads/juzi-preview.apk';
        previewLink.download='juzi-preview.apk';
        previewLink.textContent='下载 Android 测试版';
        panel.querySelector('[data-android-version]').textContent='2.0.0 · 独立安装，连接原站中继。控制本预览请使用网页遥控器。';
      }).catch(()=>{});
      return panel;
    }
    fetch('downloads/android-update.json',{cache:'no-store'}).then(response=>response.ok?response.json():Promise.reject()).then(data=>{
      const url=new URL(data.url);
      if(!/^\d+(?:\.\d+)+$/.test(data.versionName)||url.protocol!=='https:'||url.hostname!=='juzi-lyrics.pages.dev'||url.pathname!=='/downloads/juzi-remote-'+data.versionName+'.apk')return;
      const link=panel.querySelector('[data-android-download]');link.href=url.href;link.download='juzi-remote-'+data.versionName+'.apk';
      if(/Android/i.test(navigator.userAgent)&&/\bwv\b/.test(navigator.userAgent)&&!/JuziRemote\//.test(navigator.userAgent)){
        const legacy=new URL(data.legacyDownloadUrl);
        if(legacy.protocol==='https:'&&/^[a-z0-9]{8}\.juzi-lyrics\.pages\.dev$/.test(legacy.hostname)&&legacy.pathname===url.pathname)link.href=legacy.href;
      }
      panel.querySelector('[data-android-version]').textContent='最新版 '+data.versionName+' · 覆盖安装可保留设备记忆';
    }).catch(()=>{});
    return panel;
  }
  if(page){mount(page);return;}
  let dialog=null,returnFocus=null;
  for(const trigger of triggers)trigger.addEventListener('click',event=>{
    event.preventDefault();
    if(dialog?.open)return;
    returnFocus=trigger.closest('.moreMenu')?document.querySelector('.moreOpener'):trigger;
    if(!dialog){
      dialog=document.createElement('dialog');dialog.className='clientDownloadDialog';dialog.setAttribute('aria-label','下载手机遥控器');
      const close=document.createElement('button');close.type='button';close.className='clientDownloadClose';close.innerHTML=juziIcon('close');close.setAttribute('aria-label','关闭下载窗口');close.onclick=()=>dialog.close();
      dialog.append(close);mount(dialog);document.body.append(dialog);
      dialog.addEventListener('keydown',event=>{
        event.stopPropagation();
        if(event.key==='Escape'){event.preventDefault();dialog.close();}
      });
      dialog.addEventListener('close',()=>{if(returnFocus?.isConnected)returnFocus.focus({preventScroll:true});});
      dialog.addEventListener('click',event=>{
        if(event.target!==dialog)return;
        const box=dialog.getBoundingClientRect();
        if(event.clientX<box.left||event.clientX>box.right||event.clientY<box.top||event.clientY>box.bottom)dialog.close();
      });
    }
    dialog.showModal();
  });
})();
