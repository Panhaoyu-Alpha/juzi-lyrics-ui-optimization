(function(){
  'use strict';
  const ios=/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  if(!ios)return;
  const home=Boolean(navigator.standalone)||matchMedia('(display-mode: standalone)').matches;
  const host=document.querySelector('.remoteApp .rPanels')||document.querySelector('.box');
  if(!host)return;
  document.body.classList.add('iosRemote');
  if(home)document.body.classList.add('iosHomeRemote');
  document.querySelectorAll('a[href$=".apk"]').forEach(link=>link.hidden=true);
  const entry=document.createElement('button');entry.type='button';entry.className='iphoneInstallEntry';
  entry.textContent=home?'✓ iPhone 主屏幕版已启用':'＋ 添加到 iPhone 主屏幕';
  entry.disabled=home;
  const landing=document.querySelector('.box .manual');
  if(landing)landing.before(entry);else host.append(entry);
  let dialog=null;
  function show(){
    if(home||dialog?.open)return;
    dialog=document.createElement('dialog');dialog.className='iphoneInstallGuide';dialog.setAttribute('aria-label','安装 iPhone 主屏幕版');
    dialog.innerHTML=`<div class="iphoneGuideHeader"><h2>装到 iPhone 主屏幕</h2><button type="button" class="iphoneGuideClose" aria-label="关闭安装说明">${juziIcon('close')}</button></div>
      <div class="iphoneAppPreview"><img src="assets/icons/juzi-20261121-180.png" alt="桔子遥控图标" width="64" height="64"><div><strong>桔子遥控</strong><span>从主屏幕独立打开 · 免费使用</span></div></div>
      <p class="iphoneBrowserTip"></p>
      <ol><li><b>用 Safari 打开本页</b><span>如果现在在微信里，请点右上角菜单，选择用浏览器打开。</span></li>
      <li><b>点“分享”，再点“添加到主屏幕”</b><span>分享图标是一个方框，带向上的箭头；部分版本需先打开页面菜单。</span></li>
      <li><b>保留“作为网页 App 打开”，点“添加”</b><span>如果你的系统没有这个开关，直接点“添加”即可。</span></li></ol>
      <p class="iphoneFirstUse">添加后，从主屏幕打开“桔子遥控”，首次扫码连接设备。之后的设备和勾选范围会记在主屏幕版里。</p>
      <button type="button" class="iphoneCopyLink">复制安装网址</button><input class="iphoneInstallURL" readonly hidden aria-label="安装网址"><p class="iphoneCopyStatus" role="status" aria-live="polite"></p>`;
    dialog.querySelector('.iphoneBrowserTip').textContent=/MicroMessenger/i.test(navigator.userAgent)?'你现在在微信里，建议先用 Safari 打开下面的网址。':'iPhone 需要在 Safari 的分享菜单中添加，网页不能代替你点系统的添加按钮。';
    const close=()=>{dialog.close();dialog.remove();};
    dialog.querySelector('.iphoneGuideClose').onclick=close;
    dialog.addEventListener('cancel',event=>{event.preventDefault();close();});
    dialog.querySelector('.iphoneCopyLink').onclick=async()=>{
      const url=new URL('remote.html?install=iphone',location.href).href;
      const status=dialog.querySelector('.iphoneCopyStatus');
      try{await navigator.clipboard.writeText(url);status.textContent='网址已复制，用 Safari 打开后添加到主屏幕。';}
      catch(error){
        const field=dialog.querySelector('.iphoneInstallURL');field.hidden=false;field.value=url;field.focus();field.select();field.setSelectionRange(0,url.length);
        let copied=false;try{copied=document.execCommand('copy');}catch(error){}
        status.textContent=copied?'网址已复制，用 Safari 打开后添加到主屏幕。':'长按上方网址复制，然后用 Safari 打开。';
      }
    };
    document.body.append(dialog);dialog.showModal();
  }
  entry.onclick=show;
  if(new URLSearchParams(location.search).get('install')==='iphone'&&!home)show();
  let backgroundAt=0,lastReconnect=0;
  function resume(){
    if(!home||Date.now()-lastReconnect<5000)return;
    lastReconnect=Date.now();document.dispatchEvent(new Event('juzi-remote-resume'));
  }
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden)backgroundAt=Date.now();
    else if(backgroundAt&&Date.now()-backgroundAt>10000){backgroundAt=0;resume();}
  });
  window.addEventListener('pageshow',event=>{if(event.persisted)resume();});
})();
