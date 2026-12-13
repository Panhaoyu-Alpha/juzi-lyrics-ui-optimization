(function(){
 'use strict';
 const host=window.JuziMediaHost;if(!host||host.remote)return;
 const parent=document.getElementById('settings'),own=host.room(),key='juzi_hostLinks_v1_'+own,valid=id=>/^[A-Z0-9_-]{4,32}$/.test(id)&&id!==own;
 let saved={};try{saved=JSON.parse(localStorage.getItem(key)||'{}')||{};}catch{}
 let devices=(Array.isArray(saved.devices)?saved.devices:[]).filter(x=>typeof x?.id==='string'&&valid(x.id)).slice(0,11).map(x=>({id:x.id,name:String(x.name||'').slice(0,24)})),syncMode=saved.mode==='lyrics'?'lyrics':'full',lastSignature='',codeDialog=null;
 const section=document.createElement('section');section.className='screenLinks';section.innerHTML='<h3>主机互联</h3><p>两台设备都保留主机功能，歌曲和进度互相同步。</p><div class="screenLinkActions"><button type="button" data-screen-scan>扫码添加主机</button><button type="button" data-screen-code>显示本机码</button></div><details><summary>输入设备码</summary><form class="screenLinkForm"><input aria-label="另一台主机的设备码" placeholder="另一台主机的设备码" maxlength="32" autocomplete="off" spellcheck="false"><button type="submit">添加</button></form></details><p data-screen-notice role="status" aria-live="polite"></p><div class="screenLinkDevices"></div><label class="screenLinkMode">同步内容<select aria-label="主机互联同步内容"><option value="full">歌词、播放状态和进度</option><option value="lyrics">只同步歌曲与歌词</option></select></label><small>样式、背景和歌词提前量各自独立保存。声音只在开启音频输出的主机播放。</small>';
 const heading=parent.querySelector(':scope > .appleSettingsHeader,:scope > h2');if(heading)heading.after(section);else parent.prepend(section);
 const list=section.querySelector('.screenLinkDevices'),notice=section.querySelector('[data-screen-notice]'),select=section.querySelector('select');select.value=syncMode;
 function save(){try{localStorage.setItem(key,JSON.stringify({version:1,mode:syncMode,devices}));}catch{}}
 function connect(){host.linkScreens(devices.map(x=>x.id));save();render();}
 function add(raw){
  let id;try{id=window.JuziDeviceScan.parse(raw);}catch(e){notice.textContent=e.message;return;}
  if(!valid(id)){notice.textContent='请添加另一台主机，本机无需重复添加。';return;}
  if(devices.some(x=>x.id===id)){notice.textContent='这台主机已在列表中。';return;}
  if(devices.length>=11){notice.textContent='最多添加 11 台其它主机。';return;}
  devices.push({id,name:''});notice.textContent='已添加，正在同步；下次打开会自动重连。';connect();section.querySelector('input').value='';
 }
 function render(){
  if(list.contains(document.activeElement))return;
  const states=host.peerSnapshot(),signature=JSON.stringify([devices,states]);if(signature===lastSignature)return;lastSignature=signature;list.replaceChildren();
  for(const device of devices){const state=states.find(x=>x.id===device.id),row=document.createElement('div');row.className='screenLinkDevice';const name=document.createElement('input');name.value=device.name;name.placeholder=device.id;name.maxLength=24;name.setAttribute('aria-label','主机备注 '+device.id);name.onchange=()=>{device.name=name.value.trim().slice(0,24);save();};const status=document.createElement('small');status.textContent=state?.online?'已连接 · '+device.id:'等待主机 · '+device.id;const text=document.createElement('div');text.append(name,status);const remove=document.createElement('button');remove.type='button';remove.textContent='移除';remove.setAttribute('aria-label','移除主机 '+device.id);remove.onclick=()=>{host.unlinkScreen(device.id);devices=devices.filter(x=>x.id!==device.id);connect();};row.append(text,remove);list.append(row);}
 }
 function showCode(){
  if(!codeDialog){codeDialog=document.createElement('dialog');codeDialog.className='screenPairCode';codeDialog.setAttribute('aria-label','本机连接码');codeDialog.innerHTML='<header><h2>连接这台主机</h2><button type="button" aria-label="关闭本机连接码">'+juziIcon('close')+'</button></header><div data-code-image></div><strong></strong><p>在另一台主机的“设置 → 主机互联”里扫码添加。</p>';document.body.append(codeDialog);codeDialog.querySelector('button').onclick=()=>codeDialog.close();codeDialog.querySelector('strong').textContent=own;const qr=qrcode(0,'M');qr.addData(new URL('index.html?remote='+encodeURIComponent(own),location.href).href);qr.make();const count=qr.getModuleCount(),cell=Math.max(3,Math.floor(240/(count+8))),canvas=document.createElement('canvas');canvas.width=canvas.height=(count+8)*cell;const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.fillStyle='#000';for(let y=0;y<count;y++)for(let x=0;x<count;x++)if(qr.isDark(y,x))ctx.fillRect((x+4)*cell,(y+4)*cell,cell,cell);codeDialog.querySelector('[data-code-image]').append(canvas);}
  codeDialog.showModal();
 }
 section.querySelector('[data-screen-scan]').onclick=()=>window.JuziDeviceScan.open({title:'添加另一台主机',onResult:add});section.querySelector('[data-screen-code]').onclick=showCode;
 section.querySelector('form').onsubmit=e=>{e.preventDefault();add(section.querySelector('input').value);};select.onchange=()=>{syncMode=select.value==='lyrics'?'lyrics':'full';save();updateShared();if(syncMode==='full')host.requestSnapshot();else host.syncPlayback();notice.textContent=syncMode==='lyrics'?'只联动歌曲与歌词，播放进度各自控制。':'歌曲、播放状态和进度互相同步。';};
 let sharedOwner='',sharedMusic=null,pendingRoute=null;
 function source(){if(syncMode==='lyrics'||window.JuziMusicOutput?.enabled())return null;return host.peerSnapshot().find(x=>x.online&&x.musicOutput?.connected&&['music','accompany'].includes(x.musicOutput.mode));}
 function updateShared(){const owner=source();sharedOwner=owner?.id||'';sharedMusic=owner?.musicOutput||null;window.JuziMusicOutput?.setShared(sharedMusic,owner?data=>host.sendPeer(owner.id,data):null);}
 function routeTrack(song,options={}){
  const owner=source();if(!owner)return null;
  if(pendingRoute){pendingRoute.resolve(false);pendingRoute=null;}
  let resolve;const promise=new Promise(r=>resolve=r);pendingRoute={key:[song.title,song.artist].join('\n'),owner:owner.id,seen:false,resolve};
  const lines=options.lyrics,lrcText=Array.isArray(lines)?lines.map(x=>'['+String(Math.floor(x.t/60)).padStart(2,'0')+':'+(x.t%60).toFixed(3).padStart(6,'0')+']'+x.text).join('\n'):song.lrcText;
  host.sendPeer(owner.id,{type:'play-song',controllerId:options.controllerId||'host:'+own,payload:{...song,...(lrcText?{lrcText}:{})}});notice.textContent='请选好音频版本，发声主机准备完成后会一起切换。';return promise;
 }
 window.JuziScreenLinks={mode:()=>syncMode,add,routeTrack,sharedMusicState:()=>sharedMusic,
  peerState(id,data){
   updateShared();if(!pendingRoute||pendingRoute.owner!==id)return;
   if(data.musicOutput?.selection){pendingRoute.seen=true;return;}
   if([data.title,data.artist].join('\n')===pendingRoute.key){if([host.snapshot().title,host.snapshot().artist].join('\n')===pendingRoute.key){pendingRoute.resolve(true);pendingRoute=null;}}
   else if(pendingRoute.seen){pendingRoute.resolve(false);pendingRoute=null;}
  },
  peersChanged(ids){devices=ids.map(id=>devices.find(x=>x.id===id)||{id,name:''});save();render();updateShared();}};

 const existing=host.peerSnapshot().map(x=>x.id);for(const id of existing)if(valid(id)&&!devices.some(x=>x.id===id))devices.push({id,name:''});
 if(devices.length)connect();render();const timer=setInterval(()=>{render();if(sharedOwner&&!source())updateShared();if(pendingRoute&&!host.peerSnapshot().some(x=>x.id===pendingRoute.owner&&x.online)){pendingRoute.resolve(false);pendingRoute=null;notice.textContent='发声主机已断开，本次选歌未完成。';}},1000);window.addEventListener('pagehide',e=>{if(!e.persisted)clearInterval(timer);});
})();
