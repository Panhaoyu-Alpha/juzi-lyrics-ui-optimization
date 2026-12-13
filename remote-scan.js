/* Shared device QR scanner for the remote landing page and multi-device panel. */
(function(global){
  'use strict';
  const CODE=/^[A-Z0-9_-]{4,32}$/;
  let active=null;
  function parse(raw){
    const text=String(raw||'').trim();
    if(CODE.test(text.toUpperCase()))return text.toUpperCase();
    let url;try{url=new URL(text);}catch(error){throw new Error('这不是设备二维码，请扫描播放器“遥控”里的二维码');}
    const allowedHost=url.hostname===location.hostname || /^(?:[a-z0-9-]+\.)?juzi-lyrics(?:-studio)?\.pages\.dev$/i.test(url.hostname);
    const codes=url.searchParams.getAll('remote');
    if(!/^https?:$/.test(url.protocol)||!allowedHost||url.username||url.password||codes.length!==1||!CODE.test(codes[0].toUpperCase())){
      throw new Error('这不是设备二维码，请扫描播放器“遥控”里的二维码');
    }
    return codes[0].toUpperCase();
  }
  function open({onResult,title='扫码添加设备'}={}){
    active?.close();
    const dialog=document.createElement('dialog');dialog.className='deviceScanner';
    dialog.setAttribute('aria-label',title);
    dialog.innerHTML=`<div class="deviceScanHead"><h2></h2><button type="button" class="deviceScanClose" aria-label="关闭扫码">${juziIcon('close')}</button></div>
      <p class="deviceScanHint">对准播放器“遥控”面板里的设备二维码</p>
      <div class="deviceScanViewport"><video playsinline muted autoplay></video><canvas hidden></canvas><div class="deviceScanFrame" aria-hidden="true"></div></div>
      <p class="deviceScanStatus" role="status" aria-live="polite">正在打开后置相机…</p>
      <div class="deviceScanActions"><button type="button" class="deviceScanAlbum">从相册识别</button><button type="button" class="deviceScanRetry" hidden>重试相机</button></div>
      <input type="file" accept="image/*" class="deviceScanFile" hidden>`;
    dialog.querySelector('h2').textContent=title;document.body.append(dialog);
    const video=dialog.querySelector('video'),canvas=dialog.querySelector('canvas'),status=dialog.querySelector('.deviceScanStatus');
    const retry=dialog.querySelector('.deviceScanRetry'),fileInput=dialog.querySelector('input');
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    let closed=false,stream=null,raf=0,sequence=0,busy=false,choosingFile=false,lastDecode=0,lastRaw='',lastRawAt=0;
    const message=(text,error=false)=>{if(!closed){status.textContent=text;status.classList.toggle('is-error',error);}};
    function stopCamera(){
      cancelAnimationFrame(raf);raf=0;
      stream?.getTracks().forEach(track=>track.stop());stream=null;video.srcObject=null;
    }
    function close(){
      if(closed)return;closed=true;sequence++;stopCamera();
      document.removeEventListener('visibilitychange',onHidden);global.removeEventListener('pagehide',close);
      if(dialog.open)dialog.close();dialog.remove();if(active?.dialog===dialog)active=null;
    }
    function onHidden(){if(document.hidden && !choosingFile)close();}
    function accept(raw){
      if(closed)return;
      const now=Date.now();if(raw===lastRaw && now-lastRawAt<2000)return;
      lastRaw=raw;lastRawAt=now;
      try{
        const code=parse(raw),error=onResult?.(code);
        if(error){message(String(error),true);return;}
        close();
      }catch(error){message(error.message||'识别失败，请重新扫描',true);}
    }
    function decode(image,width,height,limit){
      const scale=Math.min(1,limit/Math.max(width,height));
      canvas.width=Math.max(1,Math.round(width*scale));canvas.height=Math.max(1,Math.round(height*scale));
      ctx.drawImage(image,0,0,canvas.width,canvas.height);
      const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);
      return global.jsQR(pixels.data,pixels.width,pixels.height,{inversionAttempts:'attemptBoth'});
    }
    function tick(now){
      if(closed || !stream)return;
      if(!busy && now-lastDecode>=180 && video.readyState>=2 && video.videoWidth){
        lastDecode=now;
        try{const result=decode(video,video.videoWidth,video.videoHeight,960);if(result)accept(result.data);}catch(error){message('画面识别失败，可重试相机或从相册识别',true);}
      }
      if(!closed)raf=requestAnimationFrame(tick);
    }
    async function startCamera(){
      if(closed)return;
      const request=++sequence;choosingFile=false;stopCamera();retry.hidden=true;message('正在打开后置相机…');
      if(typeof global.jsQR!=='function'||!ctx){message('扫码组件未加载，请刷新页面或使用手动输入',true);return;}
      if(!navigator.mediaDevices?.getUserMedia){message('当前浏览器无法打开相机，可以从相册选择二维码图片',true);return;}
      try{
        const captured=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:720}}});
        if(closed || request!==sequence){captured.getTracks().forEach(track=>track.stop());return;}
        stream=captured;video.srcObject=stream;await video.play();
        if(closed || request!==sequence)return;
        message('把设备二维码放进取景框，识别后自动添加');raf=requestAnimationFrame(tick);
      }catch(error){
        if(closed || request!==sequence)return;
        stopCamera();retry.hidden=false;
        message(error.name==='NotAllowedError'?'相机权限未开启，请允许相机访问，或从相册识别二维码':error.name==='NotFoundError'?'没有找到相机，可以从相册识别二维码':'相机暂时无法使用，可重试或从相册识别二维码',true);
      }
    }
    fileInput.onchange=()=>{
      choosingFile=false;const file=fileInput.files?.[0];fileInput.value='';if(!file || closed)return;
      if(typeof global.jsQR!=='function'){message('扫码组件未加载，请刷新页面或使用手动输入',true);return;}
      busy=true;message('正在识别二维码图片…');
      const image=new Image(),url=URL.createObjectURL(file);
      image.onload=()=>{
        URL.revokeObjectURL(url);if(closed)return;
        try{const result=decode(image,image.naturalWidth,image.naturalHeight,1800);if(result)accept(result.data);else message('图片里没有识别到设备二维码，请选择清晰的二维码图片',true);}
        catch(error){message('图片无法识别，请换一张清晰的二维码图片',true);}
        busy=false;
      };
      image.onerror=()=>{URL.revokeObjectURL(url);busy=false;message('图片无法打开，请换一张图片',true);};image.src=url;
    };
    dialog.querySelector('.deviceScanAlbum').onclick=()=>{choosingFile=true;sequence++;stopCamera();retry.hidden=false;fileInput.click();};retry.onclick=startCamera;
    fileInput.addEventListener('cancel',()=>{choosingFile=false;message('可以重新选择二维码图片，或重试相机');});
    dialog.querySelector('.deviceScanClose').onclick=close;
    dialog.addEventListener('cancel',event=>{event.preventDefault();close();});dialog.addEventListener('close',close);
    dialog.onclick=event=>{if(event.target===dialog)close();};
    document.addEventListener('visibilitychange',onHidden);global.addEventListener('pagehide',close);
    active={dialog,close};dialog.showModal();startCamera();return active;
  }
  global.JuziDeviceScan={parse,open};
})(window);
