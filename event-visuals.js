(function(root){
 'use strict';
 const boards=new WeakMap();
 function avatar(url,name,className){
  const box=document.createElement('span');box.className='eventAvatar '+(className||'');const initial=document.createElement('span');initial.textContent=Array.from(name||'观众')[0]||'♪';box.append(initial);
  if(typeof url==='string'&&/^https:\/\/[^\s]{1,4000}$/.test(url)){const img=document.createElement('img');img.className=className==='winnerAvatar'?'miniWinnerAvatar':'rankPhoto';img.alt='';img.referrerPolicy='no-referrer';img.src=url;img.onerror=()=>img.remove();box.append(img);}return box;
 }
 function spring(y,v,target,dt){const w=19,d=y-target,a=v+w*d,e=Math.exp(-w*dt);return {y:target+(d+a*dt)*e,v:(v-w*a*dt)*e};}
 class RankBoard{
  constructor(el){this.el=el;this.nodes=new Map();this.frame=0;this.last=0;this.signature='';this.reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;this.moves=0;}
  update(items){
   const width=this.el.getBoundingClientRect().width;if(width<1)return;
   const panel=this.el.closest('#shakeRanking'),stage=panel&&document.body.classList.contains('shake-active'),list=items.slice(0,10),columns=width>=(stage?1000:760)&&list.length>(stage?8:5)?2:1,gap=12,colWidth=(width-gap*(columns-1))/columns,rows=Math.ceil(list.length/columns),max=Math.max(1,...list.map(x=>x.count));
   const header=panel?.querySelector('.rankStageHeader'),padding=panel?getComputedStyle(panel):null,available=stage?panel.clientHeight-parseFloat(padding.paddingTop)-parseFloat(padding.paddingBottom)-(header?.getBoundingClientRect().height||72)-18:0,stride=stage?Math.max(68,Math.min(180,Math.floor(available/Math.max(1,rows)))):88;
   if(header){const total=header.querySelector('[data-rank-total]');if(total)total.textContent=(items.length>10?'前10名 · ':'')+'共'+items.length+'人';}
   const signature=JSON.stringify([columns,width,stride,list]);if(signature===this.signature)return;this.signature=signature;this.el.style.height=Math.max(0,rows*stride-8)+'px';this.el.classList.add('smoothRankBoard');
   this.el.style.setProperty('--rank-avatar-size',(stage?Math.max(40,Math.min(80,stride*.48)):44)+'px');this.el.style.setProperty('--rank-name-size',(stage?Math.max(20,Math.min(38,stride*.25)):23)+'px');this.el.style.setProperty('--rank-count-size',(stage?Math.max(22,Math.min(40,stride*.27)):24)+'px');
   const ids=new Set(list.map(x=>x.id));for(const [id,s] of this.nodes)if(!ids.has(id)){s.node.remove();this.nodes.delete(id);}
   list.forEach((item,i)=>{
    let s=this.nodes.get(item.id);const col=columns===2&&i>=rows?1:0,row=i-col*rows,tx=col*(colWidth+gap),ty=row*stride;
    if(!s){const node=document.createElement('li');node.className='liveRankRow';node.dataset.id=item.id;node.innerHTML='<i class="rankFill"></i><b class="rankBadge"></b><span class="rankIdentity"></span><strong class="rankCount"></strong>';s={node,x:tx,y:ty,vx:0,vy:0,tx,ty,count:item.count,targetCount:item.count,avatar:'',name:''};this.nodes.set(item.id,s);this.el.append(node);}
    if(s.tx!==tx||s.ty!==ty)this.moves++;s.tx=tx;s.ty=ty;s.targetCount=item.count;s.node.style.width=colWidth+'px';s.node.style.height=(stride-8)+'px';s.node.dataset.rank=i+1;s.node.setAttribute('aria-posinset',i+1);s.node.setAttribute('aria-setsize',items.length);s.node.classList.toggle('isLeader',i===0);s.node.querySelector('.rankBadge').textContent=i+1;
    if(s.avatar!==(item.avatar||'')||s.name!==item.name||!s.node.querySelector('.eventAvatar')){s.node.querySelector('.eventAvatar')?.remove();s.node.insertBefore(avatar(item.avatar,item.name,'rankAvatar'),s.node.querySelector('.rankIdentity'));s.avatar=item.avatar||'';s.name=item.name;}
    s.node.querySelector('.rankIdentity').textContent=item.name||'观众';s.node.querySelector('.rankFill').style.transform='scaleX('+Math.max(0,item.count/max)+')';
    if(this.reduced){s.x=tx;s.y=ty;s.count=item.count;s.vx=s.vy=0;}
    s.node.style.transform='translate3d('+s.x+'px,'+s.y+'px,0)';s.node.querySelector('.rankCount').textContent=Math.round(s.count)+'次';
    this.el.append(s.node); // absolute coordinates keep layout stable while DOM reading order follows rank.
   });
   if(!this.frame&&!this.reduced){this.last=performance.now();this.frame=requestAnimationFrame(t=>this.tick(t));}
  }
  tick(now){
   const dt=Math.min(.05,Math.max(.001,(now-this.last)/1000));this.last=now;let moving=false;
   for(const s of this.nodes.values()){
    const x=spring(s.x,s.vx,s.tx,dt),y=spring(s.y,s.vy,s.ty,dt);s.x=x.y;s.vx=x.v;s.y=y.y;s.vy=y.v;s.count+=(s.targetCount-s.count)*(1-Math.exp(-22*dt));
    if(Math.abs(s.x-s.tx)<.08&&Math.abs(s.vx)<.1){s.x=s.tx;s.vx=0;}if(Math.abs(s.y-s.ty)<.08&&Math.abs(s.vy)<.1){s.y=s.ty;s.vy=0;}if(Math.abs(s.targetCount-s.count)<.01)s.count=s.targetCount;
    s.node.style.transform='translate3d('+s.x+'px,'+s.y+'px,0)';s.node.querySelector('.rankCount').textContent=Math.round(s.count)+'次';if(s.x!==s.tx||s.y!==s.ty||s.count!==s.targetCount)moving=true;
   }
   this.frame=moving?requestAnimationFrame(t=>this.tick(t)):0;
  }
 }
 function updateRanking(el,items){let board=boards.get(el);if(!board){board=new RankBoard(el);boards.set(el,board);}board.update(items);return board;}
 function renderWinners(el,details,mode){
  const signature=JSON.stringify([mode,details]);if(el.dataset.resultSignature===signature&&el.childElementCount)return;el.dataset.resultSignature=signature;el.replaceChildren();el.classList.toggle('shakePodium',mode==='shake');el.classList.toggle('profileWinners',mode!=='shake');
  details.forEach((d,i)=>{
   const item=document.createElement('div');item.className=mode==='shake'?'podiumPlace place'+(i+1):'winnerItem winnerProfileCard';item.style.setProperty('--reveal-delay',Math.min(i,5)*75+'ms');item.append(avatar(d.avatar,d.name,'winnerAvatar'));
   const rank=document.createElement('b');rank.textContent=mode==='shake'?'第 '+(i+1)+' 名':'中奖者';const name=document.createElement('strong');name.className='winnerName';name.textContent=d.name||'观众';item.append(rank,name);
   if(mode==='shake'){const count=document.createElement('span');count.textContent=(d.count||0)+'次';item.append(count);}el.append(item);
  });
 }
 root.JuziEventVisuals={updateRanking,renderWinners,inspect:el=>boards.get(el),spring};
})(window);
