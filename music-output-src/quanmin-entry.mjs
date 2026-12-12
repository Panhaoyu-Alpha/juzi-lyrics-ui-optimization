// Official Quanmin IOT API adapter. Playback stays unavailable until H5 access is verified.
import {createHash} from 'node:crypto';

const API='https://api.kg.qq.com';
const ALLOWED=new Set(['register','qrKey','qrCheck','search','lyrics','refresh','url','urlAuth','accompany']);
const encoder=new TextEncoder(),decoder=new TextDecoder();
const trusted=value=>{try{const u=new URL(value);return u.protocol==='https:'&&/^(?:[a-z0-9-]+\.)?juzi-lyrics(?:-studio)?\.pages\.dev$/.test(u.hostname);}catch{return false;}};
const failure=(message,status=502,phase='upstream',code)=>Object.assign(new Error(message),{status,phase,code});
const base64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const unbase64=s=>Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')),x=>x.charCodeAt(0));
const expire=(seconds,now)=>{const n=Number(seconds);if(!Number.isFinite(n)||n<=0)throw failure('授权有效期异常，请重新连接');return now+Math.min(n,7200)*1000;};
const id=value=>{const s=String(value||'').replace(/^qm:/,'');if(!/^[a-z0-9]{6,40}$/i.test(s))throw failure('歌曲标识无效',400,'input');return s;};

