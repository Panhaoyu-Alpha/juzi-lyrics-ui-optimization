/* Festival visuals consume display state only. They never publish, score, or advance a round. */
(function(root){
 'use strict';
 const COLORS=['255,85,139','142,69,240','38,158,241','255,144,55'];
 const CONFETTI=['#ffc07c','#ff83bc','#b591ff','#6fddff'];
 const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),wrap=x=>((x%1)+1)%1;
 class FestivalBackground{
  constructor(container){
   this.container=container;this.canvas=document.createElement('canvas');this.canvas.className='lsFestivalCanvas';this.canvas.setAttribute('aria-hidden','true');container.replaceChildren(this.canvas);this.ctx=this.canvas.getContext('2d',{alpha:false});this.state={active:false,connected:false,phase:'idle',remaining:0,reduced:false,effects:'high'};
   this.time=0;this.speed=.6;this.last=null;this.lastDraw=0;this.raf=0;this.frames=0;this.tier=0;this.emaCost=0;this.emaFrame=16.7;this.slowFor=0;this.fastFor=0;this.qualityChanges=[];this.destroyed=false;this.staticDirty=true;
   if(!this.ctx){this.lights=[];this.observer={disconnect(){}};this.onVisibility=()=>{};console.warn('Canvas 2D不可用，使用静态音乐节背景');return;}
   this.particles=Array.from({length:85},(_,i)=>({x:wrap(i*.618033+ .13),y:wrap(i*.414214+.07),speed:.035+(i%13)/130,size:1+(i%7)/3.5,phase:i*2.399,color:CONFETTI[i%4]}));
   this.lights=COLORS.map(color=>{const c=document.createElement('canvas');c.width=c.height=256;const x=c.getContext('2d');const g=x.createRadialGradient(128,128,0,128,128,128);g.addColorStop(0,'rgba('+color+',.36)');g.addColorStop(.38,'rgba('+color+',.15)');g.addColorStop(1,'rgba('+color+',0)');x.fillStyle=g;x.fillRect(0,0,256,256);return c;});
   this.onVisibility=()=>{this.last=null;if(document.hidden)this.stop();else this.refresh();};document.addEventListener('visibilitychange',this.onVisibility);
   this.observer=new ResizeObserver(()=>this.resize());this.observer.observe(container);this.resize();
  }
  quality(){const ceiling=this.state.effects==='low'?2:this.state.effects==='medium'?1:0;return Math.max(ceiling,this.tier);}
  resize(){if(this.destroyed||!this.ctx)return;const r=this.container.getBoundingClientRect();this.w=r.width;this.h=r.height;if(!this.w||!this.h){this.stop();return;}
   const q=this.quality(),dpr=Math.min(devicePixelRatio||1,q===0?1.5:q===1?1.1:.85,Math.sqrt(2600000/(this.w*this.h)));this.dpr=dpr;this.canvas.width=Math.max(1,Math.round(this.w*dpr));this.canvas.height=Math.max(1,Math.round(this.h*dpr));this.ctx.setTransform(dpr,0,0,dpr,0,0);
   this.ribbon=this.ctx.createLinearGradient(0,0,this.w,0);for(const [offset,color]of [[0,'rgba(255,126,83,.32)'],[.35,'rgba(255,81,157,.19)'],[.65,'rgba(150,100,255,.19)'],[1,'rgba(57,180,255,.32)']])this.ribbon.addColorStop(offset,color);
   this.eqColors=['rgba(255,149,183,.42)','rgba(248,173,117,.42)','rgba(178,140,255,.42)','rgba(106,202,255,.42)'].map(color=>{const g=this.ctx.createLinearGradient(0,this.h*.8,0,this.h);g.addColorStop(0,color);g.addColorStop(1,'rgba(0,0,0,0)');return g;});this.draw();this.refresh();
  }
  visible(){return !document.hidden&&(!root.frameElement||root.frameElement.getClientRects().length>0);}
  target(){const s=this.state;if(!s.connected||s.reduced||s.phase==='paused')return 0;if(s.phase==='idle')return .6;if(s.phase==='countdown')return 1.2;if(['settling','complete'].includes(s.phase))return .35;if(s.phase==='playing')return 1.8+.4*clamp(1-s.remaining/10000,0,1);return 0;}
  setState(s){if(Object.entries(s).some(([key,value])=>this.state[key]!==value&&key!=='remaining'))this.staticDirty=true;const oldQ=this.quality(),oldActive=this.state.active;this.state={...this.state,...s};if(oldQ!==this.quality())this.resize();if(oldActive!==this.state.active)this.last=null;this.refresh();}
  refresh(){if(this.destroyed)return;if(!this.state.active||!this.visible()||!this.ctx){this.stop();return;}if(this.target()===0){this.speed=0;this.stop();if(this.staticDirty){this.draw();this.staticDirty=false;}return;}if(!this.raf){this.last=null;this.raf=requestAnimationFrame(t=>this.tick(t));}}
  stop(){if(this.raf)cancelAnimationFrame(this.raf);this.raf=0;this.last=null;}
  tick(now){this.raf=0;if(this.destroyed||!this.state.active||!this.visible())return;const raw=this.last===null?16.7:now-this.last,dt=clamp(raw/1000,0,.05);this.last=now;const target=this.target();if(!target){this.speed=0;this.draw();return;}this.speed+=(target-this.speed)*(1-Math.exp(-dt*3.8));this.time+=dt*this.speed;
   const q=this.quality(),interval=q===0?1000/60:1000/30;
   if(now-this.lastDraw>=interval-1){const before=performance.now();this.draw();const cost=performance.now()-before;this.emaCost=this.emaCost?this.emaCost*.95+cost*.05:cost;this.lastDraw=now;this.frames++;}
   this.emaFrame=this.emaFrame*.95+Math.min(raw,100)*.05;
   const slow=this.emaCost>(q===0?10:20)||this.emaFrame>28;this.slowFor=slow?this.slowFor+dt:0;this.fastFor=!slow&&this.emaCost<4.5&&this.emaFrame<20?this.fastFor+dt:0;
   if(this.slowFor>3&&this.tier<2){this.tier++;this.qualityChanges.push({kind:'down',tier:this.tier,frame:this.emaFrame,cost:this.emaCost});this.slowFor=0;this.fastFor=0;this.resize();}
   else if(this.fastFor>15&&this.tier>0){this.tier--;this.qualityChanges.push({kind:'up',tier:this.tier});this.fastFor=0;this.resize();}
   if(!this.raf)this.raf=requestAnimationFrame(t=>this.tick(t));
  }
  draw(){
   const c=this.ctx,w=this.w,h=this.h;if(!c||!w||!h)return;const t=this.time,q=this.quality(),beams=[7,6,4][q],waves=[8,7,5][q],samples=[100,80,64][q],columns=[72,48,36][q],count=[85,65,40][q];c.save();c.globalCompositeOperation='source-over';c.globalAlpha=1;c.fillStyle='#150c28';c.fillRect(0,0,w,h);
   for(let k=0;k<4;k++){const x=w*(.5+.48*Math.sin(t*.45+k*1.7)),y=h*(.5+.44*Math.cos(t*.35+k*2)),radius=w*.58;c.drawImage(this.lights[k],x-radius,y-radius,radius*2,radius*2);}
   c.globalCompositeOperation='screen';
   for(let k=0;k<beams;k++){const x=w*k/(beams-1),dest=w*.5+(x-w*.5)*.3+Math.sin(t*.65+k*1.8)*w*.5,wide=w*.19;const glow=c.createLinearGradient(dest-wide,h,dest+wide,h);glow.addColorStop(0,'rgba('+COLORS[k%4]+',0)');glow.addColorStop(.22,'rgba('+COLORS[k%4]+',.05)');glow.addColorStop(.5,'rgba('+COLORS[k%4]+',.16)');glow.addColorStop(.78,'rgba('+COLORS[k%4]+',.05)');glow.addColorStop(1,'rgba('+COLORS[k%4]+',0)');c.fillStyle=glow;c.beginPath();c.moveTo(x-w*.012,0);c.lineTo(x+w*.012,0);c.lineTo(dest+wide,h);c.lineTo(dest-wide,h);c.closePath();c.fill();}
   c.fillStyle=this.ribbon;
   for(let k=0;k<waves;k++){const base=h*(.65+k*.047),wave=x=>base+Math.sin(x/w*6.5-t*1.5+k*.37)*h*.13+Math.sin(x/w*13+t*.8+k*.5)*h*.035;c.beginPath();for(let i=0;i<=samples;i++){const x=i*w/samples;if(!i)c.moveTo(x,wave(x));else c.lineTo(x,wave(x));}for(let i=samples;i>=0;i--){const x=i*w/samples;c.lineTo(x,wave(x)+h*.035);}c.closePath();c.fill();}
   c.globalCompositeOperation='source-over';
   for(let i=0;i<columns;i++){const beat=.5+.25*Math.sin(t*2.2+i*.5)+.2*Math.sin(t*1.3-i*.7),height=h*(.025+beat*.135);c.fillStyle=this.eqColors[Math.min(3,Math.floor(i/columns*4))];c.fillRect(i*w/columns,h-height,w/columns*.72,height);}
   for(let i=0;i<count;i++){const p=this.particles[i],x=wrap(p.x+Math.sin(t*.8+p.phase)*.045)*w,y=wrap(p.y-t*p.speed*.35)*h;c.save();c.translate(x,y);c.rotate(t*.6+p.phase);c.globalAlpha=.4;c.fillStyle=p.color;c.fillRect(-p.size*w/650,-p.size*w/1100,p.size*w/325,p.size*w/550);c.restore();}
   c.restore();
  }
  inspect(){return {canvas:!!this.ctx,frames:this.frames,time:this.time,speed:this.speed,targetSpeed:this.target(),quality:this.quality(),dpr:this.dpr,raf:!!this.raf,drawCostMs:Number(this.emaCost.toFixed(2)),frameMs:Number(this.emaFrame.toFixed(2)),qualityChanges:this.qualityChanges.slice(-8),layers:{lights:4,beams:[7,6,4][this.quality()],waves:[8,7,5][this.quality()],columns:[72,48,36][this.quality()],confetti:[85,65,40][this.quality()]}};}
  destroy(){this.destroyed=true;this.stop();this.observer.disconnect();document.removeEventListener('visibilitychange',this.onVisibility);}
 }
 root.JuziFestivalBackground=FestivalBackground;
})(window);
