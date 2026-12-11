(() => {
  "use strict";
  const toggle = document.querySelector(".nav-toggle");
  const nav = document.querySelector(".nav-links");
  if (toggle && nav) toggle.addEventListener("click", () => {
    const open = toggle.getAttribute("aria-expanded") !== "true";
    toggle.setAttribute("aria-expanded", String(open));
    nav.classList.toggle("is-open", open);
  });
  const search = document.getElementById("event-search");
  const events = Array.from(document.querySelectorAll(".event-card[data-search]"));
  const count = document.getElementById("event-count");
  if (search && count) {
    const filter = () => {
      const words = search.value.trim().toLowerCase().split(/\s+/u).filter(Boolean);
      let visible = 0;
      for (const card of events) {
        const text = (card.dataset.search + " " + card.textContent).toLowerCase();
        card.hidden = !words.every(word => text.includes(word));
        if (!card.hidden) visible++;
      }
      count.textContent = "显示 " + visible + " / " + events.length + " 项活动";
    };
    search.addEventListener("input", filter);
    filter();
  }
  const canvas = document.getElementById("surface");
  if (!canvas || !canvas.getContext) return;
  const ctx = canvas.getContext("2d");
  const motion = document.getElementById("motion-toggle");
  if (!ctx) { if (motion) motion.hidden = true; return; }
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  let paused = reduce.matches, width = 1, height = 1, frame = 0, last = 0;
  let yaw = -0.72, pitch = 0.61, offsetX = 0, offsetY = 0;
  let dragging = false, dragX = 0, dragY = 0, visible = true;
  const grid = 32, scale = 1.3;
  // Enneper's minimal surface, parameterized by (u,v) in a finite square.
  // Each point is genuinely 3D; perspective projection and depth sorting are local.
  const vertices = Array.from({length: grid + 1}, (_, i) =>
    Array.from({length: grid + 1}, (_, j) => {
      const u = scale * (2*i/grid - 1), v = scale * (2*j/grid - 1);
      return [u-u*u*u/3+u*v*v, v-v*v*v/3+v*u*u, u*u-v*v];
    }));
  function resize() {
    const box = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = Math.max(1, box.width); height = Math.max(1, box.height);
    canvas.width = Math.round(width*dpr); canvas.height = Math.round(height*dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw();
  }
  function project(p) {
    const a = yaw + offsetX, b = pitch + offsetY;
    const cx = Math.cos(a), sx = Math.sin(a), cy = Math.cos(b), sy = Math.sin(b);
    const x = p[0]*cx + p[2]*sx, z = -p[0]*sx+p[2]*cx;
    const y = p[1]*cy-z*sy, zz = p[1]*sy+z*cy;
    const magnification = 7.5/(7.5-zz);
    const unit = Math.min(width, height)*0.125;
    return [width*0.5+x*unit*magnification, height*0.45-y*unit*magnification, zz];
  }
  function draw() {
    ctx.clearRect(0,0,width,height);
    const pts = vertices.map(row => row.map(project));
    const faces = [];
    for (let i=0;i<grid;i++) for (let j=0;j<grid;j++) {
      const ps=[pts[i][j],pts[i+1][j],pts[i+1][j+1],pts[i][j+1]];
      const depth = ps.reduce((sum,p)=>sum+p[2],0)/4;
      faces.push({ps,depth,i,j});
    }
    faces.sort((a,b)=>a.depth-b.depth);
    for (const {ps,depth,i,j} of faces) {
      const d=Math.max(0,Math.min(1,(depth+3)/6));
      ctx.beginPath(); ctx.moveTo(ps[0][0],ps[0][1]);
      for (let k=1;k<4;k++) ctx.lineTo(ps[k][0],ps[k][1]); ctx.closePath();
      const warm = (i+j)/ (2*grid);
      ctx.fillStyle = "rgba(" + Math.round(15+80*warm*d) + "," + Math.round(64+70*d) + "," + Math.round(104+75*d) + "," + (0.44+0.40*d) + ")";
      ctx.fill();
      const major = i%4===0 || j%4===0;
      ctx.strokeStyle = major ? "rgba(231,195,127,"+(0.15+0.55*d)+")" : "rgba(133,191,233,"+(0.12+0.50*d)+")";
      ctx.lineWidth = major ? 0.8 : 0.45;
      ctx.stroke();
    }
    // Bounding perimeter emphasizes the topology without external textures.
    ctx.lineWidth=1.5; ctx.strokeStyle="rgba(239,197,123,.78)";
    for (const border of [pts[0],pts[grid],pts.map(row=>row[0]),pts.map(row=>row[grid])]){
      ctx.beginPath(); border.forEach((p,i)=>i?ctx.lineTo(p[0],p[1]):ctx.moveTo(p[0],p[1])); ctx.stroke();
    }
  }
  function tick(now) {
    frame=0;
    if (paused || !visible || document.hidden) {last=0;return;}
    const dt=last ? Math.min(now-last,50) : 0;last=now;
    if (!dragging) yaw+=dt*0.00023;
    draw(); frame=requestAnimationFrame(tick);
  }
  function animate() {
    if (!frame && visible && !paused && !document.hidden) frame=requestAnimationFrame(tick);
  }
  function setPaused(value) {
    paused=value;
    if(motion) {
      motion.setAttribute("aria-pressed",String(paused));
      motion.setAttribute("aria-label",paused?"开始曲面旋转":"暂停曲面旋转");
      motion.textContent=paused?"▶ 播放":"Ⅱ 暂停";
    }
    if(paused && frame) {cancelAnimationFrame(frame);frame=0;last=0;}
    animate();
  }
  if(motion) motion.addEventListener("click",()=>setPaused(!paused));
  canvas.addEventListener("pointerdown",e=>{
    if(e.pointerType==="touch") return; // do not intercept vertical phone scrolling
    dragging=true;dragX=e.clientX;dragY=e.clientY;
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener("pointermove",e=>{
    if(dragging){
      yaw+=(e.clientX-dragX)*0.008; pitch=Math.max(-1.2,Math.min(1.2,pitch+(e.clientY-dragY)*0.006));
      dragX=e.clientX;dragY=e.clientY;
    }else if(!reduce.matches && e.pointerType==="mouse"){
      const r=canvas.getBoundingClientRect();
      offsetX=(e.clientX/r.width-r.left/r.width-.5)*.35;
      offsetY=(e.clientY/r.height-r.top/r.height-.5)*.22;
    }
    if(paused || dragging) draw();
  });
  const stopDrag=()=>{dragging=false;};
  canvas.addEventListener("pointerup",stopDrag);
  canvas.addEventListener("pointercancel",stopDrag);
  canvas.addEventListener("lostpointercapture",stopDrag);
  canvas.addEventListener("pointerleave",()=>{if(!dragging){offsetX=0;offsetY=0;if(paused)draw();}});
  if(window.ResizeObserver) new ResizeObserver(resize).observe(canvas.parentElement);
  else window.addEventListener("resize",resize);
  if(window.IntersectionObserver) new IntersectionObserver(entries=>{
    visible=entries[0].isIntersecting;
    if(!visible && frame){cancelAnimationFrame(frame);frame=0;last=0;}
    animate();
  }).observe(canvas);
  if(reduce.addEventListener) reduce.addEventListener("change",e=>setPaused(e.matches));
  document.addEventListener("visibilitychange",()=>{
    if(document.hidden && frame){cancelAnimationFrame(frame);frame=0;last=0;}
    else animate();
  });
  resize();setPaused(paused);
})();