export function createQuanminProvider({fetcher=fetch,now=Date.now}={}){
 const budgets=new Map();
 async function key(env){return crypto.subtle.importKey('raw',await crypto.subtle.digest('SHA-256',encoder.encode(env.QUANMIN_SESSION_SECRET)),{name:'AES-GCM'},false,['encrypt','decrypt']);}
 async function seal(payload,env,origin){
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const bytes=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encoder.encode(origin)},await key(env),encoder.encode(JSON.stringify(payload)));
  return base64(iv)+'.'+base64(bytes);
 }
 async function open(value,kind,env,origin){
  try{
   if(typeof value!=='string'||value.length>16000)throw 0;
   const parts=value.split('.');if(parts.length!==2)throw 0;
   const bytes=await crypto.subtle.decrypt({name:'AES-GCM',iv:unbase64(parts[0]),additionalData:encoder.encode(origin)},await key(env),unbase64(parts[1]));
   const data=JSON.parse(decoder.decode(bytes));
   if(data.kind!==kind||data.app!==env.QUANMIN_APP_ID||!Number.isFinite(data.exp)||data.exp<=now())throw 0;
   return data;
  }catch{throw failure('连接凭证已失效，请重新扫码',401,'session');}
 }
 const configured=env=>env?.QUANMIN_ENABLED==='true'&&typeof env.QUANMIN_APP_ID==='string'&&!!env.QUANMIN_APP_ID&&typeof env.QUANMIN_APP_SECRET==='string'&&!!env.QUANMIN_APP_SECRET&&typeof env.QUANMIN_SESSION_SECRET==='string'&&env.QUANMIN_SESSION_SECRET.length>=32;
 function reply(data,status,origin){
  const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
  if(trusted(origin)){headers['Access-Control-Allow-Origin']=origin;headers.Vary='Origin';}
  return new Response(JSON.stringify(data),{status,headers});
 }
 async function upstream(path,body,extra={}){
  let response;
  try{response=await fetcher(API+path,{method:'POST',headers:{'Content-Type':'application/json',...extra},body:JSON.stringify(body),redirect:'manual',signal:AbortSignal.timeout(12000)});}
  catch{throw failure('全民K歌暂时无法连接，请稍后重试',502,'network');}
  if(!response.ok)throw failure('全民K歌服务暂未完成请求',502,'http',response.status);
  let data;
  try{const text=await response.text();if(text.length>1048576)throw 0;data=JSON.parse(text);}catch{throw failure('全民K歌返回了无法解析的数据',502,'format');}
  const code=Number(data.error_code??data.code??0);
  if(code!==0){
   const auth=[3005,3006,3007,3013,3015,3017,40001,40002,40003,40004].includes(code);
   throw failure(auth?'全民K歌授权无效或已过期，请重新连接':code===50004?'此歌曲无可用播放权限':code===50016?'此歌曲需要对应渠道会员权限':'全民K歌未完成请求，请稍后重试',auth?401:502,'business',code);
  }
  return data;
 }
 function signed(env){const ts=Math.floor(now()/1000);return {appid:env.QUANMIN_APP_ID,ts,sign:createHash('md5').update('KG_'+env.QUANMIN_APP_ID+'_'+ts+'_'+env.QUANMIN_APP_SECRET).digest('hex')};}
 function packSession(data,env){
  if(!data.access_token||!data.openid||!data.refresh_token)throw failure('没有获得完整授权，请重新连接');
  return {kind:'account',app:env.QUANMIN_APP_ID,token:String(data.access_token),refresh:String(data.refresh_token),openid:String(data.openid),tokenExp:expire(data.expires_in,now()),exp:now()+30*24*3600000};
 }
 async function account(p,env,origin){
  const match=String(p.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('token='));
  const session=await open(match?.slice(6),'account',env,origin);
  if(session.tokenExp>now()+60000)return {session,cookie:[]};
  const result=await upstream('/oauth/v2/refresh_token',{...signed(env),openid:session.openid,refresh_token:session.refresh});
  if(!result.access_token)throw failure('全民K歌会话未能更新，请重新连接',401,'session');
  session.token=String(result.access_token);session.tokenExp=expire(result.expires_in,now());
  if(result.refresh_token)session.refresh=String(result.refresh_token);
  return {session,cookie:['token='+await seal(session,env,origin),'userid=quanmin']};
 }
 async function perform(operation,p,env,origin,request){
  if(['url','urlAuth','accompany'].includes(operation))throw failure('全民K歌网页音频输出尚未获批并验证，暂不提供播放资源',501,'playback-unverified');
  if(operation==='qrKey'){
   const data=await upstream('/oauth/v2/light_qr_code',{...signed(env),response_type:'code',scope:'snsapi_login'});
   if(!data.qr_code||!data.qr_sig)throw failure('没有获得授权二维码，请重试');
   const ticket={kind:'qr',app:env.QUANMIN_APP_ID,code:String(data.qr_code),sig:String(data.qr_sig),exp:expire(data.expires_in,now())};
   const url=new URL('https://kg.qq.com/m.html');url.searchParams.set('sig',ticket.sig);url.searchParams.set('code',ticket.code);
   return {body:{status:1,data:{qrcode:await seal(ticket,env,origin),qrcode_url:url.href}}};
  }
  if(operation==='qrCheck'){
   const ticket=await open(p.key,'qr',env,origin);
   const data=await upstream('/oauth/v2/light_qr_stat',{...signed(env),code:ticket.code,sig:ticket.sig});
   if(Number(data.stat)===13){
    if(!data.data||typeof data.data!=='string')throw failure('授权确认未返回有效凭证，请重新连接');
    const result=await upstream('/oauth/v2/access_token',{appid:env.QUANMIN_APP_ID,secret:env.QUANMIN_APP_SECRET,code:data.data,grant_type:'authorization_code'});
    return {body:{status:1,data:{status:4}},cookie:['token='+await seal(packSession(result,env),env,origin),'userid=quanmin']};
   }
   if(Number(data.stat)===14)throw failure('此二维码已经完成登录，请重新连接生成新码',401,'qr-used');
   return {body:{status:1,data:{status:Number(data.stat)===11?1:Number(data.stat)===12?2:0}}};
  }
  const {session,cookie}=await account(p,env,origin);
  if(operation==='register'||operation==='refresh')return {body:{status:1},cookie};
  const headers={'X-Open-Access-Token':session.token,'X-Open-ID':session.openid,'X-Open-App-ID':env.QUANMIN_APP_ID,'Device-ID':'juzi-'+createHash('sha256').update(session.openid).digest('hex').slice(0,24)};
  const ip=request.headers.get('CF-Connecting-IP');if(ip)headers['Client-IP']=ip;
  if(operation==='search'){
   const keywords=String(p.keywords||'').trim();if(!keywords||keywords.length>160)throw failure('请输入有效的歌名或歌手',400,'input');
   const result=await upstream('/karaoke/base/v2/search',{word:keywords,start_page:1,page_num:20,content_flag:3,action:2},headers);
   const songs=result.data?.songs||[];
   return {body:{status:1,data:{lists:songs.slice(0,40).filter(x=>/^[a-z0-9]{6,40}$/i.test(x.song_id||'')).map(x=>({FileHash:'qm:'+x.song_id,OriSongName:String(x.song_name||''),SingerName:String(x.singer_name||''),AlbumName:String(x.search_desc||''),Duration:Number(x.play_duration)||0,needVip:!!x.need_vip,hasOriginal:!!x.has_ori_song}))}},cookie};
  }
  if(operation==='lyrics'){
   const result=await upstream('/karaoke/base/v2/get_lyric_url',{song_id:id(p.id||p.hash),need_decode:true},headers);
   const lyric=result.lyric_content||result.data?.lyric_content;
   const text=lyric?.code===0&&lyric.compress_type===0&&typeof lyric.content==='string'?lyric.content:'';
   const synced=/\[\d{1,3}:\d{2}(?:[.:]\d+)?\]/.test(text);
   return {body:{status:synced?1:0,decodeContent:synced?text:'',phase:synced?'synced':'no_verified_lrc'},cookie};
  }
  throw failure('不支持此操作',400,'input');
 }
 async function onRequest({request,env={}}){
  const origin=request.headers.get('Origin'),site=new URL(request.url).origin;
  if(!trusted(site)||(origin&&!trusted(origin))||request.headers.get('Sec-Fetch-Site')==='cross-site'&&!trusted(origin))return reply({error:'请求来源不允许'},403,origin);
  if(request.method==='OPTIONS')return trusted(origin)?new Response(null,{status:204,headers:{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST, GET, OPTIONS','Access-Control-Allow-Headers':'Content-Type','Vary':'Origin'}}):reply({error:'请求来源不允许'},403,origin);
  if(request.method==='GET')return reply({provider:'quanmin',configured:configured(env),playback:false,phase:configured(env)?'authorization-and-search-only':'awaiting-developer-access'},200,origin);
  if(request.method!=='POST')return reply({error:'方法不支持'},405,origin);
  if(!configured(env))return reply({error:'全民K歌需要申请并配置开发权限，当前未启用',phase:'configuration'},503,origin);
  try{
   const ip=request.headers.get('CF-Connecting-IP')||'unknown';let b=budgets.get(ip);
   if(!b||b.reset<now()){b={n:0,reset:now()+60000};budgets.set(ip,b);}
   if(++b.n>60)throw failure('操作较频繁，请稍后重试',429,'rate-limit');
   if(budgets.size>5000)for(const [k,v]of budgets)if(v.reset<now())budgets.delete(k);
   const text=await request.text();if(text.length>20000)throw failure('请求过大',413,'input');
   let input;try{input=JSON.parse(text);}catch{throw failure('请求格式无效',400,'input');}
   if(!ALLOWED.has(input?.operation))throw failure('未知操作',400,'input');
   const result=await perform(input.operation,input.params||{},env,site,request);
   return reply(result,200,origin);
  }catch(e){return reply({error:e.status?e.message:'全民K歌请求未完成，请重试',phase:e.phase||'provider',...(Number.isFinite(e.code)?{upstreamCode:e.code}:{})},e.status||502,origin);}
 }
 return {onRequest};
}
const provider=createQuanminProvider();
export const onRequest=provider.onRequest;
