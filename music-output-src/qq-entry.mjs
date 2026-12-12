import handleRequest from '@yakult-green-tea/qq-music-api/serverless';
import {makeProvider,parseCookie} from './provider-common.mjs';
const artist=rows=>(Array.isArray(rows)?rows:[]).map(x=>x.name||x.title||'').filter(Boolean).join(' / ');
async function operate(op,p,env){
 const cookie=parseCookie(p.cookie);
 async function call(path,params={}){
  const url=new URL('https://qq-adapter.internal'+path);for(const [k,v]of Object.entries(params))url.searchParams.set(k,String(v));
  const headers=new Headers();if(cookie.token)headers.set('X-QQ-Session',cookie.token);
  const response=await handleRequest(new Request(url,{headers}),env),body=await response.json();
  if(response.status>=400||body.code>=400&&body.code<800){const error=new Error('QQ request failed');error.phase=path;error.httpStatus=response.status;error.publicMessage=body.code===401?'QQ音乐会话已失效，请重新连接':body.code===501?'QQ音乐连接服务尚未配置完成':'QQ音乐暂未完成请求，请稍后重试';throw error;}return body;
 }
 if(op==='register')return {body:{status:1}};
 if(op==='sessionCheck'){
  if(!cookie.token)return {body:{authenticated:false}};
  const body=await call('/login/status');return {body:{authenticated:!!body.data?.profile}};
 }
 if(op==='channels')return {body:await call('/login/channels')};
 if(op==='qrKey'){
  const key=await call('/login/qr/key',{channel:p.channel==='wechat'?'wechat':'qq'}),unikey=key.data?.unikey;
  if(!unikey)throw new Error('No QR key');const qr=await call('/login/qr/create',{key:unikey});
  return {body:{status:1,data:{qrcode:unikey,qrcode_img:qr.data?.qrimg}}};
 }
 if(op==='qrCheck'){
  const result=await call('/login/qr/check',{key:p.key}),cookies=parseCookie(result.cookie),token=cookies.qqmusic_session||result.data?.token;
  if(Number(result.code)===803&&!token)throw new Error('Missing confirmed session');
  return {body:{status:1,data:{status:({800:0,801:1,802:2,803:4})[Number(result.code)]??1}},cookie:token?['token='+token,'userid=qq']:[]};
 }
 if(op==='search'){
  const body=await call('/search',{keyword:p.keywords,limit:20,page:1,type:'song'});
  const rows=body.items||body.data?.items||body.data?.list||body.data?.song?.list||body.response?.data?.song?.list||body.response?.data?.body?.song?.list||[];
  return {body:{status:1,data:{lists:rows.map(x=>({FileHash:'qq:'+(x.mid||x.songmid),OriSongName:x.title||x.name||x.songname,SingerName:artist(x.singer||x.artists),AlbumName:x.album?.title||x.album?.name||x.albumname||'',Duration:Number(x.interval)||Number(x.duration)/1000||0}))}}};
 }
 const id=String(p.hash||p.id||'').replace(/^qq:/,'');if(!/^[A-Za-z0-9]{6,32}$/.test(id))throw Object.assign(new Error('Invalid track'),{publicMessage:'歌曲标识无效'});
 if(op==='url'||op==='urlAuth'){
  const body=await call('/getMusicPlay/'+id,{quality:'128'}),entry=body.data?.playUrl?.[id];
  const full=entry&&!entry.error&&!entry.preview&&entry.source?.kind!=='preview'&&entry.source?.kind!=='unknown';
  return {body:{status:full&&entry.url?1:3,url:full?entry.url||'':'',phase:entry?.preview||entry?.source?.kind==='preview'?'preview_not_full':'account_playback'}};
 }
 if(op==='lyrics'){const body=await call('/getLyric',{songmid:id});return {body:{decodeContent:typeof body.response?.lyric==='string'?body.response.lyric:''}};}
 if(op==='accompany')return {body:{status:0,phase:'instrumental_unavailable'}};
 throw new Error('Unsupported operation');
}
const api=makeProvider('qq',operate);export const onRequestGet=api.onRequestGet,onRequestOptions=api.onRequestOptions,onRequestPost=api.onRequestPost;
