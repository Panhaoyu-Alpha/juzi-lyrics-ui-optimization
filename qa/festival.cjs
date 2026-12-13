// Start deploy/server.mjs --festival first. Separate browser contexts represent stage and audience.
const assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
const base='http://127.0.0.1:'+(process.env.PORT||3000);
const mobile={viewport:{width:390,height:844},hasTouch:true,isMobile:true,userAgent:'Android 15 Mobile Chrome JuziRemote/2.1.0 JuziPreview'};
function tone(){
  const data=Buffer.alloc(44+16000*14);
  data.write('RIFF');data.writeUInt32LE(data.length-8,4);data.write('WAVEfmt ',8);
  data.writeUInt32LE(16,16);data.writeUInt16LE(1,20);data.writeUInt16LE(1,22);
  data.writeUInt32LE(8000,24);data.writeUInt32LE(16000,28);data.writeUInt16LE(2,32);
  data.writeUInt16LE(16,34);data.write('data',36);data.writeUInt32LE(data.length-44,40);
  for(let i=44;i<data.length;i+=2)data.writeInt16LE(Math.round(2000*Math.sin((i-44)*Math.PI*440/8000)),i);
  return {name:'test.wav',mimeType:'audio/wav',buffer:data};
}
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.JUZI_BROWSER||'/usr/bin/chromium'});
 const errors=[],pages=[];
 const shot=async(p,name)=>{if(process.env.FEST_SHOTS)await p.screenshot({path:process.env.FEST_SHOTS+'/'+name+'.png'});};
 async function open(path,options={},glass=false){
   const context=await browser.newContext(options);const p=await context.newPage();pages.push(p);p.setDefaultTimeout(7000);
   p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
   p.on('dialog',d=>d.accept());
   if(glass)await p.addInitScript(()=>localStorage.setItem('juzi_liquid_glass_v1','true'));
   await p.route('**/*',route=>route.request().url().startsWith('http://127.0.0.1:')?route.continue():route.abort());
   await p.goto(path);return p;
 }
 try{
  for(const mode of ['android','glass','desktop']){
   const p=await open(base+'/',mode==='desktop'?{viewport:{width:1366,height:768}}:mobile,mode==='glass');
   await p.waitForFunction(()=>current.lyrics.length>0);
   await p.evaluate(()=>document.getElementById('soundBtn').click());
   // No real account required. Drive the provider UI with offline responses
   // and let Chromium decode a real WAV through both output paths.
   if(mode!=='glass'){
     const track={FileHash:'a'.repeat(32),SongName:'海阔天空',SingerName:'Beyond',Duration:14};
     let query='';
     await p.route('**/api/music/kugou',async route=>{
       const {operation,params}=route.request().postDataJSON();
       if(operation==='search')query=params.keywords;
       const data={
         register:{},qrKey:{data:{qrcode:'fixture'}},qrCheck:{data:{status:4}},
         sessionCheck:{authenticated:true},search:{data:{lists:[track]}},
         accompany:{status:1,data:{hash:'b'.repeat(32),songname:track.SongName,singername:track.SingerName,duration:14000}},
         url:{streams:[base+'/api/music/stream?ticket=fixture.wav']},lyricsSearch:{candidates:[]}
       };
       await route.fulfill({json:{body:data[operation]||{},cookie:operation==='qrCheck'?['token=fixture','userid=fixture']:[]}});
     });
     await p.route('**/api/music/stream?ticket=fixture.wav',r=>r.fulfill({contentType:'audio/wav',body:tone().buffer}));
     await p.click('#connectMusic');
     await p.waitForFunction(()=>JuziMusicOutput.state().connected);
     for(const channel of ['music','accompany']){
       await p.click('[data-source='+channel+']');
       await p.click('button[data-choice-hash]');
       await p.waitForFunction(c=>JuziMusicOutput.ownsAudio()&&audio.dataset.provider.endsWith(c)&&audio.currentTime>.1&&!audio.paused,channel==='music'?'原曲':'伴奏');
       assert.ok(query.includes('海阔天空'));assert.equal(await p.evaluate(()=>audio.volume),1);
     }
     await p.click('[data-source=off]');
     await p.waitForFunction(()=>!hasAudio());
     if(await p.evaluate(()=>isPlaying()))await p.click('#playSound');
     console.log(mode,'mock provider, recording and accompaniment passed');
   }
   await p.setInputFiles('#audioFile',tone());
   await p.waitForFunction(()=>audio.dataset.file==='test.wav');
   await p.click('#playSound');await p.waitForFunction(()=>audio.currentTime>.2&&!audio.paused&&!audio.muted);
   await p.focus('#appVolume');await p.keyboard.press('Home');await p.keyboard.press('ArrowRight');
   assert.equal(await p.evaluate(()=>audio.volume),.01);
   await p.click('#muteSound');assert.equal(await p.evaluate(()=>audio.muted),true);
   await p.click('#muteSound');await p.click('#testSound');await shot(p,mode+'sound');
   await p.click('#soundClose');await p.keyboard.press('F8');
   await p.waitForSelector('#csLine');
   await p.click('#csHide');await p.click('#csScene',{position:{x:12,y:12}});
   await p.click('#csLock');await p.click('#csScene',{position:{x:12,y:12}});
   assert.ok(await p.isVisible('#csUnlock'));await p.click('#csUnlock');
   await p.click('#csFwd');assert.ok(await p.evaluate(()=>getCurTime()>5));
   await p.click('#csPlay');
   const pos=await p.evaluate(()=>getCurTime());
   const font=()=>p.locator('#csLine').evaluate(n=>parseFloat(getComputedStyle(n).fontSize));
   const big=await font();
   await p.focus('#csSize');await p.keyboard.press('Home');
   assert.ok(await font()<big);
   await p.keyboard.press('ArrowRight');assert.equal(await p.inputValue('#csSize'),'36');
   assert.equal(await p.evaluate(()=>getCurTime()),pos);
   await p.keyboard.press('End');await p.click('#csDark');
   assert.equal(await p.isVisible('#csLine'),false);
   await p.click('#csDark');await p.click('#csPicture');await p.click('#csGallery button');
   await p.waitForFunction(()=>document.getElementById('csImage').style.backgroundImage.includes('preset-01'));
   const chooser=p.waitForEvent('filechooser');
   await p.click('#csFile');await (await chooser).setFiles({name:'wall.webp',mimeType:'image/webp',buffer:require('fs').readFileSync(require('path').join(__dirname,'../assets/backgrounds/thumb-03.webp'))});
   await p.waitForFunction(()=>document.getElementById('csImage').style.backgroundImage.includes('data:image/'));
   await p.click('#csDone');await shot(p,mode+'stage');
   await p.click('#csWall');await p.check('#csEnable');
   await p.waitForFunction(()=>!document.getElementById('csEntry').hidden);
   const host=p.frames().find(f=>f.url().includes('/event/host.html'));
   await host.waitForFunction(()=>window.JuziLiveStage?.inspect().phase==='idle');
   assert.equal(await host.evaluate(()=>document.body.classList.contains('lsGlass')),mode==='glass');
   await p.click('#csDone');
   if(mode!=='desktop'){
     await p.click('#csClose');await p.evaluate(()=>setLiveLuckyHostVisible(true));await p.waitForTimeout(350);
     await shot(p,mode+'embedded');
     await p.evaluate(()=>setLiveLuckyHostVisible(false));
     await p.reload();await p.waitForFunction(()=>audio.volume===.01&&!audio.muted);
     for(const [width,height] of [[390,844],[320,600],[640,360]]){
       await p.setViewportSize({width,height});
       await p.click('.stageBar #hideBtn');await p.click('#showControlsBtn');
       await p.click('.stageBar #lockBtn');await p.click('#unlockBtn');
     }
     await p.close();console.log(mode,'audio & stage passed');continue;
   }
   const url=new URL(await host.evaluate(()=>JuziAudienceEntry.link));
   await p.addScriptTag({url:base+'/jsQR.min.js'});
   assert.equal(await p.evaluate(async()=>{
     const image=document.querySelector('#csCode img');await image.decode();
     const canvas=document.createElement('canvas'),w=canvas.width=canvas.height=image.naturalWidth;
     const ctx=canvas.getContext('2d');ctx.drawImage(image,0,0);
     return jsQR(ctx.getImageData(0,0,w,w).data,w,w)?.data;
   }),url.href);
   url.hostname='127.0.0.1';
   const a=await open(url.href,{...mobile,userAgent:'Android 15 Chrome Mobile'});
   await a.waitForSelector('#cheerText');
   if(!await a.isVisible('#nickInput'))await a.click('#nickBtn');
   await a.fill('#nickInput','小树');await a.click('#nickSave');
   await a.fill('#cheerText','一起唱 <b>！');await a.click('#cheerBox button');
   await p.waitForSelector('#csPending button',{state:'attached'});
   assert.equal(await p.locator('#csLanes span').count(),0);
   await p.keyboard.press('1');await p.click('#csWall');await p.locator('#csPending button').first().click();
   await p.waitForSelector('#csLanes span');await p.click('#csDone');
   assert.equal(await p.locator('#csLanes b').count(),0);
   const line=await p.locator('#csLyrics').boundingBox(),sky=await p.locator('#csSky').boundingBox();
   assert.ok(sky.y+sky.height<line.y);
   await p.waitForTimeout(2100);await shot(p,'wall');
   const control=await p.context().newPage();
   await control.route('**/*',route=>route.request().url().startsWith(base+'/')?route.continue():route.abort());
   await control.goto(base+'/');
   await control.waitForFunction(()=>window.JuziConcert);
   await control.evaluate(()=>document.getElementById('disableCheers').click());
   await p.waitForSelector('#csWall',{state:'hidden'});
   await a.waitForSelector('#cheerBox',{state:'hidden'});
   assert.equal(await a.isDisabled('#cheerText'),true);
   assert.equal(await p.evaluate(()=>JuziConcert.receive('观众','拦截')),false);
   assert.equal(await p.locator('#csLanes span').count(),0);
   await control.reload();assert.ok(await control.isChecked('#disableCheers'));
   await control.evaluate(()=>document.getElementById('disableCheers').click());
   await control.close();await p.waitForFunction(()=>!document.getElementById('csWall').hidden);
   assert.equal(await p.evaluate(()=>JuziConcert.accepting()),false);
   await p.keyboard.press('F8');await p.waitForSelector('#concertStage',{state:'hidden'});
   await p.evaluate(()=>setLiveLuckyHostVisible(true));
   await host.selectOption('[data-live-duration]','15');
   await a.click('#motionMethod');await a.click('#readyBtn');
   await host.waitForFunction(()=>document.querySelector('.lsJoinCount').innerText.includes('1'));
   await host.click('[data-ls=start]');
   const phase=key=>host.waitForFunction(k=>JuziLiveStage.inspect().phase===k,key);
   await phase('playing');
   await a.click('#tapShake');await a.waitForTimeout(380);await a.click('#tapShake');
   await a.waitForFunction(()=>document.querySelector('#motionScore').textContent==='2次');
   assert.ok(await a.evaluate(()=>JuziShakeSound.inspect().ready&&JuziShakeSound.inspect().played>0));
   await host.click('[data-ls=pause]');await phase('paused');await shot(p,'paused');
   await a.reload();await a.waitForFunction(()=>document.body.innerText.includes('暂停'));
   await a.click('#motionMethod');
   await host.click('[data-ls=pause]');await phase('playing');
   await a.click('#tapShake');await a.waitForFunction(()=>document.querySelector('#motionScore').textContent==='3次');
   await host.click('[data-ls=end]');await phase('settling');
   await host.click('[data-ls=reveal]');await phase('complete');await p.waitForTimeout(1200);await shot(p,'award');
   await host.click('[data-ls=next]');await phase('idle');
   assert.deepEqual(errors,[]);console.log('desktop audio, moderation, guest relay, tap, pause/reload, settlement & next round passed');
  }
 }catch(e){
   for(const p of pages.filter(p=>!p.isClosed())){
     await shot(p,'error'+pages.indexOf(p));
     for(const f of p.frames())console.log(f.url(),(await f.locator('body').innerText({timeout:1000}).catch(()=>'' )).slice(-350));
   }
   throw e;
 }finally{await browser.close();}
})();
