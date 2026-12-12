(function(){
 'use strict';
 const host=window.JuziMiniHost;if(!host)return;let config=null,session=null,cursor=0,outgoing=[],timer=null,sending=false,polling=null,ready=false;
 const notice=text=>{const n=document.getElementById('miniBridgeStatus');if(n){n.textContent=text;n.hidden=!text;}};
 const randomHex=()=>Array.from(crypto.getRandomValues(new Uint8Array(32))).map(x=>x.toString(16).padStart(2,'0')).join('');
 const randomId=()=>btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16)))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
 async function api(path,method='GET',body){const r=await fetch(config.backend.replace(/\/$/,'')+'/host/'+session.id+'/'+path,{method,headers:{Authorization:'Bearer '+session.key,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(10000)});const data=await r.json();if(!r.ok||data.error)throw Error(data.error||'房间连接失败');return data;}
 function poll(){if(!session)return Promise.resolve(false);if(polling)return polling;const task=(async()=>{try{const data=await api('poll?after='+cursor);if(data.overflow)host.snapshot();for(const item of data.events||[])host.receive(item.msg);cursor=data.cursor;notice('');return true;}catch{notice('小程序通道正在重连…');return false;}})();polling=task;void task.finally(()=>{if(polling===task)polling=null;});return task;}
 async function flush(){if(!session||sending||!outgoing.length)return;sending=true;const batch=outgoing.splice(0,30);try{await api('publish','POST',{messages:batch});}catch{outgoing=batch.concat(outgoing).slice(-100);notice('现场状态正在重连…');}finally{sending=false;}}
 function publish(msg){if(!ready||msg.type==='song-lyrics')return;const key=m=>m.type+':'+(m.type==='round-state'?'all':m.id||'all');outgoing=outgoing.filter(m=>key(m)!==key(msg));outgoing.push(msg);}
 function entryUrl(){if(!ready||!session)return '';const info=host.info(),url=new URL(host.audienceLink(),location.href);url.searchParams.set('room',info.displayRoom);url.searchParams.set('r',session.id);url.searchParams.set('b',info.brand==='signal'?'s':'j');return url.href;}
 async function connect(){
  const info=host.info(),storage='juzi-mini-room:'+info.brand+':'+info.displayRoom;let saved;try{saved=JSON.parse(localStorage.getItem(storage)||'null');}catch{}
  session=saved&&/^[A-Za-z0-9_-]{22}$/.test(saved.id)&&/^[0-9a-f]{64}$/.test(saved.key)?saved:{id:randomId(),key:randomHex()};
  try{await api('initialize','POST',{info});localStorage.setItem(storage,JSON.stringify(session));const baseline=await api('poll?after='+Number.MAX_SAFE_INTEGER);cursor=baseline.cursor;
   await api('publish','POST',{messages:[{type:'reset'}]});ready=true;host.refreshEntry();host.snapshot();await flush();await poll();if(!timer)timer=setInterval(()=>{flush();poll();},350);const hint=document.querySelector('.qrHint');if(hint)hint.textContent='扫码参与 · 小程序内扫一扫也可使用同一个码';}catch{ready=false;session=null;notice('小程序通道暂未连上，网页参与仍可使用');setTimeout(connect,4000);}
 }
 window.JuziMiniBridge={publish,entryUrl,roomId:()=>ready&&session?session.id:'',status:()=>({enabled:!!config,ready}),confirmRound:async packet=>{
  if(!ready||!session)throw Error('小程序通道尚未连接');
  // Freeze the server first, then drain every count it accepted before that barrier.
  await api('publish','POST',{messages:[packet]});
  if(polling)await polling;
  if(!await poll())throw Error('最后一批成绩尚未同步，请重试确认');
  const final=typeof host.confirmationPacket==='function'?host.confirmationPacket(packet.id):packet;
  if(!final||final.id!==packet.id)throw Error('本轮状态已变化，请重新确认');
  await api('publish','POST',{messages:[final]});return true;
 }};
 fetch('../mini-host-config.json',{cache:'no-store'}).then(r=>r.ok?r.json():null).then(c=>{if(!c||!c.enabled||!/^https:\/\/[a-zA-Z0-9.-]+\/?$/.test(c.backend))return;config=c;
  const qr=document.querySelector('.qrBox');if(qr&&!document.getElementById('miniBridgeStatus')){const status=document.createElement('span');status.id='miniBridgeStatus';status.className='miniConnectionNote';status.setAttribute('role','status');status.textContent='参与入口准备中…';qr.append(status);}connect();
 }).catch(()=>{});
 window.addEventListener('pagehide',()=>clearInterval(timer));
})();
