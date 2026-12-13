// Adapted from AndroidLiquidGlass, Copyright 2025 Kyant (Apache-2.0).
// WebView port with DOM gestures, spring integration and cached SVG filters.
// See licenses/AndroidLiquidGlass.txt for sources and modifications.
const controls = 'button:not(.mdAlbum,.mdTabs button), .controlLink, .apple-landing a, summary, select, .jRemoteDock, input[type=range], input[type=checkbox], .songPlay';
const ns = 'http://www.w3.org/2000/svg';
function svg(tag, attributes={}) {
  const node = document.createElementNS(ns,tag);
  for (const [name,value] of Object.entries(attributes)) node.setAttribute(name,value);
  return node;
}
const clamp = (x,min,max) => Math.max(min,Math.min(max,x));

// Lens.kt and Shaders.kt use the signed distance from the rounded edge,
// a circular refraction profile and the normal of a slightly rounder shape.
// Encode the static coordinates once per size. Motion only moves the layer.
function lens(width,height,radius,id,kind,strength) {
  const thumb = ['thumb','toggle','slider'].includes(kind);
  const rim = Math.min(kind==='toggle' ? 5 : thumb ? 10 : kind==='plate' ? 24 : 12,radius);
  const amount = kind==='toggle' ? 10 : thumb ? 14 : 24;
  const gradRadius = Math.min(radius*1.5,width/2,height/2);
  const canvas = document.createElement('canvas');
  const scale = Math.min(1,512/width,160/height);
  const w = canvas.width = Math.max(2,Math.round(width*scale));
  const h = canvas.height = Math.max(2,Math.round(height*scale));
  const ctx = canvas.getContext('2d');
  const offsets = (thumb ? [1,0,-1] : [0]).map(sign=>({sign,pixels:ctx.createImageData(w,h)}));
  for (let y=0;y<h;y++) for (let x=0;x<w;x++) {
    const px = ((x+.5)/w-.5)*width, py = ((y+.5)/h-.5)*height;
    const dx = Math.abs(px)-width/2, dy = Math.abs(py)-height/2;
    const distance = Math.hypot(Math.max(0,dx+radius),Math.max(0,dy+radius))
      + Math.min(0,Math.max(dx,dy)+radius)-radius;
    const t = clamp(1+distance/rim,0,1);
    const bend = 1-Math.sqrt(1-t*t);
    const nx = Math.max(0,dx+gradRadius), ny = Math.max(0,dy+gradRadius);
    const length = Math.hypot(nx,ny);
    const ax = Math.sign(px)*(length ? nx/length : Number(dx>=dy));
    const ay = Math.sign(py)*(length ? ny/length : Number(dy>dx));
    const dispersion = px*py*4/(width*height);
    const i = (y*w+x)*4;
    for (const {sign,pixels} of offsets) {
      const d = -bend*(1+sign*dispersion)*(thumb ? 63.75 : 127.5);
      pixels.data[i] = 127.5+d*ax;
      pixels.data[i+1] = 127.5+d*ay;
      pixels.data[i+3] = 255;
    }
  }
  // Chrome clips percentage filter regions when a backdrop is transformed.
  const filter = svg('filter',{id,x:0,y:0,width,height,filterUnits:'userSpaceOnUse','color-interpolation-filters':'sRGB'});
  offsets.forEach(({pixels},channel)=>{
    ctx.putImageData(pixels,0,0);
    filter.append(svg('feImage',{href:canvas.toDataURL(),preserveAspectRatio:'none',x:0,y:0,width,height,result:'offsets'}),
      svg('feDisplacementMap',{in:'SourceGraphic',in2:'offsets',xChannelSelector:'R',yChannelSelector:'G','data-base':amount*(thumb ? 4 : 2),scale:amount*(thumb ? 4 : 2)*strength}));
    if (!thumb) return;
    // Isolate RGB after sampling and add the three premultiplied channels.
    const matrix = Array(20).fill(0);
    matrix[channel*6] = matrix[18] = 1;
    filter.append(svg('feColorMatrix',{type:'matrix',values:matrix.join(' '),result:'rgb'+channel}));
  });
  if (thumb) {
    const add = {operator:'arithmetic',k2:1,k3:1};
    filter.append(svg('feComposite',{...add,in:'rgb0',in2:'rgb1',result:'rg'}),
      svg('feComposite',{...add,in:'rg',in2:'rgb2'}));
  }
  return filter;
}

