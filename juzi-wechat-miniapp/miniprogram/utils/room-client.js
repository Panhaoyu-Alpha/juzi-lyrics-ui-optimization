const config=require('../config');
function readRoom(value){
 const source=decodeURIComponent(String(value||'').trim());
 const plain=source.match(/^JUZI:(juzi|signal):([A-Za-z0-9_-]{22})$/);if(plain)return {brand:plain[1],room:plain[2]};
 const scene=source.match(/(?:^|[?&])r=([A-Za-z0-9_-]{22})(?:&|$)/);if(scene)return {brand:/(?:^|[?&])b=s(?:&|$)/.test(source)?'signal':'juzi',room:scene[1]};
 if(/^[A-Za-z0-9_-]{22}$/.test(source))return {brand:'juzi',room:source};
 throw Error('请扫描主持人提供的小程序参与码。');
}
function cloudCall(api,data){return new Promise((resolve,reject)=>{
 if(!config.cloudEnv)return reject(Error('尚未配置云开发环境 ID，请先完成初始化。'));
 if(!api.cloud||typeof api.cloud.callFunction!=='function')return reject(Error('当前微信不支持云开发，请更新微信。'));
 const errors={ROOM_NOT_FOUND:'这个房间尚未开启，请主持人先连接小程序房间。',HOST_OFFLINE:'主持人暂时离线，正在尝试重新连接。',INVALID_NICKNAME:'昵称需要填写，最多32个字。',INVALID_SONG:'这首歌暂时无法投票，请重新选择。'};
 api.cloud.callFunction({name:config.functionName,data,success:r=>r.result&&r.result.ok?resolve(r.result):reject(Error(r.result&&(errors[r.result.error]||errors[r.result.code]||r.result.error||r.result.code)||'活动服务暂未就绪。')),fail:()=>reject(Error('云函数调用失败，请检查环境关联、部署状态和网络。'))});
});}
class RoomClient{
 constructor(call,onUpdate,clock={now:()=>Date.now(),setTimeout,clearTimeout}){this.call=call;this.onUpdate=onUpdate;this.clock=clock;this.running=false;this.queue=[];this.pending=null;this.cursor=0;this.generation=0;this.inflight=0;this.round=null;this.lastCallAt=-Infinity;}
 start(room){this.stop();this.room=room;this.queue=[];this.pending=null;this.cursor=0;this.lastCallAt=-Infinity;this.running=true;this.generation++;this.poll();}
 stop(){this.running=false;this.generation++;this.clock.clearTimeout(this.timer);}
 send(action){if(!this.running)return false;if(action.type==='shake-batch'){const old=this.queue.findIndex(a=>a.type==='shake-batch'&&a.round===action.round);if(old>=0){this.queue[old]=action;return true;}}if(this.queue.length>=60)throw Error('网络繁忙，请稍后重试。');this.queue.push(action);this.clock.clearTimeout(this.timer);if(this.inflight!==this.generation)this.poll();return true;}
 async poll(){if(!this.running||this.inflight===this.generation)return;const delay=750-(this.clock.now()-this.lastCallAt);if(delay>0){this.clock.clearTimeout(this.timer);this.timer=this.clock.setTimeout(()=>this.poll(),delay);return;}const gen=this.generation;this.inflight=gen;this.lastCallAt=this.clock.now();
  if(!this.pending)this.pending={requestId:'R'+this.clock.now().toString(36)+'_'+Math.random().toString(36).slice(2,12),after:this.cursor,actions:this.queue.splice(0,12)};
  try{const result=await this.call({action:'sync',room:this.room,packet:this.pending});if(!this.running||gen!==this.generation)return;
   if(result.ack!==this.pending.requestId)throw Error('房间响应不完整，请稍后重试。');this.cursor=result.cursor;this.pending=null;
   for(const e of result.events||[])if(e.msg.type==='round-state')this.round=e.msg;
   this.onUpdate({ok:true,...result});
  }catch(e){if(this.running&&gen===this.generation)this.onUpdate({ok:false,error:e.message});}
  if(this.inflight===gen)this.inflight=0;
  if(this.running&&gen===this.generation){const active=this.round&&this.round.phase==='playing';this.timer=this.clock.setTimeout(()=>this.poll(),this.queue.length&&!this.pending?100:active?750:1500);}
 }
}
module.exports={readRoom,cloudCall,RoomClient};
