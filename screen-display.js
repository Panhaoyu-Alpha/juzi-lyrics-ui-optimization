(function(){
 'use strict';
 const api=window.JuziMediaHost;if(!api)return;
 const make=(tag,className,text)=>{const el=document.createElement(tag);if(className)el.className=className;if(text!==undefined)el.textContent=text;return el;};
 function picker(parent,onRole){const section=make('section','screenDisplaySettings');section.innerHTML='<h3>屏幕显示</h3><p class="screenDisplayTarget"></p><div class="screenDisplayModes" role="group" aria-label="屏幕显示方式"><button type="button" data-screen-role="stage">舞台展示</button><button type="button" data-screen-role="prompter">两行提词</button></div><p class="screenDisplayHint">两行提词：黑底白字，固定两行大字；长句自动分段。</p>';parent.prepend(section);section.querySelectorAll('[data-screen-role]').forEach(button=>button.onclick=()=>onRole(button.dataset.screenRole));return section;}
 function mark(section,role){section.querySelectorAll('[data-screen-role]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.screenRole===role)));}
 if(api.remote){
  const group=window.JuziRemoteHost?.transport,parent=document.getElementById('rSettingsPanel');if(!group||!parent)return;
  let primary=null;const section=picker(parent,role=>{if(primary?.online)window.JuziRemoteHost.send('set-screen-role',{role});});
  const label=make('label','screenDisplayDevice','当前设置的屏幕'),select=document.createElement('select');select.setAttribute('aria-label','选择要设置的屏幕');label.append(select);section.insertBefore(label,section.querySelector('.screenDisplayModes'));select.onchange=()=>group.setPrimary(select.value);
  const hint=section.querySelector('.screenDisplayHint');hint.textContent='显示设置仅作用于当前屏幕；歌曲和进度继续同步。两行提词为黑底白字，长句自动分段，保持两行大字。';
  function update(rows){primary=rows.find(x=>x.primary)||null;const signature=JSON.stringify(rows.map(x=>[x.id,x.name,x.online]));if(select.dataset.signature!==signature){select.replaceChildren();for(const row of rows)select.add(new Option((row.name||row.id)+(row.online?'':' · 离线'),row.id));select.dataset.signature=signature;}select.value=primary?.id||'';mark(section,primary?.screenRole||'stage');section.querySelector('.screenDisplayTarget').textContent=primary?.online?'正在设置：'+(primary.name||primary.id):'等待当前屏幕连接';section.querySelectorAll('[data-screen-role]').forEach(b=>b.disabled=!primary?.online);}
  group.on('change',update);update(group.snapshot());return;
 }
 const parent=document.getElementById('settings'),viewport=document.querySelector('.lyricsViewport');if(!parent||!viewport)return;
 const storageKey='juzi_screenDisplay_v1_'+api.room(),initialFont=Number(document.getElementById('fontSize')?.value)||38;
 let saved;try{saved=JSON.parse(localStorage.getItem(storageKey)||'null');}catch{}
 const prefs={role:saved?.role==='prompter'?'prompter':'stage',fonts:{stage:Math.max(20,Math.min(180,Number(saved?.fonts?.stage)||initialFont)),prompter:Math.max(20,Math.min(180,Number(saved?.fonts?.prompter)||80))}};
 const overlay=make('div','twoLinePrompter');overlay.setAttribute('aria-label','固定两行提词');const first=make('div','prompterLine prompterCurrent'),second=make('div','prompterLine prompterNext');overlay.append(first,second);viewport.append(overlay);
 const section=picker(parent,role=>setRole(role));section.querySelector('.screenDisplayTarget').textContent='仅设置这台屏幕';
 const persist=()=>{try{localStorage.setItem(storageKey,JSON.stringify(prefs));}catch{}};
 let frame=0,seenLines=null,lines=[],parts=[],lastText='',fitKey='';
 const layout=()=>{const r=first.getBoundingClientRect();return {width:r.width,height:r.height,family:getComputedStyle(first).fontFamily};};
 const key=l=>[l.width,l.height,l.family,prefs.fonts.prompter].join('|');
 const fit=()=>{frame=0;if(prefs.role!=='prompter')return;const l=layout(),size=window.JuziPrompterLayout.fontSize(prefs.fonts.prompter,l.width,l.height),ctx=document.createElement('canvas').getContext('2d');ctx.font='600 '+size+'px '+l.family;overlay.style.setProperty('--prompter-size',size+'px');parts=lines.map(line=>window.JuziPrompterLayout.wrap(line.text,Math.max(1,l.width-4),text=>ctx.measureText(text).width));fitKey=key(l);lastText='';render();};
 const scheduleFit=()=>{if(!frame)frame=requestAnimationFrame(fit);};
 const originalApplyFontSize=applyFontSize;
 applyFontSize=function(value){const size=Math.max(20,Math.min(180,Number(value)||38));prefs.fonts[prefs.role]=size;persist();originalApplyFontSize(size);scheduleFit();};
 function setRole(role,announce=true){if(!['stage','prompter'].includes(role))return;prefs.role=role;document.body.classList.toggle('screen-prompter',role==='prompter');overlay.hidden=role!=='prompter';mark(section,role);const size=prefs.fonts[role],slider=document.getElementById('fontSize'),out=document.getElementById('fontSizeVal');if(slider)slider.value=size;if(out)out.textContent=size;applyFontSize(size);persist();lastText='';render();if(announce)publishPlayerState(true);}
 function render(){
  if(prefs.role!=='prompter')return;
  if(seenLines!==current.lyrics){seenLines=current.lyrics;lines=(current.lyrics||[]).filter(l=>String(l.text||'').trim());parts=[];fitKey='';lastText='';}
  if(fitKey!==key(layout())){scheduleFit();return;}
  const t=getCurTime();let index=0;for(let i=0;i<lines.length;i++){if(lines[i].t<=t)index=i;else break;}
  const pair=lines.length?window.JuziPrompterLayout.rows(parts,index,t,lines[index].t,lines[index+1]?.t??getDuration()):[current.title?'暂无歌词':'等待选歌',''],text=pair.join('\n');
  if(text!==lastText){first.textContent=pair[0];second.textContent=pair[1];lastText=text;}
 }
 window.JuziScreenStyle={role:()=>prefs.role,setRole,handleRemote(data){if(data?.type!=='set-screen-role')return false;setRole(data.payload?.role);return true;}};
 new ResizeObserver(scheduleFit).observe(overlay);document.fonts.ready.then(scheduleFit);document.fonts.addEventListener('loadingdone',scheduleFit);const timer=setInterval(render,80);window.addEventListener('pagehide',()=>{clearInterval(timer);if(frame)cancelAnimationFrame(frame);},{once:true});setRole(prefs.role,false);
})();
