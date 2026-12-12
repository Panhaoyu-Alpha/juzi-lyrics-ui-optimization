import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac,webcrypto} from 'node:crypto';
import {createRequire} from 'node:module';
import {handle,MiniRoom} from '../worker.mjs';
import {RoomCore} from '../room-core.mjs';
globalThis.crypto??=webcrypto;
const origin='https://juzi-lyrics.pages.dev',base='https://test.example',room='m'.repeat(22),secret='test-key-'.repeat(5),key='1'.repeat(64);
function environment(){
 const rooms=new Map();
 return {GATEWAY_SECRET:secret,MINI_ROOMS:{idFromName:r=>r,get:r=>{
  if(!rooms.has(r)){
   const values=new Map();
   const ctx={storage:{get:async k=>values.get(k),put:async data=>{for(const [k,v] of Object.entries(data))values.set(k,v);}},blockConcurrencyWhile:fn=>fn()};
   rooms.set(r,new MiniRoom(ctx));
  }
  return rooms.get(r);
 }}};
}
function host(env,path,body,hostKey=key,site=origin){return handle(new Request(base+'/host/'+room+'/'+path,{method:body?'POST':'GET',headers:{Origin:site,Authorization:'Bearer '+hostKey,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined}),env);}
function sync(env,subject,actions=[],after=0){const body=JSON.stringify({appid:'wx118ded46a66b05a4',subject,room,ts:Date.now(),packet:{requestId:'req_'+crypto.randomUUID(),actions,after}});return handle(new Request(base+'/mini/sync',{method:'POST',headers:{'X-Juzi-Signature':createHmac('sha256',secret).update(body).digest('hex')},body}),env);}

test('real request handlers preserve CORS, owner capability and verified spectator messages',async()=>{
 const env=environment();
 assert.equal((await host(env,'initialize',{info:{brand:'juzi',displayRoom:'HTTPTEST'}},key,'https://untrusted.example')).status,404);
 const initialized=await host(env,'initialize',{info:{brand:'juzi',displayRoom:'HTTPTEST'}});
 assert.equal(initialized.status,200);assert.equal(initialized.headers.get('Access-Control-Allow-Origin'),origin);
 assert.equal((await host(env,'poll?after=0',null,'2'.repeat(64))).status,403);
 assert.equal((await host(env,'initialize',{info:{brand:'signal',displayRoom:'HTTPTEST'}})).status,410);
 const participants=Array.from({length:30},(_,i)=>'W'+(i+1).toString(16).padStart(40,'0'));
 for(const [i,id] of participants.entries()){
  const response=await sync(env,id,[{type:'join',name:'模拟观众'+i,id:'forged'},{type:'ready'}]);
  assert.equal((await response.json()).participantId,id);
 }
 const incoming=await (await host(env,'poll?after=0')).json();
 assert.equal(incoming.events.length,60);assert.equal(incoming.events.filter(e=>e.msg.type==='join').length,30);
 assert(incoming.events.every(e=>participants.includes(e.msg.id)));
 const messages=participants.map(id=>({type:'ready-ok',id}));
 messages.push({type:'round-state',id:'http-round',mode:'shake',phase:'playing',remaining:40000,members:participants,scores:[]});
 await host(env,'publish',{messages});
 const first=await (await sync(env,participants[0])).json();
 assert.equal(first.events.filter(e=>e.msg.type==='ready-ok').length,1);
 assert(first.events.some(e=>e.msg.type==='round-state'&&e.msg.members.length===30));
 assert(first.hostOnline);
 const bad=JSON.stringify({appid:'another-app',subject:participants[0],room,ts:Date.now(),packet:{requestId:'bad_request',actions:[]}});
 assert.equal((await handle(new Request(base+'/mini/sync',{method:'POST',headers:{'X-Juzi-Signature':createHmac('sha256',secret).update(bad).digest('hex')},body:bad}),env)).status,400);
});

test('read-only polling does not fill request deduplication storage',()=>{
 const c=new RoomCore();c.initialize(key,{brand:'juzi',displayRoom:'MEMORY'},1000);
 for(let i=0;i<1000;i++)c.sync('W'+'a'.repeat(40),{requestId:'read_only_'+i,actions:[],after:0},1000+i);
 assert.equal(c.batches.length,0);assert.equal(c.input.length,0);
});

test('stale host snapshots cannot rewind counts or replace final winner profiles',()=>{
 const c=new RoomCore();c.initialize(key,{brand:'juzi',displayRoom:'ORDERED'},1000);
 c.hostPublish([{type:'round-state',id:'r',mode:'shake',phase:'complete',epoch:'e',revision:10,remaining:0,scores:[{id:'a',count:8}],winnerDetails:[{id:'a',name:'阿海',avatar:'https://photos.example/a.jpg'}]}],1100);
 c.hostPublish([{type:'round-state',id:'r',mode:'shake',phase:'playing',epoch:'e',revision:9,remaining:20000,scores:[{id:'a',count:2}]}],1200);
 assert.equal(c.round.phase,'complete');assert.equal(c.round.revision,10);assert.equal(c.output.at(-1).msg.winnerDetails[0].name,'阿海');
});

test('native audience page stops countdown and resets scores when a round ends',()=>{
 const require=createRequire(import.meta.url);let page;globalThis.Page=p=>page=p;
 try{require('../../juzi-wechat-miniapp/miniprogram/pages/room/index.js');}finally{delete globalThis.Page;}
 const instance={...page,data:{...page.data,registered:true,phase:'playing',seconds:37,score:9},subject:'W'+'a'.repeat(40),round:{phase:'playing'},pendingShake:{seq:1},detector:{reset(){}},setData(p){Object.assign(this.data,p);}};
 instance.consume({type:'stop',winners:[instance.subject]});
 assert.equal(instance.data.phase,'complete');assert.equal(instance.data.seconds,0);assert.equal(instance.round.phase,'complete');assert.equal(instance.data.result,'恭喜你，中奖了！');
 instance.consume({type:'reset'});assert.equal(instance.data.phase,'idle');assert.equal(instance.data.score,0);assert.equal(instance.pendingShake,null);
 assert(!page.onReady,'participation must not use the reserved onReady lifecycle');
});


test('retired Signal origins and restored Signal rooms cannot serve spectators',async()=>{
 const env=environment();assert.equal((await host(env,'initialize',{info:{brand:'signal',displayRoom:'OLDROOM'}},key,'https://signal-new-house.pages.dev')).status,404);
 const old=new RoomCore();old.initialize(key,{brand:'signal',displayRoom:'OLDROOM'},1000);const text=JSON.stringify(old.export()),values=new Map([['chunkCount',1],['part0',text]]),ctx={storage:{get:async k=>values.get(k),put:async()=>{}},blockConcurrencyWhile:fn=>fn()},retired=new MiniRoom(ctx);
 for(const route of ['sync','poll','publish']){const r=await retired.fetch(new Request(base+'/'+route,{method:'POST',body:JSON.stringify({owner:key,subject:'W'+'a'.repeat(40),packet:{requestId:'retired_request',actions:[],after:0},messages:[]})}));assert.equal(r.status,410);assert.equal((await r.json()).error,'PROJECT_RETIRED');}
});
