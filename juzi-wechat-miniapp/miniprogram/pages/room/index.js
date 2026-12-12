const config=require('../../config');
const {readRoom,cloudCall,RoomClient}=require('../../utils/room-client');
const {createShakeSound}=require('../../utils/shake-sound');
const {ShakeDetector}=require('../../utils/shake-detector');
const {openAccelerometer,message:motionError}=require('../../utils/native-accelerometer');
const catalog=require('../../data/catalog');
const profile=require('../../utils/profile');
const {LiveBoard,winners:normalizeWinners}=require('../../utils/event-display');
Page({
 data:{title:'桔子好声音',cloudStatus:'正在检查云环境…',loggedIn:false,loginBusy:false,participantId:'',roomInput:'',room:'',displayRoom:'',name:'',status:'登录微信，加入现场',error:'',online:false,registered:false,inputMethod:'motion',haptics:false,soundEnabled:true,mode:'',phase:'idle',seconds:0,roundLabel:'等待主持人开始',motionReady:false,motionText:'点击检测，再轻摇手机',score:0,rank:0,ranking:[],rankingHeight:0,winnerTop:[],winnerRest:[],result:'',voting:false,voteClosed:false,query:'',songs:[],votes:[],selectedSong:0,voteText:'',details:false},
 onLoad(options){
  this.shakeSound=createShakeSound(wx);this.setData({soundEnabled:this.shakeSound.enabled});this.lastTapAt=0;this.alive=true;this.subject='';this.round=null;this.probeSeq=0;this.detector=new ShakeDetector();this.awaitingParticipation=false;this.board=new LiveBoard();this.resultSignature='';
  this.setData({name:'',avatarFileID:'',avatarUrl:'',avatarBusy:false,avatarStatus:'选择微信头像',profileOpen:false,joining:false,showRoomEntry:false,rankingHeight:0,winnerTop:[],winnerRest:[]});
  try{if(options.scene||options.r){const r=readRoom(options.scene||('r='+options.r+'&b='+(options.b||'j')));this.setData({roomInput:r.room,title:r.brand==='signal'?'识捞 · Signal New House':'桔子好声音'});}}catch(e){this.setData({error:e.message});}
  this.client=new RoomClient(data=>cloudCall(wx,data),state=>this.onState(state));
  this.onLogin();
  this.clock=setInterval(()=>{if(this.alive&&this.round&&['countdown','playing'].includes(this.round.phase))this.setData({seconds:Math.max(0,Math.ceil((this.round.localEnd-Date.now())/1000))});},150);
 },
 onShow(){if(this.resumeRoom&&this.subject){this.client.start(this.resumeRoom);if(this.data.name.trim())this.send({type:'join',name:this.data.name.trim(),motionReady:false});if(this.data.registered&&this.data.mode==='shake'){if(this.data.inputMethod==='tap')this.setData({motionReady:true});else this.onMotion();}}},
 onHide(){this.shakeSound?.pause();this.resumeRoom=this.data.room;this.awaitingParticipation=false;this.client.stop();this.stopMotion();this.setData({online:false,joining:false,status:'返回后会自动连接现场'});},
 onUnload(){this.shakeSound?.destroy();clearTimeout(this.tapFlush);this.alive=false;clearInterval(this.clock);this.client.stop();this.stopMotion();},
 update(p){if(this.alive)this.setData(p);},
 async onLogin(){if(this.data.loginBusy)return;this.setData({loginBusy:true,error:''});try{const result=await cloudCall(wx,{action:'identity'});if(!this.alive)return;this.subject=result.participantId;const saved=profile.load(wx,this.subject);this.setData({loggedIn:true,participantId:result.participantId,name:saved.name||'',nameInitial:Array.from(saved.name||'')[0]||'♪',avatarFileID:saved.avatarFileID||'',status:'微信身份已连接',error:result.backendReady?'':'微信身份已连接，活动房间还在配置中。'});if(saved.avatarFileID)profile.imageUrl(wx,saved.avatarFileID).then(url=>this.update({avatarUrl:url})).catch(()=>{});if(result.backendReady&&this.data.roomInput)this.joinRoom();}catch(e){this.update({error:e.message});}finally{this.update({loginBusy:false});}},
 onRoomInput(e){this.setData({roomInput:e.detail.value});},
 onNameInput(e){const name=Array.from(e.detail.value||'').slice(0,32).join('');this.setData({name,nameInitial:Array.from(name)[0]||'♪'});profile.save(wx,this.subject,{name,avatarFileID:this.data.avatarFileID});},
 onNicknameReview(e){if(e.detail&&e.detail.pass===false){this.setData({name:'',error:'这个昵称未通过微信检查，请重新选择或填写。'});profile.save(wx,this.subject,{name:'',avatarFileID:this.data.avatarFileID});}},
 async onChooseAvatar(e){
  if(this.data.avatarBusy)return;const path=e.detail&&e.detail.avatarUrl;if(!path)return;
  this.setData({avatarBusy:true,avatarStatus:'正在保存头像…',error:''});
  try{const fileID=await profile.upload(wx,this.subject,path);if(!this.alive)return;this.setData({avatarFileID:fileID,avatarUrl:path,avatarStatus:'已保存，下次会记住这个头像'});profile.save(wx,this.subject,{name:this.data.name,avatarFileID:fileID});if(this.data.room&&this.data.name.trim())this.send({type:'join',name:this.data.name.trim(),motionReady:this.data.motionReady});}catch(error){this.update({avatarStatus:'头像未保存，可以重试或仅使用昵称',error:error.message});}finally{this.update({avatarBusy:false});}
 },
 onScan(){wx.scanCode({onlyFromCamera:false,success:r=>{try{const room=readRoom(r.path||r.result);this.setData({roomInput:room.room,title:room.brand==='signal'?'识捞 · Signal New House':'桔子好声音',error:'',showRoomEntry:false});this.joinRoom();}catch(e){this.setData({error:e.message});}},fail:()=>{this.setData({error:'扫码未完成，可重新扫码。'});}});},
 joinRoom(){if(!this.subject)return this.onLogin();let room;try{room=readRoom(this.data.roomInput).room;}catch(e){this.setData({error:e.message});return;}this.resumeRoom=room;this.round=null;this.setData({room,error:'',registered:false,result:'',score:0,rank:0,status:'正在连接房间…'});this.client.start(room);if(this.data.name.trim())this.send({type:'join',name:this.data.name.trim(),motionReady:this.data.motionReady});this.send({type:'vote-state-request'});},
 send(action){try{if(action.type==='join')action={...action,avatarFileID:this.data.avatarFileID||''};if(!this.client.send(action))this.setData({error:'请先加入房间。'});}catch(e){this.setData({error:e.message});}},
 onPrimary(){if(!this.data.room)return this.onScan();if(!this.data.name.trim())return this.openProfile();this.requestParticipation();},
 openProfile(){if(this.data.phase==='playing'&&this.data.registered)return;this.setData({profileOpen:true,error:''});},
 closeProfile(){this.setData({profileOpen:false});},
 ignoreTouch(){},
 toggleRoomEntry(){this.setData({showRoomEntry:!this.data.showRoomEntry});},
 onParticipate(e){const name=String(e&&e.detail&&e.detail.value&&e.detail.value.nickname!==undefined?e.detail.value.nickname:this.data.name).trim();if(!name)return this.setData({error:'在昵称框选择微信昵称，就可以参与了。'});if(this.data.avatarBusy)return this.setData({error:'头像正在保存，请稍等一下。'});this.setData({name,nameInitial:Array.from(name)[0]||'♪',profileOpen:false});profile.save(wx,this.subject,{name,avatarFileID:this.data.avatarFileID});this.requestParticipation();},
 requestParticipation(){
  this.shakeSound?.arm();
  if(!this.data.online)return this.setData({error:'现场正在连接，请稍后再点参与。'});
  this.awaitingParticipation=true;this.setData({joining:true,error:'',status:'正在准备参与…'});
  if(this.data.mode==='shake'&&this.data.inputMethod==='tap')this.setData({motionReady:true});
  if(this.data.mode==='shake'&&!this.data.motionReady){if(!this.motionHandle||this.motionHandle.cancelled)this.onMotion();return;}
  this.completeParticipation();
 },
 completeParticipation(){if(!this.awaitingParticipation)return;this.awaitingParticipation=false;this.send({type:'join',name:this.data.name.trim(),motionReady:this.data.motionReady});this.send({type:'ready'});this.setData({joining:true,status:'报名确认中…',error:''});},
 onMotion(){
  this.stopMotion();if(!this.round||this.round.phase!=='playing')this.detector.reset();let valid=0;const sequence=++this.probeSeq;
  if(!wx.onAccelerometerChange||!wx.startAccelerometer||!wx.offAccelerometerChange){this.awaitingParticipation=false;return this.setData({joining:false,error:'当前微信暂不支持摇一摇，请更新微信后重试。'});}
  this.setData({motionText:'正在准备摇一摇…',error:''});
  this.motionListener=a=>{
   if(!this.alive||sequence!==this.probeSeq||!a||![a.x,a.y,a.z].every(Number.isFinite))return;valid++;
   if(valid>=3&&!this.data.motionReady){this.setData({motionReady:true,motionText:'摇一摇已准备好'});if(this.awaitingParticipation)this.completeParticipation();else if(this.data.registered&&this.data.name.trim()&&this.data.room)this.send({type:'join',name:this.data.name.trim(),motionReady:true});}
   const now=Date.now(),active=this.round&&this.round.mode==='shake'&&this.round.phase==='playing'&&this.round.members.includes(this.subject)&&now<this.round.localEnd;
   if(active&&this.data.inputMethod==='motion'&&this.detector.push(a,now)){this.shakeSound?.hit(now);if(this.data.haptics&&wx.vibrateShort)wx.vibrateShort({type:'light'});this.pendingShake={type:'shake-batch',round:this.round.id,seq:this.detector.seq};}
  };
  this.motionHandle=openAccelerometer(wx,this.motionListener,{fail:e=>{if(sequence!==this.probeSeq)return;this.awaitingParticipation=false;this.stopMotion();this.update({joining:false,motionText:'摇一摇暂未准备好',error:motionError(e)+'；请点击参与重试。'});}});
  this.motionWatch=setTimeout(()=>{if(!this.data.motionReady){this.awaitingParticipation=false;this.update({joining:false,motionText:'摇一摇暂未准备好',error:'手机暂未返回传感器数据，请点击参与重试。'});this.stopMotion();}},4000);
  this.shakeFlush=setInterval(()=>{if(this.pendingShake){const p=this.pendingShake;this.pendingShake=null;this.send(p);}},500);
 },
 onInputMethod(){
  if(['countdown','playing','paused','settling'].includes(this.data.phase))return;
  this.stopMotion();const method=this.data.inputMethod==='tap'?'motion':'tap';this.setData({inputMethod:method,motionReady:method==='tap',error:''});
  if(this.data.registered&&method==='motion')this.onMotion();else if(this.data.name.trim()&&this.data.room)this.send({type:'join',name:this.data.name.trim(),motionReady:method==='tap'});
 },
 onTapShake(){
  const now=Date.now();if(!this.data.online||this.data.inputMethod!=='tap'||this.round?.phase!=='playing'||!this.round.members.includes(this.subject)||now>=this.round.localEnd||now-this.lastTapAt<220)return;
  this.lastTapAt=now;this.shakeSound?.hit(now);this.pendingShake={type:'shake-batch',round:this.round.id,seq:++this.detector.seq};
  if(!this.tapFlush)this.tapFlush=setTimeout(()=>{this.tapFlush=null;if(this.pendingShake){const p=this.pendingShake;this.pendingShake=null;this.send(p);}},200);
  if(this.data.haptics&&wx.vibrateShort)wx.vibrateShort({type:'light'});
 },
 onSound(){const value=!this.data.soundEnabled;this.shakeSound?.setEnabled(value);this.setData({soundEnabled:value});},
 onHaptics(e){this.setData({haptics:!!e.detail.value});},
 stopMotion(){this.probeSeq++;clearTimeout(this.motionWatch);clearInterval(this.shakeFlush);this.pendingShake=null;if(this.motionHandle)this.motionHandle.stop();this.motionHandle=null;this.motionListener=null;if(this.alive)this.setData({motionReady:false});},
 onState(state){
  if(!this.alive)return;if(!state.ok){this.setData({online:false,error:state.error,status:'连接中断，正在重试…'});return;}
  this.setData({online:state.hostOnline,displayRoom:state.displayRoom,title:state.brand==='signal'?'识捞 · Signal New House':'桔子好声音',error:state.profileWarning||'',status:state.hostOnline?(this.data.registered?'已报名，等待活动':'已连接现场'): '主持人暂时离线，请稍候'});
  for(const item of state.events||[])this.consume(item.msg);
 },
 consume(d){
  if(d.type==='stop'&&d.roundId&&this.round?.id&&d.roundId!==this.round.id)return;
  if(d.type==='round-state'){
   if(!this.board)this.board=new LiveBoard();if(!this.board.accept(d))return;
   if(!this.round||this.round.id!==d.id){this.detector.reset();this.pendingShake=null;this.resultSignature='';this.setData({winnerTop:[],winnerRest:[],result:''});}
   this.round={...d,members:Array.isArray(d.members)?d.members:[],localEnd:Date.now()+Math.max(0,Number(d.remaining)||0)};
   if(d.phase!=='playing'){this.shakeSound?.pause();clearTimeout(this.tapFlush);this.tapFlush=null;this.pendingShake=null;}
   if(d.phase==='playing'&&this.data.winnerTop&&this.data.winnerTop.length){this.resultSignature='';this.setData({winnerTop:[],winnerRest:[],result:''});}
   const hasWinners=Array.isArray(d.winnerDetails)&&d.winnerDetails.length>0,view=this.board.update(d.scores,this.subject);this.setData({mode:d.mode,phase:hasWinners?'complete':d.phase,...(view.changed?{ranking:view.rows,rankingHeight:view.height}:{}),score:view.score,rank:view.rank,...(d.phase==='complete'&&!hasWinners?{result:'本轮没有有效成绩'}:{}),roundLabel:d.phase==='countdown'?'准备开始':d.phase==='paused'?'比赛已暂停':d.phase==='settling'?'成绩确认中':d.phase==='playing'?(d.mode==='shake'?'摇一摇比赛中':d.mode==='song'?'一首歌的时间 · 演唱结束揭晓':'活动进行中'):d.phase==='complete'?'本轮已结束':'等待主持人开始'});
   if(Array.isArray(d.winnerDetails)&&d.winnerDetails.length)this.showResult(d.winnerDetails,d.winnerDetails.map(x=>x.id));
  }else if(d.type==='ready-ok'){this.setData({registered:true,joining:false,status:'已参与，等待主持人开始',error:''});}
  else if(d.type==='join-error'||d.type==='ready-error'){this.awaitingParticipation=false;this.setData({registered:false,joining:false,error:d.message||'报名未成功，请重试'});}
  else if(d.type==='excluded'){this.awaitingParticipation=false;this.setData({registered:false,joining:false,status:'本房间已中过奖，暂不参与',result:'本房间已中过奖'});}
  else if(d.type==='reset'||d.type==='history-cleared'||d.type==='round-cancelled'){this.awaitingParticipation=false;this.pendingShake=null;this.detector.reset();if(this.board)this.board.reset();this.resultSignature='';this.setData({registered:false,joining:false,result:'',score:0,rank:0,ranking:[],rankingHeight:0,winnerTop:[],winnerRest:[],seconds:0,status:d.type==='round-cancelled'?'本轮已取消':'新一轮开放报名',phase:'idle'});if(this.round)this.round.phase='idle';}
  else if(d.type==='stop'){const ids=d.winners||[d.winner].filter(Boolean),won=ids.includes(this.subject);this.awaitingParticipation=false;this.stopMotion();if(this.round)this.round.phase='complete';if(this.board)this.board.complete=true;this.showResult(d.winnerDetails,ids);this.setData({joining:false,phase:'complete',seconds:0,roundLabel:'本轮已结束',...(this.data.registered||won?{registered:false,result:won?'恭喜你，中奖了！':'本轮结束，下次好运',status:'本轮已结束'}:{})});}
  else if(d.type==='vote-sync'||d.type==='vote-board'){this.setData({voting:d.enabled!==false,voteClosed:!!d.closed,votes:Array.isArray(d.songs)?d.songs:[]});}
  else if(d.type==='song-vote-state'){this.setData({voteClosed:!!d.closed,...(!d.closed?{votes:[],voteText:''}:{})});}
 },
 showResult(details,ids){
  const list=normalizeWinners(details,ids,this.round&&this.round.scores||[]),signature=JSON.stringify(list);if(signature===this.resultSignature)return;this.resultSignature=signature;
  this.setData({winnerTop:list.slice(0,3),winnerRest:list.slice(3),phase:'complete',seconds:0});
 },
 onWinnerAvatarError(e){const id=e.currentTarget.dataset.id,withoutPhoto=list=>(list||[]).map(x=>x.id===id?{...x,avatar:''}:x);this.setData({winnerTop:withoutPhoto(this.data.winnerTop),winnerRest:withoutPhoto(this.data.winnerRest)});},
 onSearch(e){const query=e.detail.value.trim(),q=query.toLowerCase();this.setData({query,songs:q?catalog.filter(x=>(x.title+' '+x.artist+' '+(x.py||'')).toLowerCase().includes(q)).slice(0,12):[]});},
 onVote(e){if(!this.data.voting||this.data.voteClosed)return;if(!this.data.name.trim())return this.openProfile();this.send({type:'join',name:this.data.name.trim(),motionReady:this.data.motionReady});this.send({type:'song-vote',songId:Number(e.currentTarget.dataset.id)});this.setData({voteText:'投票已提交，等待现场榜单更新'});},
 onDiagnostic(){wx.navigateTo({url:'/pages/motion/index'});}
});
