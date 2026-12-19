// OpenNeuro ds006128, sub-01. Colors group anatomical labels, not measured activity.
(() => {
  const host = document.getElementById('model');
  const canvas = host.querySelector('canvas');
  const panel = host.querySelector('.modelControls');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const buttons = [...host.querySelectorAll('[data-vertex]')];
  const note = host.querySelector('.brainNote');
  const poster = host.querySelector('.poster');
  const leaders = host.querySelector('.leaders');
  const regions = Uint8Array.from(atob(CORTEX_REGIONS), c=>c.charCodeAt(0));
  const reset = host.querySelector('.resetBrain');
  const selected = {value:1};
  let pinned = 1;

  leaders.innerHTML = buttons.map(()=>'<g><path/><path/><circle r="10" class="ring"/><circle r="4"/></g>').join('');
  function show(id) {
    const button=buttons[id-1];
    selected.value=id;
    // The offline poster stacks a rendering of each selection in the same order.
    poster.style.objectPosition='center '+(100*(id-1)/(buttons.length-1))+'%';
    note.querySelector('strong').textContent=button.dataset.name;
    note.querySelector('p').textContent=button.dataset.note;
    buttons.forEach((b,i)=>{
      const active=id===i+1;
      b.classList.toggle('picked',active);
      b.setAttribute('aria-pressed',String(pinned===i+1));
      leaders.children[i].classList.toggle('picked',active);
      leaders.children[i].lastChild.setAttribute('r',active?6:4);
    });
  }
  show(1);

  const context = canvas.getContext('webgl2', {alpha:true, antialias:true});
  const renderer = context && new THREE.WebGLRenderer({canvas, context, alpha:true, antialias:true});
  let available=!!renderer;
  const camera = new THREE.OrthographicCamera(-100, 100, 100, -100, 1, 700);
  camera.position.z = 300;
  const scene = new THREE.Scene();
  const buf = Uint8Array.from(atob(CORTEX), x => x.charCodeAt(0)).buffer;
  const [nv, ni] = new Uint32Array(buf, 0, 2);
  const xyz = Float32Array.from(new Int16Array(buf, 8, 3*nv), x => x/300);
  const indices = new Uint16Array(buf, 8 + nv*6, ni);
  const exposure = new Uint8Array(buf, 8 + nv*6 + ni*2, nv);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(xyz, 3));
  geo.setAttribute('exposure', new THREE.BufferAttribute(exposure, 1, true));
  geo.setAttribute('region', new THREE.BufferAttribute(regions,1));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.computeVertexNormals();

  const pixel = {value:1};
  const mode = {value:0};
  // Unlabelled, motor, sensory, parietal, occipital, temporal, frontal.
  const palette = new Float32Array([
    .37,.49,.66, .46,.80,1, .70,.69,1, .32,.84,.83,
    .59,.54,1, .30,.69,.98, .44,.60,1
  ]);
  const vertexShader = `
    attribute float exposure, region;
    uniform float pixel, selected;
    uniform vec3 palette[7];
    varying vec3 surfaceNormal, coord, tint;
    varying float sky, focus;
    void main() {
      sky = exposure;
      tint = palette[int(region)];
      focus = float(region == selected);
      coord = position;
      surfaceNormal = normalMatrix * normal;
      vec4 pos = modelViewMatrix * vec4(position, 1.);
      gl_Position = projectionMatrix * pos;
      gl_PointSize = pixel * (1.1 + 1.4 * exposure + .5 * focus);
    }`;
  const fragmentShader = `
    varying vec3 surfaceNormal, coord, tint;
    varying float sky, focus;
    uniform float mode;
    void main() {
      vec3 n = normalize(surfaceNormal);
      float rim = pow(1. - abs(n.z), 2.5);
      float key = max(0., dot(n, normalize(vec3(-0.6, 0.8, 0.46))));
      float fill = max(0., dot(n, normalize(vec3(0.8, -0.2, 0.4))));
      float light = .08 + .35*key + .1*fill + .43*sqrt(sky);
      float activeRegion = smoothstep(.18,.82,focus);
      vec3 base = mix(tint,vec3(1.,.73,.36),activeRegion);
      vec3 dark = mix(vec3(.012,.06,.16),base*base*.44,activeRegion);
      vec3 body = base * base * (.75+.20*activeRegion);
      vec3 hue = mix(dark,body,smoothstep(.02,.61,light));
      hue = mix(hue,mix(base,vec3(1.),.58),smoothstep(.43,.93,light));
      hue += rim * (.15 + .33 * sky) * base;
      if(mode == 1.) {
        hue = mix(body*.5,base*1.2, min(1.,sky + key*.33));
      } else if(mode == 2.) {
        if(fract(coord.y * .235 + .06) > .28) discard;
        hue = mix(body*.48,base*1.25,light);
      } else {
        float grain = fract(52.982 * fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
        hue += (grain - .5) * .075;
        hue += vec3(.28,.17,.05) * (1. - smoothstep(.0,.21,abs(focus-.5)));
      }
      gl_FragColor = vec4(hue,1.);
    }`;
  const uniforms = {mode,pixel,selected,palette:{value:palette}};
  const material = new THREE.ShaderMaterial({vertexShader,fragmentShader,uniforms,side:THREE.DoubleSide});
  const surface = new THREE.Mesh(geo, material);
  const points = new THREE.BufferGeometry();
  for(const [name,attr] of Object.entries(geo.attributes)) points.setAttribute(name,attr);
  const cloud = new THREE.Points(points,material);
  cloud.visible = false;
  scene.add(surface,cloud);

  // Leaders attach to visible vertices on the left lateral view.
  const anchors = buttons.map(b=>new THREE.Vector3().fromArray(xyz,3*Number(b.dataset.vertex)));
  const projected = new THREE.Vector3();
  const home=1.3, tilt=.37;
  const sway=()=>.16*Math.sin(start/5200);
  let yaw=home, pitch=tilt, drag, start=0, active=false, raf=0, previous=0;
  const spin = panel.querySelector('#spin');
  let playing = available && !motion.matches;
  let inspecting=false;
  let width=0,height=0,labels=[];
  const targets=[];

  function frame() {
    scene.rotation.set(pitch,yaw+sway(),-.125,'ZXY');
    const aligned=Math.cos(yaw-home)>.998 && Math.abs(pitch-tilt)<.08;
    // From above, the front-to-back length can exceed the height of the side view.
    let extent=66;
    if(!aligned) {
      scene.updateMatrix();
      const m=scene.matrix.elements;
      for(let j=0;j<xyz.length;j+=3) {
        extent=Math.max(extent,Math.abs(xyz[j]*m[1]+xyz[j+1]*m[5]+xyz[j+2]*m[9]));
      }
    }
    if(camera.zoom!==66/extent) {
      camera.zoom=66/extent;
      camera.updateProjectionMatrix();
    }
    if(available) renderer.render(scene,camera);
    else {scene.updateMatrixWorld();camera.updateMatrixWorld();}
    host.classList.toggle('turned',!aligned);
    reset.hidden=aligned;
    if(!aligned) return;
    labels.forEach(([sx,sy],i)=>{
      projected.copy(anchors[i]).applyMatrix4(scene.matrixWorld).project(camera);
      const x=(1+projected.x)*width/2, y=(1-projected.y)*height/2;
      const bend=sx+(x-sx)*.46;
      targets[i]=[x,y];
      const g=leaders.children[i];
      const d='M'+sx+' '+sy+' H'+bend+' L'+x+' '+y;
      g.children[0].setAttribute('d',d);
      g.children[1].setAttribute('d',d);
      for(const c of [g.children[2],g.children[3]]) {
        c.setAttribute('cx',x);
        c.setAttribute('cy',y);
      }
    });
  }
  function loop(t) {
    raf = 0;
    if (!active || !playing || inspecting || document.hidden) return;
    if (t-previous >= 32) {
      start += Math.min(60,t-previous);
      previous = t;
      frame();
    }
    raf = requestAnimationFrame(loop);
  }
  function update() {
    spin.setAttribute('aria-label',playing?'Pause rotation':'Start rotation');
    spin.title = spin.getAttribute('aria-label');
    spin.classList.toggle('paused',!playing);
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    if (active && playing && !document.hidden) raf=requestAnimationFrame(loop);
    frame();
  }
  function pause() {
    playing=false;
    update();
  }
  function fit() {
    const rect=canvas.getBoundingClientRect();
    width=rect.width;
    height=rect.height;
    if(!width || !height) return;
    labels=buttons.map(b=>{
      const r=b.getBoundingClientRect(),y=r.top+r.height/2-rect.top;
      return [r.left+r.width/2-rect.left,y+(y<height/2?15:-15)];
    });
    const ratio=Math.min(2,window.devicePixelRatio||1);
    renderer?.setPixelRatio(ratio);
    renderer?.setSize(width,height,false);
    const scale=Math.max(185/width,157/height);
    Object.assign(camera,{left:-width*scale/2,right:width*scale/2,top:height*scale/2,bottom:-height*scale/2});
    camera.updateProjectionMatrix();
    pixel.value = Math.max(.85,width/650)*ratio;
    frame();
  }
  const ray = new THREE.Raycaster();
  function regionAt(e) {
    const r=canvas.getBoundingClientRect();
    const px=e.clientX-r.left,py=e.clientY-r.top;
    if(reset.hidden) {
      const radius=e.pointerType==='touch'?14:8;
      const pin=targets.findIndex(([x,y])=>Math.hypot(px-x,py-y)<=radius);
      if(pin>=0) return pin+1;
    }
    ray.setFromCamera({x:2*px/width-1,y:1-2*py/height},camera);
    for(const hit of ray.intersectObject(surface,false)) {
      const {a,b,c}=hit.face, {x,y,z}=hit.barycoord;
      if(mode.value===2) {
        const slice=(xyz[3*a+1]*x + xyz[3*b+1]*y + xyz[3*c+1]*z)*.235+.06;
        if(slice-Math.floor(slice)>.28) continue;
      }
      const weights = new Float32Array(7);
      weights[regions[a]]+=x;
      weights[regions[b]]+=y;
      weights[regions[c]]+=z;
      return weights.indexOf(Math.max(...weights));
    }
    return 0;
  }
  function preview(id) {
    if(id===selected.value) return;
    show(id);
    frame();
  }
  buttons.forEach((b,i)=>{
    b.setAttribute('aria-label',b.textContent+', '+b.dataset.name);
    b.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse') preview(i+1);});
    b.addEventListener('pointerleave',()=>preview(pinned));
    b.addEventListener('click',()=>{
      show(pinned=i+1);
      frame();
    });
  });
  new ResizeObserver(fit).observe(canvas);
  document.fonts.ready.then(fit);
  fit();
  if(!available) {
    canvas.tabIndex=-1;
    canvas.setAttribute('aria-hidden','true');
  }
  panel.querySelectorAll('[data-mode]').forEach(btn=>btn.addEventListener('click',()=>{
    panel.querySelectorAll('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b===btn)));
    mode.value=Number(btn.dataset.mode);
    cloud.visible = mode.value===1;
    surface.visible = !cloud.visible;
    frame();
  }));
  spin.addEventListener('click',()=>{if (playing) pause(); else {playing=true; update();}});
  function resetView() {
    yaw=home;
    pitch=tilt;
    start=0;
    frame();
    canvas.focus({preventScroll:true});
  }
  reset.addEventListener('click',resetView);
  function rotate(dx,dy) {
    yaw += dx; pitch=Math.max(-1.5,Math.min(1.5,pitch+dy)); frame();
  }
  let hover=0;
  // Keep narrow regions under the pointer while the visitor reads.
  canvas.addEventListener('pointerenter',e=>{inspecting=e.pointerType==='mouse';});
  canvas.addEventListener('pointerdown',e=>{
    if(!e.isPrimary || e.button!==0) return;
    cancelAnimationFrame(hover);
    canvas.setPointerCapture(e.pointerId);
    drag={x:e.clientX,y:e.clientY,moved:false};
  });
  canvas.addEventListener('pointermove',e=>{
    if(!e.isPrimary) return;
    if(!drag) {
      if(e.pointerType==='mouse') {
        cancelAnimationFrame(hover);
        hover=requestAnimationFrame(()=>preview(regionAt(e)||pinned));
      }
      return;
    }
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
    if(!available) {if(Math.hypot(dx,dy)>6) drag.moved=true;return;}
    if(!drag.moved) {
      if(Math.hypot(dx,dy)<5) return;
      pause();
      preview(pinned);
      drag.moved=true;
    }
    rotate(dx*.009,dy*.009);
    drag.x=e.clientX; drag.y=e.clientY;
  });
  canvas.addEventListener('pointerup',e=>{
    if(!drag || !e.isPrimary) return;
    if(!drag.moved) {
      const id=regionAt(e);
      if(id) {show(pinned=id);frame();}
    }
    drag=null;
  });
  canvas.addEventListener('pointerleave',()=>{
    cancelAnimationFrame(hover);
    preview(pinned);
    inspecting=false;
    if(playing) update();
  });
  canvas.addEventListener('lostpointercapture',()=>drag=null);
  if(!renderer) return;
  canvas.addEventListener('keydown',e=>{
    if (e.key==='Home') {e.preventDefault(); resetView();return;}
    if (!e.key.startsWith('Arrow')) return;
    e.preventDefault(); pause();
    rotate((e.key==='ArrowLeft'?-.2:e.key==='ArrowRight'?.2:0),(e.key==='ArrowDown'?.2:e.key==='ArrowUp'?-.2:0));
  });
  motion.addEventListener('change',()=>{if(motion.matches)pause();});
  new IntersectionObserver(([entry])=>{active=entry.isIntersecting;update();}).observe(host);
  document.addEventListener('visibilitychange',update);
  canvas.addEventListener('webglcontextlost',()=>{
    available=false;
    playing=false;
    yaw=home; pitch=tilt; start=0;
    host.classList.remove('ready');
    canvas.tabIndex=-1;
    canvas.setAttribute('aria-hidden','true');
    update();
  });
  canvas.addEventListener('webglcontextrestored',()=>{
    available=true;
    host.classList.add('ready');
    canvas.tabIndex=0;
    canvas.removeAttribute('aria-hidden');
    update();
  });
  update(); host.classList.add('ready');
})();
