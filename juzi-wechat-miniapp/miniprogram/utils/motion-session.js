'use strict';
const {openAccelerometer,message:motionError}=require('./native-accelerometer');

// Owns one short-lived sensor subscription. No network or persistent storage.
class MotionSession {
  constructor(api, onUpdate, clock) {
    this.api=api;this.onUpdate=onUpdate;this.clock=clock||{now:()=>Date.now(),setInterval,clearInterval};
    this.run=0;this.running=false;this.reset();
  }
  reset(){this.stats={events:0,valid:0,changes:0,maxDelta:0,axes:null};this.previous=null;this.error='';this.reason='';this.apiStarted=false;}
  start(){
    if(this.running)return;
    this.reset();this.running=true;const id=++this.run;this.started=this.clock.now();this.deadline=this.started+12000;
    if(typeof this.api.startAccelerometer!=='function'||typeof this.api.onAccelerometerChange!=='function'||typeof this.api.offAccelerometerChange!=='function'){
      this.error='当前微信版本未开放所需的加速度接口';this.stop('error');return;
    }
    this.listener=value=>{
      if(!this.running||id!==this.run)return;
      if(this.clock.now()>=this.deadline){this.stop('complete');return;}
      this.stats.events++;
      if(value&&[value.x,value.y,value.z].every(Number.isFinite)){
        const axes=[value.x,value.y,value.z];this.stats.valid++;this.stats.axes=axes;
        if(this.previous){const delta=Math.hypot(...axes.map((v,i)=>v-this.previous[i]));this.stats.maxDelta=Math.max(this.stats.maxDelta,delta);if(delta>.03)this.stats.changes++;}
        this.previous=axes;
      }
    };
    this.timer=this.clock.setInterval(()=>{if(this.clock.now()>=this.deadline)this.stop('complete');else this.emit();},100);
    try{
      this.sensor=openAccelerometer(this.api,this.listener,{success:()=>{
        if(id!==this.run||!this.running){if(!this.running)this.stopSensor();return;}
        this.apiStarted=true;this.emit();
      },fail:e=>{if(id!==this.run||!this.running)return;this.error=motionError(e);this.stop('error');}});
    }catch(e){this.error=e.message||String(e);this.stop('error');}
    this.emit();
  }
  stopSensor(){if(this.sensor)this.sensor.stop();}
  stop(reason){
    if(!this.running)return;
    this.running=false;this.reason=reason||'manual';this.clock.clearInterval(this.timer);
    this.listener=null;this.stopSensor();this.emit();
  }
  summary(){
    if(this.error)return '接口返回失败，尚未确认能否获取数据。';
    if(this.reason==='background')return '检测时切到了后台，结果不完整，请保持页面在前台重试。';
    if(this.running)return this.stats.valid?'已收到有效数据，请继续轻摇手机。':'等待微信传来真实加速度数据…';
    if(!this.reason)return '等待开始，不会自动读取传感器。';
    if(!this.stats.events)return this.apiStarted?'接口调用成功，但没有收到加速度数据。':'没有收到数据，接口也未确认启动成功。';
    if(!this.stats.valid)return '收到回调，但坐标数据无效，不能用于摇动检测。';
    return this.stats.changes?'已读取到变化的加速度数据，可以继续验证摇一摇比赛。':'能读取加速度，但没有明显变化，请轻摇手机后重测。';
  }
  snapshot(){return {...this.stats,axes:this.stats.axes&&this.stats.axes.slice(),running:this.running,seconds:this.running?Math.max(0,Math.ceil((this.deadline-this.clock.now())/1000)):0,apiStarted:this.apiStarted,error:this.error,reason:this.reason,summary:this.summary()};}
  emit(){this.onUpdate(this.snapshot());}
}
module.exports={MotionSession};
