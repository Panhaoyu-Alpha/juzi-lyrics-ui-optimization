/* Same bounded range detector as the native audience, normalised to gravitational units. */
(function(root){class GentleShakeDetector{
 constructor(){this.reset();}
 reset(){this.samples=[];this.lastHit=-Infinity;}
 push(a,now){if(!a||![a.x,a.y,a.z].every(Number.isFinite))return false;const point={x:a.x/9.80665,y:a.y/9.80665,z:a.z/9.80665,at:now};this.samples=this.samples.filter(x=>now-x.at<=140);let range=0;for(const s of this.samples)range=Math.max(range,Math.hypot(point.x-s.x,point.y-s.y,point.z-s.z));this.samples.push(point);if(range>=.75&&now-this.lastHit>=220){this.lastHit=now;return true;}return false;}
 }root.JuziGentleShakeDetector=GentleShakeDetector;
 if(typeof module==='object')module.exports={GentleShakeDetector};
})(typeof window==='object'?window:globalThis);
