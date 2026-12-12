import test from 'node:test';import assert from 'node:assert/strict';import {createRequire} from 'node:module';const require=createRequire(import.meta.url),{RoomClient}=require('../../juzi-wechat-miniapp/miniprogram/utils/room-client');
const flush=()=>new Promise(r=>setImmediate(r));
test('220 native clients coalesce fast input and cap every sync, including immediate send, to a 750ms cadence',async()=>{
 let now=0,nextId=0;const timers=new Map(),starts=Array.from({length:220},()=>[]),packets=[];
 const clock={now:()=>now,setTimeout(fn,delay){const id=++nextId;timers.set(id,{at:now+delay,fn});return id;},clearTimeout(id){timers.delete(id);}};
 const clients=starts.map((times,i)=>new RoomClient(async ({packet})=>{times.push(now);packets.push({at:now,i,packet:structuredClone(packet)});return {ok:true,ack:packet.requestId,cursor:1,events:[{msg:{type:'round-state',phase:'playing'}}]};},()=>{},clock));
 clients.forEach(c=>c.start('r'.repeat(22)));await flush();
 for(now=50;now<=4000;now+=50){for(const c of clients)c.send({type:'shake-batch',round:'race',seq:now/50});const due=[...timers].filter(([,t])=>t.at<=now);for(const [id,t]of due){timers.delete(id);t.fn();}await flush();}
 clients.forEach(c=>c.stop());for(const times of starts)for(let i=1;i<times.length;i++)assert(times[i]-times[i-1]>=750);
 assert(packets.every(x=>x.packet.actions.filter(a=>a.type==='shake-batch').length<=1));assert(clients.every(c=>c.queue.length<=1));
 let peak=0;for(let t=0;t<4000;t+=50)peak=Math.max(peak,packets.filter(x=>x.at>=t&&x.at<t+1000).length);assert(peak<=440);assert(starts.every(x=>x.length>=5));
 console.log(JSON.stringify({clients:220,minGapMs:750,maxSyncsPerRollingSecond:peak,allClientsActive:true}));
});
