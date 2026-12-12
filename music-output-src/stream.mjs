const encode=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const decode=s=>Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
const allowed=value=>{try{const u=new URL(value);return ['http:','https:'].includes(u.protocol)&&!u.username&&!u.password&&/(^|\.)(?:kugou\.com|stream\.qqmusic\.qq\.com|music\.126\.net)$/.test(u.hostname)?u:null;}catch{return null;}};
const key=secret=>crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
export async function addStreams(body,request,env){
 if(!env?.MUSIC_STREAM_SECRET)return body;
 const urls=[body.url,body.backupUrl,body.backup_url].flatMap(x=>Array.isArray(x)?x:[x]).filter(x=>typeof x==='string'&&allowed(x));
 const k=await key(env.MUSIC_STREAM_SECRET),streams=[];
 for(const url of [...new Set(urls)].slice(0,4)){const data=new TextEncoder().encode(JSON.stringify({url,exp:Date.now()+2*60*60*1000,origin:new URL(request.url).origin})),signature=await crypto.subtle.sign('HMAC',k,data);streams.push(new URL(request.url).origin+'/api/music/stream?ticket='+encode(data)+'.'+encode(signature));}
 return {...body,streams};
}
export async function serveStream({request,env}){
 const fail=(status,text)=>new Response(text,{status,headers:{'Cache-Control':'no-store'}});
 if(!env?.MUSIC_STREAM_SECRET)return fail(503,'Stream unavailable');
 const u=new URL(request.url),parts=(u.searchParams.get('ticket')||'').split('.');if(parts.length!==2||parts[0].length>5000||parts[1].length>100)return fail(403,'Invalid stream');
 let data;try{const bytes=decode(parts[0]);if(!await crypto.subtle.verify('HMAC',await key(env.MUSIC_STREAM_SECRET),decode(parts[1]),bytes))return fail(403,'Invalid stream');data=JSON.parse(new TextDecoder().decode(bytes));}catch{return fail(403,'Invalid stream');}
 let target=allowed(data.url);if(!target||data.origin!==u.origin||!Number.isFinite(data.exp)||data.exp<Date.now()||data.exp>Date.now()+2*60*60*1000+60000)return fail(403,'Stream expired');
 const range=request.headers.get('Range');if(range&&!/^bytes=\d*-\d*$/.test(range))return fail(416,'Invalid range');
 const headers=new Headers({'User-Agent':'Mozilla/5.0','Referer':target.hostname.endsWith('qq.com')?'https://y.qq.com/':target.hostname.endsWith('126.net')?'https://music.163.com/':'https://www.kugou.com/','Accept':'audio/*,application/octet-stream;q=0.9,*/*;q=0.5'});if(range)headers.set('Range',range);
 try{let response;for(let redirects=0;redirects<3;redirects++){const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),18000);try{response=await fetch(target,{method:request.method==='HEAD'?'HEAD':'GET',headers,redirect:'manual',signal:controller.signal});}finally{clearTimeout(timer);}if(response.status<300||response.status>=400)break;const next=allowed(new URL(response.headers.get('Location')||'',target).href);await response.body?.cancel();if(!next)return fail(502,'Invalid media redirect');target=next;}
  if(![200,206].includes(response.status)){await response.body?.cancel();return fail(response.status===416?416:502,'Media unavailable');}
  const mime=response.headers.get('Content-Type')||'audio/mpeg';if(/json|text\/|html/i.test(mime)){await response.body?.cancel();return fail(502,'Invalid media response');}
  const output=new Headers({'Content-Type':mime,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Accept-Ranges':'bytes'});for(const name of ['Content-Length','Content-Range'])if(response.headers.has(name))output.set(name,response.headers.get(name));return new Response(request.method==='HEAD'?null:response.body,{status:response.status,headers:output});
 }catch{return fail(502,'Media connection failed');}
}
