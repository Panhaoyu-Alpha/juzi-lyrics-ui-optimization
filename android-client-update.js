/* Legacy Android shells receive the first upgrade through their existing online page. */
(function(){
  'use strict';
  const ua=navigator.userAgent;
  if(ua.includes('JuziPreview'))return;
  if(!/Android/i.test(ua)||(!/\bwv\b|JuziRemote\//i.test(ua)))return;
  const version=Number(ua.match(/JuziRemote\/[^ ]+ Code\/(\d+)/)?.[1]||0);
  const host=document.querySelector('.remoteApp .rPanels')||document.querySelector('.box .foot');
  if(!host)return;
  const row=document.createElement('p');row.className='juziClientUpdateRow';row.style.cssText='padding:12px 4px;color:#aa9682;font-size:12px;text-align:center;line-height:1.6;';
  const link=document.createElement('a');link.style.cssText='color:#d5ad82;text-decoration:underline;';
  row.append(link);host.append(row);
  if(version>0){
    link.href='juzi-update://check';link.textContent='检查客户端更新';return;
  }
  link.textContent='正在检查客户端更新…';
  let metadata=null,dialog=null,lastCheck=0;
  function valid(data){
    if(!data||!Number.isInteger(data.versionCode)||data.versionCode<=0||typeof data.versionName!=='string')return false;
    try{
      const url=new URL(data.legacyDownloadUrl);
      return url.protocol==='https:' && !url.username && !url.password && /^[a-z0-9]{8}\.juzi-lyrics\.pages\.dev$/i.test(url.hostname)
        && url.pathname==='/downloads/juzi-remote-'+data.versionName+'.apk';
    }catch(error){return false;}
  }
  function show(){
    if(!metadata||dialog?.open)return;
    dialog=document.createElement('dialog');dialog.className='juziClientUpdateDialog';
    dialog.style.cssText='box-sizing:border-box;width:min(90vw,380px);max-height:85dvh;overflow:auto;margin:auto;padding:22px;border:1px solid #78502d;border-radius:16px;background:#1d1712;color:#f3dfcb;text-align:left;box-shadow:0 20px 80px #000a;font:15px/1.7 system-ui;';
    const title=document.createElement('h2');title.textContent='遥控器有新版本 '+metadata.versionName;title.style.cssText='margin:0 0 10px;color:#f3dfcb;font-size:19px;';
    const text=document.createElement('p');text.textContent='升级后支持扫码添加、设备记忆和客户端内更新。首次升级将打开浏览器下载，下载后点击安装即可。设备记忆会保留。';text.style.margin='0 0 18px';
    const actions=document.createElement('div');actions.style.cssText='display:flex;gap:12px;align-items:center;';
    const download=document.createElement('a');download.href=metadata.legacyDownloadUrl;download.textContent='下载更新';download.style.cssText='flex:1;padding:10px 12px;border-radius:9px;background:#b26b2e;color:#fff;text-align:center;text-decoration:none;';
    const later=document.createElement('button');later.type='button';later.textContent='稍后';later.style.cssText='width:auto;padding:10px 14px;border:1px solid #68503a;border-radius:9px;background:transparent;color:#c5ac93;font-size:14px;';
    const close=()=>{try{localStorage.setItem('juzi_androidUpdateDismissed',JSON.stringify({version:metadata.versionCode,time:Date.now()}));}catch(error){}dialog.close();dialog.remove();};
    later.onclick=close;download.onclick=()=>setTimeout(close,0);
    dialog.addEventListener('cancel',event=>{event.preventDefault();close();});
    actions.append(download,later);dialog.append(title,text,actions);document.body.append(dialog);dialog.showModal();
  }
  async function check(manual=false){
    if(!manual&&Date.now()-lastCheck<5*60*1000)return;lastCheck=Date.now();
    const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),15000);
    try{
      const response=await fetch('downloads/android-update.json',{cache:'no-store',signal:controller.signal});
      if(!response.ok)throw new Error('update unavailable');
      const data=await response.json();if(!valid(data))throw new Error('invalid update');metadata=data;
      link.href=data.legacyDownloadUrl;link.textContent='更新客户端 · '+data.versionName;
      for(const anchor of document.querySelectorAll('a[href*="downloads/juzi-remote-"]'))anchor.href=data.legacyDownloadUrl;
      let dismissed={};try{dismissed=JSON.parse(localStorage.getItem('juzi_androidUpdateDismissed')||'{}');}catch(error){}
      if(manual||dismissed.version!==data.versionCode||Date.now()-dismissed.time>24*60*60*1000)show();
    }catch(error){link.textContent='重试检查客户端更新';link.removeAttribute('href');}
    finally{clearTimeout(timeout);}
  }
  link.onclick=event=>{event.preventDefault();metadata?show():check(true);};
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)check();});
  check();
})();
