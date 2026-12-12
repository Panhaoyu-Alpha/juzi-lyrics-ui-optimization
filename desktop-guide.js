/* Desktop hosts get a clear first step after the existing splash animation. */
(function(){
 'use strict';
 const api=window.JuziMediaHost;
 function isDesktop(){
  const ua=navigator.userAgent;
  if(navigator.userAgentData?.mobile===true||/Android|iPhone|iPad|iPod|IEMobile|Opera Mini|JuziRemote\//i.test(ua))return false;
  if(/Macintosh/i.test(ua)&&navigator.maxTouchPoints>1)return false; // iPad desktop-site mode.
  return /Windows NT|Macintosh|X11|Linux/i.test(ua);
 }
 if(!api||api.remote||window.self!==window.top||!isDesktop())return;
 const desktopScreen=matchMedia('(min-width:900px) and (hover:hover) and (pointer:fine)');
 let shown=false,dialog=null;
 desktopScreen.addEventListener('change',()=>{if(!desktopScreen.matches&&dialog?.open)dialog.close();});
 function shortcutCorner(){
  const hint=document.createElement('aside');hint.className='desktopShortcutHint';hint.setAttribute('aria-label','电脑快捷键');
  hint.innerHTML='<span><kbd>空格</kbd> 播放 / 暂停</span><span><kbd>← →</kbd> 进退 0.5 秒</span><span><kbd>S</kbd> 搜索 <kbd>F</kbd> 全屏</span><button type="button" aria-label="关闭角落快捷键提示" title="关闭提示">×</button>';
  const label=document.createElement('label');label.className='desktopShortcutSetting';label.innerHTML='显示角落快捷键提示 <input id="desktopShortcutsToggle" type="checkbox">';
  const checkbox=label.querySelector('input');let enabled=true;try{enabled=localStorage.getItem('juzi_desktopShortcuts')!=='false';}catch{}
  function paint(value){enabled=value;hint.hidden=!value;checkbox.checked=value;try{localStorage.setItem('juzi_desktopShortcuts',String(value));}catch{}}
  hint.querySelector('button').onclick=()=>paint(false);checkbox.onchange=()=>paint(checkbox.checked);paint(enabled);document.body.append(hint);
  const settings=document.getElementById('settings');(settings?.querySelector('.jSettingsContent')||settings)?.append(label);
 }

 function show(){
  if(shown||!desktopScreen.matches)return;
  let pairing,qr;
  try{pairing=api.pairingInfo();qr=qrcode(0,'M');qr.addData(pairing.url);qr.make();}catch{return;}
  shown=true;
  dialog=document.createElement('dialog');dialog.className='desktopGuide';dialog.setAttribute('aria-labelledby','desktopGuideTitle');dialog.setAttribute('aria-describedby','desktopGuideIntro');
  dialog.innerHTML='<header class="dgHeader"><div><p class="dgEyebrow">开始使用</p><h2 id="desktopGuideTitle">大屏看歌词，手机来遥控</h2><p id="desktopGuideIntro">推荐先用手机扫码，选歌、调进度和现场操作更顺手。</p></div><button class="dgClose" type="button" aria-label="关闭操作引导" title="关闭">×</button></header><div class="dgColumns"><section class="dgPhone" aria-labelledby="dgPhoneTitle"><div class="dgSectionTitle"><h3 id="dgPhoneTitle">手机遥控</h3><span>推荐</span></div><div class="dgQRCode" aria-label="连接本机遥控器的二维码"></div><p class="dgScan">用手机扫一扫，即可连接这台播放器</p><p class="dgCode">设备码 <strong></strong></p><p class="dgHint">扫码不方便时，也可以在遥控入口输入设备码。<br>连接后，请保持这台电脑的网页打开。</p></section><section class="dgKeyboard" aria-labelledby="dgKeyboardTitle"><div class="dgSectionTitle"><h3 id="dgKeyboardTitle">也可以直接用键盘</h3><span class="dgSecondaryTag">电脑操作</span></div><div class="dgKeys" role="list" aria-label="电脑快捷键示意图"></div><details class="dgMore"><summary>其他快捷键与小提示</summary><p><kbd>C</kbd> 清空当前歌词；<kbd>Esc</kbd> 关闭当前面板或退出全屏。</p><p>输入框打字时不触发快捷键；<kbd>L</kbd> 只用于锁定，解锁请点屏幕上的锁图标。</p><p>歌词也能双击定位，锁定后仍可用。</p></details></section></div><footer class="dgFooter"><span>以后可点控制栏的“遥控”重新显示连接码</span><button type="button" class="dgContinue">进入播放器</button></footer>';
  const rows=[['空格','播放 / 暂停','dgSpace'],['←　→','后退 / 前进 0.5 秒','dgArrows'],['S','搜索歌曲'],['P','按歌手选歌'],['M','我的歌单'],['F','全屏显示'],['L','锁定控制栏']];
  const list=dialog.querySelector('.dgKeys');
  for(const [key,label,cls]of rows){const row=document.createElement('div');row.className='dgKey '+(cls||'');row.setAttribute('role','listitem');const cap=document.createElement('kbd'),text=document.createElement('span');cap.textContent=key;text.textContent=label;row.append(cap,text);list.append(row);}
  dialog.querySelector('.dgQRCode').innerHTML=qr.createSvgTag({cellSize:6,margin:24,scalable:true});
  dialog.querySelector('.dgCode strong').textContent=pairing.code;
  const previous=document.activeElement;
  function close(){dialog.close();if(previous?.isConnected)previous.focus?.();}
  dialog.querySelector('.dgClose').onclick=close;dialog.querySelector('.dgContinue').onclick=close;
  // The guide is explanatory: its key presses must not operate the player behind it.
  dialog.addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='Escape'){e.preventDefault();close();}});
  dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
  document.body.append(dialog);dialog.showModal();dialog.querySelector('.dgClose').focus();mountMusicAccount(dialog);
 }
 function mountMusicAccount(dialog){
  const music=window.JuziMusicOutput;if(!music?.accountAction)return;
  const keyboard=dialog.querySelector('.dgKeyboard');keyboard.classList.add('dgKeyboardBottom');dialog.querySelector('.dgColumns').before(keyboard);
  const card=document.createElement('section');card.className='dgMusic';card.innerHTML='<div class="dgSectionTitle"><h3>连接音乐平台</h3><span class="dgSecondaryTag">可选</span></div><div class="dgMusicQR"><img alt="音乐平台登录二维码" hidden><p class="dgMusicPlaceholder"></p></div><div class="dgPlatformTabs" role="group" aria-label="选择登录的音乐平台"></div><p class="dgMusicStatus" role="status" aria-live="polite"></p><div class="dgMusicButtons"><button type="button" data-account-action="retry">刷新二维码</button><button type="button" data-account-action="check">重试检查</button><button type="button" data-account-action="login">更换账号</button><button type="button" data-account-action="logout">退出账号</button></div><p class="dgHint">仅看歌词可以直接跳过，无需登录。<br>音乐平台登录与手机遥控连接相互独立。</p>';
  dialog.querySelector('.dgColumns').append(card);
  const names={kugou:'酷狗音乐',qq:'QQ音乐',netease:'网易云音乐'};let autoPlatform='',ownedLogin=false;
  for(const [id,name]of Object.entries(names)){const b=document.createElement('button');b.type='button';b.dataset.accountPlatform=id;b.textContent=name;b.onclick=()=>void music.accountAction('platform',id);card.querySelector('.dgPlatformTabs').append(b);}
  function startLogin(){const s=music.state();autoPlatform=s.platform;ownedLogin=true;void music.accountAction('login');}
  card.querySelector('[data-account-action=retry]').onclick=startLogin;
  card.querySelector('[data-account-action=login]').onclick=startLogin;
  card.querySelector('[data-account-action=check]').onclick=()=>void music.checkSession();
  card.querySelector('[data-account-action=logout]').onclick=()=>{autoPlatform='';void music.accountAction('logout');};
  function render(){
   if(!dialog.open)return;const s=music.state(),checking=s.sessionStatus==='checking'||s.sessionStatus==='saved',valid=s.connected&&s.sessionStatus==='valid',unknown=s.connected&&s.sessionStatus==='unknown';
   card.querySelectorAll('[data-account-platform]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.accountPlatform===s.platform)));
   const image=card.querySelector('img'),placeholder=card.querySelector('.dgMusicPlaceholder');image.hidden=!s.qrImage;placeholder.hidden=!!s.qrImage;
   if(s.qrImage&&image.getAttribute('src')!==s.qrImage)image.src=s.qrImage;
   if(!s.qrImage)placeholder.textContent=checking?'正在恢复登录…':valid?names[s.platform]+'已连接':unknown?'登录状态待确认':'正在准备登录二维码…';
   image.alt=names[s.platform]+'登录二维码';card.querySelector('.dgMusicStatus').textContent=s.status||'';
   card.querySelector('[data-account-action=retry]').hidden=valid||checking||unknown;
   card.querySelector('[data-account-action=check]').hidden=!unknown;
   card.querySelector('[data-account-action=login]').hidden=!s.connected;
   card.querySelector('[data-account-action=logout]').hidden=!s.connected;
   if(!s.connected&&!checking&&!s.qrImage&&autoPlatform!==s.platform){autoPlatform=s.platform;queueMicrotask(()=>{if(dialog.open&&music.state().platform===s.platform&&!music.state().connected)startLogin();});}
  }
  window.addEventListener('juzi-music-account-change',render);render();
  dialog.addEventListener('close',()=>{window.removeEventListener('juzi-music-account-change',render);if(ownedLogin)void music.accountAction('cancel-login');},{once:true});
 }
 function start(){
  shortcutCorner();
  const splash=document.getElementById('splash');
  if(!splash||getComputedStyle(splash).display==='none'){show();return;}
  const observer=new MutationObserver(()=>{if(getComputedStyle(splash).display==='none'){observer.disconnect();show();}});
  observer.observe(splash,{attributes:true,attributeFilter:['style','class','hidden']});
  window.addEventListener('pagehide',()=>observer.disconnect(),{once:true});
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})();
