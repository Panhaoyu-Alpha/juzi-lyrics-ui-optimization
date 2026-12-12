const crypto=require('crypto');
function createGateway(options){return async function main(event){
 const {getContext,config}=options;
 const identity=getContext()||{};
 const backendReady=!!(config.backend&&/^https:\/\/[a-zA-Z0-9.-]+\/?$/.test(config.backend)&&config.secret&&config.secret.length>=32);
 if(event&&event.action==='health'){
  const result={ok:true,service:'juzi-interactive',version:'0.2.2',identityAvailable:identity.APPID==='wx118ded46a66b05a4'&&typeof identity.OPENID==='string'&&identity.OPENID.length>=10,backendReady};
  if(event.probe===true){result.backendReachable=false;if(backendReady)try{const response=await options.fetch(config.backend.replace(/\/$/,'')+'/health',{method:'GET',signal:AbortSignal.timeout(12000)});const state=await response.json();result.backendReachable=response.ok&&state.service==='juzi-mini-interactive'&&state.configured===true;}catch{}}
  return result;
 }
 if(identity.APPID!=='wx118ded46a66b05a4'||typeof identity.OPENID!=='string'||identity.OPENID.length<10)return {ok:false,code:'IDENTITY_NOT_VERIFIED',error:'未能取得本小程序的微信身份，请用手机微信重试。'};
 const subject='W'+crypto.createHash('sha256').update(identity.APPID+':'+identity.OPENID).digest('hex').slice(0,40);
 if(event&&event.action==='identity')return {ok:true,participantId:subject,backendReady};
 if(!backendReady)return {ok:false,code:'GATEWAY_NOT_CONFIGURED',error:'微信身份已连接，活动后端仍在配置中。'};
 if(!event||event.action!=='sync'||!/^[A-Za-z0-9_-]{22}$/.test(event.room)||!event.packet)return {ok:false,code:'INVALID_REQUEST',error:'房间链接无效，请重新扫码。'};
 if(!Array.isArray(event.packet.actions)||event.packet.actions.length>12)return {ok:false,code:'INVALID_REQUEST',error:'操作内容无效，请重新加入房间。'};
 let profileWarning='';const avatarCache=new Map();
 const actions=[];
 for(const original of event.packet.actions){
  if(!original||typeof original!=='object')return {ok:false,code:'INVALID_REQUEST',error:'操作内容无效，请重新加入房间。'};
  const action={...original};
  if(action.type==='join'){
   const fileID=action.avatarFileID;delete action.avatar;delete action.avatarFileID;
   if(fileID){
    const match=String(fileID).match(/^cloud:\/\/([A-Za-z0-9._-]+)\/audience-avatar\/(W[0-9a-f]{40})\/[A-Za-z0-9_-]+\.(?:jpg|jpeg|png)$/);
    if(match&&config.env&&(match[1]===config.env||match[1].startsWith(config.env+'.'))&&match[2]===subject&&typeof options.resolveAvatar==='function'){
     try{if(!avatarCache.has(fileID))avatarCache.set(fileID,options.resolveAvatar(fileID));const url=await avatarCache.get(fileID);if(typeof url==='string'&&/^https:\/\/[^\s]{1,4000}$/.test(url))action.avatar=url;else profileWarning='头像暂时未同步，昵称和报名仍可正常使用。';}catch{profileWarning='头像暂时未同步，昵称和报名仍可正常使用。';}
    }else profileWarning='头像资料需要重新选择，昵称和报名仍可正常使用。';
   }
  }
  actions.push(action);
 }
 const body=JSON.stringify({appid:identity.APPID,subject,ts:options.now?options.now():Date.now(),room:event.room,packet:{...event.packet,actions}});
 if(body.length>20000)return {ok:false,code:'REQUEST_TOO_LARGE',error:'操作太多，请稍后重试。'};
 const signature=crypto.createHmac('sha256',config.secret).update(body).digest('hex');
 try{const response=await options.fetch(config.backend.replace(/\/$/,'')+'/mini/sync',{method:'POST',headers:{'Content-Type':'application/json','X-Juzi-Signature':signature},body,redirect:'error',signal:AbortSignal.timeout(12000)});const result=await response.json();if(!response.ok)return {ok:false,code:result.error||'BACKEND_UNAVAILABLE',error:'暂时无法连接活动房间，请稍后重试。'};return {...result,...(profileWarning?{profileWarning}:{})};}catch{return {ok:false,code:'NETWORK_ERROR',error:'连接活动房间超时，请检查网络后重试。'};}
};}
module.exports={createGateway};
