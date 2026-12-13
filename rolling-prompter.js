(function(){
 'use strict';
 const api=window.JuziMediaHost;if(!api)return;
 const themes=[['warm','黑底＋暖黄字','舞台正式演出'],['white','黑底＋白字','强对比'],['soft','深灰底＋黄字','柔和显示'],['day','白底＋黑字','白天彩排']];
 const validTheme=value=>themes.some(t=>t[0]===value),size=value=>Math.max(24,Math.min(240,Math.round(Number(value)||80)));
 const make=(tag,cls,text)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=text;return el;};
 function controls(parent,onRole,onStyle){
  const panel=make('section','screenDisplaySettings');panel.innerHTML='<h3>屏幕显示</h3><p class="screenDisplayTarget"></p><div class="screenDisplayModes" role="group" aria-label="屏幕显示方式"><button type="button" data-screen-role="stage">舞台展示</button><button type="button" data-screen-role="prompter">滚动提词</button></div><div class="prompterStyleControls"><label class="prompterSizeLabel">提词字号 <output>80px</output><input type="range" min="24" max="240" step="2" value="80" aria-label="提词字号"></label><label class="prompterFitSetting"><span>长句适度缩小<small>只调整略微超宽的句子，最多 28%；太长仍换行。</small></span><input type="checkbox" role="switch" aria-label="长句适度缩小" checked></label><div class="prompterThemes" role="group" aria-label="提词配色"></div><p class="screenDisplayHint">当前行整行高亮，唱过的淡灰，未唱的按所选配色显示。黑白两种配色均使用同色系高亮。</p></div>';
  panel.querySelector('.prompterStyleControls').after(panel.querySelector('.prompterFitSetting'));
  panel._lyricColors=window.JuziLyricColors.mount(panel,onStyle);panel.querySelector('.screenDisplayModes').after(panel._lyricColors.element);
  const lead=make('label','screenLeadSetting');lead.innerHTML='本屏歌词提前 <output>0.0 秒</output><input type="range" min="0" max="5" step="0.1" value="0" aria-label="本屏歌词提前秒数"><button type="button">重置</button>';
  panel.append(lead);lead.querySelector('input').oninput=e=>{lead.querySelector('output').textContent=Number(e.target.value).toFixed(1)+' 秒';onStyle({lead:Number(e.target.value)});};lead.querySelector('button').onclick=()=>onStyle({lead:0});
  const header=parent.querySelector(':scope > .appleSettingsHeader, :scope > h2');if(header)header.after(panel);else parent.prepend(panel);
  for(const [id,name,note]of themes){const button=make('button','prompterTheme');button.type='button';button.dataset.prompterTheme=id;button.innerHTML='<span class="prompterSwatch" aria-hidden="true">Aa</span>';const text=make('span','',name);text.append(make('small','',note));button.append(text);button.onclick=()=>onStyle({theme:id});panel.querySelector('.prompterThemes').append(button);}
  panel.querySelectorAll('[data-screen-role]').forEach(b=>b.onclick=()=>onRole(b.dataset.screenRole));const slider=panel.querySelector('.prompterSizeLabel input');slider.oninput=()=>{panel.querySelector('.prompterSizeLabel output').textContent=slider.value+'px';onStyle({fontSize:Number(slider.value)});};panel.querySelector('.prompterFitSetting input').onchange=e=>onStyle({fitLongLines:e.target.checked});return panel;
 }
 function paintControls(panel,role,style){panel._lyricColors?.paint(role,style);panel.querySelector('.prompterStyleControls').hidden=role!=='prompter';const lead=panel.querySelector('.screenLeadSetting input');if(document.activeElement!==lead)lead.value=Number(style.lead)||0;panel.querySelector('.screenLeadSetting output').textContent=(Number(style.lead)||0).toFixed(1)+' 秒';panel.querySelector('.prompterFitSetting input').checked=style.fitLongLines!==false;panel.querySelectorAll('[data-screen-role]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.screenRole===role)));panel.querySelectorAll('[data-prompter-theme]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.prompterTheme===(style.theme||'warm'))));const slider=panel.querySelector('.prompterSizeLabel input');if(document.activeElement!==slider){slider.value=size(style.fontSize);panel.querySelector('.prompterSizeLabel output').textContent=slider.value+'px';}}
 if(api.remote){
  const group=window.JuziRemoteHost?.transport,parent=document.getElementById('rSettingsPanel');if(!group||!parent)return;let primary=null;
  const panel=controls(parent,role=>{if(primary?.online)window.JuziRemoteHost.send('set-screen-role',{role});},style=>{if(primary?.online)window.JuziRemoteHost.send('set-screen-style',style);});
  const label=make('label','screenDisplayDevice','当前设置的屏幕'),select=document.createElement('select');select.setAttribute('aria-label','选择要设置的屏幕');label.append(select);panel.insertBefore(label,panel.querySelector('.screenDisplayModes'));select.onchange=()=>group.setPrimary(select.value);
  const note=make('p','screenDisplayHint','显示设置仅作用当前屏幕；歌曲和进度继续同步。');panel.append(note);
  function update(rows){primary=rows.find(x=>x.primary)||null;const signature=JSON.stringify(rows.map(x=>[x.id,x.name,x.online]));if(select.dataset.signature!==signature){select.replaceChildren();for(const row of rows)select.add(new Option((row.name||row.id)+(row.online?'':' · 离线'),row.id));select.dataset.signature=signature;}select.value=primary?.id||'';paintControls(panel,primary?.screenRole||'stage',primary?.screenStyle||{});panel.querySelector('.screenDisplayTarget').textContent=primary?.online?'正在设置：'+(primary.name||primary.id):'等待当前屏幕连接';panel.querySelectorAll('button,input').forEach(el=>el.disabled=!primary?.online);const oldSlider=document.getElementById('rFontSize');if(oldSlider)oldSlider.max=primary?.screenRole==='prompter'?'240':'180';}
  group.on('change',update);update(group.snapshot());return;
 }
 const parent=document.getElementById('settings'),viewport=document.querySelector('.lyricsViewport');if(!parent||!viewport)return;
 const storageKey='juzi_screenDisplay_v1_'+api.room(),initialFont=Number(document.getElementById('fontSize')?.value)||38;let saved;try{saved=JSON.parse(localStorage.getItem(storageKey)||'null');}catch{}
 const prefs={lead:Math.max(0,Math.min(5,Number(saved?.lead)||0)),role:saved?.role==='prompter'?'prompter':'stage',theme:validTheme(saved?.theme)?saved.theme:'warm',fitLongLines:saved?.fitLongLines!==false,colors:{stage:window.JuziLyricColors.valid(saved?.colors?.stage)?saved.colors.stage:'',prompter:window.JuziLyricColors.valid(saved?.colors?.prompter)?saved.colors.prompter:''},fonts:{stage:Math.max(20,Math.min(180,Number(saved?.fonts?.stage)||initialFont)),prompter:size(saved?.fonts?.prompter)}};
 const view=make('div','rollingPrompter');view.setAttribute('aria-label','滚动歌词提词');view.tabIndex=0;const track=make('div','rollingPrompterTrack'),resume=make('button','prompterResume','回到当前句');resume.type='button';resume.hidden=true;viewport.append(view);document.body.append(resume);view.append(track);
 let panel,seenLines=null,cues=[],nodes=[],active=-2,manual=false,frame=0,pendingInstant=false,fitFrame=0;
 const persist=()=>{try{localStorage.setItem(storageKey,JSON.stringify(prefs));}catch{}};
 function fitLines(){
  fitFrame=0;if(prefs.role!=='prompter')return;const base=prefs.fonts.prompter,ctx=document.createElement('canvas').getContext('2d');
  if(!ctx||!window.JuziPrompterFit)return;
  for(const node of nodes){
   const style=getComputedStyle(node),currentSize=parseFloat(style.fontSize)||base,paddingRatio=(parseFloat(style.paddingLeft)+parseFloat(style.paddingRight))/currentSize,available=node.clientWidth-paddingRatio*base-2;
   ctx.font=style.fontWeight+' '+base+'px '+style.fontFamily;
   const measured=ctx.measureText(node.textContent).width,chosen=/[\r\n\t]/.test(node.textContent)?base:window.JuziPrompterFit.chooseSize(base,available,measured,prefs.fitLongLines),value=chosen===base?'':chosen+'px';
   if(node.style.fontSize!==value)node.style.fontSize=value;
  }
  schedule();
 }
 function scheduleFit(){window.JuziStageAppearance?.schedule();if(!fitFrame)fitFrame=requestAnimationFrame(fitLines);}

 function focusCurrent(instant=false){if(prefs.role!=='prompter'||manual)return;const node=nodes[active]||nodes[0];if(!node)return;const band=view.clientHeight*.34,target=Math.max(0,node.offsetTop-(node.offsetHeight>view.clientHeight*.55?view.clientHeight*.16:band-node.offsetHeight/2));view.scrollTo({top:target,behavior:instant||matchMedia('(prefers-reduced-motion:reduce)').matches?'instant':'smooth'});}
 function schedule(instant=false){pendingInstant||=instant;if(frame)return;frame=requestAnimationFrame(()=>{frame=0;const snap=pendingInstant;pendingInstant=false;focusCurrent(snap);});}
 function updateSizeWidgets(){const input=document.getElementById('fontSize'),output=document.getElementById('fontSizeVal');if(input){input.min=prefs.role==='prompter'?'24':'20';input.max=prefs.role==='prompter'?'240':'180';input.value=prefs.fonts[prefs.role];}if(output)output.textContent=prefs.fonts[prefs.role];}
 const originalApply=applyFontSize,originalAdjust=adjustFontSize;
 applyFontSize=function(value){const n=prefs.role==='prompter'?size(value):Math.max(20,Math.min(180,Number(value)||38));prefs.fonts[prefs.role]=n;persist();originalApply(n);view.style.setProperty('--prompter-size',prefs.fonts.prompter+'px');if(panel)paintControls(panel,prefs.role,state());scheduleFit();schedule();};
 adjustFontSize=function(delta){if(prefs.role!=='prompter')return originalAdjust(delta);setStyle({fontSize:prefs.fonts.prompter+delta});};
 function state(){return {theme:prefs.theme,fontSize:prefs.fonts.prompter,fitLongLines:prefs.fitLongLines,lead:prefs.lead,lyricColor:prefs.colors[prefs.role]};}
 function setStyle(style={},announce=true){if(Number.isFinite(Number(style.lead)))prefs.lead=Math.max(0,Math.min(5,Number(style.lead)));if(typeof style.fitLongLines==='boolean')prefs.fitLongLines=style.fitLongLines;if(validTheme(style.theme)){prefs.theme=style.theme;prefs.colors.prompter='';}if(style.lyricColor===''||window.JuziLyricColors.valid(style.lyricColor))prefs.colors[prefs.role]=style.lyricColor.toUpperCase();if(Number.isFinite(Number(style.fontSize)))prefs.fonts.prompter=size(style.fontSize);document.body.dataset.prompterTheme=prefs.theme;window.JuziLyricColors.apply(document.body,state());view.style.setProperty('--prompter-size',prefs.fonts.prompter+'px');if(prefs.role==='prompter'){originalApply(prefs.fonts.prompter);updateSizeWidgets();}persist();if(panel)paintControls(panel,prefs.role,state());scheduleFit();schedule();if(announce)publishPlayerState(true);}
 function setRole(role,announce=true){if(!['stage','prompter'].includes(role))return;prefs.role=role;document.body.classList.toggle('screen-prompter',role==='prompter');view.hidden=role!=='prompter';if(role!=='prompter')resume.hidden=true;manual=false;resume.hidden=true;updateSizeWidgets();originalApply(prefs.fonts[role]);setStyle({},false);render();schedule(true);if(announce)publishPlayerState(true);}
 panel=controls(parent,role=>setRole(role),style=>setStyle(style));panel.querySelector('.screenDisplayTarget').textContent='仅设置这台屏幕';
 function render(){
  if(prefs.role!=='prompter')return;
  if(seenLines!==current.lyrics){seenLines=current.lyrics;cues=(current.lyrics||[]).filter(l=>String(l.text||'').trim());track.replaceChildren();nodes=cues.map((cue,i)=>{const row=make('div','prompterCue',String(cue.text));row.dataset.cueIndex=i;row.tabIndex=0;row.setAttribute('role','button');row.title='双击跳到这句歌词';track.append(row);return row;});if(!nodes.length)track.append(make('div','prompterEmpty',current.title?'暂无歌词':'等待选歌'));manual=false;resume.hidden=true;active=-2;scheduleFit();}
  const t=getCurTime()+prefs.lead;let index=-1;for(let i=0;i<cues.length;i++){if(cues[i].t<=t)index=i;else break;}
  if(index!==active){const initial=active===-2;active=index;nodes.forEach((node,i)=>{node.classList.toggle('is-current',i===active);node.classList.toggle('is-past',i<active);node.classList.toggle('is-upcoming',i>active);if(i===active)node.setAttribute('aria-current','true');else node.removeAttribute('aria-current');});schedule(initial);}
 }
 let returnPositionFrame=0;
 function placeResume(){
  returnPositionFrame=0;if(resume.hidden)return;
  const vv=window.visualViewport,left=vv?.offsetLeft||0,top=vv?.offsetTop||0,width=vv?.width||innerWidth,height=vv?.height||innerHeight;
  const visibleBottom=Math.min(innerHeight,top+height),visibleRight=Math.min(document.documentElement.clientWidth,left+width);
  resume.style.setProperty('--prompter-viewport-bottom',Math.max(0,innerHeight-visibleBottom)+'px');
  resume.style.setProperty('--prompter-viewport-right',Math.max(0,document.documentElement.clientWidth-visibleRight)+'px');
  resume.style.setProperty('--prompter-viewport-height',height+'px');resume.style.setProperty('--prompter-viewport-width',width+'px');
  const bar=document.getElementById('controls'),rect=bar?.getBoundingClientRect(),style=bar&&getComputedStyle(bar);
  const obstruction=rect&&!bar.classList.contains('hiddenBar')&&style.display!=='none'&&style.visibility!=='hidden'&&rect.top<visibleBottom&&rect.bottom>top?Math.max(0,visibleBottom-rect.top+12):0;
  resume.style.setProperty('--prompter-controls-clearance',obstruction+'px');
  resume.style.setProperty('--prompter-button-height',(resume.getBoundingClientRect().height||48)+'px');
  resume.style.visibility=viewport.style.opacity==='0'?'hidden':'';
 }
 function scheduleResumePosition(){if(!returnPositionFrame)returnPositionFrame=requestAnimationFrame(placeResume);}
 for(const type of ['pointerdown','mousedown','touchstart','touchmove','touchend','touchcancel','keydown'])resume.addEventListener(type,e=>e.stopPropagation(),{passive:true});
 window.addEventListener('resize',scheduleResumePosition);window.addEventListener('pageshow',scheduleResumePosition);
 window.visualViewport?.addEventListener('resize',scheduleResumePosition);window.visualViewport?.addEventListener('scroll',scheduleResumePosition);
 const resumePositionObserver=new MutationObserver(scheduleResumePosition);resumePositionObserver.observe(document.getElementById('controls'),{attributes:true,attributeFilter:['class','style','hidden']});resumePositionObserver.observe(viewport,{attributes:true,attributeFilter:['style']});
 document.getElementById('controls').addEventListener('transitionend',scheduleResumePosition);
 const browseReturn=window.JuziLyricCueSeek?.autoFollow(view,{isBrowsing:()=>manual&&prefs.role==='prompter',onReturn(){manual=false;resume.hidden=true;schedule();}});
 function takeOver(){if(prefs.role!=='prompter')return;if(!manual)view.scrollTo({top:view.scrollTop,behavior:'instant'});manual=true;resume.hidden=false;placeResume();browseReturn?.activity();}

 for(const type of ['mousedown','touchstart','touchmove','touchend','touchcancel'])view.addEventListener(type,e=>{e.stopPropagation();if(type==='mousedown'||type==='touchstart')takeOver();},{passive:true});
 view.addEventListener('pointerdown',takeOver,{passive:true});view.addEventListener('wheel',takeOver,{passive:true});view.addEventListener('keydown',e=>{if(['ArrowUp','ArrowDown','PageUp','PageDown','Home','End',' '].includes(e.key)){e.stopPropagation();takeOver();}});
 resume.onclick=e=>{e.stopPropagation();manual=false;resume.hidden=true;schedule();};
 window.JuziLyricCueSeek?.bind(view,{
  selector:'.prompterCue',enabled:()=>prefs.role==='prompter',
  resolve:row=>({position:cues[Number(row.dataset.cueIndex)]?.t,version:seenLines}),
  onSeek:position=>{if(api.seekToLyric(position)===false)return false;manual=false;resume.hidden=true;render();schedule(true);return true;}
 });
 window.JuziScreenStyle={displayTime:t=>Math.max(0,Number(t)||0)+prefs.lead,role:()=>prefs.role,state,setRole,setStyle,handleRemote(data){if(data?.type==='set-screen-role'){setRole(data.payload?.role);return true;}if(data?.type==='set-screen-style'){setStyle(data.payload);return true;}if(prefs.role==='prompter'&&data?.type==='set-font-size'){setStyle({fontSize:data.payload?.value});return true;}if(prefs.role==='prompter'&&['font-up','font-down'].includes(data?.type)){setStyle({fontSize:prefs.fonts.prompter+(data.type==='font-up'?2:-2)});return true;}return false;}};
 const observer=new ResizeObserver(()=>{scheduleFit();schedule();});observer.observe(view);observer.observe(track);document.fonts.ready.then(()=>{scheduleFit();schedule();});document.fonts.addEventListener('loadingdone',()=>{scheduleFit();schedule();});const timer=setInterval(render,80);window.addEventListener('pagehide',()=>{clearInterval(timer);observer.disconnect();resumePositionObserver.disconnect();if(returnPositionFrame)cancelAnimationFrame(returnPositionFrame);if(frame)cancelAnimationFrame(frame);if(fitFrame)cancelAnimationFrame(fitFrame);},{once:true});setRole(prefs.role,false);
})();
