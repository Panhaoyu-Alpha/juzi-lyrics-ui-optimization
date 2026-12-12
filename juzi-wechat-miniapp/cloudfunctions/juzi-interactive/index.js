const cloud=require('wx-server-sdk');
const https=require('https');
const {createGateway}=require('./gateway');
cloud.init({env:cloud.DYNAMIC_CURRENT_ENV});
function request(url,options){return new Promise((resolve,reject)=>{
 const req=https.request(url,{method:options.method,headers:options.headers},response=>{let size=0,chunks=[];response.on('data',chunk=>{size+=chunk.length;if(size>1000000){response.destroy(Error('response too large'));return;}chunks.push(chunk);});response.on('error',reject);response.on('end',()=>resolve({ok:response.statusCode>=200&&response.statusCode<300,status:response.statusCode,json:async()=>JSON.parse(Buffer.concat(chunks).toString('utf8'))}));});
 req.on('error',reject);req.setTimeout(12000,()=>req.destroy(Error('request timeout')));req.end(options.body);
});}
exports.main=createGateway({getContext:()=>cloud.getWXContext(),fetch:request,resolveAvatar:async fileID=>{const r=await cloud.getTempFileURL({fileList:[{fileID,maxAge:7200}]});const f=r.fileList&&r.fileList[0];if(!f||f.status!==0||!f.tempFileURL)throw Error('avatar unavailable');return f.tempFileURL;},config:{env:'cloud1-d4gt0qa17abc07826',backend:process.env.JUZI_BACKEND_URL,secret:process.env.JUZI_GATEWAY_SECRET}});
