// Exercise the desktop navigation using the real local server and a fresh profile.
const assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
const base='http://127.0.0.1:'+(process.env.PORT||3000);
const executablePath=process.env.JUZI_BROWSER||(process.platform==='win32'?'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe':'/usr/bin/chromium');
(async()=>{
  const browser=await chromium.launch({executablePath});
  const errors=[];
  try{
    const p=await browser.newPage({viewport:{width:1366,height:768}});
    p.setDefaultTimeout(6500);
    p.on('pageerror',e=>errors.push(e.message));
    await p.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort());
    await p.goto(base+'/');
    await p.waitForSelector('#winNav button[aria-current=page]');
    assert.equal(await p.locator('#winPlaying use').getAttribute('href'),'/assets/icons/line.svg#now');
    await p.click('#winNavToggle');
    await p.reload();
    await p.waitForSelector('body.win-mini #winNav');
    assert.equal(await p.getAttribute('#winNavToggle','aria-expanded'),'false');
    await p.click('#winNavToggle');
    await p.click('#winSingers');
    await p.waitForSelector('#playlistPanel.show');
    await p.click('#myPlaylistBtn');
    await p.waitForSelector('#myPlaylistPanel.show');
    assert.equal(await p.isVisible('#playlistPanel'),false);
    await p.click('#settingsBtn');
    await p.waitForSelector('#settings');
    assert.equal(await p.isVisible('#myPlaylistPanel'),false);
    assert.equal(await p.locator('#winNav [aria-current]').getAttribute('id'),'settingsBtn');
    await p.click('#winPlaying');
    assert.equal(await p.isVisible('#settings'),false);
    assert.equal(await p.getAttribute('#stage','inert'),null);
    await p.focus('#winPlaying');
    await p.keyboard.press('ArrowDown');
    assert.equal(await p.evaluate(()=>document.activeElement.id),'winSingers');
    console.log('PASS 导航折叠、记忆、页面互斥、返回歌词和键盘导航');
    await p.click('#winFont');
    await p.click('#winLarger');
    assert.equal(await p.inputValue('#fontSize'),'40');
    assert.equal(await p.innerText('#winSizeFlyout output'),'40 px');
    await p.mouse.click(18,15);
    await p.waitForSelector('#winSizeFlyout',{state:'hidden'});
    await p.reload();
    await p.waitForSelector('#winPlaying');
    assert.equal(await p.inputValue('#fontSize'),'40');
    await p.keyboard.press('Control+k');
    await p.waitForSelector('#filterInput:focus');
    await p.keyboard.type('Beyond');
    await p.keyboard.press('ArrowDown');
    await p.waitForSelector('#localList button:focus');
    const name=await p.innerText('#localList button:focus .resultTitle');
    await p.keyboard.press('Enter');
    await p.waitForFunction(name=>document.querySelector('#songName').textContent===name,name);
    await p.waitForSelector('#searchPanel',{state:'hidden'});
    console.log('PASS 快速调节字号与持久化、Ctrl+K 搜索及键盘选曲');
    await p.reload();
    await p.waitForSelector('#winNav');
    for(const [width,height] of [[1920,1080],[1366,768],[1024,600],[900,540],[800,480],[799,570],[640,420],[390,844],[320,600],[1280,720]]){
      await p.setViewportSize({width,height});
      await p.waitForTimeout(250);
      const report=await p.evaluate(()=>{
        const visible=e=>e&&e.offsetWidth&&getComputedStyle(e).visibility!=='hidden';
        const nodes=[...document.querySelectorAll('.stageBar button,#controls button,#winNav button')].filter(visible);
        const ids=nodes.map(e=>e.id||e.className);
        const outside=[],covered=[];
        for(const e of nodes){
          const r=e.getBoundingClientRect(),name=e.id||e.className;
          if(r.left<-.5||r.right>innerWidth+.5||r.top<-.5||r.bottom>innerHeight+.5)outside.push(name);
          if(!e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))covered.push(name);
        }
        return {ids,outside,covered};
      });
      assert.deepEqual([report.outside,report.covered],[[],[]],width+' '+JSON.stringify(report));
      for(const id of ['myPlaylistBtn','settingsBtn','eventLuckyBtn','playBtn','searchToggleBtn','remoteBtn','fullBtn'])assert.ok(report.ids.includes(id),width+' '+id);
    }
    await p.click('#hideBtn');
    await p.waitForSelector('#winNav',{state:'hidden'});
    await p.waitForSelector('#showControlsBtn');
    const stage=await p.locator('#stage').boundingBox();
    assert.equal(stage.width,1280);
    await p.click('#showControlsBtn');
    await p.waitForSelector('#winNav');
    assert.deepEqual(errors,[]);
    console.log('PASS 10 个窗口尺寸的控件位置、舞台收起与恢复');
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1});
