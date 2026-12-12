(function(){
 'use strict';
 const init=()=>{
  const body=document.body;body.classList.add('apple-ui');
  const settings=document.getElementById('settings'),closeSettings=document.getElementById('closeSettings');
  if(settings&&closeSettings&&!settings.querySelector('.appleSettingsHeader')){const header=document.createElement('header');header.className='appleSettingsHeader';const title=settings.querySelector('h2');if(title)header.append(title);header.append(closeSettings);closeSettings.textContent='×';closeSettings.setAttribute('aria-label','关闭设置');closeSettings.title='关闭设置';settings.prepend(header);}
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
  const row=document.querySelector('#controls .controlRow');
  if(row&&!row.querySelector('.apple-control-group')){
   const groups=[['播放控制',['playBtn','clearBtn']],['歌曲与歌单',['searchToggleBtn','myPlaylistBtn','playingListBtn','eventLuckyBtn']],['屏幕与遥控',['remoteBtn','fullBtn','lockBtn']],['界面设置',['settingsBtn','hideBtn']]];
   for(const [name,ids] of groups){const group=document.createElement('div');group.className='apple-control-group';group.setAttribute('role','group');group.setAttribute('aria-label',name);for(const id of ids){const button=document.getElementById(id);if(button&&button.parentElement===row)group.append(button);}if(group.childElementCount)row.append(group);}
   const more=row.querySelector(':scope > .moreOpener');if(more){const tools=row.querySelector('.apple-control-group:last-child');more.dataset.label='更多';tools.insertBefore(more,tools.lastElementChild);}
  }
  const paths={searchToggleBtn:'M21 21l-5-5 M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0',clearBtn:'M4 6h16 M9 6V3h6v3 M6 6l1 15h10l1-15 M10 10v7 M14 10v7',myPlaylistBtn:'M9 18V5l11-2v13 M9 5l11-2 M9 18a3 3 0 1 1-3-3c1 0 2 .5 3 1 M20 16a3 3 0 1 1-3-3c1 0 2 .5 3 1',remoteBtn:'M8 2h8a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2 M10 18h4',settingsBtn:'M4 6h16 M4 12h16 M4 18h16 M8 3v6 M16 9v6 M10 15v6',fullBtn:'M8 3H3v5 M16 3h5v5 M21 16v5h-5 M8 21H3v-5',hideBtn:'M5 9l7 7 7-7'};
  for(const [id,path] of Object.entries(paths)){const button=document.getElementById(id);if(button)button.innerHTML='<svg data-ui-icon aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="'+path+'"/></svg>';}
  for(const button of document.querySelectorAll('button')){if(!button.hasAttribute('aria-label')){const label=button.dataset.label||button.title||button.textContent.trim();if(label)button.setAttribute('aria-label',label);}}
  const remote=document.querySelector('.rMain');if(remote&&!remote.querySelector('.apple-brandbar')){
   const bar=document.createElement('div');bar.className='apple-brandbar';const logo=document.createElement('img');logo.src='assets/logo.png';logo.alt='';const text=document.createElement('span');text.textContent=body.dataset.brand==='signal'?'识捞·Signal New House':'桔子好声音';bar.append(logo,text);remote.prepend(bar);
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
   const icons={rShowPlaylist:['播放列表','M4 5h12 M4 10h12 M4 15h7 M17 13v8 M13 17h8'],rShowSearch:['搜索歌曲','M21 21l-5-5 M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0'],rShowSettings:['显示设置','M4 6h16 M4 12h16 M4 18h16 M8 3v6 M16 9v6 M10 15v6'],rShowLucky:['歌单抽奖','M9 18V5l11-2v13 M9 18a3 3 0 1 1-3-3c1 0 2 .5 3 1 M20 16a3 3 0 1 1-3-3c1 0 2 .5 3 1'],rShowEventLucky:['观众互动','M3 7h18v4a2 2 0 0 0 0 4v4H3v-4a2 2 0 0 0 0-4V7 M15 7v12']};
   for(const [id,[label,path]] of Object.entries(icons)){const button=document.getElementById(id);if(button){button.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="'+path+'"/></svg><span>'+label+'</span>';button.setAttribute('aria-label',label);}}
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