// Compose spring(dampingRatio, stiffness), integrated in short steps so that
// low refresh rates don't cause the lens to overshoot its destination.
function spring(value,dampingRatio,stiffness) {
  const drag = 2*dampingRatio*Math.sqrt(stiffness);
  return {
    value, speed:0,
    update(target,dt) {
      this.speed += ((target-this.value)*stiffness-this.speed*drag)*dt;
      this.value += this.speed*dt;
      if (Math.abs(this.speed)<.002 && Math.abs(target-this.value)<.001) {
        this.value=target;
        this.speed=0;
      }
      return this.speed!==0 || this.value!==target;
    }
  };
}

function mountTabs(nav,motion) {
  const layer = name=>{
    const node=document.createElement('div');
    node.setAttribute('aria-hidden','true');
    node.className=name;
    nav.prepend(node);
    return node;
  };
  const plate=layer('glassPlate'), thumb=layer('glassThumb');
  const selected=()=>Number(nav.dataset.selected)||0;
  const position=spring(selected(),1,1000), pressure=spring(0,1,1000);
  const scaleX=spring(1,.6,250), scaleY=spring(1,.7,250);
  const speed=spring(0,.5,300), offset=spring(0,1,300);
  let frame=0, last=0, target=selected(), pointer=null, suppressClick=false;

  function render(now) {
    frame=0;
    let remaining=clamp((now-last)/1000,0,.05), moving=false;
    last=now;
    if (motion.matches) {
      for (const s of [position,pressure,scaleX,scaleY,speed,offset]) s.speed=0;
      position.value=target;
      pressure.value=speed.value=offset.value=0;
      scaleX.value=scaleY.value=1;
    } else while (remaining>0) {
      const dt=Math.min(remaining,1/120);
      remaining-=dt;
      const pressed=pointer || Math.abs(target-position.value)>.075;
      const scale=pressed ? 78/56 : 1;
      moving=[
        position.update(target,dt),pressure.update(pressed ? 1 : 0,dt),
        scaleX.update(scale,dt),scaleY.update(scale,dt),
        speed.update(pointer ? position.speed/3 : 0,dt),offset.update(pointer?.shift || 0,dt)
      ].some(Boolean);
    }
    const progress=pressure.value;
    const width=nav.offsetWidth||1;
    const velocity=speed.value/10;
    const stretchX=scaleX.value/(1-clamp(velocity*.75,-.2,.2));
    const stretchY=scaleY.value*(1-clamp(velocity*.25,-.2,.2));
    const shift=Math.sign(offset.value)*4*(1-(1-Math.min(1,Math.abs(offset.value)/width))**3);
    nav.style.setProperty('--shift',shift+'px');
    nav.style.setProperty('--pressure',progress);
    plate.style.transform='translateX('+shift+'px) scale('+(1+16*progress/width)+')';
    plate.style.setProperty('--spot',4+(position.value+.5)*(width-8)/4+'px');
    thumb.style.transform='translateX(calc('+position.value*100+'% + '+shift+'px)) scale('+stretchX+','+stretchY+')';
    thumb.classList.toggle('refracting',progress>.015);
    Array.from(nav.querySelectorAll('button')).forEach((button,i)=>{
      const weight=clamp(1-Math.abs(position.value-i),0,1);
      button.style.setProperty('--tint',weight*100+'%');
      button.style.setProperty('--magnify',1+weight*.2*progress);
    });
    if (moving) frame=requestAnimationFrame(render);
  }
  function animate() {
    if (frame) return;
    last=performance.now()-8;
    frame=requestAnimationFrame(render);
  }
  function sync() {
    if (nav.hidden) pointer=null;
    if (!pointer) target=selected();
    animate();
  }
  function down(event) {
    if (!event.isPrimary || event.button!==0 || pointer) return;
    suppressClick=false;
    const button=event.target.closest('button');
    if (!button) return;
    const index=Array.from(nav.querySelectorAll('button')).indexOf(button);
    button.setPointerCapture(event.pointerId);
    pointer={id:event.pointerId,start:event.clientX,shift:0,index,step:(nav.offsetWidth-8)/4,drag:false};
    target=index;
    animate();
  }
  function move(event) {
    if (event.pointerId!==pointer?.id) return;
    pointer.shift=event.clientX-pointer.start;
    if (Math.abs(pointer.shift)>4) pointer.drag=true;
    if (pointer.drag) target=clamp(pointer.index+pointer.shift/pointer.step,0,3);
    animate();
  }
  function release(event) {
    if (event.pointerId!==pointer?.id) return;
    pointer=null;
    if (event.type==='pointerup') {
      target=Math.round(target);
      // Some touch WebViews omit the next compatibility click after a drag.
      // Commit once on release, leaving keyboard/assistive clicks intact.
      suppressClick=true;
      nav.querySelectorAll('button')[target]?.click();
    } else target=selected();
    animate();
  }
  function click(event) {
    // Captured pointers generate a click on the source tab even after dragging.
    if (suppressClick && event.detail>0 && nav.contains(event.target)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      suppressClick=false;
    }
  }
  const events={pointerdown:down,pointermove:move,pointerup:release,pointercancel:release,lostpointercapture:release};
  const observer=new MutationObserver(sync);
  observer.observe(nav,{attributes:true,attributeFilter:['data-selected','hidden']});
  for (const [name,fn] of Object.entries(events)) nav.addEventListener(name,fn);
  document.addEventListener('click',click,true);
  motion.addEventListener('change',sync);
  sync();
  return ()=>{
    observer.disconnect();
    cancelAnimationFrame(frame);
    document.removeEventListener('click',click,true);
    motion.removeEventListener('change',sync);
    for (const [name,fn] of Object.entries(events)) nav.removeEventListener(name,fn);
    plate.remove();
    thumb.remove();
    nav.style.removeProperty('--pressure');
    nav.style.removeProperty('--shift');
    for (const button of nav.querySelectorAll('button')) {
      button.style.removeProperty('--tint');
      button.style.removeProperty('--magnify');
    }
  };
}

