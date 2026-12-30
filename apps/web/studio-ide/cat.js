// A small, self-contained 3D illustration. Draw only on resize or interaction.
(() => {
  const canvas = document.querySelector('#cat');
  const ctx = canvas.getContext('2d');
  const scene = [];
  const {sin, cos, PI} = Math;
  const fur = [249,148,61], cream = [255,237,199], stripe = [185,85,32];
  const dark = [40,31,47], pink = [249,128,122], white = [255,255,255];
  const face = (points, color, light=1) => scene.push({points, color, light});

  function ellipsoid(x,y,z,rx,ry,rz,color,n=14) {
    const rings = Math.ceil(n*.67);
    function sphere(a,b) {
      const u = 2*PI*a/n, v = PI*(b/rings-.5);
      return [cos(v)*cos(u),sin(v),cos(v)*sin(u)];
    }
    for(let b=0;b<rings;b++) for(let a=0;a<n;a++) {
      const points = [sphere(a,b),sphere(a+1,b),sphere(a+1,b+1),sphere(a,b+1)]
        .map(([i,j,k])=>[x+rx*i,y+ry*j,z+rz*k]);
      const [i,j,k]=sphere(a+.5,b+.5);
      const light = .86+.28*(-i*.45+j*.81+k*.38);
      face(points,color,light);
    }
  }

  // Ring sections along a curled tail, behind the body.
  const tail = [[.38,.36],[.86,.3],[1.2,.36],[1.46,.55],[1.56,.83],[1.56,1.08],[1.45,1.3],[1.31,1.42]];
  let last;
  tail.forEach(([x,y],index)=>{
    const [a,b]=tail[index-1]||tail[index], [c,d]=tail[index+1]||tail[index];
    const angle=Math.atan2(d-b,c-a);
    const ring=Array.from({length:10},(_,j)=>{
      const s=PI*j/5, r=.164*cos(s);
      return [x-sin(angle)*r,y+cos(angle)*r,-.38+.165*sin(s)];
    });
    if(last) for(let j=0;j<10;j++) {
      const k=(j+1)%10;
      face([last[j],last[k],ring[k],ring[j]],index===7?cream:index%2?stripe:fur,.92+.17*cos(PI*j/5));
    }
    last=ring;
  });
  ellipsoid(1.31,1.42,-.38,.164,.164,.164,cream,10);
  ellipsoid(0,.91,-.07,.72,.91,.66,fur,18);
  ellipsoid(0,.86,.46,.45,.55,.22,cream,20);
  for(const side of [-1,1]) {
    ellipsoid(side*.54,.42,0,.37,.4,.45,fur);
    ellipsoid(side*.61,.2,.25,.29,.18,.33,cream);
    ellipsoid(side*.29,.61,.48,.23,.55,.245,fur);
    ellipsoid(side*.29,.2,.60,.26,.19,.33,cream);
  }
  ellipsoid(0,1.38,0,.695,.135,.716,[111,75,210],24);
  ellipsoid(0,1.28,.757,.132,.136,.08,[255,197,65],12);
  ellipsoid(0,1.27,.843,.023,.04,.014,stripe,8);
  for(const side of [-1,1]) {
    const top=[side*.918,3.58,-.04], outer=[side*1.025,2.53,.21], inner=[side*.18,2.81,.33], back=[side*.57,2.53,-.61];
    face([top,outer,back],fur,.76);
    face([top,back,inner],fur,.98);
    face([outer,inner,top],fur,1.06);
    face([[side*.86,3.39,.056],[side*.92,2.72,.28],[side*.47,2.91,.32]],pink);
  }
  ellipsoid(0,2.27,0,1.105,.87,.90,fur,22);
  for(const side of [-1,1]) {
    ellipsoid(side*.441,2.29,.854,.158,.19,.094,dark,16);
    ellipsoid(side*.441-.042,2.355,.951,.05,.057,.018,white,10);
    ellipsoid(side*.441+.045,2.245,.954,.021,.024,.009,white,8);
    ellipsoid(side*.68,2.077,.70,.13,.055,.03,[251,134,99],10);
    ellipsoid(side*.188,1.986,.806,.275,.218,.14,cream,14);
    for(let j=0;j<2;j++) {
      const y=2.02-.105*j;
      face([[side*.39,y,.934],[side*.39,y-.021,.934],[side*1.13,y+.1-.2*j,.95]],dark);
    }
  }
  ellipsoid(0,2.104,.949,.095,.062,.048,[110,53,53],12);
  for(const i of [-1,0,1]) {
    const x=i*.224;
    const forehead=(u,v)=>[u,v,.06+.92*Math.sqrt(Math.max(.01,1-(u/1.105)**2-((v-2.27)/.87)**2))];
    const end=2.65+.08*Math.abs(i);
    for(let k=0;k<6;k++) {
      const y=end+(3.09-end)*k/6, yy=y+(3.09-end)/6;
      face([forehead(x-k*.014,y),forehead(x+k*.014,y),forehead(x+(k+1)*.014,yy),forehead(x-(k+1)*.014,yy)],stripe);
    }
  }

  let yaw=-.22, zoom=1, frame=0;
  function render() {
    frame=0;
    const dpi=Math.min(devicePixelRatio*1.4,2);
    const w=canvas.width=Math.floor(canvas.clientWidth*dpi), h=canvas.height=Math.floor(canvas.clientHeight*dpi);
    if(!w||!h)return;
    const scale=Math.min(w/4.6,h/4.65)*zoom;
    const center=h*.52+1.57*scale;
    const turn=([x,y,z])=>{
      const depth=z*cos(yaw)-x*sin(yaw);
      return [w*.5+scale*(x*cos(yaw)+z*sin(yaw)),center-scale*(y-.128*depth),depth+.128*y];
    };
    const shapes=scene.map(({points,color,light})=>{
      const vertices=points.map(turn);
      return {vertices,color,light,depth:vertices.reduce((n,v)=>n+v[2],0)/vertices.length};
    }).sort((a,b)=>a.depth-b.depth);
    ctx.lineWidth=dpi*.72;
    ctx.lineJoin='round';
    for(const {vertices,color,light} of shapes) {
      ctx.fillStyle=ctx.strokeStyle='rgb('+color.map(v=>Math.min(255,Math.round(v*light))).join(',')+')';
      ctx.beginPath();
      vertices.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }
  function draw() { if(!frame)frame=requestAnimationFrame(render); }
  let start;
  canvas.onpointerdown=e=>{start=e.clientX-yaw*95; canvas.setPointerCapture(e.pointerId);};
  canvas.onpointermove=e=>{if(canvas.hasPointerCapture(e.pointerId)){yaw=(e.clientX-start)/95; draw();}};
  canvas.onwheel=e=>{e.preventDefault();zoom=Math.min(1.5,Math.max(.6,zoom-e.deltaY*.001));draw();};
  canvas.onkeydown=e=>{
    if(e.key==='ArrowRight'||e.key==='ArrowLeft') {yaw+=e.key==='ArrowLeft'?-.15:.15;draw();}
  };
  document.querySelector('#resetView').onclick=()=>{yaw=-.22;zoom=1;draw();};
  new ResizeObserver(draw).observe(canvas);
})();
