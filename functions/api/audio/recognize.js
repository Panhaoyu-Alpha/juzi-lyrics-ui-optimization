const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}});
const encoder=new TextEncoder();
export async function signature(params,pcm,digest=(data)=>crypto.subtle.digest('MD5',data)){
 const salt='OIlwieks28dk2k092lksi2UIkp';
 const prefix=encoder.encode(salt+Object.keys(params).sort().map(k=>`${k}=${params[k]}`).join(''));
 const end=encoder.encode(salt),body=new Uint8Array(prefix.length+pcm.length+end.length);
 body.set(prefix);body.set(pcm,prefix.length);body.set(end,prefix.length+pcm.length);
 return [...new Uint8Array(await digest(body))].map(v=>v.toString(16).padStart(2,'0')).join('');
}
export async function onRequestPost({request}){
 const origin=request.headers.get('Origin');
 if(origin&&origin!==new URL(request.url).origin)return json({error:'来源不匹配'},403);
 if(!request.headers.get('Content-Type')?.startsWith('application/octet-stream'))return json({error:'需要 PCM 音频数据'},415);
 if(request.headers.get('X-Juzi-Audio-Format')!=='pcm-s16le-8000')return json({error:'音频格式不支持'},400);
 const size=Number(request.headers.get('Content-Length')||0);if(size>240000)return json({error:'音频片段超过 15 秒'},413);
 const pcm=new Uint8Array(await request.arrayBuffer());
 if(pcm.length<160000||pcm.length>240000||pcm.length%2)return json({error:'请录制 10 至 15 秒的音频'},400);
 const supplied=request.headers.get('X-Juzi-Device')||'';
 const mid=/^[a-f0-9]{32}$/.test(supplied)?supplied:crypto.randomUUID().replaceAll('-','');
 const now=Date.now(),clienttime=Math.floor(now/1000);
 const params={dfid:'-',mid,uuid:'-',appid:1005,clientver:20489,clienttime,fpid:now,area_code:1,include_unpublish:1,useid:0,multi_result:1};
 params.signature=await signature(params,pcm);
 const url=new URL('https://gateway.kugou.com/fingerprint.service/v1/music_trackid_mulit');
 Object.entries(params).forEach(([k,v])=>url.searchParams.set(k,String(v)));
 try{
  const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/octet-stream','User-Agent':'KuGou/11490 (Android)',dfid:'-',mid,clienttime:String(clienttime),'kg-rc':'1','kg-thash':'5d816a0','kg-rec':'1','kg-rf':'B9EDA08A64250DEFFBCADDEE00F8F25F'},body:pcm,signal:AbortSignal.timeout(25000)});
  if(!response.ok)return json({error:`酷狗识曲服务暂不可用（HTTP ${response.status}）`},502);
  const value=await response.json();
  if(value.status!==1)return json({error:'酷狗暂未接受本次识曲，请换一段重试',error_code:value.error_code},502);
  const candidates=(Array.isArray(value.data)?value.data:[]).slice(0,20).map(s=>({
   title:s.songNameSuffix?`${s.songname}（${s.songNameSuffix}）`:s.songname,artist:s.singername||'',album:Array.isArray(s.album)?s.album[0]?.albumname||'':'',
   duration:Number(s.timelength_128||s.timelength_flac||0)/1000,timeoffset:s.timeoffset??null,source:s.source||'',hash:s.hash_hit||s.hash_128||''
  })).filter(s=>s.title);
  return json({candidates,pcmSeconds:Number(value.pcm_second)||pcm.length/16000,serverTime:value.server_time||0});
 }catch(e){return json({error:e.name==='TimeoutError'?'云端识曲超时，请重试':'云端暂时无法连接酷狗识曲服务'},502);}
}
