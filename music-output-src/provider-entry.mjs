import { addStreams } from './stream.mjs';
import { Buffer } from 'buffer';
import requestLibrary from 'kugoumusicapi/util/request.js';
import utility from 'kugoumusicapi/util/util.js';
import register_dev from 'kugoumusicapi/module/register_dev.js';
import search from 'kugoumusicapi/module/search.js';
import song_url from 'kugoumusicapi/module/song_url.js';
import audio_accompany_matching from 'kugoumusicapi/module/audio_accompany_matching.js';
import search_lyric from 'kugoumusicapi/module/search_lyric.js';
import lyric from 'kugoumusicapi/module/lyric.js';
import login_qr_key from 'kugoumusicapi/module/login_qr_key.js';
import login_qr_check from 'kugoumusicapi/module/login_qr_check.js';

// Pinned KuGouMusicApi v1.6.0; credentials remain isolated to the requesting browser.
globalThis.Buffer ||= Buffer;
const operations=new Map([['register',register_dev],['search',search],['url',song_url],['urlAuth',authenticatedUrl],['accompany',audio_accompany_matching],['lyricsSearch',search_lyric],['lyrics',lyric],['qrKey',login_qr_key],['qrCheck',login_qr_check],['sessionCheck',checkSession]]);
const budget=new Map();
const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
async function handlePost({request,env}){
 const url=new URL(request.url),origin=request.headers.get('origin');
 if(origin&&!trustedOrigin(origin))return json({error:'请求来源不允许'},403);
 if(request.headers.get('sec-fetch-site')==='cross-site'&&!trustedOrigin(origin))return json({error:'请求来源不允许'},403);
 if(Number(request.headers.get('content-length'))>12288)return json({error:'请求过大'},413);
 let value;try{const text=await request.text();if(text.length>12288)return json({error:'请求过大'},413);value=JSON.parse(text);}catch{return json({error:'请求格式错误'},400);}
 // Keep the compatibility APK origin on the same music provider as the main website.
 if(url.hostname==='juzi-lyrics-studio.pages.dev'||url.hostname.endsWith('.juzi-lyrics-studio.pages.dev')){
  try{const response=await fetch('https://juzi-lyrics.pages.dev/api/music/kugou',{method:'POST',headers:{'Content-Type':'application/json','Origin':'https://juzi-lyrics.pages.dev'},body:JSON.stringify(value),redirect:'manual',signal:AbortSignal.timeout(22000)});if(response.status>=300&&response.status<400)return json({error:'音乐服务连接未完成，请重试'},502);return new Response(response.body,{status:response.status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}});}catch{return json({error:'音乐服务暂时无法连接，请重试'},502);}
 }
 const operation=operations.get(value.operation);if(!operation)return json({error:'未知操作'},400);
 const ip=request.headers.get('cf-connecting-ip');if(ip){const now=Date.now();if(budget.size>5000)for(const [k,v]of budget)if(now-v.start>60000)budget.delete(k);let entry=budget.get(ip);if(!entry||now-entry.start>60000){entry={start:now,count:0};budget.set(ip,entry);}if(++entry.count>120)return json({error:'操作较频繁，请稍后再试'},429);}
 const input=value.params||{},params={};
 for(const key of ['cookie','keywords','hash','album_id','album_audio_id','fileName','mixId','key','id','accesskey'])if(typeof input[key]==='string'||typeof input[key]==='number')params[key]=String(input[key]).slice(0,key==='cookie'?6000:500);
 if(value.operation==='search'){params.pagesize=20;params.page=1;params.type='song';if(!params.keywords)return json({error:'缺少歌名'},400);}
 if(['url','urlAuth','accompany'].includes(value.operation)&&!(/^[a-f0-9]{32}$/i.test(params.hash||'')))return json({error:'歌曲标识错误'},400);
 if(['url','urlAuth'].includes(value.operation)){params.quality='128';} // No privilege bypass or encrypted audio decoding.
 if(value.operation==='lyrics'){params.fmt='lrc';params.decode=true;}
 if(value.operation==='lyricsSearch'){params.man='yes';params.duration=Math.max(0,Math.min(86400000,Number(input.duration)||0));}
 if(value.operation==='qrCheck'&&!params.key)return json({error:'缺少授权标识'},400);
 const cookie=Object.create(null);
 for(const entry of String(params.cookie||'').split(';')){const at=entry.indexOf('=');if(at>0)cookie[entry.slice(0,at).trim()]=entry.slice(at+1).trim();}
 const guid=cookie.KUGOU_API_GUID||crypto.randomUUID().replaceAll('-','');
 const defaults={KUGOU_API_PLATFORM:'lite',KUGOU_API_GUID:guid,KUGOU_API_MID:String(utility.calculateMid(guid)),KUGOU_API_DEV:utility.randomString(10).toUpperCase(),KUGOU_API_MAC:'02:00:00:00:00:00',KUGOU_API_WEBGL:utility.generateWebGLHash()};
 for(const [k,v]of Object.entries(defaults))if(!cookie[k])cookie[k]=v;
 params.cookie=cookie;let stage='provider';
 try{
  const result=await operation(params,requestLibrary.createRequest);
  stage='stream_ticket';if(['url','urlAuth'].includes(value.operation)&&result.body)result.body=await addStreams(result.body,request,env);
  return json({...result,cookie:[...Object.keys(defaults).map(k=>k+'='+cookie[k]),...(Array.isArray(result.cookie)?result.cookie:[])]});
 }catch(error){const body=error?.body||{};return json({error:'酷狗请求未完成，请重试或重新连接账号',error_code:Number(body.error_code)||0,phase:stage,errorType:error?.name||'upstream'},502);}
}
export const onRequestGet=()=>json({error:'请使用 POST'},405);

