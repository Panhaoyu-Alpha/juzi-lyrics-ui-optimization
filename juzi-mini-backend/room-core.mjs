export class RoomCore {
 constructor(saved={}){this.info=saved.info||null;this.owner=saved.owner||'';this.input=saved.input||[];this.output=saved.output||[];this.inSeq=saved.inSeq||0;this.outSeq=saved.outSeq||0;this.batches=saved.batches||[];this.round=saved.round||null;this.shakes=saved.shakes||{};this.hostAt=0;}
 export(){return {info:this.info,owner:this.owner,input:this.input,output:this.output,inSeq:this.inSeq,outSeq:this.outSeq,batches:this.batches,round:this.round,shakes:this.shakes};}
 initialize(owner,info,now){if(this.owner&&owner!==this.owner)throw Error('HOST_KEY_MISMATCH');if(!['juzi','signal'].includes(info.brand)||!/^[A-Z0-9_-]{4,16}$/.test(info.displayRoom))throw Error('INVALID_ROOM');if(this.info&&(info.brand!==this.info.brand||info.displayRoom!==this.info.displayRoom))throw Error('ROOM_ALREADY_BOUND');this.owner=owner;this.info=info;this.hostAt=now;return {ok:true};}
 hostPoll(after,now){this.hostAt=now;return {events:this.input.filter(x=>x.seq>after),cursor:this.inSeq,overflow:!!this.input.length&&after<this.input[0].seq-1};}
 hostPublish(messages,now){
  if(!Array.isArray(messages)||messages.length>50)throw Error('INVALID_COMMANDS');
  const allowed=['round-state','vote-sync','vote-board','song-vote-state','song-lyrics','you','join-error','ready-error','ready-ok','excluded','history-cleared','countdown','start','turn','stop','reset','round-cancelled'];
  for(const m of messages){if(!m||!allowed.includes(m.type))throw Error('INVALID_COMMAND');}
  this.hostAt=now;
  for(const m of messages){
   if(m.type==='round-state'){
    if(this.round&&m.epoch&&m.epoch===this.round.epoch&&Number.isSafeInteger(m.revision)&&Number.isSafeInteger(this.round.revision)&&m.revision<=this.round.revision)continue;
    if(!this.round||this.round.id!==m.id)this.shakes={};
    this.round={...m,deadline:now+Math.max(0,Number(m.remaining)||0)};
   }
   if(['reset','stop','round-cancelled'].includes(m.type)&&this.round)this.round={...this.round,phase:m.type==='stop'?'complete':'idle'};
   const key=m.type==='round-state'?'round-state':m.type+':'+(m.id||'all');this.output=this.output.filter(x=>x.key!==key);this.output.push({key,seq:++this.outSeq,msg:m});
  }
  this.output=this.output.slice(-600);return {ok:true};
 }
 sync(subject,packet,now){
  if(!/^W[0-9a-f]{40}$/.test(subject))throw Error('INVALID_IDENTITY');
  if(!this.info)return {ok:false,error:'ROOM_NOT_FOUND'};
  if(!packet||!/^[A-Za-z0-9_-]{8,80}$/.test(packet.requestId)||!Array.isArray(packet.actions)||packet.actions.length>12)throw Error('INVALID_PACKET');
  const online=now-this.hostAt<12000;
  if(packet.actions.length&&!online)return {ok:false,error:'HOST_OFFLINE'};
  const allowed=['join','ready','song-vote','vote-state-request','shake-batch'];
  for(const a of packet.actions){if(!a||!allowed.includes(a.type))throw Error('INVALID_ACTION');if(a.type==='join'&&(!String(a.name||'').trim()||Array.from(String(a.name)).length>32))throw Error('INVALID_NICKNAME');if(a.type==='song-vote'&&(!Number.isInteger(a.songId)||a.songId<1))throw Error('INVALID_SONG');if(a.type==='shake-batch'&&(!Number.isSafeInteger(a.seq)||a.seq<1||typeof a.round!=='string'))throw Error('INVALID_SHAKE');}
  const batch=subject+':'+packet.requestId;
  if(packet.actions.length&&!this.batches.some(x=>x.key===batch)){
   for(const action of packet.actions){
    let message={type:action.type,id:subject};
    if(action.type==='join'){message.name=String(action.name).trim();message.motionReady=action.motionReady===true;if(typeof action.avatar==='string'&&/^https:\/\/[^\s]{1,4000}$/.test(action.avatar))message.avatar=action.avatar;}
    if(action.type==='song-vote')message.songId=action.songId;
    if(action.type==='shake-batch'){
     const round=this.round;if(!round||round.mode!=='shake'||round.phase!=='playing'||round.id!==action.round||now>=round.deadline||!Array.isArray(round.members)||!round.members.includes(subject))continue;
     const prev=this.shakes[subject]||{seq:0,count:0,at:now-220};if(action.seq<=prev.seq)continue;
     const budget=Math.min(5,Math.floor((now-prev.at)/220));const delta=Math.max(0,Math.min(action.seq-prev.seq,budget));
     this.shakes[subject]={seq:action.seq,count:prev.count+delta,at:delta?now:prev.at};
     if(!delta)continue;message={type:'mini-shake-count',id:subject,round:action.round,count:prev.count+delta};
    }
    this.input.push({seq:++this.inSeq,msg:message});
   }
   this.input=this.input.slice(-5000);this.batches=this.batches.filter(x=>now-x.at<300000).slice(-10000);this.batches.push({key:batch,at:now});
  }
  const after=Number.isSafeInteger(packet.after)?packet.after:0;
  const events=this.output.filter(x=>x.seq>after&&(!x.msg.id||x.msg.type==='round-state'||x.msg.id===subject)).map(x=>({seq:x.seq,msg:x.msg.type==='round-state'?{...x.msg,remaining:this.round&&x.msg.id===this.round.id?Math.max(0,this.round.deadline-now):0}:x.msg}));
  return {ok:true,participantId:subject,brand:this.info.brand,displayRoom:this.info.displayRoom,hostOnline:online,events,cursor:this.outSeq,ack:packet.requestId,now};
 }
}
