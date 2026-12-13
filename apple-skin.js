(function(){
 'use strict';
 const init=()=>{
  const body=document.body;body.classList.add('apple-ui');
  const settings=document.getElementById('settings'),closeSettings=document.getElementById('closeSettings');
  if(settings&&closeSettings&&!settings.querySelector('.appleSettingsHeader')){const header=document.createElement('header');header.className='appleSettingsHeader';const title=settings.querySelector('h2');if(title)header.append(title);header.append(closeSettings);closeSettings.innerHTML=juziIcon('close');closeSettings.setAttribute('aria-label','关闭设置');closeSettings.title='关闭设置';settings.prepend(header);}
  if(settings&&!document.querySelector('.remoteApp')){
   let settingsFrame=0;
   const updateSettingsViewport=()=>{
    settingsFrame=0;const viewport=window.visualViewport,height=viewport?.height||window.innerHeight,width=viewport?.width||window.innerWidth,top=viewport?.offsetTop||0,left=viewport?.offsetLeft||0;
    settings.style.setProperty('--settings-viewport-height',height+'px');settings.style.setProperty('--settings-viewport-width',width+'px');settings.style.setProperty('--settings-viewport-top',top+'px');settings.style.setProperty('--settings-viewport-right',Math.max(0,document.documentElement.clientWidth-left-width)+'px');
   };
   const scheduleSettingsViewport=()=>{if(!settingsFrame)settingsFrame=requestAnimationFrame(updateSettingsViewport);};
   window.addEventListener('resize',scheduleSettingsViewport);window.addEventListener('orientationchange',scheduleSettingsViewport);window.addEventListener('pageshow',scheduleSettingsViewport);
   window.visualViewport?.addEventListener('resize',scheduleSettingsViewport);window.visualViewport?.addEventListener('scroll',scheduleSettingsViewport);
   new MutationObserver(()=>{if(!settings.classList.contains('hidden'))updateSettingsViewport();}).observe(settings,{attributes:true,attributeFilter:['class','hidden']});
   updateSettingsViewport();
  }
  if(document.querySelector('.remoteApp'))body.classList.add('apple-remote');
  for(const button of document.querySelectorAll('button')){if(!button.hasAttribute('aria-label')){const label=button.dataset.label||button.title||button.textContent.trim();if(label)button.setAttribute('aria-label',label);}}
  const remote=document.querySelector('.rMain');if(remote&&!remote.querySelector('.apple-brandbar')){
   const bar=document.createElement('div');bar.className='apple-brandbar';const logo=document.createElement('img');logo.src='assets/juzi-race-head.svg';logo.alt='桔子好声音';bar.append(logo);
   if(body.dataset.brand==='signal'){const text=document.createElement('span');text.textContent='识捞·Signal New House';bar.append(text);}remote.prepend(bar);
   const title=remote.querySelector('h2');if(title)title.textContent='遥控工作台';
  }
  const reduce=matchMedia('(prefers-reduced-motion: reduce)');
  if(remote){
   const playRow=remote.querySelector('.rPlayRow'),back=document.getElementById('rSeekBack'),forward=document.getElementById('rSeekForward');
   if(playRow&&back&&forward){playRow.prepend(back);playRow.append(forward);remote.querySelector('.rSeekRow')?.setAttribute('hidden','');}
   const status=document.getElementById('rStatus');
   if(status){remote.querySelector('.apple-brandbar').after(status);status.setAttribute('role','status');status.setAttribute('aria-live','polite');
    const update=()=>{status.dataset.connection=status.textContent.includes('已同步')?'online':/失败|断开|未回应/.test(status.textContent)?'warning':'connecting';};
    update();new MutationObserver(update).observe(status,{childList:true,subtree:true,characterData:true});
   }
   const play=document.getElementById('rPlay'),progress=document.getElementById('rProgress');
   progress?.setAttribute('aria-label','歌词播放进度');
   const updatePlaybackLabels=()=>{if(play)play.setAttribute('aria-label',(play.dataset.playing==='false'||(!play.dataset.playing&&play.textContent.trim()==='▶'))?'播放歌词':'暂停歌词');if(progress)progress.setAttribute('aria-valuetext',(document.getElementById('rCurTime')?.textContent||'00:00')+' / '+(document.getElementById('rTotalTime')?.textContent||'00:00'));};
   updatePlaybackLabels();for(const id of ['rPlay','rCurTime','rTotalTime']){const el=document.getElementById(id);if(el)new MutationObserver(updatePlaybackLabels).observe(el,{childList:true,characterData:true,subtree:true});}
   const grid=remote.querySelector('.rFnGrid');if(grid){const heading=document.createElement('h3');heading.className='apple-section-title';heading.textContent='屏幕与现场';grid.before(heading);grid.setAttribute('aria-label','屏幕与现场操作');}
   const targets={rShowSearch:'rSearchPanel',rShowPlaylist:'rPlaylistPanel',rShowSettings:'rSettingsPanel',rShowLucky:'rLuckyPanel',rShowEventLucky:'rEventLuckyPanel'};
   for(const [id,target] of Object.entries(targets)){
    const button=document.getElementById(id),panel=document.getElementById(target);if(!button||!panel)continue;
    button.setAttribute('aria-controls',target);
    const update=()=>button.setAttribute('aria-expanded',String(getComputedStyle(panel).display!=='none'));
    update();new MutationObserver(update).observe(panel,{attributes:true,attributeFilter:['style','class','hidden']});
    button.addEventListener('click',()=>requestAnimationFrame(()=>{if(getComputedStyle(panel).display!=='none'&&matchMedia('(max-width:760px)').matches)panel.scrollIntoView({block:'start',behavior:reduce.matches?'instant':'smooth'});}));
   }
  }
  const panels=['settings','remotePairPanel','playlistPanel','myPlaylistPanel','playingListPanel','rSearchPanel','rSettingsPanel','rPlaylistPanel','rLuckyPanel'];
  const animations=new WeakMap();
  for(const id of panels){const panel=document.getElementById(id);if(!panel)continue;let shown=getComputedStyle(panel).display!=='none';new MutationObserver(()=>{const next=getComputedStyle(panel).display!=='none';if(next&&!shown&&!reduce.matches&&panel.animate){animations.get(panel)?.cancel();animations.set(panel,panel.animate([{opacity:.3,transform:'translateY(6px)'},{opacity:1,transform:'translateY(0)'}],{duration:160,easing:'ease-out'}));}shown=next;}).observe(panel,{attributes:true,attributeFilter:['class','style']});}
 };
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
