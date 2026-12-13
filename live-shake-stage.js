/* Presentation adapter: receives host state; never invents scores, winners or phase transitions. */
(function(root){
 'use strict';let mounted=false,stage,wrap,qr,marker,state,actions,previousPhase='',board,drawer=false,revealKey='',audioContext=null,festival=null,boardObserver=null;
 const settings={effects:'high',muted:true,volume:.25,reduced:matchMedia('(prefers-reduced-motion: reduce)').matches};
 try{const p=JSON.parse(localStorage.getItem('juzi_livePresentation')||'null');if(p){if(['low','medium','high'].includes(p.effects))settings.effects=p.effects;settings.muted=p.muted!==false;settings.volume=Math.max(0,Math.min(1,Number.isFinite(p.volume)?p.volume:.25));settings.reduced=settings.reduced||p.reduced===true;}}catch{/* Defaults are valid when browser storage is unavailable. */}
 const save=()=>{try{localStorage.setItem('juzi_livePresentation',JSON.stringify(settings));}catch{}};
 const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
 function face(item){const n=el('span','lsFace',Array.from(item.name||'观众')[0]);if(typeof item.avatar==='string'&&/^https:\/\/[^\s]{1,4000}$/.test(item.avatar)){const im=new Image();im.alt='';im.referrerPolicy='no-referrer';im.src=item.avatar;im.onerror=()=>im.remove();n.append(im);}return n;}
 function sound(kind){try{const volume=settings.volume*(root.parent.JuziSound?.level()??1);if(settings.muted||!volume)return;audioContext ||= new (root.AudioContext||root.webkitAudioContext)();if(audioContext.state!=='running')return;const tones=kind==='complete'?[660,880]:kind==='award'?[523,659,784]:[550];tones.forEach((hz,i)=>{const o=audioContext.createOscillator(),g=audioContext.createGain(),at=audioContext.currentTime+i*.11;o.frequency.value=hz;g.gain.setValueAtTime(0,at);g.gain.linearRampToValueAtTime(volume*.12,at+.008);g.gain.exponentialRampToValueAtTime(.0001,at+.11);o.connect(g).connect(audioContext.destination);o.start(at);o.stop(at+.13);});}catch{/* Unsupported or suspended audio leaves the visual experience intact. */}}
 function setDrawer(value){drawer=value;document.body.classList.toggle('ls-tools-open',drawer);stage.querySelector('[data-ls=tools]').setAttribute('aria-expanded',String(drawer));wrap.inert=state?.mode==='shake'&&!drawer;wrap.setAttribute('role','region');wrap.removeAttribute('aria-modal');stage.querySelector('.lsShade').hidden=true;if(drawer)wrap.querySelector('.lsToolsClose')?.focus();else stage.querySelector('[data-ls=tools]').focus();}
 function setPresentation(patch={}){
  if(['low','medium','high'].includes(patch.effects))settings.effects=patch.effects;
  if(typeof patch.muted==='boolean'){settings.muted=patch.muted;if(!settings.muted){try{audioContext ||= new (root.AudioContext||root.webkitAudioContext)();void audioContext.resume().catch(()=>{});}catch{}}}
  if(typeof patch.reduced==='boolean')settings.reduced=patch.reduced;
  if(Number.isFinite(patch.volume))settings.volume=Math.max(0,Math.min(1,patch.volume));
  save();if(stage){applyEffects();const options=wrap.querySelector('.lsVisualSettings');options.querySelector('select').value=settings.effects;options.querySelector('[data-reduced]').checked=settings.reduced;options.querySelector('[data-muted]').checked=settings.muted;options.querySelector('[type=range]').value=settings.volume*100;}
  root.dispatchEvent(new Event('juzi-live-presentation-change'));
 }
 function mount(){
  mounted=true;document.body.classList.toggle('lsEmbedded',root.parent!==root);wrap=document.querySelector('.wrap');stage=el('section','liveShakeStage');stage.setAttribute('aria-label','摇一摇比赛大屏');stage.hidden=true;
  stage.innerHTML='<div class="lsAmbient" aria-hidden="true"></div><header class="lsHeader"><div class="lsBrand"><img src="assets/logo.png" alt="桔子好声音"><div><small>JUZI / LIVE</small><h1>摇一摇挑战赛</h1></div></div><div class="lsClock"><span>剩余时间</span><strong>00:40</strong></div><div class="lsConnection"><i></i><span></span><b></b></div></header><nav class="lsNavigation" aria-label="互动模式"><label>互动玩法 <select data-live-mode><option value="shake">摇一摇挑战赛</option><option value="song">一首歌的时间</option><option value="auto">倒计时随机揭晓</option><option value="manual">手动停止选中</option></select></label><button data-ls="exit">返回歌词 '+juziIcon('close')+'</button></nav><main class="lsContent"><section class="lsLobby"><div class="lsWelcome"><p>STAGE  /  01</p><h2>摇一摇<br><em>挑战赛</em></h2><div class="lsRule">扫码加入 · 轻轻摇动 · 也可轻点</div><div class="lsJoinCount"><strong>0</strong><span>人已参与<br><small>等待主持人开始比赛</small></span></div></div><div class="lsQRSlot"></div><div class="lsRecent"><div></div><span>观众陆续加入中</span></div></section><section class="lsPrepare" hidden><p>GET READY</p><div class="lsCountdownRing"><svg viewBox="0 0 200 200" aria-hidden="true"><circle cx="100" cy="100" r="90"/><circle class="lsArc" cx="100" cy="100" r="90"/></svg><strong>3</strong></div><h2>比赛即将开始</h2><span>请握稳手机，留意周围，轻轻摇动即可</span></section><section class="lsRace" hidden><div class="lsBoardHead"><span>领先选手 / TOP 5</span><span>实时追赶榜</span></div><div class="lsRankBoard" role="list" aria-label="实时排名"></div><div class="lsTimeProgress"><i></i></div><div class="lsOtherParticipants"></div><div class="lsRaceFooter"><span class="lsRound"></span><span class="lsPartySignature">JUZI LIVE PARTY</span><div class="lsFooterIdentity"><span class="lsTotal"></span><span>桔子好声音</span></div></div></section><section class="lsSettlement" hidden aria-live="polite"><div class="lsFreezeMark">✓</div><p>比赛结束 · 积分已冻结</p><h2></h2><span></span><div class="lsSettlementActions"><button data-ls="confirm">重试确认成绩</button><button data-ls="reveal">揭晓获奖者</button></div></section><section class="lsAwards" hidden><p>CHAMPIONS · <span></span></p><h2>荣耀时刻</h2><div class="lsPodium"></div><div class="lsExtraWinners"></div><p class="lsThanks">恭喜获奖选手 · 感谢现场每一位观众</p></section></main><footer class="lsToolbar"><div class="lsPhase" role="status"></div><div><button data-ls="pause">暂停比赛</button><button data-ls="end">提前结束</button><button data-ls="start">开始比赛</button><button data-ls="next">下一轮报名</button><button data-ls="tools" aria-expanded="false">主持工具</button><button data-ls="ranking" hidden>完整排名</button></div></footer><div class="lsShade" hidden></div>';
  // Artwork lives behind the score board, outside the QR and hit targets.
  const beams=el('div','lsRig');
  beams.setAttribute('aria-hidden','true');
  for(let i=0;i<18;i++){
    const bar=el('i');
    bar.style.setProperty('--angle',(i%9-4)*13+'deg');
    bar.style.setProperty('--delay',(-i*.24)+'s');
    beams.append(bar);
  }
  stage.prepend(beams);
  const stats=el('div','lsEnergy');
  stats.innerHTML='<b>全场累计</b><strong>0</strong><span>次</span>';
  stage.querySelector('.lsNavigation label').after(stats);
  const overtake=el('div','lsOvertake');
  overtake.hidden=true;
  stage.querySelector('.lsContent').append(overtake);
  const ambient=stage.querySelector('.lsAmbient');festival=typeof root.JuziFestivalBackground==='function'?new root.JuziFestivalBackground(ambient):null;
  document.body.append(stage);const close=el('button','lsToolsClose','');close.innerHTML=juziIcon('close');close.type='button';close.setAttribute('aria-label','关闭主持工具');close.onclick=()=>setDrawer(false);const toolsHeader=el('div','lsToolsHeading');toolsHeader.append(el('h2',null,'主持工具'),close);wrap.prepend(toolsHeader);
  const options=el('section','lsVisualSettings');options.innerHTML='<h3>赛事呈现</h3><label>动效强度 <select aria-label="赛事动效强度"><option value="low">低</option><option value="medium">中</option><option value="high">高</option></select></label><label><input type="checkbox" data-reduced> 减少动态效果</label><label><input type="checkbox" data-muted> 关闭音效</label><label>音效音量 <input type="range" min="0" max="100" aria-label="音效音量"></label><p>音效默认关闭，避免干扰演出。</p>';wrap.append(options);
  options.querySelector('select').value=settings.effects;options.querySelector('[data-reduced]').checked=settings.reduced;options.querySelector('[data-muted]').checked=settings.muted;options.querySelector('[type=range]').value=settings.volume*100;
  options.onchange=e=>{if(e.target.matches('select'))settings.effects=e.target.value;else if(e.target.matches('[data-reduced]'))settings.reduced=e.target.checked;else if(e.target.matches('[data-muted]')){settings.muted=e.target.checked;if(!settings.muted){try{audioContext ||= new (root.AudioContext||root.webkitAudioContext)();void audioContext.resume();}catch{}}}else settings.volume=Number(e.target.value)/100;save();applyEffects();root.dispatchEvent(new Event('juzi-live-presentation-change'));};
  const handlers={exit:()=>{if(root.parent!==root&&typeof root.parent.setLiveLuckyHostVisible==='function')root.parent.setLiveLuckyHostVisible(false);else location.href=new URL('../index.html',location.href).href;},tools:()=>setDrawer(!drawer),start:()=>{setDrawer(false);actions.start();},pause:()=>actions.pause(),end:()=>actions.end(),confirm:()=>actions.confirm(),reveal:()=>actions.reveal(),next:()=>actions.next(),ranking:()=>showRanking()};
  stage.querySelectorAll('[data-ls]').forEach(n=>{n.type='button';n.onclick=()=>handlers[n.dataset.ls]?.();});stage.querySelector('.lsShade').onclick=()=>setDrawer(false);document.addEventListener('keydown',e=>{if(e.key==='Escape'&&drawer){e.preventDefault();setDrawer(false);}});
  const basic=el('div','lsBasicControls');basic.innerHTML='<label>中奖人数 <input data-live-count type="number" min="1" max="99" inputmode="numeric"></label><label><input data-live-exclude type="checkbox"> 排除历史中奖者</label>';
  stage.querySelector('.lsWelcome').append(basic);
  const matchTime=el('select');
  matchTime.dataset.liveDuration='';
  matchTime.setAttribute('aria-label','比赛时长');
  for(const n of [15,25,40])matchTime.add(new Option(n+' 秒',n));
  matchTime.onchange=()=>{document.getElementById('shakeDuration').value=matchTime.value;};
  basic.prepend(matchTime);
  for(const input of document.querySelectorAll('.liveShakeStage input[type=checkbox],.lsVisualSettings input[type=checkbox]'))input.setAttribute('role','switch');
  for(const [selector,id]of [['[data-live-mode]','drawMode'],['[data-live-count]','winnerAmount'],['[data-live-exclude]','excludeWinners']])stage.querySelector(selector).onchange=e=>{const target=document.getElementById(id);if(target.disabled)return;if(e.target.type==='checkbox')target.checked=e.target.checked;else target.value=e.target.value;target.dispatchEvent(new Event('change',{bubbles:true}));};
  board=new Board(stage.querySelector('.lsRankBoard'));boardObserver=new ResizeObserver(()=>{if(state?.phase==='playing'||state?.phase==='paused')board.update(state.scores||[],state.phase==='paused');});boardObserver.observe(stage.querySelector('.lsRace'));applyEffects();
 }
 function applyEffects(){stage.dataset.effects=settings.effects;stage.classList.toggle('lsReduced',settings.reduced||matchMedia('(prefers-reduced-motion: reduce)').matches);if(board)board.reduced=settings.reduced||matchMedia('(prefers-reduced-motion: reduce)').matches||settings.effects==='low';if(festival&&state)festival.setState({reduced:settings.reduced||matchMedia('(prefers-reduced-motion: reduce)').matches,effects:settings.effects});}
 const TRACK_PALETTE=[['#be722f','#ffda80','#ffc06a70'],['#287fcf','#64dcff','#53c9ff70'],['#8555d4','#d0a1ff','#bd8aff70'],['#20a585','#71f2bb','#65ffc070'],['#cb4f70','#ff9a80','#ff897d70'],['#b34da8','#fca5dc','#ffa2e070'],['#535acf','#a3b2ff','#849cff70']];
 class Board{
  constructor(node){this.node=node;this.nodes=new Map();this.colors=new Map();this.frame=0;this.reduced=settings.reduced||settings.effects==='low';this.last=0;this.moves=0;this.round='';this.scale=12;this.targetScale=12;this.expansions=0;this.total=0;this.other=stage.querySelector('.lsOtherParticipants');this.empty=el('div','lsEmptyRace','等待本轮参与者');this.node.append(this.other,this.empty);}
  setRound(id){if(this.round===id)return;this.round=id;this.stop();for(const row of this.nodes.values())clearTimeout(row.leaving);this.nodes.clear();this.node.replaceChildren(this.other,this.empty);this.colors.clear();this.scale=this.targetScale=12;this.expansions=0;this.total=0;}
  stop(){if(this.frame)cancelAnimationFrame(this.frame);this.frame=0;}
  update(raw,frozen=false){
   const items=raw.filter(item=>item&&typeof item.id==='string'&&Number.isFinite(item.count)&&item.count>=0);if(items.length!==raw.length)console.warn('赛道忽略无效显示数据');
   const width=this.node.clientWidth,height=this.node.clientHeight;if(!width||!height)return;const split=width>=680&&items.length>5,gap=split?Math.max(18,width*.021):0,left=split?(width-gap)*.783:width,right=width-left-gap,list=items.slice(0,split?11:5),max=Math.max(0,...items.map(x=>x.count)),ids=new Set(list.map(x=>x.id));this.total=items.length;
   stage.classList.toggle('lsSplit',split);
   this.node.style.setProperty('--racers',Math.max(1,Math.min(items.length,5)));this.empty.hidden=items.length>0;
   if(max>this.targetScale*.96){this.targetScale=Math.ceil(Math.max(this.targetScale*1.18,max*1.12)/4)*4;this.expansions++;}
   for(const item of items)if(!this.colors.has(item.id))this.colors.set(item.id,TRACK_PALETTE[this.colors.size%TRACK_PALETTE.length]);
   for(const [id,row]of this.nodes)if(!ids.has(id)&&!row.leaving){if(this.reduced||frozen){row.node.remove();this.nodes.delete(id);}else{row.node.classList.add('lsDeparting');row.leaving=setTimeout(()=>{row.node.remove();this.nodes.delete(id);},200);}}
   list.forEach((item,i)=>{
    const side=i>=5,rank=i+1,rowHeight=(height-(side?34:0))/(side?6:Math.max(3,Math.min(items.length,5))),targetY=side?(i-5)*rowHeight:i*rowHeight+Math.max(0,3-items.length)*rowHeight/2,targetX=side?left+gap:0;let row=this.nodes.get(item.id);
    if(!row){const node=el('div','lsRankRow');node.dataset.id=item.id;node.setAttribute('role','listitem');node.innerHTML='<b></b><div class="lsIdentity"></div><div class="lsRaceTrack"><div class="lsRaceTravel"><div class="lsRaceFill"></div><div class="lsRaceHead"><img src="../assets/juzi-race-head.svg" alt="" draggable="false"></div></div></div><strong></strong>';const color=this.colors.get(item.id);['dark','light','glow'].forEach((name,j)=>node.style.setProperty('--track-'+name,color[j]));row={node,x:targetX,y:targetY,vx:0,vy:0,tx:targetX,ty:targetY,count:item.count,target:item.count,rank,name:'',color};this.nodes.set(item.id,row);this.node.append(node);if(!this.reduced&&!frozen)node.animate([{opacity:0},{opacity:1}],{duration:200});}
    if(row.leaving){clearTimeout(row.leaving);row.leaving=null;row.node.classList.remove('lsDeparting');}
    if(row.tx!==targetX||row.ty!==targetY)this.moves++;
    if(rank<row.rank&&!this.reduced&&!frozen)row.node.animate([{boxShadow:'inset 0 0 0 1px '+row.color[1],backgroundColor:'rgba(67,35,84,.94)'},{boxShadow:'inset 0 0 0 1px transparent',backgroundColor:'rgba(24,14,40,.86)'}],{duration:650});
    row.rank=rank;row.tx=targetX;row.ty=targetY;row.target=item.count;row.node.dataset.rank=rank;row.node.setAttribute('aria-posinset',rank);row.node.setAttribute('aria-setsize',items.length);row.node.classList.toggle('lsChaser',side);row.node.style.width=(side?right:left)+'px';row.node.style.height=Math.max(22,rowHeight-10)+'px';row.node.style.setProperty('--score-width',Math.max(side?4.2:5.2,String(Math.round(item.count)).length+1.2)+'ch');row.node.style.setProperty('--ls-row-height',Math.max(22,rowHeight-10)+'px');row.node.style.setProperty('--ls-row-size',Math.max(16,Math.min(side?30:56,rowHeight*.42))+'px');row.node.querySelector('b').textContent=String(rank).padStart(2,'0');
    if(row.name!==item.name){row.node.querySelector('.lsIdentity').textContent=item.name||'观众';row.node.querySelector('.lsIdentity').title=item.name||'观众';row.name=item.name;}
    if(this.reduced||frozen){row.x=row.tx;row.y=row.ty;row.vx=row.vy=0;row.count=row.target;this.scale=this.targetScale;}this.paint(row);
   });
   const other=stage.querySelector('.lsOtherParticipants');other.hidden=!split||items.length<=11;other.textContent='另有 '+Math.max(0,items.length-11)+' 位参与者';other.style.width=right+'px';other.style.left=(left+gap)+'px';
   if(!this.frame&&!this.reduced&&!frozen){this.last=performance.now();this.frame=requestAnimationFrame(t=>this.tick(t));}else if(this.reduced||frozen)this.stop();
  }
  paint(row){row.node.style.transform='translate3d('+row.x+'px,'+row.y+'px,0)';row.node.querySelector('strong').textContent=Math.round(row.count);row.node.querySelector('.lsRaceTrack').style.setProperty('--progress',Math.max(0,Math.min(1,row.count/this.scale)));}
  tick(now){this.frame=0;const dt=Math.min(.04,Math.max(.001,(now-this.last)/1000));this.last=now;let moving=false;this.scale+=(this.targetScale-this.scale)*(1-Math.exp(-8*dt));if(Math.abs(this.scale-this.targetScale)<.05)this.scale=this.targetScale;else moving=true;
   for(const row of this.nodes.values()){if(row.leaving)continue;for(const [key,v,target]of [['x','vx','tx'],['y','vy','ty']]){const p=root.JuziEventVisuals.spring(row[key],row[v],row[target],dt);row[key]=p.y;row[v]=p.v;if(Math.abs(row[key]-row[target])<.1&&Math.abs(row[v])<.2){row[key]=row[target];row[v]=0;}}row.count+=(row.target-row.count)*(1-Math.exp(-14*dt));if(Math.abs(row.count-row.target)<.05)row.count=row.target;this.paint(row);if(row.x!==row.tx||row.y!==row.ty||row.count!==row.target)moving=true;}
   if(moving&&!this.reduced)this.frame=requestAnimationFrame(t=>this.tick(t));
  }
  inspect(){return {scale:this.scale,targetScale:this.targetScale,expansions:this.expansions,total:this.total,colors:Object.fromEntries(this.colors),round:this.round};}
 }
 function showRanking(){const dialog=el('dialog','lsAllRanking');dialog.setAttribute('aria-label','完整排名');const header=el('header'),title=el('h2',null,'完整排名'),close=el('button',null,'');close.innerHTML=juziIcon('close');close.setAttribute('aria-label','关闭完整排名');close.onclick=()=>dialog.close();header.append(title,close);dialog.append(header);(state.scores||[]).forEach((s,i)=>{const row=el('div','lsAllRow');row.append(el('b',null,i+1),face(s),el('span',null,s.name),el('strong',null,s.count+'次'));dialog.append(row);});dialog.addEventListener('close',()=>dialog.remove(),{once:true});document.body.append(dialog);dialog.showModal();}
 function awards(items,key){if(revealKey===key)return;revealKey=key;const podium=stage.querySelector('.lsPodium'),rest=stage.querySelector('.lsExtraWinners');podium.replaceChildren();rest.replaceChildren();items.forEach((s,i)=>{const item=el('div','lsPlace lsPlace'+(i+1));item.append(face(s),el('strong',null,s.name),el('span',null,s.count+'次'),el('b',null,i+1));(i<3?podium:rest).append(item);});if(!settings.reduced&&settings.effects!=='low'){const count=settings.effects==='high'?52:24;for(let i=0;i<count;i++){const c=el('i','lsConfetti');c.style.cssText='--x:'+Math.random()*100+'%;--delay:'+Math.random()*.6+'s;--turn:'+Math.random()*300+'deg';stage.querySelector('.lsAwards').append(c);setTimeout(()=>c.remove(),4200);}}sound('award');}
 let leader='',lastRound='',noticeTimer,lastBeat=-1;
 function scoreboard(s,phase,seconds){
  const scores=s.scores||[],first=scores[0],runner=scores[1],badge=stage.querySelector('.lsOvertake');
  const live=phase==='playing',final=live&&seconds<=5;
  const count=scores.reduce((sum,item)=>sum+item.count,0);
  stage.classList.toggle('lsSprint',final);
  stage.querySelector('.lsEnergy').hidden=!['playing','paused','settling','complete'].includes(phase);
  stage.querySelector('.lsEnergy strong').textContent=String(count);
  stage.querySelector('.lsWelcome p').textContent='ROUND  /  '+String(s.round||1).padStart(2,'0');
  const select=stage.querySelector('[data-live-duration]');
  select.value=document.getElementById('shakeDuration').value;
  select.disabled=phase!=='idle';
  const msg=stage.querySelector('.lsPartySignature');
  msg.textContent=runner&&first.count?(first.count===runner.count?'同分争冠':'领先 '+(first.count-runner.count)+' 次'):'JUZI LIVE';
  if(s.id!==lastRound||!live){clearTimeout(noticeTimer);badge.hidden=true;}
  if(s.id!==lastRound){leader='';lastRound=s.id;lastBeat=-1;}
  if(live&&first?.count){
    if(leader&&leader!==first.id){
      badge.textContent=first.name+'  ·  反超登顶';
      badge.hidden=false;
      clearTimeout(noticeTimer);
      noticeTimer=setTimeout(()=>badge.hidden=true,1500);
    }
    leader=first.id;
  }
  if(final&&lastBeat!==seconds){
    lastBeat=seconds;sound('countdown');
    if(!board.reduced)stage.querySelector('.lsClock strong').animate([{scale:'1.14'},{scale:'1'}],{duration:360});
  }
  if(final)stage.querySelector('.lsClock span').textContent='最后冲刺';
 }
 function render(s,callbacks){
  if(!mounted)mount();state=s;actions=callbacks;const active=s.mode==='shake';stage.hidden=!active;document.body.classList.toggle('live-shake',active);
  if(active&&!qr){qr=document.querySelector('.qrBox');marker=document.createComment('original QR slot');qr.before(marker);stage.querySelector('.lsQRSlot').append(qr);}
  if(!active){festival?.setState({active:false});board.stop();if(qr){marker.replaceWith(qr);qr=null;marker=null;}wrap.inert=false;if(drawer)setDrawer(false);return;}
  wrap.inert=!drawer;
  for(const [selector,id]of [['[data-live-mode]','drawMode'],['[data-live-count]','winnerAmount'],['[data-live-exclude]','excludeWinners']]){const original=document.getElementById(id),control=stage.querySelector(selector);control.disabled=original.disabled;if(document.activeElement!==control){if(control.type==='checkbox')control.checked=original.checked;else control.value=original.value;}}
  const phase=s.phase||'idle';board.setRound(s.id||'');stage.classList.toggle('lsDecorativePaused',phase==='paused'||!s.connected);festival?.setState({active:true,connected:!!s.connected,phase,remaining:s.remaining||0,reduced:settings.reduced||matchMedia('(prefers-reduced-motion: reduce)').matches,effects:settings.effects});stage.dataset.phase=phase;stage.dataset.round=s.id||'';stage.querySelector('.lsPhase').textContent={idle:'报名进行中',countdown:'准备开始',playing:'比赛进行中',paused:'比赛已暂停',settling:s.confirmed?'成绩已确认':'正在确认成绩',complete:'本轮已结束'}[phase]||'等待主持人';
  const connection=stage.querySelector('.lsConnection');connection.classList.toggle('isOnline',s.connected);connection.querySelector('span').textContent=s.connected?(phase==='playing'?'比赛进行中':phase==='paused'?'比赛已暂停':phase==='settling'?'成绩确认中':'现场已连接'):'连接中…';connection.querySelector('b').textContent=(phase==='idle'?(s.participants||[]).length:(s.scores||[]).length)+' 人参与';
  const sections={lsLobby:phase==='idle',lsPrepare:phase==='countdown',lsRace:phase==='playing'||phase==='paused'||phase==='settling',lsSettlement:phase==='settling',lsAwards:phase==='complete'};for(const [cls,on]of Object.entries(sections))stage.querySelector('.'+cls).hidden=!on;
  stage.querySelector('.lsHeader').hidden=phase==='countdown';stage.querySelector('.lsClock').hidden=phase==='idle'||phase==='complete';const seconds=Math.ceil(Math.max(0,s.remaining||0)/1000);stage.querySelector('.lsClock strong').textContent=String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0');stage.querySelector('.lsClock span').textContent=phase==='paused'?'比赛已暂停':phase==='settling'?'比赛已结束':'剩余时间';stage.querySelector('.lsClock').classList.toggle('lsFinalSeconds',phase==='playing'&&seconds<=5);
  scoreboard(s,phase,seconds);
  if(phase==='idle'){stage.querySelector('.lsJoinCount>strong').textContent=(s.participants||[]).length;const recent=(s.participants||[]).slice(-10),signature=JSON.stringify(recent);const list=stage.querySelector('.lsRecent>div');if(list.dataset.signature!==signature){list.replaceChildren(...recent.map(face));list.dataset.signature=signature;}}
  if(phase==='countdown'){const text=String(Math.max(1,seconds));const n=stage.querySelector('.lsCountdownRing>strong');if(n.textContent!==text){n.textContent=text;if(!settings.reduced)n.animate([{opacity:.45,transform:'scale(.88)'},{opacity:1,transform:'scale(1)'}],{duration:200,easing:'ease-out'});sound('countdown');}stage.querySelector('.lsArc').style.strokeDashoffset=String(565*(1-Math.max(0,Math.min(1,(s.remaining||0)/3000))));}
  if(phase==='playing'||phase==='paused'){board.update(s.scores||[],phase==='paused');stage.querySelector('.lsTimeProgress i').style.transform='scaleX('+Math.max(0,Math.min(1,(s.remaining||0)/(s.duration||40000)))+')';stage.querySelector('.lsRound').textContent='ROUND '+String(s.round||1).padStart(2,'0')+' · 第 '+(s.round||1)+' 轮';stage.querySelector('.lsTotal').textContent='共 '+(s.scores||[]).length+' 位选手';}
  if(phase==='settling'){board.update(s.scores||[],true);stage.querySelector('.lsSettlement h2').textContent=s.confirmed?'成绩已确认，等待揭晓':s.confirmError?'确认暂未完成':'正在确认最终成绩';stage.querySelector('.lsSettlement>span').textContent=s.confirmError||s.confirmNote||'本轮已停止计分，请稍候。';stage.querySelector('[data-ls=confirm]').hidden=s.confirmed||s.confirming;stage.querySelector('[data-ls=reveal]').hidden=!s.confirmed;}
  if(phase==='complete'){stage.querySelector('.lsAwards h2').textContent=s.winners?.length?'荣耀时刻':'本轮结束';stage.querySelector('.lsThanks').textContent=s.winners?.length?'恭喜获奖选手 · 感谢现场每一位观众':'本轮没有有效成绩，未产生获奖者。';stage.querySelector('.lsAwards>p span').textContent='ROUND '+String(s.round||1).padStart(2,'0');awards(s.winners||[],s.id+'|'+JSON.stringify(s.winners||[]));}
  const busy=['countdown','playing','paused','settling'].includes(phase);stage.querySelector('[data-ls=start]').hidden=phase!=='idle';stage.querySelector('[data-ls=start]').disabled=!s.connected;stage.querySelector('[data-ls=next]').hidden=phase!=='complete';stage.querySelector('[data-ls=pause]').hidden=!['playing','paused'].includes(phase);stage.querySelector('[data-ls=pause]').textContent=phase==='paused'?'继续比赛':'暂停比赛';const finish=stage.querySelector('[data-ls=end]');finish.hidden=!busy||phase==='settling';finish.textContent=phase==='countdown'?'取消倒数':'提前结束';stage.querySelector('[data-ls=ranking]').hidden=!['playing','paused','settling','complete'].includes(phase);
  if(phase!==previousPhase){if(previousPhase==='countdown'&&phase==='playing'){const go=el('div','lsGO','GO');go.setAttribute('aria-hidden','true');stage.querySelector('.lsContent').append(go);setTimeout(()=>go.remove(),600);}if(phase==='settling')sound('complete');previousPhase=phase;}
 }
 const visibility=()=>{if(document.hidden)board?.stop();else if(state?.mode==='shake')render(state,actions);};document.addEventListener('visibilitychange',visibility);
 root.addEventListener('pagehide',()=>{board?.stop();boardObserver?.disconnect();festival?.destroy();document.removeEventListener('visibilitychange',visibility);});root.addEventListener('pageshow',e=>{if(e.persisted&&mounted){document.addEventListener('visibilitychange',visibility);boardObserver?.observe(stage.querySelector('.lsRace'));festival=typeof root.JuziFestivalBackground==='function'?new root.JuziFestivalBackground(stage.querySelector('.lsAmbient')):null;if(state)render(state,actions);}});
 root.JuziLiveStage={render,setPresentation,inspect:()=>({phase:state?.phase,moves:board?.moves||0,rows:[...(board?.nodes.values()||[])].filter(row=>!row.leaving).length,settings:{...settings},board:board?.inspect(),background:festival?.inspect()})};
})(window);
