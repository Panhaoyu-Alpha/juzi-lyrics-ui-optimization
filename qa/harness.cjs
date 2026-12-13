const {chromium}=require('playwright-core');module.exports=async function(){const issues=[];const browser=await chromium.launch({executablePath:process.env.JUZI_BROWSER || (process.platform==='win32'?'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe':'/usr/bin/chromium'),headless:true});
const rooms=new Map(),mqttPeers=new Set();
const fakeMQTT=`window.mqtt={connect(){const listeners={},client={connected:true,on(k,fn){(listeners[k]??=[]).push(fn);return client;},emit(k,...args){(listeners[k]||[]).forEach(fn=>fn(...args));return client;},subscribe(topic,opt,cb){if(typeof opt==='function')cb=opt;window.testSubscribe(topic);cb?.(null);},publish(topic,payload){window.testPublish(topic,String(payload));},end(){client.connected=false;}};window.testDeliver=(topic,payload)=>(listeners.message||[]).forEach(fn=>fn(topic,payload));setTimeout(()=>(listeners.connect||[]).forEach(fn=>fn()),80);return client;}};`;
async function context(options={}){
const c=await browser.newContext(options);
await c.routeWebSocket('**/ws?room=*',ws=>{const room=new URL(ws.url()).searchParams.get('room');if(!rooms.has(room))rooms.set(room,new Set());const peers=rooms.get(room);peers.add(ws);ws.onMessage(msg=>{for(const peer of peers)if(peer!==ws)try{peer.send(msg);}catch{}});ws.onClose(()=>peers.delete(ws));});
await c.route('**/assets/mqtt.min.js*',r=>r.fulfill({body:fakeMQTT,contentType:'text/javascript'}));
await c.exposeBinding('testSubscribe',({frame},topic)=>{let peer=[...mqttPeers].find(p=>p.frame===frame);if(!peer){peer={frame,topics:new Set()};mqttPeers.add(peer);}peer.topics.add(topic);});
await c.exposeBinding('testPublish',async({frame},topic,payload)=>{await Promise.all([...mqttPeers].filter(p=>p.topics.has(topic)&&!p.frame.isDetached()).map(p=>p.frame.evaluate(({topic,payload})=>window.testDeliver?.(topic,payload),{topic,payload}).catch(()=>{})));});
c.on('page',p=>{p.on('pageerror',e=>{issues.push(e.message);console.log('PAGE ERROR',e.message)});p.on('console',m=>{if(m.type()==='error'&&!/404|net::|WebSocket/.test(m.text()))issues.push(m.text());});});return c;
}
return {browser,context,issues};};