async function checkSession(params,request){
 const cookie=params.cookie||{};
 if(!cookie.token||!cookie.userid)return {status:200,body:{authenticated:false},cookie:[]};
 const verify=await request({baseURL:'https://gateway.kugou.com',url:'/v1/user_verify',method:'GET',encryptType:'android',cookie,params:{appid:3116,clientver:11440,module_id:51},headers:{'x-router':'trackercdngz.kugou.com'}});
 const body=verify.body||{};
 if(body.status===1&&body.data?.auth)return {status:200,body:{authenticated:true},cookie:[]};
 if(body.status===0&&Number(body.error_code)>0)return {status:200,body:{authenticated:false},cookie:[]};
 throw new Error('Session check unavailable');
}
// Current upstream authorization flow (song_auth / song_url_auth), adapted to HTTPS.
async function authenticatedUrl(params,request){
 const cookie=params.cookie||{};
 if(!cookie.token||!cookie.userid)return {status:200,body:{status:0,phase:'login_required'},cookie:[]};
 const base={baseURL:'https://gateway.kugou.com',method:'GET',encryptType:'android',cookie};
 const platform={appid:3116,clientver:11440};
 const verify=await request({...base,url:'/v1/user_verify',params:{...platform,module_id:51},headers:{'x-router':'trackercdngz.kugou.com'}});
 const authorization=verify.body?.data?.auth;
 if(verify.body?.status!==1||!authorization)return {status:200,body:{status:0,phase:'user_verify',error_code:verify.body?.error_code||0},cookie:[]};
 const granted=await request({...base,url:'/v1/authorization',params:{...platform,authorization,module_id:51,album_audio_id:Number(params.album_audio_id)||0,clientver:11561,hash:params.hash.toLowerCase()},headers:{'x-router':'trackercdngz.kugou.com'}});
 const auth=granted.body?.data?.auth,open_time=granted.body?.data?.open_time;
 if(!auth||!open_time)return {status:200,body:{status:0,phase:'song_authorization',error_code:granted.body?.error_code||0},cookie:[]};
 return request({...base,url:'/tracker/v5/url',params:{...platform,album_id:Number(params.album_id)||0,area_code:1,module:'',hash:params.hash.toLowerCase(),need_m:0,ssa_flag:'is_fromtrack',version:11430,open_time,ptype:0,need_ogg:1,page_id:967177915,auth,mtype:0,quality:128,album_audio_id:Number(params.album_audio_id)||0,behavior:'play',pid:411,module_id:51,cmd:26,ppage_id:'356753938,823673182,967485191',clientver:11561,pidversion:3001,cdnBackup:1},encryptKey:true,notSign:true});
}

function trustedOrigin(value){try{const u=new URL(value);return u.protocol==='https:'&&(u.hostname==='juzi-lyrics.pages.dev'||u.hostname.endsWith('.juzi-lyrics.pages.dev')||u.hostname==='juzi-lyrics-studio.pages.dev'||u.hostname.endsWith('.juzi-lyrics-studio.pages.dev'));}catch{return false;}}
export async function onRequestPost(context){const response=await handlePost(context),origin=context.request.headers.get('Origin');if(!trustedOrigin(origin))return response;const headers=new Headers(response.headers);headers.set('Access-Control-Allow-Origin',origin);headers.set('Vary','Origin');return new Response(response.body,{status:response.status,headers});}
export function onRequestOptions({request}){const origin=request.headers.get('Origin');if(!trustedOrigin(origin))return json({error:'请求来源不允许'},403);return new Response(null,{status:204,headers:{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type','Access-Control-Max-Age':'600','Vary':'Origin'}});}
