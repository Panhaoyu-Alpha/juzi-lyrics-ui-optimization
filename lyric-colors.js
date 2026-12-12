(function(root){
 'use strict';
 const presets=[
  ['柔白','墨黑','#F7F3EA','#252832'],['香槟金','古金','#F4D38A','#77551B'],
  ['杏橙','焦糖','#FFBC86','#914C1E'],['玫瑰粉','莓红','#F3B1C8','#983C5C'],
  ['雾紫','紫檀','#D6C0F4','#714792'],['冰蓝','深海','#A9D8F6','#285D83'],
  ['薄荷绿','松绿','#A9E2CB','#286351'],['青玉','孔雀青','#87D9DA','#21636A'],
  ['燕麦','棕茶','#DEC5A1','#71553B'],['银灰','石墨蓝','#CAD3E0','#4D596C'],
  ['珊瑚','酒红','#F5A3AC','#963F4C'],['鸢尾','靛蓝','#B8B8F3','#514B92']
 ];
 const valid=value=>typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value);
 const defaultColor=(role,theme)=>role==='stage'?'#FFFFFF':theme==='day'?'#000000':theme==='white'?'#FFFFFF':'#FFE66A';
 function apply(target,style){
  if(valid(style.lyricColor)){target.dataset.lyricColor=style.lyricColor.toUpperCase();target.style.setProperty('--juzi-lyric-color',style.lyricColor.toUpperCase());}
  else{delete target.dataset.lyricColor;target.style.removeProperty('--juzi-lyric-color');}
 }
 function mount(parent,onChange){
  const element=document.createElement('details');element.className='lyricColorPanel';
  element.innerHTML='<summary>歌词颜色 <span class="lyricColorSelected"><i></i><span>默认配色</span></span></summary><div class="lyricColorContent"><div class="lyricColorPreview" aria-hidden="true"><small>让旋律慢慢流淌</small><strong>让歌声留在此刻</strong></div><div class="lyricColorPresets" role="group" aria-label="常用歌词颜色"></div><div class="lyricColorActions"><button type="button" data-color-reset>恢复默认</button><button type="button" data-color-custom aria-expanded="false">自定义颜色</button></div><div class="lyricColorCustom" hidden><label>颜色色号<input type="text" inputmode="text" maxlength="7" spellcheck="false" autocapitalize="characters" aria-label="歌词颜色色号" placeholder="#F4D38A"></label><div class="lyricColorRGB"></div></div><p class="lyricColorNote" role="status">当前句用所选颜色，前后句自动配色。</p></div>';
  parent.append(element);const grid=element.querySelector('.lyricColorPresets'),hex=element.querySelector('input'),channels=[];let current='#FFFFFF',selected='',signature='';
  for(const [i,label]of ['红','绿','蓝'].entries()){
   const row=document.createElement('label');row.innerHTML='<span>'+label+'</span><input type="range" min="0" max="255" step="1" aria-label="歌词颜色'+label+'色"><output></output>';element.querySelector('.lyricColorRGB').append(row);const input=row.querySelector('input');channels.push(input);
   input.oninput=()=>{const value='#'+channels.map(x=>Number(x.value).toString(16).padStart(2,'0')).join('').toUpperCase();onChange({lyricColor:value});};
  }
  hex.onchange=()=>{const value=hex.value.trim();if(!valid(value)){hex.setAttribute('aria-invalid','true');element.querySelector('.lyricColorNote').textContent='请输入六位颜色色号，例如 #F4D38A。';return;}hex.removeAttribute('aria-invalid');onChange({lyricColor:value.toUpperCase()});};
  hex.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();hex.dispatchEvent(new Event('change'));}};
  element.querySelector('[data-color-reset]').onclick=()=>onChange({lyricColor:''});
  const custom=element.querySelector('.lyricColorCustom'),customButton=element.querySelector('[data-color-custom]');customButton.onclick=()=>{custom.hidden=!custom.hidden;customButton.setAttribute('aria-expanded',String(!custom.hidden));};
  function paint(role,style={}){
   const day=role!=='stage'&&style.theme==='day',background=day?'#FFFFFF':role!=='stage'&&style.theme==='soft'?'#222326':'#121019';
   if(signature!==String(day)){signature=String(day);grid.replaceChildren();for(const p of presets){const value=p[day?3:2],name=p[day?1:0],button=document.createElement('button');button.type='button';button.dataset.lyricPreset=value;button.style.setProperty('--swatch',value);button.setAttribute('aria-label',name+'歌词');button.innerHTML='<i aria-hidden="true"></i><span></span>';button.querySelector('span').textContent=name;button.onclick=()=>onChange({lyricColor:value});grid.append(button);}}
   selected=valid(style.lyricColor)?style.lyricColor.toUpperCase():'';current=selected||defaultColor(role,style.theme);
   element.style.setProperty('--lyric-preview-bg',background);element.style.setProperty('--lyric-preview-color',current);element.querySelector('.lyricColorSelected i').style.backgroundColor=current;
   let name='自定义';for(const button of grid.children){const active=button.dataset.lyricPreset===selected;button.setAttribute('aria-pressed',String(active));if(active)name=button.querySelector('span').textContent;}
   element.querySelector('.lyricColorSelected>span').textContent=selected?name:'默认配色';
   if(document.activeElement!==hex){hex.value=current;hex.removeAttribute('aria-invalid');}
   channels.forEach((input,i)=>{if(document.activeElement!==input)input.value=parseInt(current.slice(1+i*2,3+i*2),16);input.nextElementSibling.textContent=input.value;});
   const rgb=[1,3,5].map(i=>parseInt(current.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4),luminance=rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722;
   element.querySelector('.lyricColorNote').textContent=day&&luminance>.18?'白底下颜色偏浅，建议选择上方深色配色。':'当前句用所选颜色，前后句自动配色。';
  }
  return {element,paint};
 }
 root.JuziLyricColors={valid,apply,mount};
})(window);