// LiquidToggle: 64 x 28 track, 40 x 24 thumb and a 20 px drag range.
// A normal tap and keyboard activation still belong to the native checkbox.
function mountToggles() {
  let drag;
  function start(event) {
    const input=event.target;
    if (!event.isPrimary || event.button!==0 || !input.matches('input[type=checkbox]:is([role=switch],.settings input,.rPanels input):enabled')) return;
    input.setPointerCapture(event.pointerId);
    drag={input, id:event.pointerId, start:event.clientX, position:Number(input.checked)*20, moved:false};
  }
  function move(event) {
    if (event.pointerId!==drag?.id) return;
    const dx=event.clientX-drag.start;
    if (!drag.moved && Math.abs(dx)<4) return;
    drag.moved=true;
    drag.position=clamp(Number(drag.input.checked)*20+dx,0,20);
    drag.input.style.setProperty('--glass-drag',drag.position+'px');
  }
  function end(event) {
    if (!drag || (event && drag.id!==event.pointerId)) return;
    const {input,moved,position}=drag;
    drag=null;
    input.style.removeProperty('--glass-drag');
    if (!moved || event?.type!=='pointerup') return;
    // Suppress only the compatibility click for this drag, including when
    // dragging the glass preference itself off unmounts this module.
    const ignore=click=>{
      if (!click.detail || click.pointerId!==event.pointerId) return;
      click.preventDefault();
      click.stopImmediatePropagation();
    };
    input.addEventListener('click',ignore,true);
    setTimeout(()=>input.removeEventListener('click',ignore,true),350);
    if (input.checked!==(position>=10)) input.click();
  }
  const listeners={pointerdown:start,pointermove:move,pointercancel:end,pointerup:end,lostpointercapture:end};
  for (const [name,fn] of Object.entries(listeners)) document.addEventListener(name,fn,true);
  return ()=>{
    end();
    for (const [name,fn] of Object.entries(listeners)) document.removeEventListener(name,fn,true);
  };
}

