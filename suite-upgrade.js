(function(){
 'use strict';
 const remote=Boolean(window.JuziMediaHost?.remote),$=id=>document.getElementById(id);
 if(!remote){
  const label=document.createElement('label');label.innerHTML='歌词宽度 <input id="lyricWidth" aria-label="歌词宽度" type="range" min="60" max="100" step="1"><output id="lyricWidthValue"></output>';
  $('fontSize')?.closest('label').after(label);
  const apply=value=>{const v=Math.max(60,Math.min(100,Number(value)||96));label.querySelector('input').value=v;label.querySelector('output').textContent=v+'%';document.documentElement.style.setProperty('--lyric-width',v+'%');try{localStorage.setItem('juzi_lyricWidth',v);}catch(e){}requestAnimationFrame(()=>{if(current.lyrics.length)scrollLyrics();else buildLyrics();});};
  let saved=96;try{saved=localStorage.getItem('juzi_lyricWidth')||96;}catch(e){}apply(saved);$('lyricWidth').oninput=e=>apply(e.target.value);
  const rebuild=()=>{if(!current.lyrics.length)buildLyrics();else scrollLyrics();};new ResizeObserver(rebuild).observe(document.querySelector('.lyricsViewport'));
 }
 const transport=remote?window.JuziRemoteHost?.transport:null;
 if(remote&&transport&&window.JuziRemotePrompter){
  window.JuziRemotePrompter.mount(transport);
 }else if(remote&&transport){
  window.JuziExpandedLyrics=true;
  const viewport=document.querySelector('.rLyricViewport'),track=document.querySelector('.rLyricTrack');
  const nodes=[];for(let offset=-3;offset<=3;offset++){let node=offset===-1?$('rLyricPrev'):offset===0?$('rLyricCurrent'):offset===1?$('rLyricNext'):document.createElement('p');node.className=offset===0?'rLyricCurrent':'rLyricNear';node.dataset.distance=Math.abs(offset);nodes.push(node);track.append(node);}
  let cues=[],state=null,anchor=0,latency=.04,version='',index=-99,lastAt=0;
  const request=()=>window.JuziRemoteHost.send('expanded-lyrics-request',{probe:performance.now()});
  transport.on('message',(topic,msg)=>{let d;try{d=JSON.parse(msg.toString());}catch(e){return;}
   if(d.type==='expanded-lyrics'){cues=Array.isArray(d.timeline)?d.timeline:[];version=d.version;index=-99;if(!cues.length){nodes.forEach(n=>n.textContent='');nodes[3].textContent=state?.title?'这首歌暂无同步歌词':'请选择歌曲';}if(Number.isFinite(d.probe)){const rtt=(performance.now()-d.probe)/1000;if(rtt>=0&&rtt<2)latency=Math.min(.4,rtt/2);}}
   if(d.type==='timeUpdate'&&Number.isFinite(d.position)){state=d;anchor=performance.now();lastAt=anchor;if(d.title+'\n'+d.artist!==version)request();}
  });
  transport.on('connect',request);setTimeout(request,800);
  function draw(){
   if(state&&cues.length&&state.title+'\n'+state.artist===version){const stale=performance.now()-lastAt>3500;const position=Math.min(state.duration||Infinity,state.position+(state.playing?Math.min(3.5,(performance.now()-anchor)/1000)+latency:0));
    let active=0;for(let i=0;i<cues.length;i++){if(cues[i].t<=position)active=i;else break;}
    nodes.forEach((n,i)=>{const text=cues[active+i-3]?.text||'';if(n.textContent!==text)n.textContent=text;});
    const target=viewport.clientHeight/2-nodes[3].offsetTop-nodes[3].offsetHeight/2;track.style.transform='translateY('+target+'px)';
    if(active!==index){index=active;track.getAnimations().forEach(a=>a.cancel());if(!matchMedia('(prefers-reduced-motion: reduce)').matches)track.animate([{opacity:.8},{opacity:1}],{duration:160});}
    $('rLyricTitle').textContent=state.title||'实时歌词';$('rLyricStatus').textContent=stale?'连接中断，等待同步':state.playing?'播放中':'已暂停';
   }requestAnimationFrame(draw);
  }draw();
 }
 if(!remote){
  const old=handleRemoteCmd;handleRemoteCmd=function(d){if(d?.type==='expanded-lyrics-request'){sendTimeline(d.payload?.probe);return;}return old(d);};
  window.JuziChooseEventSong=function(){
   let dialog=document.getElementById('eventSongPicker');if(dialog){dialog.showModal();return;}
   dialog=document.createElement('dialog');dialog.id='eventSongPicker';dialog.className='eventSongPicker';dialog.innerHTML='<header><h2>为本轮选一首歌</h2><button type="button" aria-label="关闭选歌">关闭</button></header><div class="pickerSearch"><input type="search" aria-label="搜索活动歌曲" placeholder="搜索歌名、歌手或首字母"><label><input type="checkbox"> 联网</label></div><div class="pickerResults"></div><p role="status"></p>';
   document.body.append(dialog);dialog.querySelector('button').onclick=()=>dialog.close();const input=dialog.querySelector('input[type=search]'),toggle=dialog.querySelector('input[type=checkbox]'),list=dialog.querySelector('.pickerResults'),status=dialog.querySelector('p');
   const play=async(song,options)=>{status.textContent='正在加载歌词…';try{const ok=await setLocalTrack(song,options);if(ok===false){status.textContent="";return;}if(!current.lyrics.length)throw Error('没有可播放的歌词，请选择其它版本');dialog.close();status.textContent='';}catch(e){status.textContent=e.message;}};
   const render=()=>{list.replaceChildren();const q=input.value.trim().toLowerCase();localSongs.filter(s=>!q||(s.title+' '+s.artist).toLowerCase().includes(q)||String(s._py||'').startsWith(q)).slice(0,80).forEach(s=>{const button=document.createElement('button');button.textContent=s.title+' — '+s.artist;button.onclick=()=>play(s);list.append(button);});};
   setupOnlineLrcSearch({input,toggle,list,renderLocal:render,onCandidate:({track,lines})=>play(track,{lyrics:lines})});input.addEventListener('input',render);render();dialog.showModal();
  };
  let previous=null;
  function sendTimeline(probe){if(!mqttClient?.connected)return;mqttClient.publish('juzi/'+roomId+'/state',JSON.stringify({type:'expanded-lyrics',timeline:current.lyrics,version:current.title+'\n'+current.artist,probe}));}
  setInterval(()=>{if(previous!==current.lyrics){previous=current.lyrics;sendTimeline();}},200);
 }
})();
