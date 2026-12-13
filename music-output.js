(function(){
 'use strict';
 const host=window.JuziMediaHost,L=window.JuziMusicLogic;if(!host||!L)return;
 const platformNames={kugou:'酷狗音乐',qq:'QQ音乐',netease:'网易云音乐'};let platform='kugou';try{const p=localStorage.getItem('juzi_outputPlatform');if(platformNames[p])platform=p;}catch{}
 const remote=host.remote,parent=document.getElementById(remote?'rSettingsPanel':'settings');if(!parent)return;
 const panel=document.createElement('section');panel.className='musicOutputPanel';panel.innerHTML='<h3>音乐与伴奏</h3><label class="musicPlatformSelect">音乐平台<select aria-label="音乐输出平台" data-music-platform><option value="kugou">酷狗音乐</option><option value="qq">QQ音乐</option><option value="netease">网易云音乐</option></select></label><div class="musicOutputAccount"><span>酷狗未连接</span><button type="button" data-music-action="login">连接酷狗</button></div><div class="musicAccountMemory"><label><input type="checkbox" data-music-remember checked>记住此设备</label><button type="button" data-music-action="logout" hidden>退出账号</button></div><div class="musicOutputModes" role="group" aria-label="音频输出"><button type="button" data-music-mode="music" aria-pressed="false">音乐输出</button><button type="button" data-music-mode="accompany" aria-pressed="false">伴奏输出</button></div><p class="musicOutputStatus" role="status" aria-live="polite">先连接酷狗，开启后跟随当前歌曲。</p><label class="musicOutputVersion" hidden>录音版本<select aria-label="音频录音版本"></select></label><div class="musicOutputActions"><button type="button" data-music-action="retry" hidden>重新匹配</button><button type="button" data-music-action="play" hidden>点此播放</button><button type="button" data-music-action="stop" hidden>关闭输出</button></div><div class="musicOutputLogin" hidden><img alt="酷狗账号登录二维码"><p>用酷狗 App 扫码并确认登录。账号信息不会发送给其他屏幕。</p><button type="button" data-music-action="cancel-login">收起二维码</button></div><p class="musicOutputFootnote">声音从当前主机输出，歌词可同步到其他屏幕。歌曲和伴奏以账号实际可用权限为准。</p>';
 const heading=parent.querySelector(':scope > .appleSettingsHeader, :scope > h2');if(heading)heading.after(panel);else parent.prepend(panel);
 let sharedState=null,sharedRoute=null;
 const select=panel.querySelector('.musicOutputVersion select'),statusEl=panel.querySelector('.musicOutputStatus');let currentUI={mode:'off',connected:false,versions:[],status:'先连接酷狗，开启后跟随当前歌曲。'};
 function paint(s){currentUI=sharedState||s||currentUI;const state=currentUI;panel.querySelector('[data-music-remember]').checked=state.rememberLogin!==false;panel.querySelector('[data-music-remember]').disabled=Boolean(state.offline);panel.querySelector('[data-music-action=logout]').hidden=!state.connected;panel.querySelector('[data-music-action=logout]').disabled=Boolean(state.offline);const uiPlatform=platformNames[state.platform]?state.platform:platform;panel.querySelector('[data-music-platform]').value=uiPlatform;panel.querySelector('[data-music-platform]').disabled=Boolean(state.offline);panel.querySelector('.musicOutputLogin p').textContent=(uiPlatform==='qq'?'用手机 QQ（QQ音乐对应账号）扫码并确认。':'用'+platformNames[uiPlatform]+' App 扫码并确认。')+'账号信息不会发送给其他屏幕。';panel.querySelector('.musicOutputAccount span').textContent=platformNames[uiPlatform]+(state.connected?'已连接':'未连接');panel.querySelector('[data-music-action=login]').textContent=state.connected?'更换账号':'连接'+platformNames[uiPlatform];panel.querySelectorAll('[data-music-mode]').forEach(b=>{b.setAttribute('aria-pressed',String(b.dataset.musicMode===state.mode));b.disabled=!state.connected||state.sessionStatus==='checking'||state.offline||(b.dataset.musicMode==='accompany'&&uiPlatform!=='kugou');});statusEl.textContent=(state.status||'').replaceAll('酷狗 App',uiPlatform==='qq'?'手机 QQ':platformNames[uiPlatform]+' App').replaceAll('酷狗',uiPlatform==='kugou'?'酷狗':platformNames[uiPlatform]);const rows=state.versions||[],signature=JSON.stringify(rows);if(select.dataset.signature!==signature){select.replaceChildren();for(const item of rows){const option=new Option(item.title+' · '+item.artist+' · '+(item.album||'未标专辑')+' · '+Math.floor(item.duration/60)+':'+String(Math.round(item.duration%60)).padStart(2,'0'),item.hash);select.add(option);}select.dataset.signature=signature;}select.value=state.selected||'';select.disabled=state.offline||state.mode==='off';panel.querySelector('.musicOutputVersion').hidden=!rows.length;panel.querySelector('[data-music-action=retry]').hidden=state.mode==='off';panel.querySelector('[data-music-action=stop]').hidden=state.mode==='off'&&!state.ownsAudio;panel.querySelector('[data-music-action=play]').hidden=!state.needsPlay;const login=panel.querySelector('.musicOutputLogin');login.hidden=!state.qrImage;if(state.qrImage&&login.querySelector('img').src!==state.qrImage)login.querySelector('img').src=state.qrImage;renderPicker(state.selection);}
 function action(type,value){if(!remote&&sharedRoute){sharedRoute({type:'music-output',payload:{action:type,value,controllerId:clientId}});return;}if(remote){window.JuziRemoteHost?.send('music-output',{action:type,value,controllerId:clientId});return;}void run(type,value,clientId);}
 panel.querySelector('[data-music-platform]').onchange=e=>action('platform',e.target.value);panel.querySelector('[data-music-remember]').onchange=e=>action('remember',e.target.checked);
 panel.querySelectorAll('[data-music-mode]').forEach(b=>b.onclick=()=>action('mode',currentUI.mode===b.dataset.musicMode?'off':b.dataset.musicMode));panel.querySelectorAll('[data-music-action]').forEach(b=>b.onclick=()=>action(b.dataset.musicAction));select.onchange=()=>action('version',select.value);

 const clientId=remote?getControllerId():'host:'+host.room();let choiceDialog=null,choiceId='',choiceReturnFocus=null;
 function getControllerId(){if(window.JuziRemoteControllerId)return window.JuziRemoteControllerId;let id;try{id=sessionStorage.getItem('juzi_remoteController_v1');}catch{}if(!id)id='remote-'+crypto.randomUUID();try{sessionStorage.setItem('juzi_remoteController_v1',id);}catch{}return window.JuziRemoteControllerId=id;}
 function renderPicker(selection){
  if(!selection||selection.owner!==clientId){if(choiceDialog?.open){choiceDialog.close();choiceReturnFocus?.focus?.();}choiceId='';return;}
  if(!choiceDialog){
   choiceDialog=document.createElement('dialog');choiceDialog.className='musicVersionPicker';choiceDialog.setAttribute('aria-label','选择音频版本');
   choiceDialog.innerHTML='<header><div><small>音频版本</small><h2></h2></div><button type="button" data-choice-close aria-label="取消选择音频版本">'+juziIcon('close')+'</button></header><p class="musicChoiceStatus" role="status" aria-live="polite"></p><div class="musicChoiceRows"></div><p class="musicChoiceHint">选好版本，音频与歌词加载完成后一起播放。</p>';
   document.body.append(choiceDialog);choiceDialog.querySelector('[data-choice-close]').onclick=()=>action('cancel-choice',{id:choiceId});
   choiceDialog.addEventListener('cancel',e=>{e.preventDefault();action('cancel-choice',{id:choiceId});});
  }
  choiceId=selection.id;choiceDialog.querySelector('h2').textContent=selection.title||'请选择版本';choiceDialog.querySelector('.musicChoiceStatus').textContent=selection.error||selection.message||'';
  const list=choiceDialog.querySelector('.musicChoiceRows'),signature=JSON.stringify([selection.id,selection.rows,selection.busy]);
  if(list.dataset.signature!==signature){list.replaceChildren();for(const item of selection.rows||[]){const b=document.createElement('button');b.type='button';b.dataset.choiceHash=item.hash;b.disabled=Boolean(selection.busy);const title=document.createElement('strong'),meta=document.createElement('span');title.textContent=item.title+' · '+item.artist;meta.textContent=[item.album||'未标专辑',Math.floor(item.duration/60)+':'+String(Math.round(item.duration%60)).padStart(2,'0'),item.reliable?'推荐版本':'请核对版本'].join(' · ');b.append(title,meta);b.onclick=()=>action('choose',{id:choiceId,hash:item.hash});list.append(b);}list.dataset.signature=signature;}
  if(!choiceDialog.open){choiceReturnFocus=document.activeElement;choiceDialog.showModal();}
 }
 if(remote){const group=window.JuziRemoteHost?.transport;if(!group)return;const update=rows=>{const primary=rows.find(x=>x.primary);paint({...primary?.musicOutput,offline:!primary?.online,status:primary?.online?(primary.musicOutput?.status||'当前主机暂未提供音频输出状态'):'等待当前主机连接'});};group.on('change',update);update(group.snapshot());return;}
 const apiEndpoint=location.hostname==='juzi-lyrics-studio.pages.dev'||location.hostname.endsWith('.juzi-lyrics-studio.pages.dev')?'https://juzi-lyrics.pages.dev/api/music/kugou':'/api/music/kugou';
 let cookieKey=platform==='kugou'?'juzi_kugouOutputSession_v1':'juzi_'+platform+'OutputSession_v1';let cookies={};const sessions=window.JuziMusicSessions.store;function readCookies(){cookies=sessions.load(platform);}readCookies();
 const modeKey=()=> 'juzi_outputMode_v1_'+platform;
 function saveMode(){try{localStorage.setItem(modeKey(),mode);}catch{}}
 function restoreMode(){
   try{const last=localStorage.getItem(modeKey());if(connected()&&(last==='music'||(platform==='kugou'&&last==='accompany')))mode=last;}catch{}
 }
 let mode='off',message='先连接酷狗，开启后跟随当前歌曲。',versions=[],selected='',owned=false,loading=false,needsPlay=false,qrImage='',qrKey='',loginTimer=0,loginEpoch=0,generation=0,controller=null,trackKey='',internalTrackChange=false;
 let sessionStatus='saved',checkTask=null;const connected=()=>!!cookies.token&&!!cookies.userid;sessionStatus=connected()?'saved':'unconnected';
 restoreMode();
 function mergeCookie(items,allowAccount=false){for(const entry of items||[]){const pair=String(entry).split(';')[0],at=pair.indexOf('=');if(at<1)continue;const key=pair.slice(0,at);if(['token','userid'].includes(key)&&!allowAccount)continue;if(!['token','userid','dfid','mid','guid','__csrf'].includes(key)&&!key.startsWith('KUGOU_API_'))continue;cookies[key]=pair.slice(at+1);}sessions.save(platform,cookies,{newLogin:allowAccount});if(allowAccount&&connected())sessionStatus='valid';}
 async function call(operation,params={},signal){
   const requestKey=cookieKey,requestEpoch=loginEpoch,endpoint=apiEndpoint.replace(/kugou$/,'')+platform;
  const timed=new AbortController();let expired=false;const cancel=()=>timed.abort();signal?.addEventListener('abort',cancel,{once:true});if(signal?.aborted)cancel();const timer=setTimeout(()=>{expired=true;timed.abort();},20000);
  try{const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({operation,params:{...params,cookie:Object.entries(cookies).map(([k,v])=>k+'='+v).join('; ')}}),signal:timed.signal});let result;try{result=await response.json();}catch{throw new Error('音乐服务暂时不可用，请重试');}if(!response.ok||result.error)throw Object.assign(new Error(result.error||'音乐服务请求未完成'),{status:response.status});const body=result.body||result;if(requestKey===cookieKey&&requestEpoch===loginEpoch)mergeCookie(result.cookie,operation==='qrCheck'&&Number(body.data?.status)===4);return body;}
  catch(e){if(expired)throw new Error('音乐服务请求超时，请重试');throw e;}finally{clearTimeout(timer);signal?.removeEventListener('abort',cancel);}
 }

 function state(){return {mode,platform,connected:connected(),sessionStatus,rememberLogin:sessions.remember(platform),status:(message||'').replaceAll('酷狗 App',platform==='qq'?'手机 QQ':platformNames[platform]+' App').replaceAll('酷狗',platform==='kugou'?'酷狗':platformNames[platform]),versions:versions.slice(0,24),selected,needsPlay,qrImage,ownsAudio:owned,selection:pendingSelection?{id:pendingSelection.id,owner:pendingSelection.owner,title:pendingSelection.song.title,rows:versions.slice(0,24),busy:pendingSelection.busy,message:pendingSelection.message,error:pendingSelection.error}:null};}
 function publish(text){if(text!==undefined)message=text;paint(state());publishPlayerState(true);window.dispatchEvent(new CustomEvent('juzi-music-account-change'));}

 function invalidateAccount(){mode='off';saveMode();sessions.clear(platform);cookies={};sessionStatus='expired';}
 function checkSession(){
  const checkKey=cookieKey,checkEpoch=loginEpoch;
  if(checkTask?.key===checkKey&&checkTask.epoch===checkEpoch)return checkTask.promise;
  if(!connected()){sessionStatus=sessionStatus==='expired'?'expired':'unconnected';publish();return Promise.resolve(false);}
  sessionStatus='checking';publish('正在恢复'+platformNames[platform]+'登录…');
  const task={key:checkKey,epoch:checkEpoch};checkTask=task;
  task.promise=(async()=>{try{
   const result=await call('sessionCheck');if(checkKey!==cookieKey||checkEpoch!==loginEpoch)return null;
   if(result.authenticated===false){invalidateAccount();publish('登录已失效，请重新连接'+platformNames[platform]+'。');return false;}
   if(result.authenticated!==true)throw new Error('登录状态暂未确认');
   sessionStatus='valid';publish('已恢复'+platformNames[platform]+'登录，按需开启输出。');return true;
  }catch(e){if(checkKey!==cookieKey||checkEpoch!==loginEpoch)return null;
   if(e.status===401){invalidateAccount();publish('登录已失效，请重新连接。');return false;}
   sessionStatus='unknown';publish('暂时无法确认登录状态，已保留账号；可重试检查或更换账号。');return null;
  }finally{if(checkTask===task)checkTask=null;}})();return task.promise;
 }
 function cancelPending(){generation++;controller?.abort();controller=null;loading=false;}
 function detach(resume=false){if(!owned)return;const t=audio.currentTime||0,playing=!audio.paused;owned=false;audio.pause();audio.removeAttribute('src');audio.load();virtTime=t;stopVirt();if(resume&&playing)startVirt();updateUI();}
 function stop(){cancelPending();mode='off';saveMode();versions=[];selected='';needsPlay=false;detach(true);publish('音频输出已关闭，继续使用手动歌词。');}
 function cancelLogin(){loginEpoch++;clearTimeout(loginTimer);loginTimer=0;qrKey='';qrImage='';publish();}
 async function login(){cancelLogin();const epoch=loginEpoch;publish('正在生成酷狗登录二维码…');try{await call('register');if(epoch!==loginEpoch)return;const key=await call('qrKey');if(epoch!==loginEpoch)return;qrKey=key.data?.qrcode||'';if(!qrKey)throw new Error('未取得酷狗授权二维码，请重试');let image=key.data?.qrcode_img;
 if(!image&&platform==='kugou'&&window.qrcode){
   const matrix=qrcode(0,'M');
   matrix.addData('https://h5.kugou.com/apps/loginQRCode/html/index.html?qrcode='+encodeURIComponent(qrKey));
   matrix.make();image=matrix.createDataURL(6,24);
 }
 if(!image&&key.data?.qrcode_url&&window.qrcode){const raw=key.data.qrcode_url,url=new URL(raw);if(url.protocol!=='https:'||url.hostname!=='music.163.com')throw new Error('授权二维码地址不正确');const matrix=qrcode(0,'M');matrix.addData(raw);matrix.make();const count=matrix.getModuleCount(),cell=5,canvas=document.createElement('canvas');canvas.width=canvas.height=(count+8)*cell;const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.fillStyle='#000';for(let y=0;y<count;y++)for(let x=0;x<count;x++)if(matrix.isDark(y,x))ctx.fillRect((x+4)*cell,(y+4)*cell,cell,cell);image=canvas.toDataURL('image/png');}if(!image&&window.QRCode){const holder=document.createElement('div');new QRCode(holder,{text:'https://h5.kugou.com/apps/loginQRCode/html/index.html?qrcode='+encodeURIComponent(qrKey),width:256,height:256});image=holder.querySelector('canvas')?.toDataURL('image/png');}if(epoch!==loginEpoch)return;if(typeof image!=='string'||!/^data:image\/(png|jpeg|gif|webp|svg\+xml);base64,/.test(image)||image.length>200000)throw new Error('授权二维码生成失败，请重试');qrImage=image;publish('用酷狗 App 扫码，确认连接此主机。');const started=Date.now();async function poll(){if(epoch!==loginEpoch)return;try{const check=await call('qrCheck',{key:qrKey});if(epoch!==loginEpoch)return;const value=Number(check.data?.status);if(value===4&&connected()){qrImage='';qrKey='';publish('酷狗已连接，可以开启音乐或伴奏输出。');return;}if(value===0||Date.now()-started>150000){qrImage='';publish('二维码已过期，请重新连接酷狗。');return;}publish(value===2?'已扫码，请在酷狗 App 确认。':'等待酷狗 App 扫码…');}catch{if(epoch!==loginEpoch)return;publish('授权状态查询暂未完成，正在重试…');}if(epoch===loginEpoch)loginTimer=setTimeout(poll,2300);}loginTimer=setTimeout(poll,1800);}catch(e){if(epoch===loginEpoch)publish(e.message);}}
 const keyOf=track=>[track.title,track.artist].join('\u0000');
 async function lyricsFor(item,signal){try{if(platform!=='kugou'){const result=await call('lyrics',{id:item.hash},signal);const lines=host.parseLyrics(result.decodeContent||'');return lines.length>1?lines:null;}const found=await call('lyricsSearch',{hash:item.hash,album_audio_id:item.mixId,keywords:item.artist+' - '+item.title,duration:item.duration*1000},signal);const matches=(found.candidates||[]).filter(x=>L.base(x.song)===L.base(item.title)&&L.norm(x.singer)===L.norm(item.artist)&&Math.abs(Number(x.duration)/1000-item.duration)<8).sort((a,b)=>Math.abs(a.duration/1000-item.duration)-Math.abs(b.duration/1000-item.duration));if(!matches.length)return null;const lyric=await call('lyrics',{id:matches[0].id,accesskey:matches[0].accesskey},signal);const text=lyric.decodeContent;if(typeof text!=='string')return null;const lines=host.parseLyrics(text);return lines.length>1?lines:null;}catch(e){if(e.name==='AbortError')throw e;return null;}}

 let pendingSelection=null,preparedAudio=null,selectionCounter=0;
 function disposePrepared(){if(!preparedAudio)return;preparedAudio.pause();preparedAudio.removeAttribute('src');preparedAudio.load();preparedAudio=null;}
 function finishRequest(ok){const previous=pendingSelection;pendingSelection=null;if(previous)previous.resolve(ok);publish();}
 function cancelRequest(text){cancelPending();disposePrepared();if(pendingSelection)finishRequest(false);if(text)publish(text);}
 function waitReady(element,signal){return new Promise((resolve,reject)=>{
  let timer,doneYet=false;const done=error=>{if(doneYet)return;doneYet=true;clearTimeout(timer);element.removeEventListener('canplay',ready);element.removeEventListener('error',failed);signal.removeEventListener('abort',aborted);error?reject(error):resolve();},ready=()=>done(),failed=()=>done(new Error('这个版本暂时无法播放，请选择其他版本')),aborted=()=>done(new DOMException('Aborted','AbortError'));
  element.addEventListener('canplay',ready);element.addEventListener('error',failed);signal.addEventListener('abort',aborted,{once:true});timer=setTimeout(()=>done(new Error('音频加载超时，请重试或选择其他版本')),20000);if(signal.aborted)aborted();else if(element.readyState>=3)ready();
 });}
 function requestTrack(song,options={}){
  cancelRequest();if(mode==='off'||!connected())return Promise.resolve(false);
  let resolve;const result=new Promise(r=>resolve=r);const p=pendingSelection={id:'choice-'+Date.now().toString(36)+'-'+(++selectionCounter),owner:options.controllerId||clientId,song:{...song},options:{...options},resolve,busy:true,error:'',message:'正在搜索可播放的录音版本…'};
  versions=[];selected='';needsPlay=false;publish(p.message);
  const serial=generation;controller=new AbortController();loading=true;
  (async()=>{try{
   const response=await call('search',{keywords:[song.artist,song.title].filter(Boolean).join(' ')},controller.signal);
   if(serial!==generation||pendingSelection!==p)return;
   versions=L.rank(L.mapRows(response.data?.lists||[]),{...song,duration:Number(options.duration)||Number(song.duration)||0}).slice(0,24);
   p.busy=false;p.message=versions.length?'请选择要播放的版本':'没有找到可播放的版本，请取消后重选歌曲';publish(p.message);
  }catch(e){if(serial===generation&&pendingSelection===p&&e.name!=='AbortError'){p.busy=false;p.error=e.message||'版本搜索失败，请稍后重试';publish(p.error);}}
   finally{if(serial===generation){loading=false;controller=null;}}
  })();return result;
 }
 async function choose(hash,id,owner){
  const p=pendingSelection,item=versions.find(v=>v.hash===hash);
  if(!p||p.id!==id||p.owner!==owner||!item||mode==='off'||p.busy)return;
  cancelPending();disposePrepared();const serial=generation,sourceMode=mode;controller=new AbortController();const signal=controller.signal,valid=()=>serial===generation&&pendingSelection===p&&mode===sourceMode;
  p.busy=true;p.error='';p.message='正在准备音频与对应歌词…';loading=true;selected=hash;publish(p.message);
  try{
   let recording=item;
   if(mode==='accompany'){
    const result=await call('accompany',{hash:item.hash,mixId:item.mixId,fileName:item.label||item.artist+' - '+item.title},signal);if(!valid())return;
    const data=result.data;if(!data||!(/^[a-f0-9]{32}$/i.test(data.hash||''))||Number(result.status)!==1)throw new Error('这个版本暂无可用伴奏，请选择其他版本');
    if(L.base(data.songname)!==L.base(item.title)||L.norm(data.singername)!==L.norm(item.artist))throw new Error('伴奏信息与所选歌曲不一致，已停止加载');
    if(/mkv/i.test(data.extname||''))throw new Error('此伴奏是双音轨文件，请更换版本');
    recording={...item,hash:data.hash,title:String(data.songname).trim(),duration:Number(data.duration)/1000||item.duration,albumId:'',mixId:''};
   }
   let result={};try{result=await call('url',{hash:recording.hash,album_id:recording.albumId,album_audio_id:recording.mixId},signal);}catch(e){if(e.name==='AbortError'||!valid())throw e;}
   if(!valid())return;let sources=L.musicUrls(result);
   if(!sources.length){result=await call('urlAuth',{hash:recording.hash,album_id:recording.albumId,album_audio_id:recording.mixId},signal);if(!valid())return;sources=L.musicUrls(result);}
   sources=sources.filter(x=>!x.multitrack);if(!sources.length)throw new Error('此版本没有返回可播音频，请检查账号权限或选择其他版本');
   const sameTitle=/[（(]\s*m\s*[）)]/i.test(p.song.title);
   const matched=sameTitle?null:await lyricsFor(recording,signal);if(!valid())return;
   const fallback=Array.isArray(p.options.lyrics)?p.options.lyrics:await loadLocalLRC(p.song);if(!valid())return;
   const lines=matched||fallback;if(!lines.length)throw new Error('未取得这首歌的歌词，请选择其他版本或检查歌词库');
   const element=preparedAudio=new Audio();element.preload='auto';let ready=false,lastError;
   for(const source of sources){if(!valid())return;element.src=source.url;const waiting=waitReady(element,signal);element.load();try{await waiting;ready=true;break;}catch(e){if(e.name==='AbortError')throw e;lastError=e;}}
   if(!ready)throw lastError||new Error('音频尚未准备好，请更换版本');if(!valid())return;
   if(!Number.isFinite(element.duration)||element.duration<=0)throw new Error('未能取得有效音频时长，请选择其他版本');
   if(recording.duration>40&&element.duration<recording.duration-Math.max(8,recording.duration*.05))throw new Error('返回的音频只有片段，未作为完整歌曲播放，请选择其他版本');
   const duration=element.duration,start=Math.min(Math.max(0,Number(p.options.startAt)||0),Math.max(0,duration-.1));element.currentTime=start;
   window.JuziFolia?.stop();window.JuziAudioSync?.setEnabled(false);window.JuziKugouSync?.setEnabled(false);
   owned=false;internalTrackChange=true;
   try{await setLocalTrack(p.song,{...p.options,musicOutput:true,lyrics:lines,duration});}finally{internalTrackChange=false;}
   if(!valid())return;
   element.dataset.provider=platformNames[platform]+(mode==='accompany'?' · 伴奏':' · 原曲');host.adoptAudio(element);preparedAudio=null;owned=true;bindOutputAudio(element);trackKey=keyOf(p.song);needsPlay=false;revealLyrics();updateUI();
   try{await element.play();if(!valid())return;keepScreenOn();message=(mode==='music'?'音乐':'伴奏')+'输出中 · '+(item.album||item.title)+(matched?' · 已匹配对应歌词':' · 使用当前歌词');}
   catch(e){if(!valid())return;needsPlay=true;message='音频与歌词已准备好，请在发声主机点一次播放开启声音。';}
   finishRequest(true);host.syncPlayback();
  }catch(e){if(valid()&&e.name!=='AbortError'){disposePrepared();p.busy=false;p.error=e.message||'音频准备失败，请选择其他版本';publish(p.error);}}
  finally{if(serial===generation){loading=false;controller=null;}}
 }
 async function search(owner=clientId,hash){
  const snapshot=host.snapshot();if(!snapshot.title){publish('开启后正常选择一首歌，再选择音频版本。');return;}
  const lyrics=current.lyrics.map(x=>({...x}));const promise=requestTrack({title:snapshot.title,artist:snapshot.artist,duration:getDuration()},{lyrics,startAt:snapshot.playing?snapshot.time:0,controllerId:owner});
  return promise;
 }
 async function run(type,value,owner=clientId){
  if(type==='platform'){if(!platformNames[value]||value===platform)return;cancelLogin();cancelRequest();platform=value;cookieKey=platform==='kugou'?'juzi_kugouOutputSession_v1':'juzi_'+platform+'OutputSession_v1';readCookies();sessionStatus=connected()?'saved':'unconnected';try{localStorage.setItem('juzi_outputPlatform',platform);}catch{}mode='off';restoreMode();versions=[];selected='';publish('已选择'+platformNames[platform]+'。'+(owned?'当前音频继续播放；':'')+(connected()?'已恢复保存的账号。':'连接账号后可开启输出。'));return checkSession();}
  if(type==='remember'){const saved=sessions.setRemember(platform,!!value,cookies);publish(value?(saved?'已记住当前设备，登录失效前可自动恢复。':'浏览器暂未允许保存，当前连接仍可使用。'):'已取消长期记忆，当前页面仍可使用。');return;}if(type==='logout'){cancelLogin();cancelRequest();if(mode!=='off')stop();sessions.clear(platform);cookies={};sessionStatus='unconnected';publish('已退出'+platformNames[platform]+'，此设备上的登录记忆已清除。');return;}if(type==='check-session')return checkSession();if(type==='login'){if(connected()){cancelRequest();if(mode!=='off')stop();sessions.clear(platform);delete cookies.token;delete cookies.userid;sessionStatus='unconnected';}return login();}if(type==='cancel-login')return cancelLogin();
  if(type==='mode'){
   if(value==='off'){cancelRequest();return stop();}if(!['music','accompany'].includes(value))return;if(value==='accompany'&&platform!=='kugou'){publish('当前平台暂不提供已验证的独立伴奏输出。');return;}if(!connected()){publish('请先连接酷狗账号。');return;}
   cancelRequest();mode=value;saveMode();return search(owner);
  }
  if(type==='stop'){cancelRequest();return stop();}
  if(type==='retry'&&mode!=='off')return search(owner);
  if(type==='version'&&mode!=='off')return search(owner);
  if(type==='choose')return choose(value?.hash,value?.id,owner);
  if(type==='cancel-choice'&&pendingSelection?.id===value?.id&&pendingSelection.owner===owner){cancelRequest('已取消版本选择，保留原来的歌曲。');return;}
  if(type==='play'&&owned){try{await audio.play();needsPlay=false;keepScreenOn();publish('音频输出中 · 歌词跟随实际播放进度');host.syncPlayback();}catch{publish('未能播放，请在发声主机点击播放');}}
 }
 function bindOutputAudio(element){
  for(const type of ['play','pause','seeked','ended'])element.addEventListener(type,()=>{if(audio!==element||!owned)return;if(type==='play')needsPlay=false;if(type==='seeked'){revealLyrics();updateUI();}publish(type==='ended'?'音频播放结束':undefined);host.syncPlayback();});
  element.addEventListener('error',()=>{if(audio===element&&owned&&!loading)publish('音频连接中断，请重新选择版本');});
 }
 bindOutputAudio(audio);
 window.JuziMusicOutput={state,action,outputState:()=>sharedState||state(),
  playCurrent(){
    if(sharedRoute||mode==='off'||!connected()||owned||hasAudio()||!current.title||window.JuziFolia?.active)return false;
    if(!pendingSelection)void search();
    return true;
  },accountAction:(type,value)=>run(type,value,clientId),checkSession,ownsAudio:()=>owned,enabled:()=>mode!=='off'&&connected(),requestTrack,
  setShared(value,send){sharedState=value;sharedRoute=send;paint(value||state());panel.querySelector('.musicOutputFootnote').textContent=value?'声音由已连接的发声主机输出。这里的操作会发送给该主机，账号凭证不会传输。':'声音从当前主机输出，歌词可同步到其他屏幕。歌曲和伴奏以账号实际可用权限为准。';},
  remote(data){if(data?.type!=='music-output')return false;if(sharedRoute){sharedRoute(data);return true;}void run(data.payload?.action,data.payload?.value,data.payload?.controllerId||data.controllerId||clientId);return true;},
  beforeTrackChange(options){if(options?.musicOutput||internalTrackChange)return;cancelRequest();owned=false;versions=[];selected='';needsPlay=false;trackKey='';},
  trackChanged(){if(!internalTrackChange)publish();},stop(){cancelRequest();stop();}};
 window.addEventListener('pagehide',()=>{cancelLogin();cancelRequest();if(owned)audio.pause();},{once:true});publish(connected()?'已找到保存的音乐账号，正在恢复…':undefined);if(connected())void checkSession();
})();