function mountTuning(onRefraction) {
  const row=document.querySelector('.mdGlassSetting');
  if (!row) return ()=>{};
  const key='juzi_glass_tuning_v1';
  const panel=document.createElement('details');
  panel.className='glassTuning';
  panel.innerHTML='<summary>玻璃效果</summary>';
  let saved;
  try {saved=JSON.parse(localStorage.getItem(key));} catch {}
  const values={};
  const settings=[
    ['transparency','透明度',45,96,90,'%'],
    ['blur','模糊半径',0,12,2,' px'],
    ['refraction','折射强度',0,150,100,'%']
  ];
  const update=()=>{
    document.body.style.setProperty('--glass-opacity',1-values.transparency/100);
    document.body.style.setProperty('--glass-blur',values.blur+'px');
    onRefraction(values.refraction/100);
  };
  for (const [id,title,min,max,initial,unit] of settings) {
    const label=document.createElement('label');
    label.innerHTML='<span>'+title+'</span><output></output><input type="range" aria-label="'+title+'">';
    const slider=label.querySelector('input');
    slider.min=min;
    slider.max=max;
    slider.name=id;
    slider.value=Number.isFinite(saved?.[id]) ? saved[id] : initial;
    function read() {
      values[id]=slider.valueAsNumber;
      label.querySelector('output').value=slider.value+unit;
      slider.style.setProperty('--glass-fill',(values[id]-min)/(max-min)*100+'%');
    }
    read();
    slider.oninput=()=>{read();update();};
    panel.append(label);
  }
  function save() {
    try {localStorage.setItem(key,JSON.stringify(values));} catch {}
  }
  panel.onchange=save;
  const reset=document.createElement('button');
  reset.type='button';
  reset.textContent='恢复默认';
  reset.onclick=()=>{
    for (const [id,,,,initial] of settings) {
      const slider=panel.querySelector('input[name='+id+']');
      slider.value=initial;
      slider.oninput();
    }
    save();
  };
  panel.append(reset);
  row.after(panel);
  update();
  return ()=>{
    panel.remove();
    document.body.style.removeProperty('--glass-opacity');
    document.body.style.removeProperty('--glass-blur');
  };
}

