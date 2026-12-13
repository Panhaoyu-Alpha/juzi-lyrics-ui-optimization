(function(){
 'use strict';
 function fmt(value){const t=Math.max(0,Number(value)||0);return String(Math.floor(t/60)).padStart(2,'0')+':'+String(Math.floor(t%60)).padStart(2,'0');}
 function parsePosition(value){const s=String(value).trim(),m=s.match(/^(\d{1,3}):(\d{1,2})(?:\.(\d{1,3}))?$/);if(m&&+m[2]<60)return +m[1]*60+(+m[2])+(m[3]?+m[3]/10**m[3].length:0);if(/^\d+(?:\.\d+)?$/.test(s)&&+s<=86400)return +s;return null;}
 const actions=new Set(['automatic','once','source','sources-refresh','version','state','delay','stop']);
 function valid(p,now=Date.now()){return p?.type==='kugou-remote-control'&&typeof p.payload?.id==='string'&&p.payload.id.length<=80&&Number.isFinite(p.payload.sentAt)&&Math.abs(now-p.payload.sentAt)<10000&&actions.has(p.payload.action);}
 window.JuziKugouRemoteLogic={fmt,parsePosition,valid};
 const host=window.JuziMediaHost;if(!host)return;
 if(!host.remote){
  const sync=window.JuziKugouSync;if(!sync)return;
  const transport=host.transport(),seen=new Set();let commandId='';
  function publish(){if(!transport.connected)return;const player=host.snapshot();transport.publish('',JSON.stringify({type:'kugou-remote-state',room:host.room(),sentAt:Date.now(),commandId,...sync.snapshot(),player:{title:player.title,artist:player.artist,position:player.time,playing:player.playing,available:player.available}}));}
  transport.on('connect',publish);
  transport.on('message',async(_,raw)=>{
   if(typeof raw!=='string'||raw.length>5000)return;let p;try{p=JSON.parse(raw);}catch{return;}
   if(!valid(p)||seen.has(p.payload.id))return;
   seen.add(p.payload.id);if(seen.size>400)seen.delete(seen.values().next().value);
   if(p.payload.action!=='state')await sync.remote(p.payload.action,p.payload);
   commandId=p.payload.id;publish();
  });
  const timer=setInterval(publish,700);window.addEventListener('pagehide',()=>{clearInterval(timer);transport.end();});return;
 }
 const remote=window.JuziRemoteHost;if(!remote)return;
 const lyric=document.querySelector('.rLyrics');if(!lyric)return;
 const style=document.createElement('style');style.textContent=`
 .rRecognition{width:100%;max-width:440px;padding:10px 12px;border:1px solid #393029;border-radius:13px;background:#1b1815;box-sizing:border-box}
 .rKgHeader{display:flex;align-items:center;gap:10px}.rKgHeader h3{font-size:15px;margin:0 auto 0 0;white-space:nowrap;color:#e8ded5}
 .rKgAuto{display:flex;align-items:center;gap:5px;font-size:13px;color:#b9ab9d;cursor:pointer}.rKgAuto input{width:19px;height:19px;accent-color:#f36b0a}
 .rKgOnce{min-height:38px;min-width:62px;border:1px solid #765037;border-radius:9px;background:#3b2c21;color:#ffe0c4;padding:6px 12px;font-size:14px;font-weight:650;cursor:pointer}
 .rKgMore{width:32px;height:32px;border:0;border-radius:50%;background:#29231e;color:#b6a18e;font-size:17px;cursor:pointer}
 .rKgDetails{padding-top:10px;margin-top:10px;border-top:1px solid #393029}.rRecognition [hidden]{display:none!important}
 .rKgHint{color:#aa9b8d;font-size:12px;line-height:1.55;margin:8px 0}.rKgSourceHead{display:flex;justify-content:space-between;align-items:center;gap:8px;margin:10px 0 6px;font-size:13px;color:#c6b6a8}
 .rKgSourceHead button{background:transparent;border:0;color:#e0b28b;min-height:34px;font:inherit;cursor:pointer}.rRecognition select,.rKgPosition{width:100%;min-height:42px;box-sizing:border-box;background:#211d19;color:#eee;border:1px solid #514235;border-radius:8px;padding:8px;font:inherit;font-size:14px}
 .rKgLocalAction{width:100%;min-height:40px;margin:8px 0;border:1px solid #5c4432;border-radius:8px;background:#2c231c;color:#e0bf9f;font:inherit;font-size:13px}
 .rKgVersion{margin:10px 0}.rKgVersion summary{font-size:13px;color:#dcb08c;cursor:pointer;padding:5px 0}.rKgClock{font-variant-numeric:tabular-nums;color:#dcb08c}
 .rRecognition input[type=range]{width:100%;accent-color:#f36b0a;min-height:30px}.rKgError{color:#ffb9a1;font-size:12px;line-height:1.4;margin:6px 0 0}.rKgError:empty{display:none}
 .rRecognition button:disabled,.rRecognition input:disabled,.rRecognition select:disabled{opacity:.45}.rRecognition :focus-visible{outline:2px solid #dfa06c;outline-offset:2px}
 `;document.head.append(style);
 const panel=document.createElement('section');panel.className='rRecognition';panel.setAttribute('aria-label','听歌识曲');
 panel.innerHTML=`<div class="rKgHeader"><h3>听歌识曲</h3><label class="rKgAuto">自动<input id="rKgAutomatic" type="checkbox" role="switch" aria-label="自动识曲"></label><button id="rKgOnce" class="rKgOnce" type="button" disabled>开始</button><button id="rKgMore" class="rKgMore" type="button" aria-label="展开识曲设置" aria-expanded="false" aria-controls="rKgDetails">${juziIcon('settings')}</button></div>
 <div id="rKgDetails" class="rKgDetails" hidden>
 <label class="rKgSourceHead" for="rKgCaptureMode">识曲声音来自</label><select id="rKgCaptureMode"><option value="host">主机收音</option><option value="local">这台手机收音</option></select>
 <button id="rKgLocal" class="rKgLocalAction" type="button">使用这台手机收音</button>
 <div id="rKgLocalInputs" hidden><select id="rKgInputKind" aria-label="本网页收音方式"><option value="microphone">麦克风 / 外接音频输入</option><option value="display">共享电脑 / 标签页声音</option></select><div class="rKgSourceHead"><label for="rKgLocalSource">本机音频输入</label><button id="rKgAllow" type="button">允许录音 / 刷新</button></div><select id="rKgLocalSource"><option value="default">系统默认音频输入</option></select><button id="rKgLocalStop" type="button" class="rKgLocalAction">停止本机收音</button><p class="rKgHint">手机收音，所选主机显示歌词。收音时保持亮屏；后台受系统限制。10秒音频会发送给酷狗识曲。</p></div>
 <p id="rKgStatus" class="rKgHint" role="status">正在读取识曲状态…</p>
 <div class="rKgSourceHead"><label for="rKgSource">主机音频来源</label><button id="rKgRefresh" type="button">刷新</button></div><select id="rKgSource" disabled><option value="default">系统默认音频输入</option></select>
 <details class="rKgVersion" id="rKgVersionPanel"><summary id="rKgVersionSummary">匹配版本 · 等待识别</summary><select id="rKgVersion" aria-label="歌词版本" disabled><option value="">识别后可选版本</option></select><p id="rKgVersionInfo" class="rKgHint">选择版本后自动同步。</p></details>
 <label class="rKgSourceHead" for="rKgDelay">所有歌曲统一延后 <output id="rKgDelayValue">0.0秒</output></label><input id="rKgDelay" type="range" min="0" max="10" step="0.1" value="0">
 <label class="rKgSourceHead" for="rKgPosition">直接校准到 <span id="rKgClock" class="rKgClock">00:00</span></label><input id="rKgPosition" class="rKgPosition" inputmode="decimal" placeholder="分:秒，如 01:25" aria-label="直接校准进度"><p class="rKgHint">输入后回车或移开即生效，也可使用原进度条和快进快退。</p>
 </div><p id="rKgNotice" class="rKgError" role="status"></p>`;
 lyric.before(panel);
 const $=id=>document.getElementById(id);let lastState=null,lastSeen=0,sourceSignature='',versionSignature='',noticeTimer=null,position=0,positionAt=performance.now(),playing=false,lastError='';
 function notice(message){$('rKgNotice').textContent=message;clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>$('rKgNotice').textContent='',3500);}
 function send(action,payload={}){if(!remote.transport.connected){notice('电脑未在线，请先连接播放器');return;}remote.send('kugou-remote-control',{id:crypto.randomUUID(),sentAt:Date.now(),action,...payload});}
 function currentPosition(){return Math.max(0,position+(playing?(performance.now()-positionAt)/1000:0));}
 function setPosition(value){position=value;positionAt=performance.now();remote.send('seek-position',{position:value});notice('已提交进度校准，后续识别保留微调');}
 $('rKgDelay').onchange=()=>send('delay',{seconds:Number($('rKgDelay').value)});
 const localAudio=window.JuziRemoteAudio;
 $('rKgAutomatic').onchange=()=>{if(localAudio?.snapshot().active)localAudio.automatic($('rKgAutomatic').checked).catch(e=>notice(e.message));else send('automatic',{enabled:$('rKgAutomatic').checked});};
 $('rKgOnce').onclick=()=>{
  const local=localAudio?.snapshot(),running=local?.active?(local.automatic||['recording','matching'].includes(local.phase)):(lastState?.automatic||['recording','matching'].includes(lastState?.phase)||lastState?.matching);
  if(running){if(local?.active)localAudio.stop();else send('stop');return;}
  if(local?.active)localAudio.once().catch(e=>notice(e.message));else send('once');
 };
 $('rKgMore').onclick=()=>{const expanded=$('rKgDetails').hidden;$('rKgDetails').hidden=!expanded;$('rKgMore').setAttribute('aria-expanded',String(expanded));$('rKgMore').setAttribute('aria-label',expanded?'收起识曲设置':'展开识曲设置');};
 $('rKgCaptureMode').onchange=()=>localAudio?.activate($('rKgCaptureMode').value==='local');
 $('rKgLocal').onclick=()=>{localAudio?.activate();localAudio?.authorize();};
 $('rKgAllow').onclick=()=>localAudio?.authorize();
 $('rKgInputKind').onchange=()=>localAudio?.kind($('rKgInputKind').value).catch(e=>notice(e.message));
 if(!navigator.mediaDevices?.getDisplayMedia){$('rKgInputKind').querySelector('[value=display]').hidden=true;$('rKgInputKind').querySelector('[value=display]').disabled=true;}
 $('rKgLocalSource').onchange=()=>localAudio?.source($('rKgLocalSource').value).catch(e=>notice(e.message));
 $('rKgLocalStop').onclick=()=>localAudio?.stop();
 $('rKgRefresh').onclick=()=>send('sources-refresh');
 $('rKgSource').onchange=()=>{const value=$('rKgSource').value;send('source',{deviceId:/^-?\d+$/.test(value)?Number(value):value});notice('正在切换音频来源');};
 $('rKgVersion').onchange=()=>{if($('rKgVersion').value){send('version',{versionId:$('rKgVersion').value});notice('正在切换版本并推算当前进度');}};
 let lastCommit='',lastCommitAt=0;
 function commitPosition(){
  const input=$('rKgPosition'),text=input.value.trim(),value=parsePosition(text);if(!text)return;
  if(value===null){input.setAttribute('aria-invalid','true');notice('请输入分:秒（如 01:25），或秒数');return;}
  input.removeAttribute('aria-invalid');if(text===lastCommit&&performance.now()-lastCommitAt<350)return;
  lastCommit=text;lastCommitAt=performance.now();setPosition(value);
 }
 $('rKgPosition').onchange=commitPosition;
 $('rKgPosition').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();commitPosition();}};
 function render(){
  const local=localAudio?.snapshot(),usingLocal=!!local?.active;
  const online=remote.transport.connected&&Date.now()-lastSeen<5000;const connected=online&&(usingLocal||lastState?.connected);
  const phase=usingLocal?local.phase:lastState?.phase,recognition=usingLocal?local.packet?.recognition:lastState?.recognition;
  const busy=['recording','matching'].includes(phase)||lastState?.matching;
  const error=usingLocal?(local.error||(phase==='error'?recognition?.message:'')):(phase==='error'?recognition?.message:'');if(error&&error!==lastError)notice(error);lastError=error||'';
  $('rKgAutomatic').disabled=!online;$('rKgOnce').disabled=!connected;$('rKgSource').disabled=!connected;$('rKgRefresh').disabled=!connected;
  $('rKgInputKind').value=local?.packet?.audio?.inputKind||'microphone';const sharing=$('rKgInputKind').value==='display';$('rKgLocalSource').hidden=sharing;$('rKgLocalSource').previousElementSibling.hidden=sharing;
  $('rKgCaptureMode').value=usingLocal?'local':'host';$('rKgLocalInputs').hidden=!usingLocal;$('rKgLocal').hidden=usingLocal;
  $('rKgSource').hidden=usingLocal;$('rKgSource').previousElementSibling.hidden=usingLocal;
  $('rKgAutomatic').checked=usingLocal?local.automatic:!!lastState?.automatic;
  const running=busy||(usingLocal?local.automatic:lastState?.automatic);$('rKgOnce').textContent=running?'停止':'开始';$('rKgOnce').setAttribute('aria-label',running?'停止收音识曲':'开始收音识曲');
  $('rKgClock').textContent=fmt(currentPosition());
  const canSeek=online&&Boolean(lastState?.player?.available);
  for(const id of ['rKgPosition','rKgDelay'])$(id).disabled=!canSeek;
  $('rKgStatus').textContent=usingLocal?(local.error||(!online?'请先连接显示歌词的主机':local.packet?.recognition?.message||'本机收音已就绪，点击一键识别')):!online?'等待预览设备回应；请确保主机播放器已打开':!connected?'主机在线，请在主机开启收音；也可改用这台手机收音':lastState.recognition?.phase==='error'?lastState.recognition.message:lastState.automatic?'主机自动识别已开启 · 约每 18 秒识别一次':'主机自动识别已关闭 · 仍可一键识别';
 }
 let localSources='';localAudio?.onChange(()=>{
  const snapshot=localAudio.snapshot(),devices=snapshot.packet?.audio?.devices||[],key=JSON.stringify(devices);
  if(key!==localSources){localSources=key;$('rKgLocalSource').replaceChildren();for(const d of devices.length?devices:[{id:'default',name:'系统默认音频输入'}]){const o=document.createElement('option');o.value=d.id;o.textContent=d.name;$('rKgLocalSource').append(o);}}
  $('rKgLocalSource').value=snapshot.packet?.audio?.selected?.id||'default';render();
 });
 remote.transport.on('message',(_,raw)=>{
  let state;try{state=JSON.parse(raw);}catch{return;}
  if(state.type==='timeUpdate'&&Number.isFinite(state.position)){position=state.position;positionAt=performance.now();playing=!!state.playing;return;}
  if(state.type!=='kugou-remote-state'||state.room!==remote.room()||!Number.isFinite(state.sentAt)||Math.abs(Date.now()-state.sentAt)>10000)return;
  lastState=state;lastSeen=Date.now();$('rKgAutomatic').checked=!!state.automatic;if(document.activeElement!==$('rKgDelay'))$('rKgDelay').value=Number(state.delay)||0;$('rKgDelayValue').textContent=(Number(state.delay)||0).toFixed(1)+'秒';
  if(Number.isFinite(state.player?.position)){position=state.player.position;positionAt=performance.now();playing=!!state.player.playing;}
  const devices=state.audio?.devices||[],sourceKey=JSON.stringify(devices);
  if(sourceKey!==sourceSignature){sourceSignature=sourceKey;$('rKgSource').replaceChildren();const defaults=document.createElement('option');defaults.value=state.audio?.kind==='browser'?'default':-1;defaults.textContent=state.audio?.kind==='browser'?'系统默认音频输入':'跟随 Windows 默认输出';$('rKgSource').append(defaults);for(const d of devices){if(d.id==='default')continue;const option=document.createElement('option');option.value=d.id;option.textContent=d.name;$('rKgSource').append(option);}}
  $('rKgSource').value=String(state.audio?.selected?.id??-1);
  const versions=state.versions||[],versionKey=JSON.stringify(versions);
  if(versionKey!==versionSignature){versionSignature=versionKey;$('rKgVersion').replaceChildren();for(const v of versions){const option=document.createElement('option');option.value=v.id;option.textContent=`${v.title} · ${v.artist} · ${v.album||'未标注专辑'} · ${v.approximate?'≈':''}${fmt(v.duration)} · ${v.local?'本地':'联网'}`;$('rKgVersion').append(option);}if(!versions.length){const option=document.createElement('option');option.textContent='识别后可选择版本';option.value='';$('rKgVersion').append(option);}}
  $('rKgVersion').value=state.selectedVersion||'';$('rKgVersion').disabled=!state.connected||!versions.length||state.matching;
  $('rKgVersionSummary').textContent=versions.length?`匹配版本 · ${versions.length} 个候选`:'匹配版本 · 等待识别';
  if(state.match)$('rKgVersionInfo').textContent=state.match+'。切换版本会补算当前时间，可继续校准。';
  render();
 });
 function request(){lastState=null;lastSeen=0;position=0;playing=false;render();if(remote.transport.connected)send('state');}
 remote.transport.on('connect',request);remote.transport.on('close',()=>{lastSeen=0;render();});
 const timer=setInterval(render,400);window.addEventListener('pagehide',()=>clearInterval(timer));request();
})();
