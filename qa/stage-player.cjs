// Against the standalone server, with real HTTP and WebSockets on loopback only.
const assert = require('node:assert/strict');
const {chromium}=require('playwright-core');
const base='http://127.0.0.1:'+(process.env.PORT||3000);
const android={viewport:{width:390,height:844},hasTouch:true,isMobile:true,
  userAgent:'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/135 Mobile Safari/537.36 JuziRemote/2.0.0 Code/13 JuziPreview'};
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.JUZI_BROWSER||(process.platform==='win32'?'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe':'/usr/bin/chromium')});
 const errors=[];
 async function open(path,opts={viewport:{width:1366,height:768}}){
   const p=await browser.newPage(opts);
   p.setDefaultTimeout(8000);
   p.on('pageerror',e=>{console.error(e);errors.push(e.message)});
   p.on('dialog',d=>d.accept());
   await p.route('**/*',route=>route.request().url().startsWith(base+'/')?route.continue():route.abort());
   await p.goto(base+path);
   return p;
 }
 try{
  const p=await open('/');
  await p.waitForFunction(()=>current.lyrics.length>0);
  assert.equal(await p.evaluate(()=>isPlaying()),false);
  await p.evaluate(()=>openPlaylist());
  assert.equal(await p.locator('.singerItem').count(),await p.evaluate(()=>new Set(localSongs.map(s=>s.artist)).size));
  assert.equal(await p.locator('.singerItem[aria-pressed=true]').count(),1);
  await p.locator('.singerItem').filter({hasText:'Beyond'}).first().click();
  assert.equal(await p.locator('.playlistSongItem .songArtist').first().innerText(),'Beyond');
  await p.evaluate(()=>{closePlaylist();openPlaylist()});
  await p.waitForTimeout(400);
  assert.ok(await p.isVisible('#playlistPanel'));
  await p.click('#closePlaylist');
  await p.waitForSelector('#playlistPanel.hidden',{state:'attached'});
  console.log('PASS 按歌手选歌覆盖全部条目、无头像歌手与快速重开');
  await p.click('#likeBtn');
  await p.click('#myPlaylistBtn');
  await p.locator('[data-act=edit]').first().click();
  await p.fill('#mpInterval','0');
  await p.locator('#mpInterval').blur();
  assert.equal(await p.evaluate(()=>JSON.parse(localStorage.juzi_playlists)[0].interval),0);
  await p.click('#closeMyPlaylist');
  await p.click('#settingsBtn');
  await p.click('.practiceOptions summary');
  for(const name of ['focus','count','resume']) {
    assert.equal(await p.isChecked('#practice-'+name),false);
    await p.check('#practice-'+name);
  }
  await p.click('#closeSettings');
  assert.equal(await p.locator('.lyricLine[data-idx]:visible').count(),3);
  await p.click('#forwardBtn');
  const t=await p.evaluate(()=>getCurTime());
  await p.reload();
  await p.waitForFunction(()=>current.lyrics.length>0);
  assert.equal(await p.evaluate(()=>getCurTime()),t);
  assert.equal(await p.evaluate(()=>isPlaying()),false);
  await p.evaluate(()=>{seekToLyric(15);doPlay()});
  await p.waitForSelector('#cueCount:visible');
  await p.click('#playBtn');
  assert.ok(await p.isHidden('#cueCount'));
  console.log('PASS 收藏、零秒间隔、三行歌词、间奏倒数、暂停恢复');
  await p.evaluate(()=>{document.getElementById('titleSplashToggle').click()});
  await p.click('#searchToggleBtn');
  await p.fill('#filterInput','zhdxps');
  await p.locator('#localList .result').filter({hasText:'最后的嬉皮士'}).click();
  await p.waitForFunction(()=>current.title==='最后的嬉皮士'&&current.lyrics.length>5);
  const title=await p.textContent('#songName');
  await p.click('#backBtn');
  assert.equal(await p.evaluate(()=>getCurTime()),0);
  console.log('PASS 拼音首字母搜索及内嵌歌词');
  const code=await p.evaluate(()=>JuziMediaHost.room());
  const remote=await open('/remote.html',android);
  await remote.click('summary');
  await remote.fill('#code',code);
  await remote.click('#btn');
  await remote.waitForFunction(title=>document.getElementById('rSong')?.textContent.includes(title),title);
  await remote.click('#rPlay');
  await p.waitForFunction(()=>isPlaying());
  await remote.click('#rPlay');
  await p.waitForFunction(()=>!isPlaying());
  await remote.click('#rShowPlaylist');
  await remote.getByText('当前没有歌单',{exact:true}).waitFor();
  assert.equal(await remote.evaluate(()=>document.documentElement.dataset.platform),'android');
  console.log('PASS 真实 WebSocket 配对、播放、暂停与空队列反馈');
  await p.evaluate(()=>{
    playlists=[{id:2,name:'a',mode:'auto',interval:0,songs:localSongs.slice(0,3)},{id:3,name:'b',songs:localSongs.slice(7,9)}];
    savePlaylists();playPlaylist(0);
  });
  await p.waitForFunction(()=>isPlaying()&&current.title===localSongs[0].title);
  await p.click('#playingListBtn');
  assert.equal(await p.locator('.plSongItem').count(),3);
  await p.click('#closePlayingList');
  await p.evaluate(()=>{editPlaylist(1);seekToLyric(getDuration())});
  await p.waitForFunction(()=>current.title===localSongs[1].title&&isPlaying(),null,{timeout:2000});
  await p.evaluate(()=>{currentPlaylist.interval=0.25;seekToLyric(getDuration())});
  await p.waitForFunction(()=>!!autoNextTimer);
  await p.evaluate(()=>seekToLyric(1));
  await p.waitForTimeout(420);
  assert.equal(await p.evaluate(()=>currentSongIndex),1);
  await p.evaluate(()=>clearCurrentLyrics(true));
  assert.deepEqual(await p.evaluate(()=>[getCurTime(),isPlaying(),playlistPlaying,hasAudio()]),[0,false,false,false]);
  console.log('PASS 真实播放队列、切歌与编辑互不影响、拖动取消定时器、清空复位');
  const imported=await open('/#pl='+Buffer.from('导入||Beyond - 海阔天空').toString('base64'));
  await imported.waitForFunction(()=>playlists[0]?.name==='导入');
  await imported.evaluate(async()=>{
    window.stopped=false;
    Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia:()=>new Promise(resolve=>window.mediaDone=resolve)}});
    openScan();closeScan();
    window.mediaDone({getTracks:()=>[{stop(){window.stopped=true}}]});
  });
  assert.equal(await imported.evaluate(()=>window.stopped),true);
  console.log('PASS 扫码链接冷启动导入、关闭后释放迟到的相机流');
  const phone=await open('/',android);
  await phone.waitForFunction(()=>current.lyrics.length>0);
  for(const [width,height] of [[320,568],[360,800],[412,915],[844,390],[1024,768]]){
    await phone.setViewportSize({width,height});
    await phone.waitForTimeout(150);
    const outside=await phone.evaluate(()=>Array.from(document.querySelectorAll('.stageBar button,#controls button')).filter(n=>n.getBoundingClientRect().width>0).filter(n=>{
      const b=n.getBoundingClientRect();return b.left<0||b.right>innerWidth+1||b.bottom>innerHeight+1;
    }).map(n=>n.id||n.className));
    assert.deepEqual(outside,[],width+' px '+outside);
  }
  console.log('PASS Android 横竖屏布局');
  await p.click('#eventLuckyBtn');
  const host=await (await p.locator('#eventLuckyHostFrame').elementHandle()).contentFrame();
  await host.waitForFunction(()=>window.JuziMiniHost);
  const room=await host.evaluate(()=>JuziMiniHost.info().displayRoom);
  await host.locator('[data-live-mode]').selectOption('shake');
  const a=await open('/event/audience.html?room='+room,android);
  await a.click('#nickBtn');await a.fill('#nickInput','本地测试');await a.click('#nickSave');
  await a.click('#motionMethod');await a.click('#readyBtn');
  await host.waitForFunction(()=>document.querySelector('.lsJoinCount>strong')?.textContent==='1');
  console.log('PASS 本地观众加入实际房间');
  assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
