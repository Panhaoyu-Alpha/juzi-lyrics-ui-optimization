/* Browser sensors report m/s². WeChat can sample more slowly than 140 ms;
   retain a bounded, adaptive history instead of discarding every prior sample. */
(function(root){class GentleShakeDetector{
 constructor(){this.reset();}
 reset(){this.samples=[];this.lastHit=-Infinity;this.lastSample=null;}
 push(a,now){
  if(!a||![a.x,a.y,a.z,now].every(Number.isFinite))return false;
  const interval=this.lastSample===null?0:Math.max(0,now-this.lastSample);this.lastSample=now;
  if(interval>1200)this.samples=[];
  const windowMs=Math.max(140,Math.min(600,interval*3)),point={x:a.x/9.80665,y:a.y/9.80665,z:a.z/9.80665,at:now};
  this.samples=this.samples.filter(x=>now-x.at<=windowMs);let range=0;
  for(const s of this.samples)range=Math.max(range,Math.hypot(point.x-s.x,point.y-s.y,point.z-s.z));
  this.samples.push(point);if(this.samples.length>64)this.samples.shift();
  if(range>=.75&&now-this.lastHit>=220){this.lastHit=now;return true;}return false;
 }
 }root.JuziGentleShakeDetector=GentleShakeDetector;
 if(typeof module==='object')module.exports={GentleShakeDetector};
})(typeof window==='object'?window:globalThis);
