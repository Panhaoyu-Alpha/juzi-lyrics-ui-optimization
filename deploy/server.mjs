// Single-process H5 + Pages functions + in-memory room relay for Windows and Cloud.
import { randomBytes } from 'node:crypto';
import { networkInterfaces } from 'node:os';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { Readable } from 'node:stream';
import { extname, resolve, sep } from 'node:path';
import { WebSocketServer, WebSocket } from 'ws';

const root = fileURLToPath(new URL('../', import.meta.url));
const mime = {
  html:'text/html; charset=utf-8', js:'text/javascript; charset=utf-8', css:'text/css; charset=utf-8',
  json:'application/json', svg:'image/svg+xml', jpg:'image/jpeg', jpeg:'image/jpeg', webp:'image/webp',
  png:'image/png', lrc:'text/plain; charset=utf-8', ttf:'font/ttf', woff2:'font/woff2', woff:'font/woff',
  wav:'audio/wav', mp3:'audio/mpeg', apk:'application/vnd.android.package-archive'
};
// The festival listener serves only the phone page. Playback and host commands
// stay on the normal loopback listener.
// One process-local signing key keeps Range requests valid throughout a show.
const musicEnv = {MUSIC_STREAM_SECRET:randomBytes(32).toString('hex')};
const festival = process.argv.includes('--festival');
const guestPort = Number(process.env.JUZI_GUEST_PORT || Number(process.env.PORT || 3000)+1);
const guestFiles = new Set([
  '/event/audience.html','/event/assets/song_catalog.js','/event/assets/mqtt.min.js',
  '/liquid-glass.js','/liquid-glass.css','/event/theme.js','/platform.js','/platform.css','/winui.css','/apple-skin.js','/apple-skin.css','/event-upgrade.css',
  '/event-visuals.js','/event-visuals.css','/ui-foundation.js','/ui-foundation.css',
  '/assets/shake-tick.wav','/shake-sensor.js','/shake-sound.js','/shake-guide.css','/assets/icons/line.svg',
  '/assets/icons/material.svg','/assets/icons/icon-192.png','/event/assets/logo.png','/event/cheers.css'
]);
const addresses = () => Object.values(networkInterfaces()).flat()
  .filter(n=>n.family==='IPv4' && !n.internal && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(n.address))
  .map(n=>'http://'+n.address+':'+guestPort);
