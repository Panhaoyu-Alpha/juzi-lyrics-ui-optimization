import cryptoLibrary from '@neteasecloudmusicapienhanced/api/util/crypto.js';
import {makeProvider,parseCookie} from './provider-common.mjs';
async function operate(op,p){
 const cookie=parseCookie(p.cookie);
 async function call(path,data){
  const payload=cryptoLibrary.weapi({...data,csrf_token:cookie.__csrf||''}),headers=new Headers({'Content-Type':'application/x-www-form-urlencoded','Referer':'https://music.163.com/','User-Agent':'Mozilla/5.0','Cookie':['os=pc','appver=2.10.13',cookie.token?'MUSIC_U='+cookie.token:'',cookie.__csrf?'__csrf='+cookie.__csrf:''].filter(Boolean).join('; ')});
  const response=await fetch('https://music.163.com'+path.replace(/^\/api\//,'/weapi/'),{method:'POST',headers,body:new URLSearchParams(payload),redirect:'manual',signal:AbortSignal.timeout(18000)});
  if(!response.ok)throw Object.assign(new Error('NetEase request failed'),{phase:path});
  const body=await response.json(),all=typeof response.headers.getSetCookie==='function'?response.headers.getSetCookie():[response.headers.get('Set-Cookie')||''];
  const changed=Object.create(null);for(const line of all){for(const part of line.split(/,(?=\s*[A-Za-z_][A-Za-z0-9_]*=)/)){const pair=part.split(';')[0],at=pair.indexOf('=');if(at>0)changed[pair.slice(0,at).trim()]=pair.slice(at+1).trim();}}
  return {body,cookies:changed};
 }
 if(op==='register')return {body:{status:1}};
 if(op==='sessionCheck'){
  if(!cookie.token)return {body:{authenticated:false}};
  const {body}=await call('/api/w/nuser/account/get',{});
  if(body.code===301||body.code===401)return {body:{authenticated:false}};
  if(body.code!==200)throw Object.assign(new Error('Session check unavailable'),{phase:'session_check'});
  return {body:{authenticated:!!body.account?.id}};
 }
 if(op==='qrKey'){
  const {body}=await call('/api/login/qrcode/unikey',{type:3}),key=body.unikey;
  if(!key)throw Object.assign(new Error('No QR key'),{phase:'qr_key'});
  return {body:{status:1,data:{qrcode:key,qrcode_url:'https://music.163.com/login?codekey='+encodeURIComponent(key)}}};
 }
 if(op==='qrCheck'){
  const {body,cookies}=await call('/api/login/qrcode/client/login',{key:p.key,type:3});
  const token=cookies.MUSIC_U;if(Number(body.code)===803&&!token)throw Object.assign(new Error('Missing confirmed session'),{phase:'qr_confirm'});
  return {body:{status:1,data:{status:({800:0,801:1,802:2,803:4})[Number(body.code)]??1}},cookie:token?['token='+token,'userid=netease',...(cookies.__csrf?['__csrf='+cookies.__csrf]:[])]:[]};
 }
 if(op==='search'){
  const {body}=await call('/api/cloudsearch/pc',{s:p.keywords,type:1,limit:20,offset:0,total:true});
  if(body.code!==200)throw Object.assign(new Error('Search unavailable'),{phase:'search'});
  return {body:{status:1,data:{lists:(body.result?.songs||[]).map(x=>({FileHash:'ne:'+x.id,OriSongName:x.name,SingerName:(x.ar||x.artists||[]).map(a=>a.name).join(' / '),AlbumName:x.al?.name||x.album?.name||'',Duration:Number(x.dt||x.duration)/1000}))}}};
 }
 const id=String(p.hash||p.id||'').replace(/^ne:/,'');if(!/^\d{1,20}$/.test(id))throw Object.assign(new Error('Invalid track'),{publicMessage:'歌曲标识无效'});
 if(op==='url'||op==='urlAuth'){
  const {body}=await call('/api/song/enhance/player/url',{ids:JSON.stringify([Number(id)]),br:128000}),item=body.data?.find(x=>String(x.id)===id),full=item?.code===200&&!item.freeTrialInfo;
  return {body:{status:full&&item.url?1:3,url:full?item.url||'':'',phase:item?.freeTrialInfo?'preview_not_full':'account_playback'}};
 }
 if(op==='lyrics'){const {body}=await call('/api/song/lyric',{id:Number(id),tv:-1,lv:-1,rv:-1,kv:-1,_nmclfl:1});return {body:{decodeContent:body.lrc?.lyric||''}};}
 if(op==='accompany')return {body:{status:0,phase:'instrumental_unavailable'}};
 throw new Error('Unsupported operation');
}
const api=makeProvider('netease',operate);export const onRequestGet=api.onRequestGet,onRequestOptions=api.onRequestOptions,onRequestPost=api.onRequestPost;
