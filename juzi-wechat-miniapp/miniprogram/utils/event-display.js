'use strict';
const safeAvatar=value=>typeof value==='string'&&/^https:\/\/[^\s]{1,4000}$/.test(value)?value:'';
function winners(details,ids,scores=[]){
 const byId=new Map((Array.isArray(details)?details:[]).filter(x=>x&&typeof x.id==='string').map(x=>[x.id,x]));
 const ranked=new Map((Array.isArray(scores)?scores:[]).map(x=>[x.id,x]));
 return (Array.isArray(ids)?ids:[]).filter((id,index,list)=>typeof id==='string'&&id&&list.indexOf(id)===index).map((id,i)=>{
  const d=byId.get(id)||ranked.get(id)||{},name=String(d.name||'观众');
  return {id,name,avatar:safeAvatar(d.avatar),initial:Array.from(name)[0]||'♪',place:i+1,count:Number.isSafeInteger(d.count)&&d.count>=0?d.count:0};
 });
}
class LiveBoard{
 constructor(){this.retired=new Set();this.round=null;this.epoch='';this.revision=-1;this.complete=false;this.rows=[];this.signature='';}
 accept(packet){
  if(this.retired.has(packet.id)&&packet.id!==this.round)return false;
  if(this.round!==packet.id){if(this.round)this.retired.add(this.round);if(this.retired.size>32)this.retired.delete(this.retired.values().next().value);this.round=packet.id;this.epoch='';this.revision=-1;this.complete=false;this.rows=[];this.signature='';}
  if(packet.epoch&&this.epoch===packet.epoch&&Number.isSafeInteger(packet.revision)&&packet.revision<=this.revision)return false;
  if(this.complete&&packet.mode==='shake'&&['countdown','playing','paused'].includes(packet.phase))return false;
  if(packet.epoch){this.epoch=packet.epoch;this.revision=Number.isSafeInteger(packet.revision)?packet.revision:this.revision;}
  if(['settling','complete'].includes(packet.phase))this.complete=true;
  return true;
 }
 update(scores,ownId,limit=10){
  const seenIds=new Set(),input=(Array.isArray(scores)?scores:[]).filter(x=>{if(!x||typeof x.id!=='string'||seenIds.has(x.id))return false;seenIds.add(x.id);return true;}).map(x=>({...x,count:Number.isSafeInteger(x.count)&&x.count>=0?x.count:0})),own=input.findIndex(x=>x.id===ownId);
  const max=Math.max(1,...input.map(x=>Math.max(0,Number(x.count)||0))),top=input.slice(0,limit);
  const byId=new Map(top.map((x,i)=>[x.id,{id:x.id,name:String(x.name||'观众'),avatar:safeAvatar(x.avatar),initial:Array.from(String(x.name||'观众'))[0],count:Math.max(0,Number(x.count)||0),rank:i+1,offset:i*104,progress:Math.max(0,Number(x.count)||0)/max}]));
  const ordered=this.rows.filter(x=>byId.has(x.id)).map(x=>byId.get(x.id)),seen=new Set(ordered.map(x=>x.id));for(const x of byId.values())if(!seen.has(x.id))ordered.push(x);
  const signature=JSON.stringify(ordered),changed=signature!==this.signature;this.signature=signature;this.rows=ordered;
  return {changed,rows:ordered,height:top.length*104,score:own<0?0:Math.max(0,Number(input[own].count)||0),rank:own+1};
 }
 reset(){this.round=null;this.rows=[];this.signature='';this.epoch='';this.revision=-1;this.complete=false;}
}
module.exports={LiveBoard,winners};
