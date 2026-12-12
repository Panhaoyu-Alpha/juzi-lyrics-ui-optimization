(function(){
 'use strict';
 function groups(panel){
  if(!panel||panel.dataset.jGrouped)return;panel.dataset.jGrouped='true';
  const defs=[['显示与歌词',n=>n.matches('label,.fontStatus,.screenDisplaySettings,.ledFixedSettings')],['音乐与伴奏',n=>n.matches('.musicOutputPanel')],['背景与画面',n=>n.matches('.stageStudioSettings')||/stageStudio|舞台背景|背景与画面/.test(n.className+' '+n.textContent?.slice(0,30))],['识曲与同步',n=>/acoustid|kugou|taskbar|audioInput|audioPower/i.test(n.className+' '+n.id)],['高级选项',()=>true]];
  const buckets=defs.map(()=>[]);for(const n of [...panel.children]){if(n.matches('.appleSettingsHeader,h2,input[type=file],.jSettingsGroup'))continue;let index=defs.findIndex(([,test])=>test(n));if(n.matches('label')&&/同步|识曲/.test(n.textContent))index=3;buckets[index].push(n);}
  panel.addEventListener('toggle',event=>{
   const opened=event.target;if(!opened.matches('details')||!opened.open)return;
   // Peers collapse; ancestors stay open so a nested selection remains reachable.
   const parent=opened.parentElement.closest('details')||panel;
   parent.querySelectorAll('details[open]').forEach(other=>{if(other!==opened&&!other.contains(opened)&&!opened.contains(other)&&(other.parentElement.closest('details')||panel)===parent)other.open=false;});
  },true);
  buckets.forEach((nodes,i)=>{if(!nodes.length)return;const detail=document.createElement('details');detail.className='jSettingsGroup';detail.open=i===0;const summary=document.createElement('summary');summary.textContent=defs[i][0];const content=document.createElement('div');content.className='jSettingsContent';nodes.forEach(n=>content.append(n));detail.append(summary,content);panel.append(detail);});
 }
 function init(){
  document.body.classList.add('apple-ui');if(location.pathname.endsWith('/motion-check.html'))document.body.classList.add('jDiagnostic');
  groups(document.getElementById('settings'));groups(document.getElementById('rSettingsPanel'));
  if(document.querySelector('.remoteApp')&&!document.querySelector('.jRemoteDock')){
   const controls=document.querySelector('.rPlayRow'),progress=document.getElementById('rProgress')?.parentElement;
   if(controls&&progress){const dock=document.createElement('section');dock.className='jRemoteDock';dock.setAttribute('aria-label','播放与歌词进度');dock.append(progress,controls);document.body.append(dock);}
  }
  document.querySelectorAll('dialog').forEach(n=>{if(!n.hasAttribute('aria-label')&&!n.hasAttribute('aria-labelledby')){const title=n.querySelector('h2,h3');if(title)n.setAttribute('aria-label',title.textContent.trim());}});
  // Section disclosure is presentation only. Existing controls keep their IDs and listeners.
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
