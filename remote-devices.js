/* One remote, multiple independent device rooms. Only the preview room supplies UI state. */
(function(global){
  'use strict';
  const STORAGE='juzi_remoteDevices_v2';
  const CODE=/^[A-Z0-9_-]{4,32}$/;
  function readMemory(){
    const read=key=>{try{return JSON.parse(localStorage.getItem(key)||'null');}catch(error){return null;}};
    let saved=read(STORAGE);
    if(!saved || saved.version!==2 || !Array.isArray(saved.devices))saved=read('juzi_remoteDevices_v1');
    let lastRoom='';try{lastRoom=localStorage.getItem('juzi_remoteRoom')||'';}catch(error){}
    const primary=String(saved?.primary||lastRoom).trim().toUpperCase();
    const list=Array.isArray(saved)?saved:Array.isArray(saved?.devices)?saved.devices:[];
    const devices=[],seen=new Set();
    for(const item of list){
      const id=typeof item?.id==='string'?item.id.trim().toUpperCase():'';
      if(!CODE.test(id)||seen.has(id)||devices.length>=12)continue;
      seen.add(id);devices.push({id,name:String(item.name||'').slice(0,24),selected:typeof item.selected==='boolean'?item.selected:id===primary});
    }
    if(!devices.length && CODE.test(primary))devices.push({id:primary,name:'',selected:true});
    const active=devices.find(item=>item.id===primary)||devices.find(item=>item.selected)||devices[0];
    if(active)active.selected=true;
    return {primary:active?.id||'',devices};
  }
  // Display settings target the preview device; transport controls still reach selected screens.
  const GROUP_COMMANDS=new Set(['play-song','playpause','seek','seek-back','seek-forward',
    'set-playing','seek-position','set-lock','lock','clear','play-playlist-song']);
  const RESPONSES=new Set(['stage-style-chunk','expanded-lyrics','raffle-state','timeUpdate','playState','lockState','playlistData',
    'played-list','new-played','event-state','allSongs','searchResults','lucky-result','kugou-remote-state','kugou-source-control']);

  function connect(initialRoom,makeClient,options={}){
    let controllerId=global.JuziRemoteControllerId;try{controllerId=controllerId||sessionStorage.getItem('juzi_remoteController_v1');}catch{}
    if(!controllerId)controllerId='remote-'+crypto.randomUUID();global.JuziRemoteControllerId=controllerId;try{sessionStorage.setItem('juzi_remoteController_v1',controllerId);}catch{}
    const entries=new Map(),listeners={};
    let primary=String(initialRoom||'').trim().toUpperCase(),closed=false,viewSignature='';
    if(!CODE.test(primary))throw new Error('设备码格式不正确');
    const emit=(type,...args)=>(listeners[type]||[]).forEach(fn=>fn(...args));
    const ready=entry=>Boolean(entry?.client.connected && entry.lastSeen && Date.now()-entry.lastSeen<8000);
    const send=(entry,data)=>entry.client.publish('juzi/'+entry.id+'/cmd',JSON.stringify(data));
    function peers(force=false){
      // Opening a one-device remote must not remove a host-to-host group already in use.
      if(!force&&entries.size===1)return;
      const selected=Array.from(entries.values()).filter(e=>e.selected).map(e=>e.id);
      for(const e of entries.values())if(e.client.connected)send(e,{type:'sync-peers',payload:{members:e.selected?selected:[]}});
    }
    function save(force=false){
      peers(force);
      try{
        localStorage.setItem(STORAGE,JSON.stringify({version:2,primary,devices:Array.from(entries.values(),entry=>({id:entry.id,name:entry.name,selected:entry.selected}))}));
        localStorage.setItem('juzi_remoteRoom',primary);
      }catch(error){}
    }
    function snapshot(){
      return Array.from(entries.values(),entry=>({id:entry.id,name:entry.name,selected:entry.selected,
        primary:entry.id===primary,channel:entry.client.connected,online:ready(entry),title:entry.state.title||'',screenRole:entry.state.screenRole||'stage',screenStyle:entry.state.screenStyle||null,ledCompensation:entry.state.ledCompensation||null,musicOutput:entry.state.musicOutput||null}));
    }
    function change(){
      const rows=snapshot(),signature=JSON.stringify(rows);
      if(signature!==viewSignature){viewSignature=signature;emit('change',rows);}
    }
    function handshake(entry){
      peers();send(entry,{type:'remote-connected'});
      if(entry.id===primary){send(entry,{type:'get-played'});send(entry,{type:'get-playlist'});}
    }
    function add(raw,name='',remember=true,selected=true){
      const id=String(raw||'').trim().toUpperCase();
      if(!CODE.test(id))return '请输入正确的设备码（4～32 位字母、数字、下划线或横线）';
      if(entries.has(id))return '这个设备已经在列表里了';
      if(entries.size>=12)return '最多同时添加 12 台设备';
      const entry={id,name:String(name||'').trim().slice(0,24),selected:id===primary||Boolean(selected),
        client:makeClient(id),lastSeen:0,state:{},playlist:[],luckyResult:null};
      entries.set(id,entry);
      entry.client.on('connect',()=>{
        if(closed || entries.get(id)!==entry)return;
        entry.lastSeen=0;entry.state={};entry.playlist=[];entry.luckyResult=null;
        handshake(entry);change();
        if(id===primary)emit('connect');
      });
      entry.client.on('message',(topic,rawMessage)=>{
        if(closed || entries.get(id)!==entry)return;
        let data;try{data=JSON.parse(String(rawMessage));}catch(error){return;}
        if(!RESPONSES.has(data?.type))return;
        if(['timeUpdate','playState'].includes(data.type)&&entry.pending&&data.commandId!==entry.pending.id&&Date.now()<entry.pending.until){
          data={...data,playing:entry.state.playing,...(data.type==='timeUpdate'?{position:entry.state.position}:{})};
        }
        if(data.type==='timeUpdate'){
          if(!entry.lastSeen)peers();
          entry.lastSeen=Date.now();
          if(entry.pending && data.commandId!==entry.pending.id && Date.now()<entry.pending.until){
            data={...data,position:entry.state.position,playing:entry.state.playing};
          }else entry.pending=null;
          entry.state={...entry.state,...data};entry.stateAt=Date.now();
        }
        if(data.type==='playlistData')entry.playlist=Array.isArray(data.songs)?data.songs:[];
        if(data.type==='lucky-result')entry.luckyResult=data.song||null;
        if(data.type==='playState' || data.type==='lockState')entry.state={...entry.state,...data};
        change();
        if(id===primary)emit('message','juzi/'+id+'/state',JSON.stringify(data));
      });
      entry.client.on('close',()=>{entry.lastSeen=0;change();if(id===primary)emit('close');});
      entry.client.on('error',()=>{change();if(id===primary)emit('error');});
      if(remember)save();change();return '';
    }
    function setPrimary(id){
      const entry=entries.get(id);if(!entry || id===primary)return;
      primary=id;entry.selected=true;
      options.onPrimaryChange?.(id);emit('close');
      if(entry.client.connected){emit('connect');handshake(entry);}
      // Cached data may be stale: the fresh handshake, not a previous room's reply, rebuilds the UI.
      save();change();
    }
    function select(id,value){
      const entry=entries.get(id);if(!entry)return;
      if(!value && !Array.from(entries.values()).some(other=>other!==entry&&other.selected)){
        emit('notice','至少保留一台控制设备');return;
      }
      entry.selected=Boolean(value);
      if(id===primary && !value)setPrimary(Array.from(entries.values()).find(other=>other.selected).id);
      save(true);change();
    }
    function remove(id){
      if(entries.size<=1){emit('notice','请保留至少一台设备');return;}
      const entry=entries.get(id);if(!entry)return;
      send(entry,{type:'sync-peers',payload:{members:[]}});entries.delete(id);entry.client.end();
      if(id===primary)setPrimary(Array.from(entries.values()).find(other=>other.selected)?.id||entries.keys().next().value);
      save(true);change();
    }
    function absolute(data,entry){
      const state=entry.state,payload=data.payload||{};
      const position=Math.min(Number(state.duration)||Infinity,(Number(state.position)||0)+(state.playing?Math.max(0,Date.now()-(entry.stateAt||Date.now()))/1000:0));
      switch(data.type){
        case 'playpause':return {type:'set-playing',payload:{playing:!state.playing}};
        case 'seek-back':case 'seek-forward':return {type:'seek-position',payload:{position:Math.max(0,position+(data.type==='seek-back'?-.5:.5))}};
        case 'seek':return {type:'seek-position',payload:{position:Math.max(0,(Number(state.duration)||0)*Number(payload.value)/100)}};
        case 'font-up':case 'font-down':return {type:'set-font-size',payload:{value:Math.max(20,Math.min(180,(Number(state.fontSize)||38)+(data.type==='font-up'?2:-2)))}};
        case 'lock':return {type:'set-lock',payload:{locked:!state.locked}};
        case 'toggle-logo':return {type:'set-logo',payload:{enabled:!state.showLogo}};
        case 'toggle-title-splash':return {type:'set-title-splash',payload:{enabled:!state.showTitleSplash}};
        case 'play-playlist-song':{
          const song=entry.playlist[payload.index];
          return song?{type:'play-song',payload:song}:null;
        }
        default:return data;
      }
    }
    const api={
      get connected(){return !closed && ready(entries.get(primary));},
      on(type,fn){(listeners[type]||(listeners[type]=[])).push(fn);},
      subscribe(){},
      publish(_topic,raw){
        if(closed)return;
        let data;try{data=JSON.parse(String(raw));}catch(error){return;}
        data.controllerId=controllerId;
        const preview=entries.get(primary);if(!preview)return;
        if(!GROUP_COMMANDS.has(data.type)){
          const readOnly=['remote-connected','get-played','get-playlist','get-all-songs','search-songs'].includes(data.type)
            || (data.type==='event-control' && data.payload?.type==='remote-connect');
          if(!readOnly && !ready(preview)){emit('notice','预览设备尚未回应，本次操作未发送');return;}
          if(data.type==='lucky-start' || data.type==='lucky-open')preview.luckyResult=null;
          // Draws/votes have one authoritative host. Playing its result can still drive all selected screens.
          if(data.type==='lucky-play' && ready(preview) && preview.luckyResult){
            const selected=Array.from(entries.values()).filter(entry=>entry.selected&&(preview.state.musicOutput?.mode!=='music'&&preview.state.musicOutput?.mode!=='accompany'||entry===preview));
            for(const entry of selected){
              if(!ready(entry))continue;
              send(entry,entry===preview?data:{type:'play-song',payload:preview.luckyResult});
            }
          }else if(data.type==='lucky-play' && !preview.luckyResult){
            emit('notice','请等待抽奖结果同步后再播放');
          }else if(preview.client.connected)send(preview,data);
          return;
        }
        if(!ready(preview)){emit('notice','预览设备尚未回应，请等待连接或切换预览设备');return;}
        const command=absolute(data,preview);if(!command)return;
        command.commandId='r'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,8);
        command.controllerId=controllerId;
        const audioOwner=Array.from(entries.values()).find(entry=>entry.selected&&ready(entry)&&['music','accompany'].includes(entry.state.musicOutput?.mode));
        let skipped=0;
        for(const entry of entries.values()){
          if(!entry.selected)continue;
          if(audioOwner&&['play-song','play-playlist-song'].includes(data.type)&&entry!==audioOwner)continue;
          if(!ready(entry)){skipped++;continue;}
          // Keep the preview host's own playlist/auto-next behavior; other devices match by song identity.
          if(command.type==='seek-position'||command.type==='set-playing'){
            entry.state={...entry.state,...command.payload};entry.stateAt=Date.now();
            entry.pending={id:command.commandId,until:Date.now()+1500};
          }
          send(entry,data.type==='play-playlist-song' && entry===preview?data:command);
        }
        if(command.type==='set-playing')emit('message','juzi/'+preview.id+'/state',JSON.stringify({type:'playState',playing:command.payload.playing,song:preview.state.title?[preview.state.title,preview.state.artist].filter(Boolean).join(' - '):(preview.state.song||'')}));
        if(skipped)emit('notice',skipped+' 台设备未在线，本次未发送；重连后不会补发旧操作');
      },
      add,select,remove,setPrimary,snapshot,
      rename(id,name){const entry=entries.get(id);if(entry){entry.name=String(name||'').trim().slice(0,24);save();change();}},
      selectAll(){for(const entry of entries.values())entry.selected=true;save();change();},
      onlyPrimary(){for(const entry of entries.values())entry.selected=entry.id===primary;save();change();},
      reconnect(){if(closed)return;for(const entry of entries.values()){entry.lastSeen=0;entry.client.reconnect?.();}change();},
      end(){closed=true;clearInterval(timer);for(const entry of entries.values())entry.client.end();},
      mount(parent){mount(api,parent);}
    };
    const saved=readMemory().devices;
    const savedPrimary=saved.find(item=>item?.id===primary);
    add(primary,savedPrimary?.name||'',false);
    for(const item of saved.slice(0,12)){if(item&&item.id!==primary)add(item.id,item.name,false,item.selected);}
    save();
    const timer=setInterval(change,1000);
    return api;
  }

  function mount(group,parent){
    const panel=document.createElement('details');panel.className='rDevices';
    panel.innerHTML=`<summary><span>设备 · 一控多</span><span class="rDevicesSummary"></span></summary>
      <div class="rDevicesBody"><p class="rDevicesHelp">勾选设备后，选歌、播放、进度和歌词设置会一起控制；任意播放器调整进度或暂停，其他勾选设备同步跟随，关闭遥控页后仍有效。歌词预览、抽奖与投票操作跟随“预览”设备；抽中歌曲播放时同步到勾选设备。</p>
      <button type="button" class="rDeviceScan">▣ 扫码添加设备</button>
      <p class="rDevicesHelp">在另一台播放器点击“遥控”，扫描它的二维码即可添加。</p>
      <details class="rDeviceManual"><summary>手动输入设备码</summary><form class="rDeviceAdd"><label class="rDeviceCodeLabel">设备码<input name="code" placeholder="添加其他设备码" maxlength="32" autocomplete="off" spellcheck="false" autocapitalize="characters" required></label><button type="submit">添加设备</button></form></details>
      <div class="rDeviceTools"><button type="button" data-action="all">全部勾选</button><button type="button" data-action="one">仅预览设备</button></div>
      <div class="rDeviceList"></div><p class="rDeviceNotice" role="status" aria-live="polite"></p>
      <p class="rDevicesHelp">自动记住设备、备注、勾选范围和预览设备，下次打开继续连接。记忆保存在当前浏览器中。</p></div>`;
    parent.append(panel);
    const notice=panel.querySelector('.rDeviceNotice');let noticeTimer;
    group.on('notice',message=>{notice.textContent=message;clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>notice.textContent='',7000);});
    function render(rows){
      const selected=rows.filter(row=>row.selected);
      panel.querySelector('.rDevicesSummary').textContent=selected.filter(row=>row.online).length+'/'+selected.length+' 台在线';
      const list=panel.querySelector('.rDeviceList');list.replaceChildren();
      for(const row of rows){
        const item=document.createElement('div');item.className='rDeviceRow'+(row.primary?' is-primary':'');
        const check=document.createElement('input');check.type='checkbox';check.checked=row.selected;
        check.setAttribute('aria-label','控制设备 '+(row.name||row.id));check.onchange=()=>{group.select(row.id,check.checked);render(group.snapshot());};
        const info=document.createElement('div');info.className='rDeviceInfo';
        const name=document.createElement('input');name.className='rDeviceName';name.value=row.name;name.placeholder='设备 '+row.id;name.maxLength=24;
        name.setAttribute('aria-label','设备 '+row.id+' 的备注名');name.onchange=()=>group.rename(row.id,name.value);
        const status=document.createElement('span');status.className='rDeviceState'+(row.online?' is-online':'');
        status.textContent=row.id+' · '+(row.online?'在线':row.channel?'等待播放器回应':'连接中');
        info.append(name,status);
        const preview=document.createElement('button');preview.type='button';preview.className='rDevicePreview';preview.textContent=row.primary?'预览中':'预览';
        preview.setAttribute('aria-pressed',String(row.primary));preview.onclick=()=>group.setPrimary(row.id);
        const remove=document.createElement('button');remove.type='button';remove.className='rDeviceRemove';remove.innerHTML=juziIcon('close');
        remove.disabled=rows.length===1;remove.setAttribute('aria-label','移除设备 '+(row.name||row.id));remove.onclick=()=>group.remove(row.id);
        item.append(check,info,preview,remove);list.append(item);
      }
    }
    panel.querySelector('form').onsubmit=event=>{
      event.preventDefault();const input=panel.querySelector('[name="code"]');
      const error=group.add(input.value);notice.textContent=error||'设备已添加';
      if(!error)input.value='';
    };
    panel.querySelector('.rDeviceScan').onclick=()=>{
      if(!global.JuziDeviceScan){notice.textContent='扫码组件未加载，请刷新重试，或使用手动输入';return;}
      global.JuziDeviceScan.open({onResult(id){
        const error=group.add(id);
        if(!error)notice.textContent='扫码成功，设备已添加并记住';
        return error;
      }});
    };
    panel.querySelector('[data-action="all"]').onclick=()=>group.selectAll();
    panel.querySelector('[data-action="one"]').onclick=()=>group.onlyPrimary();
    group.on('change',render);render(group.snapshot());
    return panel;
  }
  global.JuziRemoteGroup={connect,readMemory};
})(window);
