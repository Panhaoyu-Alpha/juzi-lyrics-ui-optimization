const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const base='http://127.0.0.1:'+(process.env.PORT||3000);
const android={userAgent:'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/132 Mobile Safari/537.36 JuziRemote/2.0.0 Code/13 JuziPreview',isMobile:true,hasTouch:true};
(async()=>{
 const b=await chromium.launch({executablePath:process.env.JUZI_BROWSER||(process.platform==='win32'?'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe':'/usr/bin/chromium')});
 try{
  const p=await b.newPage({viewport:{width:390,height:844},...android});
  p.setDefaultTimeout(10000);
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/*',async r=>{
    const url=r.request().url();
    if(url.startsWith(base+'/assets/test-')){
      if(url.endsWith('broken'))return r.fulfill({status:404});
      if(url.endsWith('slow'))await new Promise(resolve=>setTimeout(resolve,650));
      const fill=url.endsWith('green')?'#008045':'#1a48db';
      return r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="'+fill+'"/></svg>'});
    }
    if(url.startsWith(base+'/'))return r.continue();
    return r.abort();
  });
  await p.goto(base+'/');
  await p.waitForFunction(()=>current.lyrics.length>0);
  const accent=()=>p.evaluate(()=>getComputedStyle(document.body).getPropertyValue('--j-accent').trim());
  const track=cover=>p.evaluate(cover=>setLocalTrack({title:'取色测试',artist:'乐队',cover},{startup:true,lyrics:[{t:0,text:'测试'}]}),cover);
  const brand=await accent();
  assert.equal(brand,'#ffb783');
  await track('/assets/test-blue');
  await p.waitForSelector('.nowPlaying .coverArt img');
  const blue=await accent();
  assert.notEqual(blue,brand);
  await track('/assets/test-slow');
  await track('/assets/test-green');
  await p.waitForSelector('.nowPlaying .coverArt img');
  const green=await accent();
  assert.notEqual(green,blue);
  assert.notEqual(green,brand);
  await p.waitForTimeout(850);
  assert.equal(await accent(),green);
  await track('/assets/test-broken');
  await p.waitForTimeout(240);
  assert.equal(await accent(),brand);
  await track('/assets/test-blue');
  await p.waitForSelector('.nowPlaying .coverArt img');
  await track('');
  assert.equal(await accent(),brand);
  console.log('PASS 封面主题色',blue,green,'快速切歌、无封面、加载失败回到品牌橙',brand);
  await p.evaluate(()=>clearCurrentLyrics(true));
  for(const [width,height] of [[320,568],[360,800],[390,844],[844,390],[1024,768]]){
    await p.setViewportSize({width,height});
    await p.waitForTimeout(250);
    assert.equal(await p.evaluate(()=>['#logoBg img','.emptyStage img'].every(selector=>{
      const img=document.querySelector(selector);
      const rect=img.getBoundingClientRect();
      return img.naturalWidth===1076 && rect.width>0 && rect.height>0 && rect.left>=0 && rect.right<=innerWidth && rect.top>=0 && rect.bottom<=innerHeight;
    })),true,'LOGO '+width);
  }
  await p.setViewportSize({width:390,height:844});
  await p.evaluate(()=>document.getElementById('logoToggle').click());
  await p.waitForFunction(()=>getComputedStyle(document.getElementById('logoBg')).opacity==='0');
  await p.evaluate(()=>document.getElementById('logoToggle').click());
  await p.waitForFunction(()=>getComputedStyle(document.getElementById('logoBg')).opacity==='1');
  await p.click('#chooseTrack');await p.waitForSelector('#filterInput:focus');
  await p.fill('#filterInput','海阔天空');
  await p.locator('#localList button').first().click();
  await p.waitForFunction(()=>current.lyrics.length>0);
  assert.equal(await p.locator('.emptyStage').count(),0);
  await p.click('#forwardBtn');assert.equal(await p.evaluate(()=>getCurTime()),5);
  await p.click('#backBtn');assert.equal(await p.evaluate(()=>getCurTime()),0);
  assert.deepEqual(errors,[]);
  console.log('PASS 播放器和空舞台的 LOGO、显示开关、选歌、快进和后退');
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
