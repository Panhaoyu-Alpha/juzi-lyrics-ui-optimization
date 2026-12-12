const test=require('node:test'),assert=require('node:assert/strict');
const {openAccelerometer}=require('../miniprogram/utils/native-accelerometer');
test('Android auto-enabling listener is registered after native start, avoiding has enable',()=>{
 let enabled=false,listener,ready=0,errors=0;const calls=[];
 const wx={startAccelerometer:o=>{calls.push('start');if(enabled)o.fail({errMsg:'startAccelerometer:fail, has enable, should stop pre operation'});else{enabled=true;o.success();}},onAccelerometerChange:f=>{calls.push('listen');enabled=true;listener=f;},offAccelerometerChange:f=>{assert.equal(f,listener);listener=null;},stopAccelerometer:o=>{enabled=false;o.complete();}};
 let samples=0;const stream=openAccelerometer(wx,()=>samples++,{success:()=>ready++,fail:()=>errors++});
 assert.deepEqual(calls,['start','listen']);assert.equal(ready,1);assert.equal(errors,0);listener({x:1,y:0,z:1});assert.equal(samples,1);stream.stop();assert.equal(enabled,false);assert.equal(listener,null);
});
test('reported already-enabled operation is stopped and recovered exactly once',()=>{
 let enabled=true,starts=0,stops=0,ready=0,failed=0;
 const wx={startAccelerometer:o=>{starts++;if(enabled)o.fail({errMsg:'startAccelerometer:fail, has enable, should stop pre operation'});else{enabled=true;o.success();}},onAccelerometerChange:()=>{},offAccelerometerChange:()=>{},stopAccelerometer:o=>{stops++;enabled=false;o.complete();}};
 const stream=openAccelerometer(wx,()=>{},{success:()=>ready++,fail:()=>failed++});assert.equal(starts,2);assert.equal(stops,1);assert.equal(ready,1);assert.equal(failed,0);stream.stop();
});
test('new page waits for the old native stop callback, stale listener cannot count',()=>{
 let stops,listener,starts=0,hits=0;
 const wx={startAccelerometer:o=>{starts++;o.success();},onAccelerometerChange:f=>listener=f,offAccelerometerChange:f=>{assert.equal(f,listener);listener=null;},stopAccelerometer:o=>stops=o};
 const first=openAccelerometer(wx,()=>hits++);const stale=listener;first.stop();const next=openAccelerometer(wx,()=>hits++);assert.equal(starts,1);stale({x:2,y:0,z:1});assert.equal(hits,0);stops.complete();assert.equal(starts,2);listener({x:2,y:0,z:1});assert.equal(hits,1);next.stop();stops.complete();
});
test('permission failure is preserved, never retried or treated as sensor success',()=>{
 const error={errMsg:'startAccelerometer:fail auth denied',errno:112};let attempts=0,received,ready=0;
 const wx={startAccelerometer:o=>{attempts++;o.fail(error);},onAccelerometerChange:()=>assert.fail('must not subscribe after denied start'),offAccelerometerChange:()=>{},stopAccelerometer:()=>assert.fail('must not retry through permission failure')};
 openAccelerometer(wx,()=>{},{success:()=>ready++,fail:e=>received=e});assert.equal(attempts,1);assert.equal(ready,0);assert.equal(received,error);
});
