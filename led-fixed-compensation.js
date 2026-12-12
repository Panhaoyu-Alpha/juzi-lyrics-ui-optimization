/* Temporary installation: PC 1920x1080 is stretched by the LED processor to
   1144x1612. Inverse-map an actual 1144x1612 visual canvas into the PC viewport. */
(function(){
 'use strict';
 const host=window.JuziMediaHost;if(!host)return;
 const WIDTH=1144,HEIGHT=1612,parent=document.getElementById(host.remote?'rSettingsPanel':'settings');if(!parent)return;
 const panel=document.createElement('section');panel.className='ledFixedSettings';
 panel.innerHTML='<h3>临时 LED 比例补偿</h3><p>电脑输出 1920 × 1080 → 实际屏幕 1144 × 1612</p><label class="ledFixedToggle"><span>开启反向拉伸补偿<small>歌词、抽奖、摇一摇等大屏画面统一补偿</small></span><input type="checkbox" role="switch" aria-label="开启反向拉伸补偿"></label><p class="ledFixedStatus" role="status"></p><div class="ledFixedActions"><button type="button" data-led-test aria-pressed="false">显示校准图</button><button type="button" data-led-full>进入全屏</button></div><p>电脑上看起来扁宽是正常的。送到 LED 后，圆形应为正圆、文字应恢复正常比例；请在大屏全屏显示后检查。</p>';
 parent.append(panel);
 const toggle=panel.querySelector('input'),testButton=panel.querySelector('[data-led-test]'),fullButton=panel.querySelector('[data-led-full]'),status=panel.querySelector('.ledFixedStatus');
 function paint(state,available=true){
  toggle.disabled=!available;toggle.checked=Boolean(state?.enabled);testButton.disabled=!available||!state?.enabled;
  testButton.textContent=state?.calibrating?'退出校准图':'显示校准图';testButton.setAttribute('aria-pressed',String(Boolean(state?.calibrating)));
  status.textContent=!available?'等待当前屏幕连接；如未出现设置，请刷新主机。':state?.enabled?'补偿已开启 · 当前画面 '+state.output.width+' × '+state.output.height+' → 1144 × 1612':'补偿已关闭 · 使用正常显示比例';
 }
 if(host.remote){
  fullButton.remove();const transport=window.JuziRemoteHost?.transport;if(!transport)return;
  let active=null,pending=null;
  const current=()=>transport.snapshot().find(row=>row.primary);
  function update(rows){const row=rows.find(x=>x.primary)||null;if(active!==row?.id){active=row?.id;pending=null;}let state=row?.ledCompensation;
   if(pending&&Date.now()<pending.until&&state?.enabled!==pending.enabled)state={...state,enabled:pending.enabled};else pending=null;
   paint(state,Boolean(row?.online&&state));
  }
  toggle.onchange=()=>{const row=current();if(!row?.online||!row.ledCompensation)return;pending={enabled:toggle.checked,until:Date.now()+1500};window.JuziRemoteHost.send('set-led-compensation',{enabled:toggle.checked});update(transport.snapshot());};
  testButton.onclick=()=>{const row=current();if(row?.online)window.JuziRemoteHost.send('led-compensation-test',{enabled:!row.ledCompensation?.calibrating});};
  transport.on('change',update);update(transport.snapshot());return;
 }
 const key='juzi_led_fixed_1144x1612_'+host.room(),canvas=document.createElement('div');canvas.id='ledFixedCanvas';canvas.hidden=true;canvas.setAttribute('aria-label','1144乘1612 LED显示画面');document.body.append(canvas);
 const pattern=document.createElement('div');pattern.className='ledFixedTest';pattern.hidden=true;pattern.setAttribute('aria-label','LED比例校准图');
 let grid='';for(let x=0;x<=WIDTH;x+=143)grid+='<path d="M'+x+' 0V'+HEIGHT+'"/>';for(let y=0;y<=HEIGHT;y+=124)grid+='<path d="M0 '+y+'H'+WIDTH+'"/>';
 pattern.innerHTML='<svg viewBox="0 0 1144 1612" aria-hidden="true"><g stroke="#373e51" stroke-width="2" fill="none">'+grid+'</g><rect x="10" y="10" width="1124" height="1592" stroke="#e7c08b" stroke-width="8" fill="none"/><path d="M572 0V1612 M0 806H1144" stroke="#8b97b3" stroke-width="3"/><circle cx="572" cy="690" r="235" fill="#e9c38a0a" stroke="#ffe0a9" stroke-width="9"/><rect x="337" y="1080" width="470" height="470" fill="none" stroke="#9ed7eb" stroke-width="9"/><g fill="#f5e8d3" font-family="system-ui,sans-serif" text-anchor="middle"><text x="572" y="165" font-size="62" font-weight="600">LED 比例校准</text><text x="572" y="255" font-size="42">1144 × 1612</text><text x="572" y="710" font-size="42">这应该是正圆</text><text x="572" y="1015" font-size="42">下方应该是正方形</text><text x="572" y="1340" font-size="62">桔子好声音</text></g></svg>';
 canvas.append(pattern);
 const exit=document.createElement('button');exit.type='button';exit.className='ledFixedTestExit';exit.textContent='退出 LED 校准';exit.hidden=true;document.body.append(exit);
 let enabled=false,calibrating=false,markers=[],resizeFrame=0,testTimer=0;
 try{enabled=localStorage.getItem(key)==='true';}catch{}
 function state(){return {enabled,calibrating,scope:'all-scenes',target:{width:WIDTH,height:HEIGHT},output:{width:document.documentElement.clientWidth||innerWidth,height:innerHeight}};}
 function announce(){paint(state());if(typeof publishPlayerState==='function')publishPlayerState(true);}
 function place(){resizeFrame=0;if(enabled){const out=state().output,sx=out.width/WIDTH,sy=out.height/HEIGHT;canvas.style.transform='scale('+sx+','+sy+')';document.documentElement.style.setProperty('--led-output-scale-x',sx);document.documentElement.style.setProperty('--led-output-scale-y',sy);}else{document.documentElement.style.removeProperty('--led-output-scale-x');document.documentElement.style.removeProperty('--led-output-scale-y');}announce();}
 function calibration(value){calibrating=enabled&&value===true;pattern.hidden=!calibrating;exit.hidden=!calibrating;document.body.classList.toggle('led-fixed-calibrating',calibrating);clearTimeout(testTimer);if(calibrating)testTimer=setTimeout(()=>calibration(false),60000);announce();}
 function setEnabled(value){
  const next=value===true;if(next===enabled&&markers.length){announce();return;}
  if(next&&!markers.length){
   for(const id of ['bgImageLayer','stage','logoBg','titleSplash','endScreen']){const element=document.getElementById(id);if(!element)continue;const marker=document.createComment('LED restore '+id);element.before(marker);markers.push({element,marker});canvas.insertBefore(element,pattern);}
  }else if(!next){for(const {element,marker}of markers){marker.replaceWith(element);}markers=[];}
  enabled=next;canvas.hidden=!enabled;document.body.classList.toggle('led-fixed-mode',enabled);if(!enabled)calibration(false);
  try{localStorage.setItem(key,String(enabled));}catch{}
  place();window.JuziStageAppearance?.schedule();
 }
 toggle.onchange=()=>setEnabled(toggle.checked);testButton.onclick=()=>calibration(!calibrating);exit.onclick=()=>calibration(false);
 fullButton.onclick=async()=>{try{if(!document.fullscreenElement)await document.documentElement.requestFullscreen();place();}catch{status.textContent='请用播放器的全屏按钮，或按 F11 后再检查大屏。';}};
 window.addEventListener('resize',()=>{if(!resizeFrame)resizeFrame=requestAnimationFrame(place);});document.addEventListener('fullscreenchange',place);
 window.addEventListener('keydown',event=>{if(event.key==='Escape'&&calibrating)calibration(false);});
 window.JuziLEDCompensation={state,setEnabled,calibration,handleRemote(data){if(data?.type==='set-led-compensation'&&typeof data.payload?.enabled==='boolean'){setEnabled(data.payload.enabled);return true;}if(data?.type==='led-compensation-test'&&typeof data.payload?.enabled==='boolean'){calibration(data.payload.enabled);return true;}return false;}};
 setEnabled(enabled);
 window.addEventListener('pagehide',()=>{clearTimeout(testTimer);if(resizeFrame)cancelAnimationFrame(resizeFrame);},{once:true});
})();
