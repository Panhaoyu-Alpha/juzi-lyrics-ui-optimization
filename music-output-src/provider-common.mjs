import {addStreams} from './stream.mjs';
const budgets=new Map();
export const parseCookie=value=>Object.fromEntries(String(value||'').split(';').map(x=>{const at=x.indexOf('=');return at>0?[x.slice(0,at).trim(),x.slice(at+1).trim()]:null;}).filter(Boolean));
export const trustedOrigin=value=>{try{const u=new URL(value);return u.protocol==='https:'&&/^(?:[a-z0-9-]+\.)?juzi-lyrics(?:-studio)?\.pages\.dev$/.test(u.hostname);}catch{return false;}};
export const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
export function makeProvider(name,operation){
 const get=()=>json({provider:name,operations:['search','qrKey','qrCheck','sessionCheck','url','lyrics'],accountIsolation:'per-browser-device',audio:'account-permitted-full-recordings-only'});
 const options=({request})=>{const origin=request.headers.get('Origin');return trustedOrigin(origin)?new Response(null,{status:204,headers:{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type','Access-Control-Max-Age':'600','Vary':'Origin'}}):json({error:'请求来源不允许'},403);};
 async function post({request,env}){
  const origin=request.headers.get('Origin');let response;
  if(origin&&!trustedOrigin(origin)||request.headers.get('Sec-Fetch-Site')==='cross-site'&&!trustedOrigin(origin))return json({error:'请求来源不允许'},403);
  try{
   const text=await request.text();if(text.length>32768)return json({error:'请求过大'},413);const input=JSON.parse(text);
   if(!['register','search','qrKey','qrCheck','url','urlAuth','lyrics','accompany','channels','refresh','sessionCheck'].includes(input.operation))return json({error:'未知操作'},400);
   const ip=request.headers.get('CF-Connecting-IP');if(ip){const now=Date.now(),key=name+':'+ip;let entry=budgets.get(key);if(!entry||now-entry.at>60000){entry={at:now,n:0};budgets.set(key,entry);}if(++entry.n>120)return json({error:'操作较频繁，请稍后重试'},429);if(budgets.size>5000)for(const [k,v]of budgets)if(now-v.at>60000)budgets.delete(k);}
   const p={};for(const k of ['cookie','key','hash','id','keywords','channel'])if(typeof input.params?.[k]==='string'||typeof input.params?.[k]==='number')p[k]=String(input.params[k]).slice(0,['cookie','key'].includes(k)?16000:500);
   const url=new URL(request.url);
   if(url.hostname==='juzi-lyrics-studio.pages.dev'||url.hostname.endsWith('.juzi-lyrics-studio.pages.dev')){
    const central=await fetch('https://juzi-lyrics.pages.dev/api/music/'+name,{method:'POST',headers:{'Content-Type':'application/json','Origin':'https://juzi-lyrics.pages.dev'},body:JSON.stringify(input),redirect:'manual',signal:AbortSignal.timeout(24000)});
    response=new Response(central.body,{status:central.status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store'}});
    if(trustedOrigin(origin)){response.headers.set('Access-Control-Allow-Origin',origin);response.headers.set('Vary','Origin');}return response;
   }
   let result=await operation(input.operation,p,env);
   if(['url','urlAuth'].includes(input.operation)&&result.body)result={...result,body:await addStreams(result.body,request,env)};
   response=json(result);
  }catch(e){response=json({error:e.publicMessage||'音乐平台暂时未完成请求，请重试或重新连接账号',phase:e.phase||'provider',errorType:e.name||'upstream'},e.httpStatus===401?401:502);}
  if(trustedOrigin(origin)){response.headers.set('Access-Control-Allow-Origin',origin);response.headers.set('Vary','Origin');}
  return response;
 }
 return {onRequestGet:get,onRequestOptions:options,onRequestPost:post};
}
