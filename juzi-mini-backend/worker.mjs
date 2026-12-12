import {RoomCore} from './room-core.mjs';
const encoder=new TextEncoder(),origins=['https://juzi-lyrics.pages.dev','https://juzi-lyrics-studio.pages.dev'];
const hex=b=>Array.from(new Uint8Array(b)).map(x=>x.toString(16).padStart(2,'0')).join('');
async function hash(value){return hex(await crypto.subtle.digest('SHA-256',encoder.encode(value)));}
async function validSignature(body,signature,secret){try{if(!/^[0-9a-f]{64}$/.test(signature||''))return false;const k=await crypto.subtle.importKey('raw',encoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['verify']);return crypto.subtle.verify('HMAC',k,Uint8Array.from(signature.match(/../g).map(x=>parseInt(x,16))),encoder.encode(body));}catch{return false;}}
const reply=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}});
export class MiniRoom {
 constructor(ctx){this.ctx=ctx;this.lastCheckpoint=0;this.needsCheckpoint=false;this.pendingCounters=new Map();this.ready=ctx.blockConcurrencyWhile(()=>this.load());}
 async load(){
  const count=await this.ctx.storage.get('chunkCount');let text='';for(let i=0;i<(count||0);i++)text+=await this.ctx.storage.get('part'+i)||'';this.core=new RoomCore(text?JSON.parse(text):{});
  this.journalAvailable=typeof this.ctx.storage.list==='function';
  if(this.journalAvailable&&this.core.round){
   const counters=await this.ctx.storage.list({prefix:'counter:'}),baseSeq=this.core.inSeq,seen=new Set(this.core.input.map(x=>x.seq));
   for(const [key,record]of counters){if(!record||record.round!==this.core.round.id||!record.progress)continue;const subject=key.slice(8),old=this.core.shakes[subject];if(!old||record.progress.seq>old.seq)this.core.shakes[subject]=record.progress;
    const input=record.input;if(input&&input.seq>baseSeq&&!seen.has(input.seq)){this.core.input.push(input);seen.add(input.seq);this.core.inSeq=Math.max(this.core.inSeq,input.seq);}
   }
   this.core.input.sort((a,b)=>a.seq-b.seq);this.core.input=this.core.input.slice(-5000);
  }
  this.lastCheckpoint=Date.now();
 }
 async checkpoint(){
  this.needsCheckpoint=true;const raw=JSON.stringify(this.core.export()),parts={chunkCount:Math.ceil(raw.length/20000)};for(let i=0;i<parts.chunkCount;i++)parts['part'+i]=raw.slice(i*20000,(i+1)*20000);await this.ctx.storage.put(parts);this.needsCheckpoint=false;this.pendingCounters.clear();this.lastCheckpoint=Date.now();
 }
 async flushCounters(){if(!this.pendingCounters.size)return;const values=Object.fromEntries(this.pendingCounters);await this.ctx.storage.put(values);this.pendingCounters.clear();}
 async fetch(request){await this.ready;return this.ctx.blockConcurrencyWhile(async()=>{
  try{const u=new URL(request.url),d=await request.json();let result;const beforeRound=this.core.round?.id,beforePhase=this.core.round?.phase,beforeProgress=d.subject?this.core.shakes[d.subject]:null;
   if(this.core.info?.brand==='signal'||(u.pathname==='/initialize'&&d.info?.brand==='signal'))return reply({error:'PROJECT_RETIRED'},410);
   if(u.pathname==='/initialize')result=this.core.initialize(d.owner,d.info,Date.now());
   else if(u.pathname==='/sync')result=this.core.sync(d.subject,d.packet,Date.now());
   else{if(!this.core.owner||d.owner!==this.core.owner)return reply({error:'HOST_KEY_MISMATCH'},403);result=u.pathname==='/poll'?this.core.hostPoll(d.after||0,Date.now()):this.core.hostPublish(d.messages,Date.now());}
   const mutation=u.pathname!=='/poll'&&(u.pathname!=='/sync'||d.packet.actions.length);
   const shakeOnly=u.pathname==='/sync'&&d.packet.actions.length>0&&d.packet.actions.every(a=>a.type==='shake-batch');
   // A cumulative counter and its relay sequence are durable before the request is acknowledged.
   if(this.journalAvailable&&shakeOnly&&this.core.shakes[d.subject]!==beforeProgress){
    const input=[...this.core.input].reverse().find(x=>x.msg.type==='mini-shake-count'&&x.msg.id===d.subject&&x.msg.round===this.core.round?.id)||null;
    this.pendingCounters.set('counter:'+d.subject,{round:this.core.round?.id,progress:this.core.shakes[d.subject],input});
   }
   const routineRound=u.pathname==='/publish'&&d.messages.every(m=>m.type==='round-state')&&beforeRound===this.core.round?.id&&beforePhase===this.core.round?.phase;
   if(this.needsCheckpoint||mutation&&(!this.journalAvailable||!shakeOnly&&!routineRound||Date.now()-this.lastCheckpoint>=1000))await this.checkpoint();
   else await this.flushCounters();
   return reply(result);
  }catch(e){return reply({error:['HOST_KEY_MISMATCH','ROOM_ALREADY_BOUND'].includes(e.message)?e.message:'INVALID_ROOM_REQUEST'},400);}
 });}
}
async function roomCall(env,room,path,data){const id=env.MINI_ROOMS.idFromName(room);return env.MINI_ROOMS.get(id).fetch(new Request('https://room.internal'+path,{method:'POST',body:JSON.stringify(data)}));}
export async function handle(request,env){
 const u=new URL(request.url),origin=request.headers.get('Origin'),allowed=origins.includes(origin);
 const withCors=response=>{const headers=new Headers(response.headers);if(allowed){headers.set('Access-Control-Allow-Origin',origin);headers.set('Vary','Origin');}return new Response(response.body,{status:response.status,headers});};
 if(request.method==='OPTIONS')return withCors(new Response(null,{status:204,headers:{'Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type, Authorization','Access-Control-Max-Age':'600'}}));
 if(u.pathname==='/health')return withCors(reply({service:'juzi-mini-interactive',configured:!!(env.GATEWAY_SECRET&&env.GATEWAY_SECRET.length>=32&&env.MINI_ROOMS)}));
 if(!env.GATEWAY_SECRET||env.GATEWAY_SECRET.length<32||!env.MINI_ROOMS)return withCors(reply({error:'BACKEND_NOT_CONFIGURED'},503));
 try{
  if(request.method==='POST'&&u.pathname==='/mini/sync'){
   const body=await request.text();if(body.length>20000)return reply({error:'PAYLOAD_TOO_LARGE'},413);
   if(!await validSignature(body,request.headers.get('X-Juzi-Signature'),env.GATEWAY_SECRET))return reply({error:'INVALID_GATEWAY_SIGNATURE'},401);
   const p=JSON.parse(body);if(p.appid!==(env.MINI_APP_ID||'wx118ded46a66b05a4')||!Number.isFinite(p.ts)||Math.abs(Date.now()-p.ts)>60000||!/^W[0-9a-f]{40}$/.test(p.subject)||!/^[A-Za-z0-9_-]{22}$/.test(p.room))return reply({error:'INVALID_GATEWAY_REQUEST'},400);
   return roomCall(env,p.room,'/sync',{subject:p.subject,packet:p.packet});
  }
  const match=u.pathname.match(/^\/host\/([A-Za-z0-9_-]{22})\/(initialize|poll|publish)$/);
  if(!match||!allowed)return withCors(reply({error:'NOT_FOUND'},404));
  const hostKey=(request.headers.get('Authorization')||'').replace(/^Bearer /,'');if(!/^[0-9a-f]{64}$/.test(hostKey))return withCors(reply({error:'INVALID_HOST_KEY'},401));
  const owner=await hash(hostKey);let data;
  if(match[2]==='poll'&&request.method==='GET')data={owner,after:Number(u.searchParams.get('after'))||0};
  else if(request.method==='POST'){const raw=await request.text();if(raw.length>256000)return withCors(reply({error:'PAYLOAD_TOO_LARGE'},413));data={...JSON.parse(raw),owner};}
  else return withCors(reply({error:'METHOD_NOT_ALLOWED'},405));
  return withCors(await roomCall(env,match[1],'/'+match[2],data));
 }catch{return withCors(reply({error:'SERVICE_ERROR'},500));}
}
export default {fetch:handle};