async function serve(req, res, guest=false) {
  const protocol=req.headers['x-forwarded-proto']==='https'?'https:':'http:';
  const url = new URL(req.url,protocol+'//'+req.headers.host);
  let path;
  try { path = decodeURIComponent(url.pathname); }
  catch { return res.writeHead(400).end(); }
  if (guest && (req.method!=='GET'||!guestFiles.has(path))) return res.writeHead(404).end();
  if (path==='/event/assets/mqtt.min.js') {
    res.writeHead(200,{'Content-Type':mime.js,'Cache-Control':'no-store'});
    res.write('window.juziGuestOrigins='+JSON.stringify(festival&&!guest?addresses():[])+';\n');
    return createReadStream(resolve(root,'event/local-room.js')).pipe(res);
  }
  if (/^\/api\/(lrc\/(search|lyrics)|audio\/recognize|music\/(kugou|netease|qq|stream))$/.test(path)) {
    const mod = await import('../functions'+path+'.js');
    const handler = mod['onRequest'+req.method[0]+req.method.slice(1).toLowerCase()];
    if (!handler) return res.writeHead(405).end();
    // The Pages adapter has a separate web-origin policy. Dispatch local
    // app calls internally only after verifying the loopback origin here.
    const localMusic=path.startsWith('/api/music/') && ['127.0.0.1','localhost'].includes(url.hostname);
    const headers=new Headers(req.headers);
    if(localMusic && req.method==='POST'){
      const local='http://'+url.hostname+':'+req.socket.localPort;
      if(url.origin!==local||headers.get('origin')!==local||
         !['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress)){
        return res.writeHead(403,{'Content-Type':mime.json}).end('{"error":"请从本机播放器连接音乐平台"}');
      }
      headers.delete('origin');
    }
    const request = new Request(url, {method:req.method, headers,
      body:req.method==='POST' ? Readable.toWeb(req) : undefined, duplex:'half'});
    const response = await handler({request, env:localMusic?musicEnv:{}});
    res.writeHead(response.status, Object.fromEntries(response.headers));
    if (!response.body) return res.end();
    return Readable.fromWeb(response.body).on('error',()=>res.destroy()).pipe(res);
  }
  if (req.method!=='GET' && req.method!=='HEAD') return res.writeHead(405).end();
  if (path==='/') path='/index.html';
  if (path==='/remote') path='/remote.html';
  if (path==='/downloads/juzi-preview.apk' && process.env.JUZI_PREVIEW_APK==='1') {
    const apk=resolve(root,'android-juzi/build/juzi-preview.apk');
    const info=await stat(apk).catch(()=>null);
    if(!info?.isFile())return res.writeHead(404).end();
    res.writeHead(200,{'Content-Type':mime.apk,'Content-Length':info.size,'Cache-Control':'no-store',
      'Content-Disposition':'attachment; filename=juzi-preview.apk'});
    if(req.method==='HEAD')return res.end();
    return createReadStream(apk).on('error',()=>res.destroy()).pipe(res);
  }
  // A standalone installation has its own event rooms, with no external broker or WeChat backend.
  if (path==='/mini-host-config.json') return res.writeHead(200,{'Content-Type':mime.json}).end('{"enabled":false}');
  const type=mime[extname(path).slice(1).toLowerCase()];
  const file=resolve(root,'.'+path);
  if (!type || !file.startsWith(root) || /\\|\0/.test(path) || path.split('/').some(p=>p.startsWith('.')) ||
      (!/^\/(assets|data|lrc|event|downloads)\//.test(path) && path.slice(1).includes('/')) ||
      path.includes('node_modules'+sep)) return res.writeHead(404).end();
  const info=await stat(file).catch(()=>null);
  if (!info?.isFile()) return res.writeHead(404).end();
  const etag='"'+info.size+'-'+Math.trunc(info.mtimeMs)+'"';
  if (req.headers['if-none-match']===etag) return res.writeHead(304,{etag}).end();
  res.writeHead(200,{'Content-Type':type,'Content-Length':info.size,etag,'Cache-Control':'no-cache'});
  if (req.method==='HEAD') return res.end();
  createReadStream(file).on('error',()=>res.destroy()).pipe(res);
}
const server=createServer((req,res)=>serve(req,res).catch(error=>{
  console.error(error.message);
  if(!res.headersSent) res.writeHead(502,{'Content-Type':mime.json});
  res.end('{"error":"上游服务暂不可用"}');
}));
const sockets=new WebSocketServer({noServer:true,maxPayload:4*1024*1024});
const rooms=new Map();
const guests=new WebSocketServer({noServer:true,maxPayload:4096});
function upgrade(req,socket,head,guest=false){
  const url=new URL(req.url,'http://localhost');
  const id=url.searchParams.get('room');
  if(url.pathname!=='/ws'||!id||!/^[A-Za-z0-9_-]{1,32}$/.test(id))return socket.destroy();
  const room=(url.searchParams.has('event')?'event/':'screen/')+id;
  if(guest&&!url.searchParams.has('event'))return socket.destroy();
  (guest?guests:sockets).handleUpgrade(req,socket,head,peer=>{
    peer.guest=guest;
    let packets=0, since=0;
    const members=rooms.get(room) || new Set();
    rooms.set(room,members);
    members.add(peer);
    peer.alive=true;
    peer.on('pong',()=>{peer.alive=true});
    peer.on('error',()=>peer.terminate());
    peer.on('close',()=>{members.delete(peer); if(!members.size) rooms.delete(room)});
    peer.on('message',(message,binary)=>{
      if(guest){
        if(Date.now()-since>=1000){since=Date.now();packets=0;}
        if(binary||++packets>16)return;
        try{
          const [topic,payload]=JSON.parse(message.toString());
          const d=JSON.parse(payload);
          if(topic!=='juzi-stage-lucky/'+id+'/join'||!['join','ready','shake-hit','song-vote','vote-state-request','cheer'].includes(d.type))return;
          if(typeof d.id!=="string"||!/^[A-Z0-9_-]{1,80}$/i.test(d.id))return;
          if(peer.device&&peer.device!==d.id)return;
          peer.device=d.id;
        }catch{return;}
      }
      const audiencePacket=room.startsWith('event/')&&!guest&&message.toString().startsWith('["juzi-stage-lucky/'+id+'/cmd",');
      for(const other of members) {
        if(other===peer||other.readyState!==WebSocket.OPEN||other.bufferedAmount>1024*1024)continue;
        if(other.guest&&!audiencePacket)continue;
        other.send(message,{binary});
      }
    });
  });
}
server.on('upgrade',upgrade);
if(festival){
  const audience=createServer((req,res)=>serve(req,res,true).catch(()=>res.writeHead(500).end()));
  audience.on('upgrade',(req,socket,head)=>upgrade(req,socket,head,true));
  audience.listen(guestPort,'0.0.0.0',()=>console.log('观众入口',addresses().join(' ')||'请连接局域网后重开观众互动'));
}
setInterval(()=>{
  for (const peer of [...sockets.clients,...guests.clients]) {
    if (!peer.alive) peer.terminate();
    else {peer.alive=false; peer.ping();}
  }
},25000).unref();
server.listen(Number(process.env.PORT||3000),festival?'127.0.0.1':process.env.HOST||'127.0.0.1',()=>{
  const link='http://127.0.0.1:'+server.address().port+'/'+(process.argv.includes('--paired')?'?relay=juzi':'');
  console.log('桔子好声音 H5 · '+link);
  if (process.platform==='win32'&&process.argv.includes('--open'))
    spawn('explorer.exe',[link],{stdio:'ignore'}).on('error',()=>console.log('请用浏览器打开上面的地址'));
});
