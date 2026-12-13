// WebView implementation inspired by Kyant0/AndroidLiquidGlass. Backdrop filters
// refract the scene behind a control, leaving the label and touch target intact.
const controls = '.stageBar button, #controls .nowPlaying, #controls .timeline, #controls .stageTools button, #controls .transport button, .jRemoteDock, .apple-landing .box > :is(a,button)';
const ns = 'http://www.w3.org/2000/svg';
function svg(tag, attributes={}) {
  const node = document.createElementNS(ns,tag);
  for (const [name,value] of Object.entries(attributes)) node.setAttribute(name,value);
  return node;
}

// A signed distance field gives a smooth normal around a rounded rectangle.
// Red/green offset the background sample in X/Y. The flat center stays neutral.
function lens(width,height,radius,id) {
  const canvas = document.createElement('canvas');
  const scale = Math.min(.5,192/width,96/height);
  const w = canvas.width = Math.max(2,Math.round(width*scale));
  const h = canvas.height = Math.max(2,Math.round(height*scale));
  const ctx = canvas.getContext('2d');
  const pixels = ctx.createImageData(w,h);
  const rim = Math.min(14,height*.27,width*.27);
  for (let y=0;y<h;y++) for (let x=0;x<w;x++) {
    const px = ((x+.5)/w-.5)*width, py = ((y+.5)/h-.5)*height;
    const dx = Math.abs(px)-width/2+radius, dy = Math.abs(py)-height/2+radius;
    const nx = Math.max(0,dx), ny = Math.max(0,dy);
    const length = Math.hypot(nx,ny);
    const depth = radius-length-Math.min(0,Math.max(dx,dy));
    const bend = Math.pow(Math.max(0,1-Math.max(depth,0)/rim),2)*116;
    const ax = length ? nx/length : Number(dx>dy);
    const ay = length ? ny/length : Number(dy>=dx);
    const i = (y*w+x)*4;
    pixels.data[i] = 128 - Math.sign(px)*bend*ax;
    pixels.data[i+1] = 128 - Math.sign(py)*bend*ay;
    pixels.data[i+2] = 128;
    pixels.data[i+3] = 255;
  }
  ctx.putImageData(pixels,0,0);
  const filter = svg('filter',{id,x:0,y:0,width:'100%',height:'100%','color-interpolation-filters':'sRGB'});
  filter.append(svg('feImage',{href:canvas.toDataURL(),preserveAspectRatio:'none',width:'100%',height:'100%',result:'offsets'}),
    svg('feDisplacementMap',{in:'SourceGraphic',in2:'offsets',xChannelSelector:'R',yChannelSelector:'G',scale:rim*1.55}));
  return filter;
}

export function mountGlass() {
  const nodes = [...document.querySelectorAll(controls)];
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const filters = svg('svg',{width:0,height:0,'aria-hidden':true});
  filters.style.position='absolute';
  const defs = svg('defs');
  filters.append(defs);
  document.body.append(filters);
  const maps = new Map();
  let frame = 0;
  function layout() {
    frame = 0;
    const used = new Set();
    for (const node of nodes) {
      const width=node.offsetWidth, height=node.offsetHeight;
      if (!width || !height) continue;
      const corner = getComputedStyle(node).borderTopLeftRadius;
      const radius = Math.min(width/2,height/2,corner.endsWith('%')?height/2:parseFloat(corner)||12);
      const key = [width,height,Math.round(radius)].join('-');
      used.add(key);
      if (!maps.has(key)) {
        const item = lens(width,height,radius,'juziLens-'+key);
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
  let observer;
  if (window.ResizeObserver && window.SVGFEDisplacementMapElement && CSS.supports('backdrop-filter','url("#lens")')) {
    observer = new ResizeObserver(schedule);
    nodes.forEach(node=>observer.observe(node));
    schedule();
  }

  let active, pointerId;
  function point(event) {
    if (!active || event.pointerId!==pointerId) return;
    const box=active.getBoundingClientRect();
    active.style.setProperty('--glass-x',(event.clientX-box.left)+'px');
    active.style.setProperty('--glass-y',(event.clientY-box.top)+'px');
  }
  function end(event) {
    if (!active || (event && event.pointerId!==pointerId)) return;
    active.classList.remove('glass-press');
    active.style.removeProperty('--glass-x');
    active.style.removeProperty('--glass-y');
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
    observer?.disconnect();
    cancelAnimationFrame(frame);
    filters.remove();
    for (const node of nodes) node.style.removeProperty('--glass-lens');
    for (const [name,fn] of Object.entries(events)) document.removeEventListener(name,fn,true);
  };
}
