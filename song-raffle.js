(function(){
 'use strict';
 const remote=window.JuziMediaHost.remote,$=id=>document.getElementById(id),key=s=>s.title+'\n'+s.artist;
 const fresh=()=>({lists:[{id:'default',name:'默认歌单',songs:null}],ranges:['default'],used:[],batch:[],target:1,result:null,rolling:false,revision:0});
 let state=fresh(),timer=null,edit='default',lastSavedBatch='',onlineToken=0,requestId=0;
 if(!remote){try{const s=JSON.parse(localStorage.getItem('juzi_raffleStudio_v1')||'null');if(s&&Array.isArray(s.lists)&&s.lists.length)state={...fresh(),...s,rolling:false};}catch(e){}}
 const shell=remote?$('rLuckyPanel'):$('luckyOverlay');
 if(!shell)return;
 if(remote){const legacy=document.createElement('div');legacy.hidden=true;while(shell.firstChild)legacy.append(shell.firstChild);shell.append(legacy);}
 const ui=document.createElement('section');ui.className='raffleStudio';ui.innerHTML=`<header class="raffleHeader"><div><small>歌曲抽奖</small><h2>挑选范围，抽出下一首</h2></div><button data-action="close" aria-label="关闭歌单抽奖">关闭</button></header>
 <p class="raffleNotice" role="status"></p><div class="raffleLayout"><section class="raffleManage"><h3>歌单与抽奖范围</h3><div class="raffleCreate"><input data-field="name" aria-label="新歌单名称" placeholder="新歌单名称" maxlength="40"><button data-action="create">新建</button></div><div data-slot="ranges"></div><div class="raffleEdit"><label>编辑歌单 <select data-field="edit" aria-label="编辑歌单"></select></label><input data-field="rename" aria-label="修改歌单名称" maxlength="40"><button data-action="rename">保存名称</button><button data-action="delete">删除歌单</button></div>
 <div class="raffleSearch"><input data-field="query" aria-label="搜索抽奖歌曲" placeholder="搜歌名、歌手或首字母"><label><input type="checkbox" data-field="online"> 联网</label></div><div class="raffleResults" data-slot="search"></div><details><summary>查看与移除歌单歌曲</summary><div class="raffleResults" data-slot="songs"></div></details></section>
 <section class="raffleDraw"><h3>本次抽取</h3><div class="raffleOptions"><label>连续抽取 <input data-field="count" aria-label="连续抽取数量" type="number" min="1" max="99" value="1"> 首</label><button data-action="reset">重置候选池</button></div><p data-slot="pool"></p><div class="raffleResult" aria-live="polite"><strong data-slot="title">准备好就开始</strong><span data-slot="artist"></span></div><div class="raffleActions"><button data-action="start">开始抽取</button><button data-action="stop" hidden>停止并选中</button><button data-action="play" hidden>播放这首</button><button data-action="next" hidden>抽取下一首</button></div><h3>本次已抽取</h3><ol data-slot="batch"></ol><button data-action="save">保存为播放歌单</button></section></div>`;
 shell.append(ui);
 const field=n=>ui.querySelector('[data-field="'+n+'"]'),slot=n=>ui.querySelector('[data-slot="'+n+'"]'),notice=t=>ui.querySelector('.raffleNotice').textContent=t;
 const catalog=()=>remote?(window.remoteAllSongs||[]):localSongs;
 function songs(list){return list?.songs===null?catalog():list?.songs||[];}
 function pool(){const map=new Map();state.lists.filter(l=>state.ranges.includes(l.id)).forEach(l=>songs(l).forEach(s=>{if(!state.used.includes(key(s)))map.set(key(s),s);}));return [...map.values()];}
 function store(){state.revision++;try{localStorage.setItem('juzi_raffleStudio_v1',JSON.stringify(state));return true;}catch(e){notice('存储空间不足，请减少自定义歌曲；本次状态尚未持久保存');return false;}}
 function view(){return {...state,lists:state.lists.map(l=>({...l,songs:l.songs?.map(({lrcText,...s})=>s)??null}))};}
 function publish(){render();if(!remote&&mqttClient?.connected)mqttClient.publish('juzi/'+roomId+'/state',JSON.stringify({type:'raffle-state',state:view()}));}
 function command(action,payload={}){if(remote){if(!window.JuziRemoteHost.transport.connected)return notice('请先连接主机');window.JuziRemoteHost.send('raffle-action',{action,...payload,requestId:'raffle-'+Date.now()+'-'+(++requestId)});}else act(action,payload);}
 function materialize(list){if(list.songs===null)list.songs=catalog().slice();}
 function draw(){const candidates=pool();if(!candidates.length)return notice('候选池已抽完；添加歌曲或重置候选池后再试');state.result=null;state.rolling=true;publish();clearInterval(timer);timer=setInterval(()=>{const s=candidates[Math.floor(Math.random()*candidates.length)];slot('title').textContent=s.title;slot('artist').textContent=s.artist;},85);}
 const processed=new Set();
 async function act(action,p={}){
  if(p.requestId){if(processed.has(p.requestId))return;processed.add(p.requestId);if(processed.size>300)processed.delete(processed.values().next().value);}
  if(state.rolling&&!['stop','close','state'].includes(action))return notice('请先停止本次抽取');
  const list=state.lists.find(l=>l.id===(p.list||edit));
  if(action==='state'){publish();return;}
  if(action==='create'){const name=String(p.name||'').trim().slice(0,40);if(!name)return notice('先填写新歌单名称');const item={id:crypto.randomUUID(),name,songs:[]};state.lists.push(item);edit=item.id;state.ranges.push(item.id);}
  else if(action==='rename'){if(!list||!String(p.name||'').trim())return;list.name=String(p.name).trim().slice(0,40);}
  else if(action==='delete'){if(state.lists.length===1)return notice('至少保留一个歌单');state.lists=state.lists.filter(l=>l!==list);state.ranges=state.ranges.filter(id=>id!==list?.id);edit=state.lists[0].id;}
  else if(action==='range'){if(p.selected){if(!state.ranges.includes(p.list))state.ranges.push(p.list);}else state.ranges=state.ranges.filter(id=>id!==p.list);}
  else if(action==='add'){if(!list||!p.song||typeof p.song.title!=='string'||!p.song.title.trim()||typeof p.song.artist!=='string')return;materialize(list);if(list.songs.length>=2000)return notice('单个歌单最多保存 2000 首');if(!list.songs.some(s=>key(s)===key(p.song))){const text=String(p.song.lrcText||'');if(text.length>150000)return notice('歌词文件过大');const song={title:p.song.title.slice(0,200),artist:p.song.artist.slice(0,200),lrc:p.song.lrc,id:p.song.id,_py:p.song._py};if(text)saveOnlineLrcCache(song,text);list.songs.push(song);}}
  else if(action==='remove'){if(!list)return;materialize(list);list.songs=list.songs.filter(s=>key(s)!==p.key);}
  else if(action==='reset'){state.used=[];state.batch=[];state.result=null;notice('候选池已重置，歌曲可以再次抽取');}
  else if(action==='start'){const count=Math.floor(Number(p.count));if(!Number.isFinite(count)||count<1||count>99||count>pool().length)return notice('抽取数量须在 1—99 首内，且不能超过剩余候选数');state.batch=[];state.target=count;draw();return;}
  else if(action==='next'){if(state.batch.length>=state.target)return notice('本次连续抽取已完成');draw();return;}
  else if(action==='stop'){if(!state.rolling)return;clearInterval(timer);state.rolling=false;const candidates=pool();if(!candidates.length)return;const bytes=new Uint32Array(1);let limit=Math.floor(4294967296/candidates.length)*candidates.length;do{crypto.getRandomValues(bytes);}while(bytes[0]>=limit);const s=candidates[bytes[0]%candidates.length];state.result=s;state.used.push(key(s));state.batch.push(s);}
  else if(action==='play'){if(!state.result)return;const s=state.result;const ok=await setLocalTrack(s);if(ok===false)return;if(!isPlaying())doPlay();shell.classList.add('hidden');broadcastPeerPlaybackNow();}
  else if(action==='save'){if(!state.batch.length)return notice('先完成一次歌曲抽取');const signature=state.batch.map(key).join('|');if(signature===lastSavedBatch)return notice('这组结果已保存');const name=new Date().toLocaleString('zh-CN',{hour12:false})+' 抽奖歌单';playlists.push({id:Date.now(),name,songs:state.batch.map(({title,artist})=>({title,artist})),mode:'manual',interval:3});savePlaylists();renderPlaylistList();lastSavedBatch=signature;notice('已保存到“我的歌单”：'+name);}
  else if(action==='close'){clearInterval(timer);state.rolling=false;shell.classList.add('hidden');}
  store();publish();
 }
 function render(){
  if(remote){if(!state.rolling){clearInterval(timer);timer=null;}else if(!timer)timer=setInterval(()=>{const candidates=pool();if(candidates.length){const s=candidates[Math.floor(Math.random()*candidates.length)];slot('title').textContent=s.title;slot('artist').textContent=s.artist;}},100);}
  if(!state.lists.some(l=>l.id===edit))edit=state.lists[0]?.id;
  const selected=state.lists.find(l=>l.id===edit);field('edit').replaceChildren();slot('ranges').replaceChildren();
  state.lists.forEach(l=>{const option=document.createElement('option');option.value=l.id;option.textContent=l.name;field('edit').append(option);const label=document.createElement('label'),input=document.createElement('input'),text=document.createElement('span');input.type='checkbox';input.checked=state.ranges.includes(l.id);input.onchange=()=>command('range',{list:l.id,selected:input.checked});text.textContent=l.name+' · '+songs(l).length+' 首';label.append(input,text);slot('ranges').append(label);});field('edit').value=edit;
  if(document.activeElement!==field('rename'))field('rename').value=selected?.name||'';
  slot('pool').textContent='剩余 '+pool().length+' 首 · 已抽 '+state.used.length+' 首 · 本次 '+state.batch.length+' / '+state.target+' 首';
  if(!state.rolling){slot('title').textContent=state.result?.title||'准备好就开始';slot('artist').textContent=state.result?.artist||'';}
  for(const [action,hidden] of [['start',state.rolling],['stop',!state.rolling],['play',!state.result||state.rolling],['next',state.rolling||!state.batch.length||state.batch.length>=state.target]])ui.querySelector('[data-action="'+action+'"]').hidden=hidden;
  slot('batch').replaceChildren();state.batch.forEach(s=>{const li=document.createElement('li');li.textContent=s.title+' — '+s.artist;slot('batch').append(li);});
  ui.querySelector('[data-action=save]').disabled=!state.batch.length||state.rolling;
  slot('songs').replaceChildren();if(ui.querySelector('details').open)songs(selected).slice(0,2000).forEach(s=>{const row=document.createElement('div'),span=document.createElement('span'),button=document.createElement('button');row.className='raffleSong';span.textContent=s.title+' — '+s.artist;button.textContent='移除';button.onclick=()=>command('remove',{list:edit,key:key(s)});row.append(span,button);slot('songs').append(row);});renderSearch();
 }
 function renderSearch(){const q=field('query').value.trim().toLowerCase();slot('search').replaceChildren();if(!q)return;catalog().filter(s=>(s.title+' '+s.artist).toLowerCase().includes(q)||String(s._py||'').startsWith(q)).slice(0,40).forEach(s=>addResult(s));}
 function addResult(song){const row=document.createElement('div');row.className='raffleSong';const text=document.createElement('span'),button=document.createElement('button');text.textContent=song.title+' — '+song.artist;button.textContent='添加';button.onclick=()=>command('add',{list:edit,song});row.append(text,button);slot('search').append(row);return button;}
 field('edit').onchange=()=>{edit=field('edit').value;render();};
 ui.querySelector('details').ontoggle=()=>render();
 let queryTimer;
 field('query').oninput=()=>{renderSearch();clearTimeout(queryTimer);const token=++onlineToken;if(!field('online').checked||field('query').value.trim().length<2)return;queryTimer=setTimeout(async()=>{try{const result=await window.JuziMediaHost.searchLyrics(field('query').value.trim());if(token!==onlineToken)return;for(const item of result.results||[]){const button=addResult(item);button.onclick=async()=>{button.disabled=true;try{const lyric=await window.JuziMediaHost.onlineLyrics(item);if(!lyric.syncedLyrics)return notice('该版本没有同步歌词');command('add',{list:edit,song:{title:item.title,artist:item.artist,lrcText:lyric.syncedLyrics}});}catch(e){notice(e.message);}finally{button.disabled=false;}};}}catch(e){if(token===onlineToken)notice(e.message);}},450);};
 field('online').onchange=()=>field('query').oninput();
 ui.addEventListener('click',e=>{const button=e.target.closest('[data-action]');if(!button)return;const action=button.dataset.action;if(action==='close'&&remote){$('rLuckyPanel').style.display='none';return;}
  command(action,{name:action==='create'?field('name').value:field('rename').value,list:edit,count:Number(field('count').value)});if(action==='create')field('name').value='';});
 if(remote){
  window.JuziRemoteHost.transport.on('message',(_topic,msg)=>{let d;try{d=JSON.parse(msg.toString());}catch(e){return;}if(d.type==='raffle-state'&&d.state){state=d.state;render();}});
  $('rShowLucky').onclick=()=>{const opening=$('rLuckyPanel').style.display!=='block';for(const [btn,id] of [['rShowSearch','rSearchPanel'],['rShowPlaylist','rPlaylistPanel'],['rShowSettings','rSettingsPanel'],['rShowLucky','rLuckyPanel'],['rShowEventLucky','rEventLuckyPanel']]){$(id).style.display=opening&&id==='rLuckyPanel'?'block':'none';$(btn).setAttribute('aria-expanded',String(opening&&id==='rLuckyPanel'));}if(opening){command('state');shell.scrollIntoView({block:'start',behavior:'smooth'});}};
  setTimeout(()=>command('state'),1300);
 }else{
  const previous=handleRemoteCmd;handleRemoteCmd=function(d){if(d?.type==='raffle-action'){act(d.payload?.action,d.payload||{});return;}return previous(d);};
  $('luckyBtn').onclick=()=>{shell.classList.add('suite-raffle-mode');shell.classList.remove('hidden');render();};
  // Persist pool state when leaving the overlay; playback never resets it.
  setTimeout(render,1800);
 }
 render();
})();
