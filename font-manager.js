(function(){
  const fonts=[
    {id:'system',label:'系统黑体',family:'system-ui,-apple-system,"Microsoft YaHei",sans-serif'},
    {id:'serif',label:'宋体',family:'"Songti SC",SimSun,serif'},
    {id:'kai',label:'楷体',family:'KaiTi,"Kaiti SC",serif'},
    {id:'ma',label:'马善政 · 毛笔楷书',family:'JuziMa',file:'MaShanZheng-Regular.ttf'},
    {id:'long',label:'龙藏 · 手写',family:'JuziLong',file:'LongCang-Regular.ttf'},
    {id:'liu',label:'刘建毛草 · 草书',family:'JuziLiu',file:'LiuJianMaoCao-Regular.ttf'},
    {id:'zhi',label:'志莽行 · 行书',family:'JuziZhi',file:'ZhiMangXing-Regular.ttf'}
  ];
  const base=new URL('assets/fonts/',document.currentScript.src);
  let selection=localStorage.getItem('juzi_lyricFont')||'system';
  let database;
  const channel=window.BroadcastChannel?new BroadcastChannel('juzi-fonts'):null;
  function open(){
    if(database)return Promise.resolve(database);
    return new Promise((resolve,reject)=>{
      const request=indexedDB.open('juzi-fonts',1);
      request.onupgradeneeded=()=>request.result.createObjectStore('fonts',{keyPath:'id'});
      request.onerror=()=>reject(request.error);
      request.onsuccess=()=>{database=request.result;resolve(database);};
    });
  }
  async function customFonts(){
    const db=await open();
    return new Promise((resolve,reject)=>{
      const request=db.transaction('fonts').objectStore('fonts').getAll();
      request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
    });
  }
  async function restore(){
    try{
      for(const entry of await customFonts()){
        if(fonts.some(font=>font.id===entry.id))continue;
        const face=new FontFace(entry.id,entry.data);await face.load();document.fonts.add(face);
        fonts.push({id:entry.id,label:entry.label,family:entry.id});
      }
    }catch(error){console.warn('自定义字体恢复失败',error);}
  }
  function apply(id,notify=true){
    const font=fonts.find(entry=>entry.id===id)||fonts[0];selection=font.id;
    document.documentElement.style.setProperty('--lyric-font-family',font.family+',system-ui,sans-serif');
    localStorage.setItem('juzi_lyricFont',selection);
    document.querySelectorAll('[data-lyric-font]').forEach(select=>{select.value=selection;});
    if(font.file)document.fonts.load('24px '+font.family).catch(()=>{});
    if(notify)channel?.postMessage({id:selection});
  }
  function populate(select){
    select.replaceChildren();
    fonts.forEach(font=>{const option=new Option(font.label,font.id);select.add(option);});
    select.value=selection;
  }
  async function importFont(file){
    if(!/\.(ttf|otf|woff2?)$/i.test(file.name)||file.size>15*1024*1024)throw new Error('请选择 15MB 以内的 TTF、OTF、WOFF 或 WOFF2 字体');
    const id='juzi_custom_'+crypto.randomUUID().replaceAll('-','');
    const data=await file.arrayBuffer();
    const face=new FontFace(id,data);await face.load();
    const db=await open();
    await new Promise((resolve,reject)=>{
      const transaction=db.transaction('fonts','readwrite');
      transaction.objectStore('fonts').put({id,label:file.name.replace(/\.[^.]+$/,''),data});
      transaction.oncomplete=resolve;transaction.onerror=()=>reject(transaction.error);
    });
    document.fonts.add(face);fonts.push({id,label:file.name.replace(/\.[^.]+$/,''),family:id});
    document.querySelectorAll('[data-lyric-font]').forEach(populate);apply(id);
  }
  const ready=restore().then(()=>{
    const css=document.createElement('style');
    css.textContent=fonts.filter(font=>font.file).map(font=>'@font-face{font-family:'+font.family+';src:url("'+new URL(font.file,base)+'");font-display:swap}').join('');
    document.head.append(css);apply(selection,false);
  });
  window.JuziFonts={ready,apply,async bind(select,input,status){
    if(!select)return;await ready;populate(select);
    select.onchange=()=>apply(select.value);
    if(input)input.onchange=async()=>{
      const file=input.files[0];if(!file)return;
      try{await importFont(file);status.textContent='字体已导入并保存到本机';}
      catch(error){status.textContent=error.message||'字体无法加载';}
      input.value='';
    };
  }};
  if(channel)channel.onmessage=async event=>{await restore();document.querySelectorAll('[data-lyric-font]').forEach(populate);apply(event.data.id,false);};
})();
