// Single-process H5 + Pages functions + in-memory room relay for Windows and Cloud.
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
async function serve(req, res) {
  const protocol=req.headers['x-forwarded-proto']==='https'?'https:':'http:';
  const url = new URL(req.url,protocol+'//'+req.headers.host);
  let path;
  try { path = decodeURIComponent(url.pathname); }
  catch { return res.writeHead(400).end(); }
  if (/^\/api\/(lrc\/(search|lyrics)|audio\/recognize|music\/(kugou|netease|qq|stream))$/.test(path)) {
    const mod = await import('../functions'+path+'.js');
    const handler = mod['onRequest'+req.method[0]+req.method.slice(1).toLowerCase()];
    if (!handler) return res.writeHead(405).end();
    const request = new Request(url, {method:req.method, headers:req.headers,
      body:req.method==='POST' ? Readable.toWeb(req) : undefined, duplex:'half'});
    const response = await handler({request, env:{}});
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
  if (path==='/event/assets/mqtt.min.js') path='/event/local-room.js';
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
server.on('upgrade',(req,socket,head)=>{
  const url=new URL(req.url,'http://localhost');
  const id=url.searchParams.get('room');
  if(url.pathname!=='/ws'||!id||!/^[A-Za-z0-9_-]{1,32}$/.test(id))return socket.destroy();
  const room=(url.searchParams.has('event')?'event/':'screen/')+id;
  sockets.handleUpgrade(req,socket,head,peer=>{
    const members=rooms.get(room) || new Set();
    rooms.set(room,members);
    members.add(peer);
    peer.alive=true;
    peer.on('pong',()=>{peer.alive=true});
    peer.on('error',()=>peer.terminate());
    peer.on('close',()=>{members.delete(peer); if(!members.size) rooms.delete(room)});
    peer.on('message',(message,binary)=>{
      for(const other of members) if(peer!==other && other.readyState===WebSocket.OPEN)
        other.send(message,{binary});
    });
  });
});
setInterval(()=>{
  for (const peer of sockets.clients) {
    if (!peer.alive) peer.terminate();
    else {peer.alive=false; peer.ping();}
  }
},25000).unref();
server.listen(Number(process.env.PORT||3000),process.env.HOST||'127.0.0.1',()=>{
  const link='http://127.0.0.1:'+server.address().port+'/'+(process.argv.includes('--paired')?'?relay=juzi':'');
  console.log('桔子好声音 H5 · '+link);
  if (process.platform==='win32'&&process.argv.includes('--open'))
    spawn('explorer.exe',[link],{stdio:'ignore'}).on('error',()=>console.log('请用浏览器打开上面的地址'));
});