export function mountGlass() {
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const nav = document.querySelector('.mdTabs');
  const unmountTabs = nav && mountTabs(nav,motion);
  const nodes = new Set();
  const targets=controls+', .glassPlate, .glassThumb';
  function fillRange(node) {
    if (!node.matches('input[type=range]') || node.id==='progress') return;
    const min=Number(node.min), span=Number(node.max || 100)-min;
    node.style.setProperty('--glass-fill',(span>0 ? (node.valueAsNumber-min)*100/span : 0)+'%');
  }
  const input=event=>fillRange(event.target);
  document.addEventListener('input',input,true);
  const filters = svg('svg',{width:0,height:0,'aria-hidden':true});
  filters.style.position='absolute';
  const defs = svg('defs');
  filters.append(defs);
  document.body.append(filters);
  const maps = new Map();
  let strength=1;
  const stopTuning=mountTuning(value=>{
    strength=value;
    for (const map of defs.querySelectorAll('feDisplacementMap')) {
      map.setAttribute('scale',Number(map.getAttribute('data-base'))*value);
    }
  });
  const stopToggles=mountToggles();
  let frame = 0;
  function layout() {
    frame = 0;
    const used = new Set();
    for (const node of nodes) {
      let width=node.offsetWidth, height=node.offsetHeight;
      if (!width || !height) continue;
      const corner = getComputedStyle(node).borderTopLeftRadius;
      const radius = Math.min(width/2,height/2,corner.endsWith('%')?height/2:parseFloat(corner)||12);
      const kind = node.type==='range' ? 'slider' : node.type==='checkbox' ? 'toggle'
        : node.classList.contains('glassThumb') ? 'thumb' : node.classList.contains('glassPlate') ? 'plate' : 'control';
      if (kind==='slider' || kind==='toggle') {
        width=40;
        height=24;
        fillRange(node);
      }
      const r = kind==='slider' || kind==='toggle' ? 12 : Math.round(radius);
      const key = [kind,width,height,r].join('-');
      used.add(key);
      if (!maps.has(key)) {
        const item = lens(width,height,r,'juziLens-'+key,kind,strength);
        defs.append(item);
        maps.set(key,item);
      }
      node.style.setProperty('--glass-lens','url("#juziLens-'+key+'")');
    }
    for (const [key,filter] of maps) {
      if (!used.has(key)) { filter.remove(); maps.delete(key); }
    }
  }
  function schedule() {
    if (!frame) frame = requestAnimationFrame(layout);
  }
  // Results and remote panels can arrive after the preference is enabled.
  // Observe only controls in view, so a large song library doesn't create
  // thousands of maps or poll the layout as the lyrics advance.
  let observer, visibility, changes;
  const remove=node=>{
    observer?.unobserve(node);
    nodes.delete(node);
    node.style.removeProperty('--glass-lens');
    node.style.removeProperty('--glass-fill');
  };
  if (window.ResizeObserver && window.IntersectionObserver &&
      window.SVGFEDisplacementMapElement && CSS.supports('backdrop-filter','url("#lens")')) {
    observer = new ResizeObserver(schedule);
    visibility = new IntersectionObserver(entries=>{
      for (const {target,isIntersecting} of entries) {
        if (!isIntersecting || !target.isConnected) remove(target);
        else if (!nodes.has(target)) {
          nodes.add(target);
          observer.observe(target);
        }
      }
      schedule();
    });
    const watch=(root,add)=>{
      if (root.nodeType!==1 || root.namespaceURI===ns) return;
      const visit=node=>{
        if (add) visibility.observe(node);
        else {
          visibility.unobserve(node);
          remove(node);
        }
      };
      if (root.matches(targets)) visit(root);
      root.querySelectorAll(targets).forEach(visit);
    };
    watch(document.body,true);
    changes=new MutationObserver(records=>{
      for (const record of records) {
        for (const node of record.removedNodes) watch(node,false);
        for (const node of record.addedNodes) watch(node,true);
      }
    });
    changes.observe(document.body,{subtree:true,childList:true});
  }

  let active, pointerId;
  function point(event) {
    if (!active || event.pointerId!==pointerId) return;
    const box=active.getBoundingClientRect();
    active.style.setProperty('--glass-x',(event.clientX-box.left)+'px');
    active.style.setProperty('--glass-y',(event.clientY-box.top)+'px');
    const size=Math.min(box.width,box.height)||1;
    const x=event.clientX-box.left-box.width/2,y=event.clientY-box.top-box.height/2;
    active.style.setProperty('--glass-dx',size*Math.tanh(.05*x/size)+'px');
    active.style.setProperty('--glass-dy',size*Math.tanh(.05*y/size)+'px');
    active.style.setProperty('--glass-scale',1+4/Math.max(36,box.height));
  }
  function end(event) {
    if (!active || (event && event.pointerId!==pointerId)) return;
    active.classList.remove('glass-press');
    active.style.removeProperty('--glass-x');
    active.style.removeProperty('--glass-y');
    for (const prop of ['--glass-dx','--glass-dy','--glass-scale']) active.style.removeProperty(prop);
    active=null;
  }
  function start(event) {
    if (!event.isPrimary || motion.matches) return;
    end();
    active = event.target.closest(controls);
    if (!active) return;
    pointerId=event.pointerId;
    active.classList.add('glass-press');
    point(event);
  }
  const events = {pointerdown:start,pointermove:point,pointerup:end,pointercancel:end};
  for (const [name,fn] of Object.entries(events)) document.addEventListener(name,fn,{passive:true,capture:true});
  return () => {
    end();
    changes?.disconnect();
    visibility?.disconnect();
    document.removeEventListener('input',input,true);
    stopTuning();
    stopToggles();
    unmountTabs?.();
    observer?.disconnect();
    cancelAnimationFrame(frame);
    filters.remove();
    for (const node of nodes) remove(node);
    for (const [name,fn] of Object.entries(events)) document.removeEventListener(name,fn,true);
  };
}
