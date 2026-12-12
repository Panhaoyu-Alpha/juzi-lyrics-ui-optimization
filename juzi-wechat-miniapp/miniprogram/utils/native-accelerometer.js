'use strict';
// One native command queue per wx instance, shared by the room and diagnostic page.
const queues=new WeakMap();
function queue(api,job){
 let state=queues.get(api);if(!state){state={busy:false,jobs:[]};queues.set(api,state);}
 state.jobs.push(job);
 function drain(){if(state.busy||!state.jobs.length)return;state.busy=true;let done=false;state.jobs.shift()(()=>{if(done)return;done=true;state.busy=false;drain();});}
 drain();
}
function message(error){return (error&&error.errMsg)||String(error&&error.message||error||'加速度接口调用失败');}
function openAccelerometer(api,listener,callbacks={}){
 const handle={cancelled:false,attached:false,requested:false,started:false};
 const callback=value=>{if(!handle.cancelled)listener(value);};
 function detach(){if(handle.attached){handle.attached=false;try{api.offAccelerometerChange(callback);}catch{}}}
 function stopNative(done){
  let settled=false;const timer=setTimeout(()=>finish(false),4000);
  function finish(confirmed){if(settled)return;settled=true;clearTimeout(timer);if(confirmed){handle.started=false;handle.requested=false;}done(confirmed);}
  try{api.stopAccelerometer({success:()=>finish(true),fail:()=>finish(true),complete:()=>finish(true)});}catch{finish(false);}
 }
 handle.stop=()=>{
  if(handle.cancelled)return;handle.cancelled=true;detach();
  queue(api,done=>{if(!handle.requested&&!handle.started)return done();stopNative(()=>done());});
 };
 queue(api,done=>{
  if(handle.cancelled)return done();
  for(const method of ['startAccelerometer','stopAccelerometer','onAccelerometerChange','offAccelerometerChange'])if(typeof api[method]!=='function'){handle.cancelled=true;callbacks.fail?.({errMsg:'当前微信版本未开放所需的加速度接口'});done();return;}
  let recovery=false;
  function start(){
   if(handle.cancelled)return done();
   handle.requested=true;let settled=false;const timer=setTimeout(()=>failure({errMsg:'startAccelerometer:fail 微信未返回启动结果，请退出小程序后重试'}),5000);
   function failure(error){
    if(settled)return;settled=true;clearTimeout(timer);
    if(handle.cancelled){stopNative(()=>done());return;}
    if(!recovery&&/has enable|already (?:enable|start|run)|should stop pre operation/i.test(message(error))){
     recovery=true;stopNative(confirmed=>{if(confirmed)start();else{handle.cancelled=true;callbacks.fail?.({errMsg:message(error)+'；微信未确认停止，请退出小程序后重试'});done();}});return;
    }
    handle.cancelled=true;callbacks.fail?.(error);done();
   }
   try{api.startAccelerometer({interval:'game',success:()=>{
    if(settled)return;settled=true;clearTimeout(timer);handle.started=true;
    if(handle.cancelled){stopNative(()=>done());return;}
    try{
     // onAccelerometerChange can enable the sensor itself. Register only after start succeeds.
     handle.attached=true;api.onAccelerometerChange(callback);
     callbacks.success?.();
    }catch(error){detach();handle.cancelled=true;callbacks.fail?.(error);stopNative(()=>done());return;}
    done();
   },fail:failure});}catch(error){failure(error);}
  }
  start();
 });
 return handle;
}
module.exports={openAccelerometer,message};
