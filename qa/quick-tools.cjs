// Verify both menus with the real buttons, across responsive layout changes.
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.JUZI_BROWSER||'/usr/bin/chromium'});
 try{
  for(const mode of ['desktop','android','glass']){
   const p=await browser.newPage(mode==='desktop'?{viewport:{width:1366,height:768}}:{
     viewport:{width:390,height:844},userAgent:'Android 15 Mobile Chrome JuziRemote/2.1.0 JuziPreview',isMobile:true,hasTouch:true
   });
   const errors=[];
   p.on('pageerror',e=>{errors.push(e.message);console.error(e)});
   const shot=async name=>{if(process.env.FEST_SHOTS)await p.screenshot({path:process.env.FEST_SHOTS+'/'+mode+name+'.png'});};
   p.setDefaultTimeout(6000);const base='http://127.0.0.1:'+(process.env.PORT||3000);
   await p.route('**/*',route=>route.request().url().startsWith(base+'/')?route.continue():route.abort());
   if(mode==='glass')await p.addInitScript(()=>localStorage.setItem('juzi_liquid_glass_v1','true'));
   await p.goto(base+'/');
   await p.waitForFunction(()=>current.lyrics.length>0);
   await shot('base');
   for(const id of ['hideBtn','lockBtn'])assert.ok(await p.isVisible('#'+id));
   await p.click('#settingsBtn');await p.click('#quickSettings summary');
   await p.locator('#primary-hideBtn').scrollIntoViewIfNeeded();await shot('prefs');
   await p.click('#primary-hideBtn');await p.click('#primary-eventLuckyBtn');await p.click('#primary-foliaBtn');await p.click('#primary-csPicture');
   await p.reload();await p.waitForFunction(()=>current.lyrics.length>0);
   await p.waitForSelector('#quickPins #foliaBtn');
   assert.equal(await p.locator('.moreMenu #hideBtn').count(),1);
   assert.equal(await p.locator('.moreMenu #eventLuckyBtn').count(),1);
   await shot('custom');
   await p.click('.moreOpener');await p.click('.moreMenu #hideBtn');await p.click('#showControlsBtn');
   await p.keyboard.press('F8');await p.click('#csMore');await p.click('#csExtras #csPicture');
   await p.waitForSelector('#csFile');await p.click('#csDone');await p.click('#csClose');
   await p.click('#settingsBtn');await p.click('#quickSettings summary');
   await p.click('#quickReset');
   await p.click('#closeSettings');await p.waitForSelector('#hideBtn');
   assert.equal(await p.locator('.moreMenu #foliaBtn').count(),1);
   assert.ok(await p.isVisible('#eventLuckyBtn'));
   assert.equal(await p.locator('#csExtras button').count(),0);
   assert.deepEqual(errors,[]);
   await p.close();console.log('PASS',mode,'primary, secondary, persistence, reset');
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
