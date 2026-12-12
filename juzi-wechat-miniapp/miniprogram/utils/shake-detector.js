class ShakeDetector{
 constructor(){this.reset();}
 reset(){this.samples=[];this.lastHit=-Infinity;this.seq=0;}
 push(a,now){if(!a||![a.x,a.y,a.z].every(Number.isFinite))return false;
  this.samples=this.samples.filter(s=>now-s.at<=140);let range=0;
  for(const s of this.samples)range=Math.max(range,Math.hypot(a.x-s.x,a.y-s.y,a.z-s.z));
  this.samples.push({...a,at:now});if(range>=.75&&now-this.lastHit>=220){this.lastHit=now;this.seq++;return true;}return false;
 }
}
module.exports={ShakeDetector};
