/* Steezy Skiing: freestyle run down a mountain. Kickers, rails and boxes; spins, flips and grabs score points. */
(function(){
'use strict';
const $=id=>document.getElementById(id);
let errShown=false;addEventListener('error',ev=>{if(errShown)return;errShown=true;const b=$('err');b.textContent='Game error: '+(ev.message||'unknown')+' (line '+(ev.lineno||'?')+'). Tell Claude this message.';b.hidden=false});
if(!window.THREE){$('menu').innerHTML='<h2>Graphics failed to load</h2><p>Reload the page to try again.</p>';return}
const T=THREE,TAU=Math.PI*2,V=(x,y,z)=>new T.Vector3(x,y,z);
const wrapA=a=>Math.atan2(Math.sin(a),Math.cos(a));
function rng(a){return()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}

/* ---------- world constants ----------
   Downhill is -z. s = -z is the distance down the run. The slope is a steady pitch: ground y = z*SL. */
const SL=0.32,SLA=Math.atan(SL),G=9.8,GA=G*Math.sin(SLA),GN=G*Math.cos(SLA);
const PW=30,MU=0.2;
const ground=z=>z*SL;

/* ---------- renderer ---------- */
const canvas=$('c');
const renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.outputEncoding=T.sRGBEncoding;
renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=0.82;
renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;
const ANI=renderer.capabilities.getMaxAnisotropy();
const scene=new T.Scene(),HAZE=0xd6e2ee;scene.fog=new T.Fog(HAZE,90,760);
const camera=new T.PerspectiveCamera(62,1,0.1,7000);
const SUN=V(-0.55,0.42,0.72).normalize();

/* sky: deep blue overhead fading to a pale haze, with a sun disk and glow */
const skyU={top:{value:new T.Color(0x2f6fc0)},hor:{value:new T.Color(HAZE)},sun:{value:SUN.clone()}};
const skyMat=new T.ShaderMaterial({side:T.BackSide,depthWrite:false,fog:false,uniforms:skyU,
  vertexShader:'varying vec3 vW;void main(){vW=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:'uniform vec3 top;uniform vec3 hor;uniform vec3 sun;varying vec3 vW;void main(){vec3 d=normalize(vW);float h=max(d.y,0.);vec3 c=mix(hor,top,pow(h,.42));float s=max(dot(d,sun),0.);c+=vec3(1.,.95,.85)*(pow(s,1500.)*14.+pow(s,40.)*.35+pow(s,6.)*.12);if(d.y<0.)c=hor;gl_FragColor=vec4(c,1.);}'});
const sky=new T.Mesh(new T.SphereGeometry(5000,32,16),skyMat);scene.add(sky);
/* no environment map: PMREM renders the scene black on some GPUs */
const hemi=new T.HemisphereLight(0xbcd6ff,0xe6edf5,1.1);scene.add(hemi,new T.AmbientLight(0xffffff,0.3));
const sun=new T.DirectionalLight(0xfff0dc,2.7);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);
Object.assign(sun.shadow.camera,{left:-45,right:45,top:45,bottom:-45,near:1,far:300});sun.shadow.bias=-0.0003;sun.shadow.normalBias=0.04;scene.add(sun,sun.target);

/* ---------- procedural textures ---------- */
function vnoise(seed){const R=rng(seed),P=new Float32Array(65536);for(let i=0;i<65536;i++)P[i]=R();
  return(x,y,per)=>{const xi=Math.floor(x),yi=Math.floor(y);let xf=x-xi,yf=y-yi;xf=xf*xf*(3-2*xf);yf=yf*yf*(3-2*yf);
    const x0=((xi%per)+per)%per,y0=((yi%per)+per)%per,x1=(x0+1)%per,y1=(y0+1)%per,g=(a,b)=>P[(b*256+a)&65535];
    return(g(x0,y0)*(1-xf)+g(x1,y0)*xf)*(1-yf)+(g(x0,y1)*(1-xf)+g(x1,y1)*xf)*yf}}
const NZ=vnoise(7),NZ2=vnoise(99);
function fbm(n,u,v,base,oct){let s=0,a=0.5,t=0;for(let o=0;o<oct;o++){const p=base<<o;s+=a*n(u*p,v*p,p);t+=a;a*=0.5}return s/t}
function pix(w,h,fn,srgb){const c=document.createElement('canvas');c.width=w;c.height=h;const g=c.getContext('2d'),im=g.createImageData(w,h),d=im.data;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const o=(y*w+x)*4,r=fn(x/w,y/h);d[o]=r[0];d[o+1]=r[1];d[o+2]=r[2];d[o+3]=255}g.putImageData(im,0,0);
  const t=new T.CanvasTexture(c);if(srgb)t.encoding=T.sRGBEncoding;t.anisotropy=ANI;t.wrapS=t.wrapT=T.RepeatWrapping;return t}
/* normal map from a height function */
function normalTex(w,h,hf,str){const H=new Float32Array(w*h);for(let y=0;y<h;y++)for(let x=0;x<w;x++)H[y*w+x]=hf(x/w,y/h);
  return pix(w,h,(u,v)=>{const x=Math.round(u*w),y=Math.round(v*h),at=(a,b)=>H[((b+h)%h)*w+((a+w)%w)];const dx=(at(x+1,y)-at(x-1,y))*str,dy=(at(x,y+1)-at(x,y-1))*str,l=Math.hypot(dx,dy,1);
    return[(-dx/l*0.5+0.5)*255,(-dy/l*0.5+0.5)*255,(1/l*0.5+0.5)*255]},false)}
/* groomed corduroy: fine ridges running downhill */
const cordH=(u,v)=>0.55*(0.5+0.5*Math.sin(u*TAU*24))+0.45*fbm(NZ,u,v,8,4);
const cordC=pix(256,256,(u,v)=>{const n=fbm(NZ,u,v,8,4),r=0.5+0.5*Math.sin(u*TAU*24),k=228+n*20-r*6;return[k-8,k-3,k+5]},true);
const cordN=normalTex(256,256,cordH,6);
/* ungroomed powder: soft lumps */
const powH=(u,v)=>fbm(NZ2,u,v,4,5);
const powC=pix(256,256,(u,v)=>{const n=fbm(NZ2,u,v,4,5),k=232+n*18;return[k-6,k-2,k+6]},true);
const powN=normalTex(256,256,powH,5);
const smokeT=(()=>{const c=document.createElement('canvas');c.width=c.height=64;const g=c.getContext('2d'),r=g.createRadialGradient(32,32,0,32,32,32);r.addColorStop(0,'rgba(255,255,255,.95)');r.addColorStop(1,'rgba(255,255,255,0)');g.fillStyle=r;g.fillRect(0,0,64,64);return new T.CanvasTexture(c)})();
const stdM=o=>new T.MeshStandardMaterial(o.metalness>0.35?Object.assign({},o,{metalness:0.35}):o);
const snowM=(map,nm,rep)=>{map.repeat.set(rep,rep);nm.repeat.set(rep,rep);return stdM({map,normalMap:nm,normalScale:new T.Vector2(0.6,0.6),roughness:0.82,metalness:0,envMapIntensity:0.6})};

/* ---------- ground: the groomed piste and powder either side, following the rider in 40 m steps ---------- */
const TILE=8,GL=1300;
function slopePlane(w,mat,y0){const g=new T.PlaneGeometry(w,GL,1,1);g.rotateX(-Math.PI/2);g.translate(0,0,-GL*0.35);const p=g.attributes.position,uv=g.attributes.uv;
  for(let i=0;i<p.count;i++){p.setY(i,p.getZ(i)*SL+y0);uv.setXY(i,p.getX(i)/TILE,-p.getZ(i)/TILE)}g.computeVertexNormals();
  const m=new T.Mesh(g,mat);m.receiveShadow=true;m.frustumCulled=false;scene.add(m);return m}
const cordTex=cordC,cordNor=cordN;cordTex.repeat.set(1,1);cordNor.repeat.set(1,1);
const pisteMat=stdM({map:cordTex,normalMap:cordNor,normalScale:new T.Vector2(0.7,0.7),roughness:0.8,envMapIntensity:0.6,polygonOffset:true,polygonOffsetFactor:-2});
const powMat=stdM({map:powC,normalMap:powN,normalScale:new T.Vector2(0.8,0.8),roughness:0.9,envMapIntensity:0.6});
const powder=slopePlane(1600,powMat,-0.05),piste=slopePlane(PW*2,pisteMat,0.02);
/* snow for kickers (corduroy, world-ish uv) */
const featM=stdM({map:cordTex,normalMap:cordNor,normalScale:new T.Vector2(0.7,0.7),roughness:0.8,envMapIntensity:0.6});

/* ---------- distant mountain ranges (follow the camera, so they always sit on the horizon) ---------- */
const ranges=new T.Group();scene.add(ranges);
function makeRange(rad,hMin,hMax,seed,haze){const R=rng(seed),N=220,rows=[-500,0.35,0.62,1],pos=[],col=[],idx=[];const nz=vnoise(seed);
  const snow=new T.Color(0xf4f8fc),rock=new T.Color(0x6d7684),forest=new T.Color(0x2c3b34),hz=new T.Color(HAZE);
  for(let i=0;i<=N;i++){const a=i/N*TAU,r0=fbm(nz,i/N,0.3,6,4),peak=hMin+(hMax-hMin)*Math.pow(r0,1.6);
    rows.forEach((f,j)=>{const y=j===0?f:peak*f,jit=j===0?0:(R()-0.5)*rad*0.05,rr=rad+jit;pos.push(Math.cos(a)*rr,y,Math.sin(a)*rr);
      let c=j===0?forest.clone():j===1?forest.clone().lerp(rock,0.5):j===2?(peak>hMin+(hMax-hMin)*0.35?snow.clone().lerp(rock,0.35):rock.clone()):snow.clone();
      c.lerp(hz,haze);col.push(c.r,c.g,c.b)});
    if(i){const b=(i-1)*4,c=i*4;for(let j=0;j<3;j++)idx.push(b+j,c+j,b+j+1,b+j+1,c+j,c+j+1)}}
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('color',new T.Float32BufferAttribute(col,3));g.setIndex(idx);g.computeVertexNormals();
  const m=new T.Mesh(g,new T.MeshLambertMaterial({vertexColors:true,fog:false,side:T.DoubleSide}));ranges.add(m)}
makeRange(3200,500,1100,11,0.55);makeRange(2300,250,700,23,0.32);

/* ---------- trees: snowy pines, instanced ---------- */
function mergeGeos(list){const pos=[],nor=[];for(const g0 of list){const g=g0.index?g0.toNonIndexed():g0;g.computeVertexNormals();pos.push(...g.attributes.position.array);nor.push(...g.attributes.normal.array)}
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('normal',new T.Float32BufferAttribute(nor,3));return g}
const coneAt=(r,h,y,seg=9)=>{const c=new T.ConeGeometry(r,h,seg);c.translate(0,y,0);return c};
const treeGreen=mergeGeos([coneAt(2.4,4.2,3.6),coneAt(1.9,3.6,5.6),coneAt(1.35,3,7.4),coneAt(0.8,2.4,9.0)]);
const treeSnow=mergeGeos([coneAt(2.2,1.1,5.05),coneAt(1.7,1.0,6.95),coneAt(1.2,0.9,8.6),coneAt(0.65,0.9,10.0)]);
const trunkG=new T.CylinderGeometry(0.18,0.3,2.4,6);trunkG.translate(0,1.2,0);
const TCAP=2000;
const imTrunk=new T.InstancedMesh(trunkG,stdM({color:0x3b2a1c,roughness:1}),TCAP),imGreen=new T.InstancedMesh(treeGreen,stdM({color:0xffffff,roughness:0.95}),TCAP),imSnow=new T.InstancedMesh(treeSnow,stdM({color:0xf2f6fb,roughness:0.8}),TCAP);
{const c=new T.Color(0x1d3a2a);for(let i=0;i<TCAP;i++)imGreen.setColorAt(i,c)}
for(const im of[imTrunk,imGreen,imSnow]){im.castShadow=true;im.receiveShadow=true;im.count=0;im.frustumCulled=false;scene.add(im)}
const trees=[];let treeDirty=true;
const M4=new T.Matrix4(),Q=new T.Quaternion(),EU=new T.Euler(),SC=V(1,1,1),PS=V(0,0,0);
function refreshTrees(){treeDirty=false;const n=Math.min(TCAP,trees.length);
  for(let i=0;i<n;i++){const t=trees[i];EU.set(0,t.r,0);Q.setFromEuler(EU);SC.set(t.sc,t.sc*t.hs,t.sc);PS.set(t.x,ground(-t.s)-0.3,-t.s);M4.compose(PS,Q,SC);imTrunk.setMatrixAt(i,M4);imGreen.setMatrixAt(i,M4);imSnow.setMatrixAt(i,M4);imGreen.setColorAt(i,t.c)}
  for(const im of[imTrunk,imGreen,imSnow]){im.count=n;im.instanceMatrix.needsUpdate=true}imGreen.instanceColor.needsUpdate=true}

/* ---------- park features ---------- */
const feats=[],rails=[],featG=new T.Group();scene.add(featG);
/* a kicker (or rail on-ramp) built in local space: starts at z=0 and runs downhill to z=-L, sitting on the slope */
function kickerGeo(H,L,W,ex){const n=20,pos=[],uv=[],hw=W/2;const P=u=>H*Math.pow(u/L,ex)-SL*u,B=u=>-SL*u;
  const q=(a,b,c,d,ua,ub,uc,ud)=>{pos.push(...a,...b,...c,...a,...c,...d);uv.push(...ua,...ub,...uc,...ua,...uc,...ud)};
  for(let i=0;i<n;i++){const u0=L*i/n,u1=L*(i+1)/n,y0=P(u0),y1=P(u1),b0=B(u0),b1=B(u1);
    q([-hw,y0,-u0],[hw,y0,-u0],[hw,y1,-u1],[-hw,y1,-u1],[-hw/4,u0/4],[hw/4,u0/4],[hw/4,u1/4],[-hw/4,u1/4]);
    q([-hw,b0,-u0],[-hw,y0,-u0],[-hw,y1,-u1],[-hw,b1,-u1],[u0/4,b0/4],[u0/4,y0/4],[u1/4,y1/4],[u1/4,b1/4]);
    q([hw,y0,-u0],[hw,b0,-u0],[hw,b1,-u1],[hw,y1,-u1],[u0/4,y0/4],[u0/4,b0/4],[u1/4,b1/4],[u1/4,y1/4])}
  const yl=P(L),bl=B(L);q([-hw,yl,-L],[hw,yl,-L],[hw,bl,-L],[-hw,bl,-L],[-hw/4,yl/4],[hw/4,yl/4],[hw/4,bl/4],[-hw/4,bl/4]);
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.computeVertexNormals();return g}
const lipM=stdM({color:0x1f5fe0,roughness:0.7}),steel=stdM({color:0xc9ced6,metalness:1,roughness:0.28}),postM=stdM({color:0x3a3f47,metalness:0.6,roughness:0.5}),boxTopM=stdM({color:0xe8eef4,roughness:0.35,metalness:0.1}),boxSideM=stdM({color:0xff6b2c,roughness:0.6});
function addKicker(s,x,H,L,W,ex,wedge){const f={s,x,H,L,W,ex,wedge:!!wedge,hw:W/2,lip:Math.atan(H*ex/L)};
  const m=new T.Mesh(kickerGeo(H,L,W,ex),featM);m.position.set(x,ground(-s),-s);m.castShadow=m.receiveShadow=true;featG.add(m);f.m=[m];
  if(!wedge){const lip=new T.Mesh(new T.BoxGeometry(W,0.05,0.35),lipM);lip.position.set(0,H-SL*L+0.02,-L+0.18);lip.rotation.x=f.lip-SLA;m.add(lip)}
  feats.push(f);return f}
function addRail(s0,len,x,box){const hr=box?0.85:0.95,w=box?0.75:0.5,r={s0,s1:s0+len,x,hr,w,box:!!box,m:[]};
  const ramp=addKicker(s0-3.2,x,hr-0.08,3.2,box?1.6:1.3,1,true);ramp.rail=r;
  const sm=s0+len/2,cl=len*Math.hypot(1,SL);
  if(box){const top=new T.Mesh(new T.BoxGeometry(w*2,0.06,cl),boxTopM);top.position.set(x,ground(-sm)+hr,-sm);top.rotation.x=-SLA;top.castShadow=top.receiveShadow=true;featG.add(top);r.m.push(top);
    const side=new T.Mesh(new T.BoxGeometry(w*2-0.06,hr,cl),boxSideM);side.position.set(x,ground(-sm)+hr/2-0.03,-sm);side.rotation.x=-SLA;side.castShadow=true;featG.add(side);r.m.push(side)}
  else{const g=new T.CylinderGeometry(0.05,0.05,cl,12);g.rotateX(Math.PI/2);const pipe=new T.Mesh(g,steel);pipe.position.set(x,ground(-sm)+hr,-sm);pipe.rotation.x=-SLA;pipe.castShadow=true;featG.add(pipe);r.m.push(pipe);
    for(const sp of[s0+0.4,s0+len/2,s1(r)-0.4]){const p=new T.Mesh(new T.CylinderGeometry(0.06,0.06,hr,8),postM);p.position.set(x,ground(-sp)+hr/2,-sp);p.castShadow=true;featG.add(p);r.m.push(p)}}
  rails.push(r);return r}
const s1=r=>r.s1;
function clearFeats(){featG.traverse(o=>{if(o.geometry)o.geometry.dispose()});while(featG.children.length)featG.remove(featG.children[0]);feats.length=0;rails.length=0}
/* start gate and finish arch */
function bannerTex(txt,bg,fg){const c=document.createElement('canvas');c.width=512;c.height=96;const g=c.getContext('2d');g.fillStyle=bg;g.fillRect(0,0,512,96);g.fillStyle=fg;g.font='italic 900 64px "Titillium Web",Impact,sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText(txt,256,52);const t=new T.CanvasTexture(c);t.encoding=T.sRGBEncoding;return t}
function arch(s,txt,col){const g=new T.Group(),pm=stdM({color:col,roughness:0.5});for(const sx of[-1,1]){const p=new T.Mesh(new T.CylinderGeometry(0.9,0.9,8,16),pm);p.position.set(sx*(PW-2),4,0);p.castShadow=true;g.add(p)}
  const b=new T.Mesh(new T.BoxGeometry(PW*2-2,2.2,0.4),[pm,pm,pm,pm,stdM({map:bannerTex(txt,'#111','#fff'),roughness:0.6}),stdM({map:bannerTex(txt,'#111','#fff'),roughness:0.6})]);b.position.set(0,7.4,0);b.castShadow=true;g.add(b);
  g.position.set(0,ground(-s),-s);featG.add(g)}

/* ---------- the skier ---------- */
function makeSkier(){let dflt=null;const root=new T.Group(),spin=new T.Group(),flip=new T.Group(),body=new T.Group(),upper=new T.Group();root.add(spin);spin.add(flip);flip.position.y=0.95;flip.add(body);body.position.y=-0.95;
  const jacket=stdM({color:0xff6b2c,roughness:0.6}),pants=stdM({color:0x1f2a38,roughness:0.85}),dark=stdM({color:0x14171c,roughness:0.6}),helmet=stdM({color:0xf2f4f7,roughness:0.35}),gog=stdM({color:0xff8a1a,metalness:1,roughness:0.08,envMapIntensity:1.5}),skiM=stdM({color:0x111318,roughness:0.4}),skiTop=stdM({color:0x23b4ff,roughness:0.35}),glove=stdM({color:0x111111,roughness:0.7}),poleM=stdM({color:0xb8bec8,metalness:0.8,roughness:0.3});
  const box=(w,h,d,m,x,y,z,rx=0,rz=0,par=dflt)=>{const o=new T.Mesh(new T.BoxGeometry(w,h,d),m);o.position.set(x,y,z);o.rotation.set(rx,0,rz);o.castShadow=true;par.add(o);return o};
  /* legs and skis hang from the hips so grabs can tuck and tweak them */
  const feet=[],hands=[],lower=new T.Group(),LI=new T.Group();lower.position.y=0.95;LI.position.y=-0.95;lower.add(LI);body.add(lower);dflt=LI;
  const skiG=[];for(const sx of[-1,1]){const sg=new T.Group();LI.add(sg);skiG.push(sg);dflt=sg;box(0.1,0.03,1.7,skiM,sx*0.13,0.02,0.05);box(0.096,0.006,1.4,skiTop,sx*0.13,0.04,0.02);box(0.1,0.03,0.28,skiM,sx*0.13,0.07,0.98,-0.45);box(0.1,0.03,0.18,skiM,sx*0.13,0.05,-0.84,0.3);
    box(0.14,0.24,0.32,dark,sx*0.13,0.16,0.02);{const fm=new T.Object3D();fm.position.set(sx*0.13,0.14,-0.02);sg.add(fm);feet.push(fm)}dflt=LI;box(0.13,0.46,0.15,pants,sx*0.13,0.45,0.09,-0.32);box(0.15,0.46,0.17,pants,sx*0.13,0.8,0.05,0.42)}
  dflt=body;body.add(upper);upper.position.set(0,0.98,0);
  box(0.44,0.58,0.28,jacket,0,0.28,0.02,0.32,0,upper);box(0.46,0.12,0.3,jacket,0,0.02,-0.04,0,0,upper);
  const head=new T.Mesh(new T.SphereGeometry(0.155,18,14),helmet);head.position.set(0,0.68,0.12);head.castShadow=true;upper.add(head);
  box(0.24,0.075,0.08,gog,0,0.67,0.25,0,0,upper);box(0.2,0.1,0.06,dark,0,0.56,0.22,0,0,upper).userData.box=1;
  const arms=[];for(const sx of[-1,1]){const sh=new T.Group();sh.position.set(sx*0.26,0.45,0.04);upper.add(sh);box(0.11,0.34,0.12,jacket,0,-0.15,0.04,-0.5,sx*0.15,sh);box(0.1,0.3,0.1,jacket,sx*0.03,-0.3,0.22,-1.25,0,sh);box(0.11,0.11,0.12,glove,sx*0.03,-0.33,0.38,0,0,sh);{const hm=new T.Object3D();hm.position.set(sx*0.03,-0.33,0.36);sh.add(hm);hands.push(hm)}
    const pole=new T.Mesh(new T.CylinderGeometry(0.011,0.011,1.25,6),poleM);pole.position.set(sx*0.05,-0.62,0.12);pole.rotation.x=0.75;sh.add(pole);sh.userData.pole=pole;arms.push(sh)}
  const boxMats=[jacket,pants,helmet,gog,glove];root.traverse(o=>{if(o.isMesh&&boxMats.includes(o.material))o.userData.box=1});
  scene.add(root);return{root,spin,flip,body,upper,arms,lower,LI,feet,hands,skiG}}
const skier=makeSkier();
/* ---------- real human skier: the same CC0 MakeHuman man as Rush (kblood/CharacterCreator output/, all CC0-1.0) ----------
   fitted shirt + jeans + boots tinted as ski gear, posed onto the skis and poles with two-bone IK every frame ---------- */
const CC='https://cdn.jsdelivr.net/gh/kblood/CharacterCreator@master/output/',CC_PARTS=['clothing_shirt.glb','clothing_jeans.glb','clothing_boots.glb'];
let humanSrc=null,humanFail=false;const humanWait=[];
function withHuman(cb){if(humanSrc){try{cb(humanSrc)}catch(e){console.warn(e)}return}if(humanFail||!T.GLTFLoader||!T.SkeletonUtils)return;humanWait.push(cb);if(humanWait.length>1)return;
  const fail=e=>{console.warn('rider model',e);humanFail=true;humanWait.length=0};
  try{const ld=u=>fetch(CC+u).then(r=>{if(!r.ok)throw new Error(u+' '+r.status);return r.arrayBuffer()}).then(ab=>parseGlb(ab));
    Promise.all([ld('base_body.glb'),fetch(CC+'base_body.joints.json').then(r=>r.json()),...CC_PARTS.map(ld)]).then(([body,joints,...cl])=>{
      humanSrc=prepHuman(body.scene,joints,cl.map(c=>c.scene));const w=humanWait.splice(0);for(const f of w)try{f(humanSrc)}catch(e){console.warn(e)}}).catch(fail)}catch(e){fail(e)}}
/* GLB -> three scene, with the morph targets taken out first (r128 chokes on empty ones) and kept for CPU baking:
   every mesh gets userData.mk = 'node:primitive', the key into the returned scene's userData.morph table */
function glbSplit(ab){const dv=new DataView(ab),jl=dv.getUint32(12,true),json=JSON.parse(T.LoaderUtils.decodeText(new Uint8Array(ab,20,jl))),bo=20+jl,bin=new Uint8Array(ab,bo+8,dv.getUint32(bo,true));
  const morph={},cache={},nodeOf={};json.nodes.forEach(n=>{if(n.mesh!==undefined)nodeOf[n.mesh]=n.name});
  const read=ai=>{if(ai===undefined)return null;if(cache[ai])return cache[ai];const a=json.accessors[ai],n=a.count,out=new Float32Array(n*3);
    const C={5120:[Int8Array,1,127],5121:[Uint8Array,1,255],5122:[Int16Array,2,32767],5123:[Uint16Array,2,65535],5125:[Uint32Array,4,1],5126:[Float32Array,4,1]}[a.componentType],sc=a.normalized?1/C[2]:1;
    const get=(bvI,off,cnt,stride,comp,ctype)=>{const bv=json.bufferViews[bvI],base=(bv.byteOffset||0)+(off||0),D=new DataView(bin.buffer,bin.byteOffset+base),st=bv.byteStride||stride;return(i,c)=>{const o=i*st+c*ctype[1];
      switch(ctype[0]){case Int8Array:return D.getInt8(o);case Uint8Array:return D.getUint8(o);case Int16Array:return D.getInt16(o,true);case Uint16Array:return D.getUint16(o,true);case Uint32Array:return D.getUint32(o,true);default:return D.getFloat32(o,true)}}};
    if(a.bufferView!==undefined){const g=get(a.bufferView,a.byteOffset,n,C[1]*3,3,C);for(let i=0;i<n;i++)for(let c=0;c<3;c++)out[i*3+c]=g(i,c)*sc}
    if(a.sparse){const sp=a.sparse,IC={5121:[Uint8Array,1],5123:[Uint16Array,2],5125:[Uint32Array,4]}[sp.indices.componentType],gi=get(sp.indices.bufferView,sp.indices.byteOffset,sp.count,IC[1],1,IC),gv=get(sp.values.bufferView,sp.values.byteOffset,sp.count,C[1]*3,3,C);
      for(let k=0;k<sp.count;k++){const i=gi(k,0);for(let c=0;c<3;c++)out[i*3+c]=gv(k,c)*sc}}
    return cache[ai]=out};
  json.meshes.forEach((m,mi)=>{const names=(m.extras&&m.extras.targetNames)||[];m.primitives.forEach((p,pi)=>{if(p.targets){morph[nodeOf[mi]+':'+pi]={names,t:p.targets.map(t=>({p:t.POSITION,n:t.NORMAL})),read};delete p.targets}});delete m.weights;if(m.extras)delete m.extras.targetNames});
  let js=JSON.stringify(json);while(js.length%4)js+=' ';const jb=new Uint8Array(js.length);for(let i=0;i<js.length;i++)jb[i]=js.charCodeAt(i)&255;
  const tot=12+8+jb.length+8+bin.length,out=new Uint8Array(tot),od=new DataView(out.buffer);od.setUint32(0,0x46546C67,true);od.setUint32(4,2,true);od.setUint32(8,tot,true);
  od.setUint32(12,jb.length,true);od.setUint32(16,0x4E4F534A,true);out.set(jb,20);const b0=20+jb.length;od.setUint32(b0,bin.length,true);od.setUint32(b0+4,0x004E4942,true);out.set(bin,b0+8);return{ab:out.buffer,morph}}
function parseGlb(ab){const sp=glbSplit(ab);return new Promise((ok,no)=>new T.GLTFLoader().parse(sp.ab,'',g=>{g.scene.userData.morph=sp.morph;
  g.scene.traverse(o=>{if(!o.isMesh)return;o.userData.mk=sp.morph[o.name+':0']||!o.parent?o.name+':0':o.parent.name+':'+o.parent.children.filter(c=>c.isMesh).indexOf(o)});ok(g)},no))}
const deqS=a=>!a.normalized?1:a.array instanceof Int16Array?1/32767:a.array instanceof Int8Array?1/127:a.array instanceof Uint16Array?1/65535:a.array instanceof Uint8Array?1/255:1;
/* morph weights -> plus the corrective products the asset expects (corr_A__B = A*B) */
function corrW(names,w){const o=Object.assign({},w);for(const n of names||[]){const m=/^corr_(.+)__(.+)$/.exec(n);if(m)o[n]=(w[m[1]]||0)*(w[m[2]]||0)}return o}
/* bake morph targets into plain float positions/normals (no morph attributes left on the GPU) */
function bakeGeo(g,md,w,index){const P=g.attributes.position,N=g.attributes.normal,n=P.count,pos=new Float32Array(n*3),nor=N?new Float32Array(n*3):null,ps=deqS(P),ns=N?deqS(N):1;
  for(let i=0;i<n;i++){pos[i*3]=P.getX(i)*ps;pos[i*3+1]=P.getY(i)*ps;pos[i*3+2]=P.getZ(i)*ps;if(N){nor[i*3]=N.getX(i)*ns;nor[i*3+1]=N.getY(i)*ns;nor[i*3+2]=N.getZ(i)*ns}}
  if(md)for(const name in w){const k=md.names.indexOf(name),wt=w[name];if(k<0||!wt)continue;
    for(const[A,out]of[[md.read(md.t[k].p),pos],[md.read(md.t[k].n),nor]]){if(!A||!out)continue;for(let i=0;i<n*3;i++)out[i]+=A[i]*wt}}
  if(nor)for(let i=0;i<n*3;i+=3){const l=Math.hypot(nor[i],nor[i+1],nor[i+2])||1;nor[i]/=l;nor[i+1]/=l;nor[i+2]/=l}
  const o=new T.BufferGeometry();o.setAttribute('position',new T.BufferAttribute(pos,3));if(nor)o.setAttribute('normal',new T.BufferAttribute(nor,3));
  for(const k of['uv','skinIndex','skinWeight'])if(g.attributes[k])o.setAttribute(k,g.attributes[k]);const ix=index||g.index;if(ix)o.setIndex(ix);for(const gr of g.groups)o.addGroup(gr.start,gr.count,gr.materialIndex);o.computeBoundingSphere();return o}
/* drop body triangles that sit under the clothes so skin never pokes through when the knees and elbows bend */
function coverIdx(bp,index,clothPos){const C=0.03,h=new Map(),key=(x,y,z)=>((x+512)*1024+(y+512))*1024+(z+512);
  for(const cp of clothPos)for(let i=0;i<cp.length;i+=3){const k=key(Math.floor(cp[i]/C),Math.floor(cp[i+1]/C),Math.floor(cp[i+2]/C));let a=h.get(k);if(!a)h.set(k,a=[]);a.push(cp[i],cp[i+1],cp[i+2])}
  const n=bp.length/3,cov=new Uint8Array(n),r2=C*C;
  for(let i=0;i<n;i++){const x=bp[i*3],y=bp[i*3+1],z=bp[i*3+2],cx=Math.floor(x/C),cy=Math.floor(y/C),cz=Math.floor(z/C);let hit=0;
    for(let dx=-1;dx<=1&&!hit;dx++)for(let dy=-1;dy<=1&&!hit;dy++)for(let dz=-1;dz<=1&&!hit;dz++){const a=h.get(key(cx+dx,cy+dy,cz+dz));if(a)for(let j=0;j<a.length;j+=3){const ex=a[j]-x,ey=a[j+1]-y,ez=a[j+2]-z;if(ex*ex+ey*ey+ez*ez<r2){hit=1;break}}}cov[i]=hit}
  const src=index.array,out=[];for(let t=0;t<src.length;t+=3)if(!(cov[src[t]]&&cov[src[t+1]]&&cov[src[t+2]]))out.push(src[t],src[t+1],src[t+2]);
  return new T.BufferAttribute(n>65535?new Uint32Array(out):new Uint16Array(out),1)}
function prepHuman(body,joints,cloth){let bm=null;body.traverse(o=>{if(o.isSkinnedMesh&&o.material&&o.material.name==='Skin')bm=o});
  const cms=[];for(const c of cloth)c.traverse(o=>{if(o.isSkinnedMesh)cms.push(o)});
  const mdOf=o=>{let r=o;while(r.parent)r=r.parent;return r.userData.morph&&r.userData.morph[o.userData.mk]},bmd=mdOf(bm),cmd=cms.map(mdOf);
  const bp=bakeGeo(bm.geometry,bmd,corrW(bmd&&bmd.names,{gender_male:1})),cp=cms.map((c,i)=>bakeGeo(c.geometry,cmd[i],corrW(cmd[i]&&cmd[i].names,{gender_male:1})));
  const idx=bm.geometry.index?coverIdx(bp.attributes.position.array,bm.geometry.index,cp.map(g=>g.attributes.position.array)):null;bp.dispose();cp.forEach(g=>g.dispose());
  return{body,bodyGeo:bm.geometry,idx,joints,cloth:cms,cmd,morph:body.userData.morph,names:bmd?bmd.names:[]}}
function tintMat(m0,o){const m=m0.clone();const t=m.userData&&m.userData.tint,g=t&&t.gain||1,set=hex=>m.color.set(hex).convertSRGBToLinear().multiplyScalar(g),n=m.name||'';
  if(n==='Skin'){set(o.skin);m.roughness=0.55}else if(n==='Eyebrow'||n==='Eyelash'||n.startsWith('Hair'))set(o.hair);else if(n==='Iris')set(o.eye);
  else if(/shirt/i.test(n))set(o.shirt);else if(/jeans/i.test(n))set(o.pants);else if(/boot/i.test(n))set(o.boots);
  if(o.robot&&n==='Skin')m.metalness=0.4;if(o.glow){m.emissive=new T.Color(o.glow);m.emissiveIntensity=0.1}m.needsUpdate=true;return m}
/* the rig doesn't follow body morphs by itself: move each joint by the sidecar offsets and rebase the bind matrices */
function applyJoints(man,joints,w){man.updateMatrixWorld(true);const bones=[],by={};man.traverse(x=>{if(x.isBone){bones.push(x);by[x.name]=x}});const d=new Map(bones.map(b=>[b,new T.Vector3()])),v=new T.Vector3();
  for(const k in w){const off=joints.morphs&&joints.morphs[k];if(!off||!w[k])continue;for(const nm in off)if(by[nm])d.get(by[nm]).add(v.fromArray(off[nm]).multiplyScalar(w[k]))}
  const old=new Map(bones.map(b=>[b,b.matrixWorld.clone()])),mv=bones.map(b=>{const x=d.get(b).clone();if(d.has(b.parent))x.sub(d.get(b.parent));return x.applyMatrix4(new T.Matrix4().extractRotation(b.parent.matrixWorld).invert())});
  bones.forEach((b,i)=>b.position.add(mv[i]));man.updateMatrixWorld(true);
  const sks=new Set();man.traverse(x=>{if(x.isSkinnedMesh)sks.add(x.skeleton)});
  for(const sk of sks)sk.bones.forEach((b,i)=>{sk.boneInverses[i]=new T.Matrix4().copy(b.matrixWorld).invert().multiply(old.get(b)).multiply(sk.boneInverses[i])})}
function buildHuman(src,o){const man=T.SkeletonUtils.clone(src.body),bones={},drop=[];man.traverse(x=>{if(x.isBone)bones[x.name]=x;
    /* r128 Skeleton.clone shares the boneInverses array with the source: give every rider its own copy */
    if(x.isSkinnedMesh)x.skeleton.boneInverses=x.skeleton.boneInverses.map(m=>m.clone())});
  man.traverse(x=>{if(!x.isMesh)return;const mn=(x.material&&x.material.name)||'';if(/Teeth|Tongue/.test(mn)||/Teeth|Tongue/.test(x.name)){drop.push(x);return}
    const md=src.morph&&src.morph[x.userData.mk];x.geometry=bakeGeo(x.geometry,md,corrW(md&&md.names,o.w),x.geometry===src.bodyGeo?src.idx:null);
    x.material=Array.isArray(x.material)?x.material.map(m=>tintMat(m,o)):tintMat(x.material,o);x.castShadow=true;x.frustumCulled=false});
  for(const x of drop)x.parent.remove(x);
  src.cloth.forEach((cm,ci)=>{const md=src.cmd[ci],m=new T.SkinnedMesh(bakeGeo(cm.geometry,md,corrW(md&&md.names,o.w)),tintMat(cm.material,o));
    m.bind(new T.Skeleton(cm.skeleton.bones.map(b=>bones[b.name]),cm.skeleton.boneInverses.map(x=>x.clone())),cm.bindMatrix);m.castShadow=true;m.frustumCulled=false;man.add(m)});
  applyJoints(man,src.joints,corrW(src.names,o.w));return man}
/* freeze a posed skinned mesh into a plain mesh in `space` coordinates (the pose never changes, so no GPU skinning) */
function freezeSkin(o,space){o.skeleton.update();const g=o.geometry,P=g.attributes.position,N=g.attributes.normal,SI=g.attributes.skinIndex,SW=g.attributes.skinWeight,ws=deqS(SW),n=P.count,bm=o.skeleton.boneMatrices;
  const W=new T.Matrix4().copy(space).multiply(o.matrixWorld).multiply(o.bindMatrixInverse),B=o.bindMatrix.elements,pos=new Float32Array(n*3),nor=N?new Float32Array(n*3):null,S=new Float32Array(16),F=new T.Matrix4(),v=new T.Vector3(),q=new T.Vector3();
  for(let i=0;i<n;i++){S.fill(0);const ix=[SI.getX(i),SI.getY(i),SI.getZ(i),SI.getW(i)],wt=[SW.getX(i)*ws,SW.getY(i)*ws,SW.getZ(i)*ws,SW.getW(i)*ws];
    for(let k=0;k<4;k++){const w=wt[k];if(!w)continue;const b=ix[k]*16;for(let e=0;e<16;e++)S[e]+=bm[b+e]*w}
    F.fromArray(S).multiply(o.bindMatrix).premultiply(W);v.fromBufferAttribute(P,i).applyMatrix4(F);pos[i*3]=v.x;pos[i*3+1]=v.y;pos[i*3+2]=v.z;
    if(N){q.fromBufferAttribute(N,i).transformDirection(F);nor[i*3]=q.x;nor[i*3+1]=q.y;nor[i*3+2]=q.z}}
  const out=new T.BufferGeometry();out.setAttribute('position',new T.BufferAttribute(pos,3));if(nor)out.setAttribute('normal',new T.BufferAttribute(nor,3));if(g.attributes.uv)out.setAttribute('uv',g.attributes.uv);if(g.index)out.setIndex(g.index);
  for(const gr of g.groups)out.addGroup(gr.start,gr.count,gr.materialIndex);out.computeBoundingSphere();
  const mats=(Array.isArray(o.material)?o.material:[o.material]).map(m=>{const c=m.clone();c.skinning=false;m.dispose();return c}),me=new T.Mesh(out,Array.isArray(o.material)?mats:mats[0]);me.castShadow=true;return me}
/* goggles (built in helmet units, ~1.2 wide; scaled down to sit on the mask): mirrored rainbow lens, black frame, strap round the back */
let gogM=null;
function goggles(){
  if(!gogM){const lg=new T.CylinderGeometry(0.44,0.44,0.3,24,6,true,-1.05,2.1),c=[],p=lg.attributes.position,col=new T.Color();
    for(let i=0;i<p.count;i++){const t=Math.atan2(p.getX(i),p.getZ(i))/2.1+0.5,v=p.getY(i)/0.3+0.5;col.setHSL((0.95-t*0.55+v*0.25)%1,0.85,0.45+v*0.1);c.push(col.r,col.g,col.b)}
    lg.setAttribute('color',new T.Float32BufferAttribute(c,3));lg.scale(1.2,1,1);lg.translate(0,0,0.13);
    const fg=new T.CylinderGeometry(0.455,0.455,0.4,24,1,true,-1.15,2.3);fg.scale(1.2,1,1);fg.translate(0,0,0.1);
    const sg=new T.CylinderGeometry(0.64,0.64,0.16,28,1,true,1.0,2*Math.PI-2.0);sg.scale(1,1,0.86);sg.translate(0,0.02,-0.08);
    gogM={lg,fg,sg,lens:new T.MeshStandardMaterial({vertexColors:true,roughness:0.15,metalness:0.3,emissive:0x222222,side:T.DoubleSide}),blk:new T.MeshStandardMaterial({color:0x0c0c0e,roughness:0.6,side:T.DoubleSide})}}
  const g=new T.Group(),a=new T.Mesh(gogM.fg,gogM.blk),b=new T.Mesh(gogM.lg,gogM.lens),c=new T.Mesh(gogM.sg,gogM.blk);g.add(a,b,c);g.position.set(0,0,0.02);return g}
const RSKIN=['#f1d0b7','#e2b392','#c98f6a','#ad744e','#8c5a39','#734528','#5a341d','#d9a882','#3e2414'],RHAIR=['#2a1d14','#4a2f1c','#140f0c','#7a5230','#1c1410','#a07a4a','#0e0b09','#5a3a22','#1a1a1a'],REYE=['#4a2f19','#3a5f8a','#4f6b3a','#2b1a10','#6a4a2a','#3a3f44'];
const wpos=(o,v)=>v.setFromMatrixPosition(o.matrixWorld);
const _iq1=new T.Quaternion(),_iq2=new T.Quaternion(),_iv1=new T.Vector3(),_iv2=new T.Vector3(),_iv3=new T.Vector3();
/* rotate bone b (keeping its twist) so the direction to its child bone points along dir */
function aimBone(b,child,dir){if(!b||!child)return;wpos(b,_iv1);wpos(child,_iv2).sub(_iv1).normalize();_iq1.setFromUnitVectors(_iv2,_iv3.copy(dir).normalize());b.getWorldQuaternion(_iq2);_iq2.premultiply(_iq1);
  b.parent.getWorldQuaternion(_iq1).invert();b.quaternion.copy(_iq1.multiply(_iq2));b.updateMatrixWorld(true)}
function ik2(a,b,c,tgt,pole){if(!a||!b||!c)return;const A=wpos(a,new T.Vector3()),l1=A.distanceTo(wpos(b,new T.Vector3())),l2=wpos(b,new T.Vector3()).distanceTo(wpos(c,new T.Vector3()));
  const D=tgt.clone().sub(A);let d=Math.max(Math.abs(l1-l2)+1e-3,Math.min(D.length(),(l1+l2)*0.995));const dir=D.normalize(),x=(l1*l1-l2*l2+d*d)/(2*d),h=Math.sqrt(Math.max(0,l1*l1-x*x));
  const pp=pole.clone().addScaledVector(dir,-pole.dot(dir)).normalize(),E=A.clone().addScaledVector(dir,x).addScaledVector(pp,h);
  aimBone(a,b,E.sub(A));aimBone(b,c,tgt.clone().sub(wpos(b,new T.Vector3())))}
/* riding pose in bike space: hips on the seat, back leaning over the bars, hands on the grips, feet on the pegs */

/* knit ski mask (balaclava) pulled over the head and neck, goggles on top */
function skiMask(){const g=new T.Group(),knitC=document.createElement('canvas');knitC.width=64;knitC.height=64;const x=knitC.getContext('2d');x.fillStyle='#808080';x.fillRect(0,0,64,64);
  for(let i=0;i<64;i+=4)for(let j=0;j<64;j+=8){x.fillStyle='#b0b0b0';x.beginPath();x.ellipse(i+2,j+4,1.6,3.6,0,0,TAU);x.fill()}
  const bump=new T.CanvasTexture(knitC);bump.wrapS=bump.wrapT=T.RepeatWrapping;bump.repeat.set(10,6);
  const knit=stdM({color:0x1b1d22,roughness:1,bumpMap:bump,bumpScale:0.004}),band=stdM({color:0xff6b2c,roughness:1,bumpMap:bump,bumpScale:0.004});
  const head=new T.Mesh(new T.SphereGeometry(0.112,28,20),knit);head.scale.set(0.95,1.12,1.08);head.castShadow=true;g.add(head);
  const neck=new T.Mesh(new T.CylinderGeometry(0.07,0.085,0.17,20,1,true),knit);neck.position.set(0,-0.12,-0.01);neck.rotation.x=0.12;neck.castShadow=true;g.add(neck);
  const st=new T.Mesh(new T.TorusGeometry(0.104,0.011,8,32),band);st.rotation.x=Math.PI/2-0.25;st.position.y=0.07;st.scale.set(0.95,1.08,1);g.add(st);
  const pom=new T.Mesh(new T.SphereGeometry(0.035,12,10),band);pom.position.set(0,0.13,-0.01);g.add(pom);
  const gg=goggles();gg.scale.setScalar(0.19);gg.position.set(0,0.015,0.0);g.add(gg);return g}
const RIDER={man:null};
withHuman(src=>{const fr=rng(7),face={};
  for(const st of['nose_width','nose_length','jaw_width','chin','cheekbones']){const v=(fr()*2-1)*0.5;face['face_'+st+(v<0?'_decr':'_incr')]=Math.abs(v)}
  const w=Object.assign({gender_male:1,muscle_max:0.4,proportions_ideal:0.5,weight_max:0.1},face);
  const man=buildHuman(src,{w,skin:RSKIN[2],hair:RHAIR[0],eye:REYE[1],shirt:'#ff6b2c',pants:'#1f2a38',boots:'#2a2d33'});
  const B=n=>man.getObjectByName(n),hold=new T.Group();hold.add(man);man.updateMatrixWorld(true);
  const pel=B('pelvis'),hd=B('head'),nk=B('neck_01'),ft=B('foot_l');if(!pel||!hd||!ft)return;
  /* scale so the head joint stands ~1.5 m above the ankles, then drop the hips onto the stance height */
  const v=new T.Vector3(),h0=wpos(hd,v).y-wpos(ft,new T.Vector3()).y;if(h0>0.3)man.scale.setScalar(1.5/h0);man.updateMatrixWorld(true);
  man.position.add(new T.Vector3(0,0.86,-0.05).sub(wpos(pel,v)));man.updateMatrixWorld(true);
  /* ski mask on the head bone */
  if(nk){const p0=wpos(hd,new T.Vector3()),up=p0.clone().sub(wpos(nk,new T.Vector3())).normalize(),m=skiMask();m.position.copy(p0).addScaledVector(up,0.085*man.scale.x);m.position.z+=0.012;m.rotation.x=Math.atan2(up.z,up.y);hold.add(m);hold.updateMatrixWorld(true);hd.attach(m)}
  const sp=['spine_01','spine_02','spine_03'].map(B).filter(Boolean),
    legs=[['r',-1,0],['l',1,1]].map(([s,sx,i])=>({a:B('thigh_'+s),b:B('calf_'+s),c:B('foot_'+s),d:B('ball_'+s),sx,t:skier.feet[i]})),
    arms=[['r',-1,0],['l',1,1]].map(([s,sx,i])=>({a:B('upperarm_'+s),b:B('lowerarm_'+s),c:B('hand_'+s),d:B('middle_01_'+s),sx,t:skier.hands[i]})),
    anim=[...sp,nk,...legs.flatMap(l=>[l.a,l.b,l.c]),...arms.flatMap(l=>[l.a,l.b,l.c])].filter(Boolean);
  /* the hips sit where the old block body's did, so the box skier (kept until now as the loading fallback) goes away */
  skier.root.traverse(o=>{if(o.userData.box)o.visible=false});
  while(hold.children.length)skier.body.add(hold.children[0]);
  Object.assign(RIDER,{man,sp,nk,legs,arms,anim,rest:anim.map(b=>b.quaternion.clone())})});
const _rq=[0,1,2,3,4,5].map(()=>new T.Quaternion()),_rX=V(1,0,0),_rv=new T.Vector3(),_rp=new T.Vector3(),_rd=new T.Vector3();
/* rotate bone b by world-space rotation q about its own joint */
function rotW(b,q){if(!b)return;b.getWorldQuaternion(_rq[4]).premultiply(q);b.parent.getWorldQuaternion(_rq[5]).invert();b.quaternion.copy(_rq[5].multiply(_rq[4]));b.updateMatrixWorld(true)}
/* every frame: reset the bones, bend the spine like the old upper-body group, IK the legs to the boots and the hands to the pole grips */
function poseRider(){const R=RIDER;if(!R.man)return;R.anim.forEach((b,i)=>b.quaternion.copy(R.rest[i]));skier.root.updateMatrixWorld(true);
  const[bq,uq,dq,pq]=_rq;skier.body.getWorldQuaternion(bq);skier.upper.getWorldQuaternion(uq);
  const lean=0.3,ux=skier.upper.rotation.x;
  dq.setFromAxisAngle(_rX,lean).premultiply(uq).multiply(bq.invert());pq.set(0,0,0,1).slerp(dq,1/R.sp.length);for(const b of R.sp)rotW(b,pq);
  skier.upper.getWorldQuaternion(uq);dq.setFromAxisAngle(_rX,-(ux+lean)*0.7);dq.premultiply(uq).multiply(pq.copy(uq).invert());rotW(R.nk,dq);
  if(R.nk&&R.roll){skier.upper.getWorldQuaternion(uq);_rd.set(0,1,0).applyQuaternion(uq);dq.setFromAxisAngle(_rd,-(R.roll)*0.45);rotW(R.nk,dq)}
  skier.LI.getWorldQuaternion(bq);
  for(const l of R.legs){l.t.getWorldPosition(_rv);ik2(l.a,l.b,l.c,_rv,_rp.set(l.sx*0.12-(R.roll||0)*0.9,0,1).applyQuaternion(bq));aimBone(l.c,l.d,_rd.set(0,-0.3,1).applyQuaternion(bq))}
  /* (knees are steered toward the inside of the turn via the pole vectors above) */
  skier.upper.getWorldQuaternion(uq);
  for(const a of R.arms){a.t.getWorldPosition(_rv);ik2(a.a,a.b,a.c,_rv.clone(),_rp.set(a.sx*0.9,-0.5,-0.6).applyQuaternion(uq));aimBone(a.c,a.d,_rd.set(a.sx*0.15,-0.5,1).applyQuaternion(uq))}}


/* ---------- Jimmy the miniature poodle ---------- */
function makePoodle(){const g=new T.Group(),fur=stdM({color:0xf3efe8,roughness:1}),fur2=stdM({color:0xffffff,roughness:1}),dark=stdM({color:0x1a1210,roughness:0.3}),ski2=stdM({color:0xff6b2c,roughness:0.4}),gog=stdM({color:0x23b4ff,metalness:1,roughness:0.1});
  const ball=(r,x,y,z,sx=1,sy=1,sz=1,m=fur,par=g)=>{const o=new T.Mesh(new T.SphereGeometry(r,14,10),m);o.position.set(x,y,z);o.scale.set(sx,sy,sz);o.castShadow=true;par.add(o);return o};
  const legs=[];for(const lx of[-0.07,0.07])for(const lz of[-0.13,0.12]){const l=new T.Mesh(new T.CylinderGeometry(0.022,0.022,0.22,6),fur);l.position.set(lx,0.13,lz);l.castShadow=true;g.add(l);ball(0.045,lx,0.05,lz,1,1,1.1,fur2);legs.push(l)}
  for(const lx of[-0.07,0.07]){const k=new T.Mesh(new T.BoxGeometry(0.04,0.012,0.5),ski2);k.position.set(lx,0.006,0.02);g.add(k)}
  ball(0.1,0,0.31,-0.02,1,0.85,1.5,fur);ball(0.13,0,0.33,0.1,1,1,1.05,fur2);ball(0.09,0,0.32,-0.17,1,1,1,fur2);
  const head=new T.Group();head.position.set(0,0.5,0.2);g.add(head);
  ball(0.08,0,0,0,1,1,1,fur,head);ball(0.075,0,0.08,-0.01,1,0.9,1,fur2,head);ball(0.04,0,-0.03,0.09,0.9,0.85,1.5,fur,head);ball(0.017,0,-0.02,0.15,1,1,1,dark,head);
  for(const ex of[-1,1]){ball(0.012,ex*0.035,0.015,0.072,1,1,1,dark,head);ball(0.045,ex*0.075,-0.06,-0.01,0.7,1.6,0.9,fur2,head)}
  const gg=new T.Mesh(new T.BoxGeometry(0.13,0.03,0.03),gog);gg.position.set(0,0.07,0.06);head.add(gg);
  const tail=new T.Group();tail.position.set(0,0.38,-0.22);g.add(tail);const ts=new T.Mesh(new T.CylinderGeometry(0.014,0.014,0.12,6),fur);ts.position.y=0.06;tail.add(ts);ball(0.05,0,0.14,0,1,1,1,fur2,tail);tail.rotation.x=-0.4;
  g.scale.setScalar(1.5);g.visible=false;scene.add(g);return{g,head,tail,legs}}
const jimmy=makePoodle(),jim={x:2.5,s:6,a:0};
const PRAISE=['Steezy!','Woof woof! Nice!','Good human!','Tail wags for that one!','Pawsome!'];
const TUT=[
 {say:"Hi, I'm Jimmy! Everyone rides with me before their first real run. I'm a miniature poodle and I'll teach you to ski steezy. First, hold A or D to carve left and right.",task:'Carve left and right',chk:()=>tut.l>0.5&&tut.r>0.5},
 {say:"Nice turns! Now hold W to tuck down low and go fast.",task:'Get up to 45 mph',chk:()=>sk.v*2.237>=45},
 {say:"Zoomies! Hold S to dig your edges in and brake.",task:'Slow down below 20 mph',chk:()=>sk.v*2.237<20},
 {say:"Tap Space to ollie. It's a little hop, like me when somebody says \"treat\".",task:'Do an ollie',ev:'ollie'},
 {say:"See that jump? Ride over it and hold Q or E in the air to spin. Let go when your skis face downhill again.",task:'Land a 180 or 360',feat:'kick',ev:'land',ok:e=>e.n180>=1},
 {say:"Flips! On this jump hold W in the air for a frontflip, or S for a backflip. Let go when you're upright.",task:'Land a frontflip or backflip',feat:'kick',ev:'land',ok:e=>e.flips>=1},
 {say:"Grab your skis! Hold Space in the air. Space + A is a Japan grab, Space + D is a tail grab.",task:'Land a grab',feat:'kick',ev:'land',ok:e=>e.grab},
 {say:"Rail time! Ride straight up the little ramp onto the box. Press Q or E for a switch-up, and Space to pop off.",task:'Slide the box',feat:'rail',ev:'grind'},
 {say:"Last tip: land tricks back to back for a COMBO multiplier. In the real run the mountain never ends, but one bail and it's game over. Go shred!",end:true}];
let tut=null;
function woof(){if(!ac||muted)return;try{[0,0.16].forEach((d,i)=>{const o=ac.createOscillator(),g=ac.createGain(),t0=ac.currentTime+d;o.type='sawtooth';o.frequency.setValueAtTime(620-i*60,t0);o.frequency.exponentialRampToValueAtTime(260,t0+0.11);g.gain.setValueAtTime(0.0001,t0);g.gain.exponentialRampToValueAtTime(0.06,t0+0.02);g.gain.exponentialRampToValueAtTime(0.0001,t0+0.13);o.connect(g);g.connect(ac.destination);o.start(t0);o.stop(t0+0.15)})}catch(e){}}
function jsay(txt,task,done){$('jtext').textContent=txt;const t=$('jtask');t.textContent=task?(done?'✔ ':'▸ ')+task:'';t.className=done?'done':'';$('jimmy').hidden=false;const f=$('jface');f.classList.remove('talk');void f.offsetWidth;f.classList.add('talk');woof()}
function hideJimmy(){tut=null;$('jimmy').hidden=true;$('jbtns').hidden=true;jimmy.g.visible=false}
function startTut(){tut={i:0,l:0,r:0,wait:0,featEnd:0,end:false};jim.x=sk.x+2.5;jim.s=sk.s-1;jimmy.g.visible=true;tutGo(0)}
function tutGo(i){const st=TUT[i];tut.i=i;tut.wait=0;$('jstep').textContent=(i+1)+' / '+TUT.length;jsay(st.say,st.task||'');if(st.feat)placeFeat(st.feat);
  if(st.end){tut.end=true;tutDone=true;try{localStorage.setItem('steezy-tut','1')}catch(e){}showBest();$('jbtns').hidden=false;$('jskip').hidden=true}else{$('jbtns').hidden=true;$('jskip').hidden=!tutDone}}
function placeFeat(kind){const s0=sk.s+Math.max(70,sk.v*3.4),x=Math.max(-14,Math.min(14,sk.x));
  if(kind==='rail'){addRail(s0+3.2,16,x,true);tut.featEnd=s0+19}else{addKicker(s0,x,3,8.5,9,1.6);tut.featEnd=s0+8.5}}
function good(){const st=TUT[tut.i];jsay(PRAISE[Math.random()*PRAISE.length|0],st.task,true);tut.wait=1.8}
function tutEv(type,e){if(!tut||tut.end||tut.wait>0)return;const st=TUT[tut.i];
  if(type==='bail'&&st.feat){if(sk.s>tut.featEnd-2){jsay("Ouch! Shake it off like a wet poodle. Here's another one.",st.task);placeFeat(st.feat)}else jsay("Ouch! Shake it off like a wet poodle and try again.",st.task);return}
  if(type!==st.ev)return;
  if(!st.ok||st.ok(e)){good();return}
  if(st.feat){jsay("Close! Not quite though. Try again on this one.",st.task);placeFeat(st.feat)}}
function tutTick(dt){const st=TUT[tut.i];
  if(!sk.air&&!sk.grind){if(K('L'))tut.l+=dt;if(K('R'))tut.r+=dt}
  if(tut.wait>0){tut.wait-=dt;if(tut.wait<=0&&tut.i<TUT.length-1)tutGo(tut.i+1);return}
  if(tut.end)return;
  if(st.chk&&st.chk()){good();return}
  if(st.feat){if(!sk.air&&!sk.grind&&sk.bail<=0&&sk.v<19)sk.v+=5*dt;
    if(sk.s>tut.featEnd+40&&!sk.air&&!sk.grind){jsay("You missed it! No worries, here's another one.",st.task);placeFeat(st.feat)}}}
$('jskip').onclick=()=>{$('jskip').blur();toMenu()};$('jgo').onclick=()=>start();$('jmenu').onclick=()=>toMenu();
function placeJimmy(dt,now){if(!jimmy.g.visible)return;const tx=sk.x+Math.cos(sk.a)*2.6,ts=sk.s-Math.sin(sk.a)*2.6-0.5,k=Math.min(1,dt*5);
  const ox=jim.x,os=jim.s;jim.x+=(tx-jim.x)*k;jim.s+=(ts-jim.s)*k;const ds=jim.s-os,dx=jim.x-ox;if(Math.abs(ds)+Math.abs(dx)>1e-4)jim.a+=wrapA(Math.atan2(dx,ds)-jim.a)*Math.min(1,dt*8);
  const f=featAt(jim.x,jim.s),h=f?fh(f,jim.s-f.s):0,hop=Math.abs(Math.sin(now/140))*0.06*Math.min(1,sk.v/5);
  jimmy.g.position.set(jim.x,ground(-jim.s)+h+hop,-jim.s);jimmy.g.rotation.set(SLA*Math.cos(jim.a),Math.PI-jim.a,0,"YXZ");
  jimmy.tail.rotation.z=Math.sin(now/90)*0.5;jimmy.head.rotation.y=Math.sin(now/700)*0.3}

/* ---------- particles ---------- */
const parts=[];
function puff(x,y,z,size,o){const m=new T.SpriteMaterial({map:smokeT,color:0xffffff,transparent:true,depthWrite:false,opacity:0.8});const s=new T.Sprite(m);s.position.set(x,y,z);s.scale.setScalar(size);scene.add(s);
  parts.push(Object.assign({s,life:1,size,vx:0,vy:0.6,vz:0,fade:1.2,grow:2},o||{}))}
function clearParts(){for(const p of parts){scene.remove(p.s);p.s.material.dispose()}parts.length=0}

/* ---------- audio: wind, ski scrape, rail grind ---------- */
let ac=null,au=null,muted=false;
function audioInit(){if(ac)return;try{ac=new(window.AudioContext||window.webkitAudioContext)();const buf=ac.createBuffer(1,ac.sampleRate*2,ac.sampleRate),d=buf.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;
  const src=()=>{const s=ac.createBufferSource();s.buffer=buf;s.loop=true;s.start();return s};
  const chain=(type,f,q)=>{const s=src(),fl=ac.createBiquadFilter(),g=ac.createGain();fl.type=type;fl.frequency.value=f;fl.Q.value=q;g.gain.value=0;s.connect(fl);fl.connect(g);g.connect(ac.destination);return{fl,g}};
  au={wind:chain('bandpass',500,0.6),scrape:chain('highpass',1800,0.7),grind:chain('bandpass',2600,6)};
  const o=ac.createOscillator(),og=ac.createGain();o.type='sawtooth';o.frequency.value=190;og.gain.value=0;o.connect(og);og.connect(ac.destination);o.start();au.hum={o,g:og}}catch(e){ac=null}}
function thud(vol){if(!ac||muted)return;try{const o=ac.createOscillator(),g=ac.createGain();o.type='sine';o.frequency.setValueAtTime(140,ac.currentTime);o.frequency.exponentialRampToValueAtTime(40,ac.currentTime+0.25);g.gain.setValueAtTime(vol,ac.currentTime);g.gain.exponentialRampToValueAtTime(0.0001,ac.currentTime+0.3);o.connect(g);g.connect(ac.destination);o.start();o.stop(ac.currentTime+0.32)}catch(e){}}
function ding(f,vol=0.07){if(!ac||muted)return;try{const o=ac.createOscillator(),g=ac.createGain();o.type='triangle';o.frequency.value=f;g.gain.setValueAtTime(vol,ac.currentTime);g.gain.exponentialRampToValueAtTime(0.0001,ac.currentTime+0.25);o.connect(g);g.connect(ac.destination);o.start();o.stop(ac.currentTime+0.27)}catch(e){}}
const setG=(n,v,t=0.08)=>{if(au)au[n].g.gain.setTargetAtTime(muted?0:v,ac.currentTime,t)};

/* ---------- save ---------- */
let best=0;try{best=Math.max(0,+(localStorage.getItem('steezy-best')||0)||0)}catch(e){}
let tutDone=best>0;try{tutDone=tutDone||localStorage.getItem('steezy-tut')==='1'}catch(e){}
const saveBest=()=>{try{localStorage.setItem('steezy-best',String(best))}catch(e){}};

/* ---------- input ---------- */
const keys={L:false,R:false,W:false,S:false,Q:false,E:false,J:false},touchK={L:false,R:false,W:false,S:false,Q:false,E:false,J:false};
const K=k=>keys[k]||touchK[k];
const KM={KeyA:'L',ArrowLeft:'L',KeyD:'R',ArrowRight:'R',KeyW:'W',ArrowUp:'W',KeyS:'S',ArrowDown:'S',KeyQ:'Q',KeyE:'E',Space:'J'};
let jumpEdge=false,qEdge=false,eEdge=false;
function releaseKeys(){for(const k in keys)keys[k]=false;for(const k in touchK)touchK[k]=false;document.querySelectorAll('#touch .on').forEach(b=>b.classList.remove('on'))}
function press(k){if(k==='J')jumpEdge=true;if(k==='Q')qEdge=true;if(k==='E')eEdge=true}
addEventListener('keydown',e=>{audioInit();const k=KM[e.code];
  if(k){e.preventDefault();if(mode==='play'&&!paused){if(!e.repeat)press(k);keys[k]=true}return}
  if(e.repeat)return;
  if(e.code==='Escape'||e.code==='KeyP'){if(mode==='play'){paused?resume():pause()}return}
  if(e.code==='KeyM'){muted=!muted;return}
  if(e.code==='Enter'){if(tut&&tut.end){start();return}if(mode==='menu')start();else if(mode==='done'&&!$('results').hidden)start()}});
addEventListener('keyup',e=>{const k=KM[e.code];if(k)keys[k]=false});
addEventListener('blur',releaseKeys);
document.addEventListener('visibilitychange',()=>{if(document.hidden&&mode==='play')pause()});
document.querySelectorAll('#touch [data-k]').forEach(b=>{const k=b.dataset.k,on=e=>{e.preventDefault();audioInit();if(mode!=='play'||paused)return;press(k);touchK[k]=true;b.classList.add('on')},off=()=>{touchK[k]=false;b.classList.remove('on')};
  b.addEventListener('pointerdown',on);b.addEventListener('pointerup',off);b.addEventListener('pointercancel',off);b.addEventListener('pointerleave',off)});

/* ---------- game state ---------- */
let mode='menu',paused=false,sk=null,run=null,gen=null,R=Math.random,shake=0,camInit=false;
const camPos=V(0,0,0),camLook=V(0,0,0),tmp=V(0,0,0);

function genFeatures(){clearFeats();arch(4,'DROP IN','#ff6b2c');gen.fs=80;gen.lf=[0,0,0,0,0];genAhead()}
/* endless: keep building features ahead of the skier and remove the ones far behind */
function genAhead(){const lanes=[-19,-9.5,0,9.5,19],laneFree=gen.lf;
  while(gen.fs<sk.s+750){const s=gen.fs,d=Math.min(1,s/4000),n=R()<0.35+0.35*d?2:1,used=[];
    for(let k=0;k<n;k++){let li=R()*lanes.length|0,tries=0;while((used.includes(li)||laneFree[li]>s)&&tries++<10)li=R()*lanes.length|0;if(used.includes(li)||laneFree[li]>s)continue;used.push(li);const x=lanes[li]+(R()-0.5)*2;
      if(R()<0.58){const sz=Math.min(3,Math.floor(R()*(2+d*2.2)));const H=[1.3,2.1,3.0,3.8][sz],L=[5,6.5,8.5,10][sz],W=[5,6,7,7.5][sz];addKicker(s,x,H,L,W,1.6);laneFree[li]=s+L+100+sz*22}
      else{const len=12+R()*16;addRail(s+3.2,len,x,R()<0.4);laneFree[li]=s+3.2+len+45}}
    gen.fs+=75+R()*60}
  pruneFeats()}
function pruneFeats(){const cut=sk.s-60,drop=ms=>{for(const m of ms){featG.remove(m);m.traverse(o=>{if(o.geometry)o.geometry.dispose()})}};
  for(let i=feats.length-1;i>=0;i--){const f=feats[i];if(f.s+f.L<cut){drop(f.m);feats.splice(i,1)}}
  for(let i=rails.length-1;i>=0;i--){const r=rails[i];if(r.s1<cut){drop(r.m);rails.splice(i,1)}}}
function treeRow(s){for(const side of[-1,1]){for(let k=0;k<3;k++)trees.push({x:side*(PW+3+Math.pow(R(),1.5)*22),s:s+R()*5,sc:0.7+R()*0.7,hs:0.9+R()*0.3,r:R()*TAU,c:new T.Color().setHSL(0.38+R()*0.06,0.35+R()*0.15,0.1+R()*0.06),hit:true});
    for(let k=0;k<2;k++)trees.push({x:side*(PW+25+Math.pow(R(),0.8)*260),s:s+R()*5,sc:0.8+R()*0.9,hs:0.9+R()*0.3,r:R()*TAU,c:new T.Color().setHSL(0.38+R()*0.06,0.35+R()*0.15,0.1+R()*0.06),hit:false})}
  /* a few lone trees standing in the powder at the edges of the piste */
  if(R()<0.12)trees.push({x:(R()<0.5?-1:1)*(PW-1+R()*3),s:s+R()*5,sc:0.6+R()*0.4,hs:1,r:R()*TAU,c:new T.Color().setHSL(0.4,0.4,0.12),hit:true})}
function spawnTrees(){const s0=sk?sk.s:0;let ch=false;while(gen.tree<s0+780){treeRow(gen.tree);gen.tree+=5;ch=true}
  if(trees.length&&trees[0].s<s0-70){while(trees.length&&trees[0].s<s0-70)trees.shift();ch=true}
  if(ch)treeDirty=true}

function newSkier(){return{x:0,s:8,a:0,ca:0,v:14,hy:0,vn:0,air:false,by:0,pitch:0,grind:null,bail:0,tuck:0,onF:null,fu:0,airT:0,spin:0,flip:0,grabT:0,grab:'',switchOff:false,stance:0,grindT:0,grindM:0,grindSU:0,lean:0,om:0,lastTurn:0,plant:0,plantSide:0,rx:0,rz:0,vb:0}}
function start(tm){tm=tm===true||!tutDone;audioInit();hideJimmy();R=rng(Date.now()|0);trees.length=0;clearParts();gen={tree:-60};
  sk=newSkier();run={score:0,combo:0,comboT:0,tricks:0,bestTrick:null,top:0,t:0,bails:0,done:false,dead:false};
  if(tm){clearFeats();arch(4,'DROP IN','#ff6b2c')}else genFeatures();$('prog').hidden=true;$('hint').hidden=tm;spawnTrees();refreshTrees();camInit=false;mode='play';paused=false;releaseKeys();jumpEdge=qEdge=eEdge=false;
  $('menu').hidden=true;$('results').hidden=true;$('pause').hidden=true;$('hud').hidden=false;$('pops').textContent='';updHud();if(tm)startTut();else popup('DROP IN','',0x7fd4ff)}
function pause(){if(paused)return;paused=true;releaseKeys();$('pause').hidden=false;for(const n of['wind','scrape','grind'])setG(n,0);if(au)au.hum.g.gain.value=0}
function resume(){paused=false;$('pause').hidden=true}
function toMenu(){hideJimmy();mode='menu';paused=false;$('pause').hidden=true;$('results').hidden=true;$('hud').hidden=true;$('menu').hidden=false;showBest();for(const n of['wind','scrape','grind'])setG(n,0);if(au)au.hum.g.gain.value=0}
function showBest(){$('startb').lastChild.textContent=tutDone?'Ride forever · one bail and it\'s over':'New here? Jimmy\'s tutorial comes first';$('bestm').textContent=best?'Best run: '+best.toLocaleString()+' pts':''}
$('startb').onclick=()=>start();$('tutb').onclick=()=>start(true);$('againb').onclick=()=>start();$('rmenub').onclick=toMenu;$('resumeb').onclick=resume;$('restartb').onclick=()=>start(!!tut);$('quitb').onclick=toMenu;
$('pauseb').onclick=e=>{e.currentTarget.blur();pause()};
showBest();

/* ---------- scoring ---------- */
const hex=c=>'#'+c.toString(16).padStart(6,'0');
function popup(txt,sub,col){const d=document.createElement('div');d.className='pop';d.style.color=hex(col||0xffffff);d.textContent=txt;if(sub){const s=document.createElement('small');s.textContent=sub;d.appendChild(s)}const p=$('pops');p.appendChild(d);while(p.children.length>3)p.removeChild(p.firstChild);setTimeout(()=>d.remove(),1900)}
function award(name,pts){const mult=1+0.5*Math.min(8,run.combo);const total=Math.round(pts*mult);run.score+=total;run.combo++;run.comboT=5;run.tricks++;
  if(!run.bestTrick||total>run.bestTrick.p)run.bestTrick={n:name,p:total};
  popup(name,'+'+total.toLocaleString()+(mult>1?'  (×'+mult.toFixed(1)+')':''),pts>=800?0xffd25a:0xffffff);ding(660+Math.min(8,run.combo)*80)}
function trickName(n180,flips,grab,grabT,sw,front){const deg=n180*180,parts=[];
  if(flips>0){const fp=['','Double ','Triple ','Quad '][Math.min(3,flips-1)];const fn=front?'Frontflip':'Backflip';if(n180>=2)parts.push(fp+(front?'Misty ':'Cork ')+deg);else if(n180===1)parts.push(fp+fn+' 180');else parts.push(fp+fn)}
  else if(n180>0)parts.push(String(deg));
  let nm=(sw?'Switch ':'')+parts.join(' ');
  if(grab&&grabT>0.25)nm=(nm?nm+' ':'')+grab;
  return nm.trim()}
function bail(why){if(sk.bail>0)return;sk.bail=1.8;sk.air=false;sk.grind=null;sk.hy=Math.max(0,sk.hy);run.combo=0;run.comboT=0;run.bails++;shake=0.8;
  sk.tumble={rx:(Math.random()-.5)*2,rz:(Math.random()<.5?-1:1)*(2+Math.random()*2),vy:2.5};if(!tut){run.dead=true;why=(why||'BAIL!').replace('BAIL!','WIPEOUT!')}popup(why||'BAIL!','',0xff5a4a);thud(0.25);tutEv('bail');
  const y=ground(-sk.s)+0.5;for(let k=0;k<16;k++)puff(sk.x+(Math.random()-.5)*2,y,-sk.s+(Math.random()-.5)*2,1.4,{vx:(Math.random()-.5)*3,vy:1+Math.random()*2,vz:-sk.v*0.2})}

/* ---------- physics ---------- */
function featAt(x,s){for(const f of feats){const u=s-f.s;if(u>=0&&u<f.L&&Math.abs(x-f.x)<f.hw)return f}return null}
const fh=(f,u)=>f.H*Math.pow(Math.max(0,u)/f.L,f.ex);
function railAt(x,s,tolX){for(const r of rails)if(s>=r.s0&&s<=r.s1&&Math.abs(x-r.x)<r.w+tolX)return r;return null}
function takeoff(vn){sk.air=true;sk.vn=vn;sk.airT=0;sk.spin=0;sk.flip=0;sk.grabT=0;sk.grab='';sk.switchOff=Math.cos(sk.by)<0;sk.onF=null}
function startGrind(r){sk.grind=r;sk.air=false;sk.hy=r.hr;sk.vn=0;sk.grindT=0;sk.grindM=0;sk.grindSU=0;sk.stance=Math.round(sk.by/(Math.PI/2))*(Math.PI/2);thud(0.12)}
function endGrind(){const r=sk.grind;if(!r)return;const side=Math.abs(Math.sin(sk.stance))>0.7,sw=!side&&Math.cos(sk.stance)<0;
  const nm=(sw?'Switch ':'')+(side?(r.box?'Boardslide':'Lipslide'):'50-50')+(sk.grindSU?' + '+sk.grindSU+' Switch-up':'');
  const pts=Math.round(sk.grindM*(side?22:15)+sk.grindSU*150+(r.box?40:80));award(nm+' · '+Math.round(sk.grindM)+'m',pts);sk.grind=null;tutEv('grind')}
function land(){/* evaluate the trick on touchdown */
  const dev=wrapA(sk.by-Math.round(sk.by/Math.PI)*Math.PI),p=wrapA(sk.pitch);
  if(Math.abs(dev)>0.7||Math.abs(p)>0.7){bail(Math.abs(p)>0.7?(p>0?'BAIL! Faceplant':'BAIL! Landed on your back'):'BAIL! Skis sideways');return false}
  const n180=Math.round(Math.abs(sk.spin)/Math.PI),fl=Math.round(sk.flip/TAU),flips=Math.abs(fl),front=fl>0;
  sk.by=Math.round(sk.by/Math.PI)*Math.PI;sk.pitch=0;
  const nm=trickName(n180,flips,sk.grab,sk.grabT,sk.switchOff,front);
  let pts=100*n180+700*flips+(flips&&n180>=2?250*flips:0)+(sk.grab&&sk.grabT>0.25?150+Math.min(2,sk.grabT)*150:0);
  if(pts>0){pts+=Math.round(sk.airT*40);if(sk.switchOff)pts=Math.round(pts*1.15);award(nm,pts)}
  else if(sk.airT>1.1)award('Straight Air',60+Math.round(sk.airT*40));
  tutEv('land',{n180,flips,grab:!!(sk.grab&&sk.grabT>0.25)});
  const big=sk.airT>0.8;thud(big?0.22:0.1);if(big){shake=Math.max(shake,0.35);const y=ground(-sk.s);for(let k=0;k<10;k++)puff(sk.x+(Math.random()-.5)*1.6,y+0.3,-sk.s+(Math.random()-.5)*1.6,1.2,{vx:(Math.random()-.5)*4,vy:1.5,vz:-sk.v*0.3})}
  return true}
function step(dt){const b=sk;run.t+=dt;if(run.comboT>0){run.comboT-=dt;if(run.comboT<=0)run.combo=0}
  const turn=(K('R')?1:0)-(K('L')?1:0);
  if(b.bail>0){b.bail-=dt;if(run.dead&&b.bail<0.9&&!run.done){finish();return}b.v=Math.max(0,b.v-b.v*1.6*dt-2*dt);b.s+=Math.cos(b.a)*b.v*dt;b.x+=Math.sin(b.a)*b.v*dt;
    if(b.bail<=0){b.by=0;b.pitch=0;b.hy=0;b.v=Math.max(b.v,9);b.tumble=null;b.onF=null}return}
  if(b.grind){/* ---------- grinding ---------- */
    const r=b.grind;b.a+=(0-b.a)*Math.min(1,dt*10);b.x+=(r.x-b.x)*Math.min(1,dt*14);b.v+=(GA-0.25-0.0035*b.v*b.v)*dt;b.v=Math.max(3,b.v);b.s+=b.v*dt;b.grindM+=b.v*dt;b.grindT+=dt;b.hy=r.hr;
    if(qEdge||eEdge){b.stance+=(qEdge?1:-1)*Math.PI/2;b.grindSU++;ding(880,0.05)}
    b.by+=(b.stance-b.by)*Math.min(1,dt*16);
    if(jumpEdge){endGrind();takeoff(4.6);b.hy=r.hr}
    else if(b.s>=r.s1){endGrind();takeoff(1.4);b.hy=r.hr}
    return}
  if(b.air){/* ---------- airborne ---------- */
    b.airT+=dt;b.vn-=GN*dt;b.hy+=b.vn*dt;
    b.v+=(GA*Math.cos(b.a)-0.002*b.v*b.v)*dt;b.a+=turn*0.35*dt;b.a=Math.max(-1.3,Math.min(1.3,b.a));
    b.s+=Math.cos(b.a)*b.v*dt;b.x+=Math.sin(b.a)*b.v*dt;
    const sp=(K('Q')?1:0)-(K('E')?1:0);if(sp){const d=sp*8*dt;b.by+=d;b.spin+=d}
    const fl=(K('W')?1:0)-(K('S')?1:0);if(fl){const d=fl*5.6*dt;b.pitch+=d;b.flip+=d}else{const tg=Math.round(b.pitch/TAU)*TAU;b.pitch+=(tg-b.pitch)*Math.min(1,dt*1.8)}
    const gr=K('J')?(K('L')?'Japan grab':K('R')?'Tail grab':'Mute grab'):'';if(gr){b.grab=b.grab||gr;b.grabT+=dt}
    /* touchdown on a rail or box */
    if(b.vn<=0){const r=railAt(b.x,b.s,0.15);if(r&&b.hy-r.hr<0.55&&b.hy-r.hr>-0.35){if(land())startGrind(r);return}}
    const f=featAt(b.x,b.s),gh=f?fh(f,b.s-f.s):0;
    if(b.hy<=gh&&b.vn<0){b.hy=gh;b.air=false;b.onF=f;b.fu=f?b.s-f.s:0;land()}
    return}
  /* ---------- on the snow ---------- */
  b.tuck+=((K('W')?1:0)-b.tuck)*Math.min(1,dt*6);
  const kd=0.0022-0.001*b.tuck;let acc=GA*Math.cos(b.a)-MU-kd*b.v*b.v+b.tuck*1.2;
  if(K('S')){acc-=7;b.tuck=0}
  if(K('W')&&b.v<20)acc+=4;
  if(Math.abs(b.x)>PW){acc-=b.v*0.9;} /* deep powder off the groomer */
  b.v=Math.max(0,b.v+acc*dt);
  const tr=2.1/(1+b.v/40);b.a+=turn*tr*dt;b.a=Math.max(-1.35,Math.min(1.35,b.a));
  if(turn)b.v-=Math.abs(turn)*b.v*0.05*dt;
  /* turn rate the body leans against (smoothed like a skier rolling onto the new edges) */
  b.om+=(turn*tr*Math.min(1,b.v/8)-b.om)*Math.min(1,dt*5);
  if(turn&&turn!==b.lastTurn&&b.v>4){b.plant=0.45;b.plantSide=turn}b.lastTurn=turn;if(b.plant>0)b.plant-=dt;
  b.s+=Math.cos(b.a)*b.v*dt;b.x+=Math.sin(b.a)*b.v*dt;
  if(Math.abs(b.x)>PW+40){b.x=Math.sign(b.x)*(PW+40);b.a*=0.5}
  b.by+=(Math.round(b.by/Math.PI)*Math.PI-b.by)*Math.min(1,dt*6);
  /* kickers and rail ramps */
  const f=featAt(b.x,b.s);
  if(f){b.hy=fh(f,b.s-f.s);b.onF=f;b.fu=b.s-f.s}
  else if(b.onF){const pf=b.onF;b.onF=null;
    if(pf.rail&&b.fu>pf.L*0.6){const r=pf.rail;if(Math.abs(b.x-r.x)<r.w+0.25){startGrind(r);return}takeoff(b.v*Math.sin(pf.lip)*0.6);b.hy=pf.H}
    else if(b.fu>pf.L*0.6&&b.v>3){takeoff(Math.min(11,b.v*Math.sin(pf.lip)*0.8));b.hy=pf.H}
    else{b.hy=0}}
  else b.hy=0;
  if(jumpEdge&&!b.air&&!b.onF){takeoff(4.7);b.hy=0.02;tutEv('ollie')}
  /* trees */
  for(const t of trees){if(!t.hit)continue;const dz=b.s-t.s;if(dz<-2||dz>2)continue;const dx=b.x-t.x;if(dx*dx+dz*dz<(0.75*t.sc)*(0.75*t.sc)){bail('BAIL! Tree');b.v*=0.2;b.x=t.x+(dx<0?-1:1)*(0.75*t.sc+0.9);b.a*=0.3;break}}
  /* spray */
  if(b.v>6&&(Math.abs(turn)>0||K('S'))&&Math.random()<dt*40){const side=turn||1;puff(b.x-Math.cos(b.a)*0.3+side*0.4,ground(-b.s)+0.25,-b.s+Math.sin(b.a)*0.3,0.5+Math.random()*0.4,{vx:side*(2+Math.random()*2),vy:1+Math.random(),vz:-b.v*0.15,fade:1.8,grow:2.5})}}

/* ---------- HUD ---------- */
let hudT=0;const linesEl=$('lines');
function updHud(){$('score').textContent=run.score.toLocaleString();$('combo').textContent=run.combo>1?'×'+(1+0.5*Math.min(8,run.combo-1)).toFixed(1)+' COMBO':'';$('cbar').firstChild.style.width=Math.max(0,run.comboT/5*100)+'%';
  $('spd').textContent=Math.round(sk.v*2.237);$('dist').textContent=Math.round(sk.s).toLocaleString()+' m'}
function finish(){run.done=true;mode='done';const nb=run.score>best;if(nb){best=run.score;saveBest()}
  setTimeout(()=>{if(mode!=='done')return;$('hud').hidden=true;$('rtitle').textContent=nb&&run.score>0?'Wipeout! New best!':'Wipeout!';$('rscore').textContent=run.score.toLocaleString()+' pts';
    const st=$('rstats');st.textContent='';const row=(a,b)=>{const x=document.createElement('span');x.textContent=a;const y=document.createElement('b');y.textContent=b;st.append(x,y)};
    row('Best run',best.toLocaleString());row('Tricks landed',String(run.tricks));row('Best trick',run.bestTrick?run.bestTrick.n+' (+'+run.bestTrick.p.toLocaleString()+')':'—');row('Distance',Math.round(sk.s).toLocaleString()+' m');
    const m=Math.floor(run.t/60),s=run.t-m*60;row('Time',m+':'+(s<10?'0':'')+s.toFixed(1));row('Top speed',Math.round(run.top*2.237)+' mph');
    $('results').hidden=false},1400)}

/* ---------- frame ---------- */
let last=performance.now();
function frame(now){requestAnimationFrame(frame);const dt=Math.min(0.05,(now-last)/1000);last=now;
  const w=canvas.clientWidth,h=canvas.clientHeight;if(canvas.width!==Math.floor(w*renderer.getPixelRatio())||canvas.height!==Math.floor(h*renderer.getPixelRatio())){renderer.setSize(w,h,false);camera.aspect=w/Math.max(1,h);camera.updateProjectionMatrix()}
  if(!sk){sk=newSkier();gen={tree:-60};R=rng(5);genFeatures();spawnTrees();refreshTrees()}
  const playing=(mode==='play'||mode==='done')&&!paused;
  if(playing){
    if(mode==='done'){sk.v=Math.max(0,sk.v-9*dt);sk.s+=sk.v*dt;sk.a*=1-dt*2;sk.air=false;sk.hy=Math.max(0,sk.hy-dt*4);sk.grind=null}
    else{const n=Math.ceil(dt/0.008),h2=dt/n;for(let i=0;i<n;i++){step(h2);jumpEdge=qEdge=eEdge=false}
      run.top=Math.max(run.top,sk.v);}
    if(tut&&mode==='play')tutTick(dt);
    spawnTrees();if(mode==='play'){if(!tut)genAhead();else pruneFeats()}
    hudT+=dt;if(hudT>0.05&&mode==='play'){hudT=0;updHud()}
    /* sound */
    if(au){setG('wind',(sk.air?0.05:0.02)+Math.min(1,sk.v/30)*0.1+(sk.ft||0)*0.12);au.wind.fl.frequency.setTargetAtTime(250+sk.v*28,ac.currentTime,0.1);
      const carve=!sk.air&&!sk.grind&&sk.bail<=0&&mode==='play'?Math.min(1,sk.v/20)*(Math.abs((K('R')?1:0)-(K('L')?1:0))*0.07+(K('S')?0.12:0)+0.015):0;setG('scrape',carve);
      setG('grind',sk.grind?0.08:0,0.03);au.hum.g.gain.setTargetAtTime(muted||!sk.grind?0:0.02,ac.currentTime,0.03)}}
  if(treeDirty)refreshTrees();
  for(let k=parts.length-1;k>=0;k--){const p=parts[k];if(!paused){p.life-=dt*p.fade;p.vy-=2.5*dt;p.s.position.x+=p.vx*dt;p.s.position.y+=p.vy*dt;p.s.position.z+=p.vz*dt;p.s.scale.setScalar(p.size*(1+(1-p.life)*p.grow));p.s.material.opacity=Math.max(0,p.life*0.75)}if(p.life<=0){scene.remove(p.s);p.s.material.dispose();parts.splice(k,1)}}
  /* ground follows */
  const zc=-Math.round(sk.s/40)*40;powder.position.set(0,ground(zc),zc);piste.position.set(0,ground(zc),zc);
  /* place the skier */
  const b=sk,z=-b.s,gy=ground(z),wy=gy+b.hy,dx=Math.sin(b.a),dz=-Math.cos(b.a);
  skier.root.position.set(b.x,wy,z);
  /* face the direction of travel, tilted with the slope (or the kicker under us) */
  let pitchUp=0;if(!b.air&&b.onF){const f=b.onF,u=b.s-f.s;pitchUp=Math.atan(f.H*f.ex*Math.pow(Math.max(0.01,u)/f.L,f.ex-1)/f.L)}
  if(b.grind)pitchUp=0;
  const sy=-SL*Math.cos(b.a)+Math.tan(pitchUp);skier.root.lookAt(b.x+dx,wy+sy,z+dz);
  if(!paused){b.vb+=wrapA(b.pitch-b.vb)*Math.min(1,dt*18)}
  skier.spin.rotation.y=b.by;skier.flip.rotation.x=b.vb;
  /* real carving: the whole skier inclines into the turn (balance angle atan(v*omega/g)), the inside ski rides up so
     the inside leg flexes and the outside leg extends, the hips/knees angulate so the upper body stays quieter */
  const onSnow=!b.air&&!b.grind&&b.bail<=0,sw=Math.cos(b.by)<0?-1:1;
  const incl=onSnow?Math.max(-0.85,Math.min(0.85,Math.atan(b.v*b.om/G)*1.15)):0;b.lean+=(incl-b.lean)*Math.min(1,dt*10);
  const roll=b.lean*sw;skier.body.rotation.z=roll;
  skier.skiG.forEach((g,i)=>{g.position.y=-(i?1:-1)*0.13*Math.tan(roll)});
  RIDER.roll=roll;
  /* pose: tuck, grab, bail tumble */
  const tuck=b.air?0:b.tuck,grab=b.air&&b.grab&&K('J');
  /* pose targets: [upper pitch, upper twist, lower pitch, lower roll, knee lift, left arm, right arm, crouch] */
  const fall=onSnow?Math.max(-0.5,Math.min(0.5,b.a*0.45))*sw:0,flex=Math.abs(b.lean)*0.12;
  const PO=!grab?[tuck*0.55+Math.abs(b.lean)*0.25,fall,0,0,0,b.air?-0.6:0,b.air?-0.6:0,tuck*0.12+flex]
    :b.grab==='Tail grab'?[0.5,-0.55,0.6,0,0.3,-1.0,1.45,0.18]
    :b.grab==='Japan grab'?[0.85,0.3,-0.35,0.35,0.3,0.95,-0.9,0.2]
    :[0.9,0,0,0,0.12,0.9,0.9,0.25];
  const pk=Math.min(1,dt*12),lw=skier.lower;
  skier.upper.rotation.x+=(PO[0]-skier.upper.rotation.x)*pk;skier.upper.rotation.y+=(PO[1]-skier.upper.rotation.y)*pk;
  lw.rotation.x+=(PO[2]-lw.rotation.x)*pk;lw.rotation.z+=(PO[3]-lw.rotation.z)*pk;lw.position.y+=(0.95+PO[4]-lw.position.y)*pk;
  skier.arms[0].rotation.x+=(PO[5]-skier.arms[0].rotation.x)*pk;skier.arms[1].rotation.x+=(PO[6]-skier.arms[1].rotation.x)*pk;
  skier.body.position.y+=(-0.95-PO[7]-skier.body.position.y)*pk;
  /* angulation: chest tips back toward level against the lean */
  skier.upper.rotation.z+=((onSnow?-roll*0.55:0)-skier.upper.rotation.z)*pk;
  /* pole plant on the inside of each new turn: wrist flicks forward, the pole swings down to touch the snow, then trails again */
  for(let i=0;i<2;i++){const a=skier.arms[i],pl=a.userData.pole,inside=onSnow&&b.plant>0&&((b.plantSide>0)===(i===0))===(sw>0),k=inside?Math.sin(Math.PI*(1-b.plant/0.45)):0;
    a.rotation.x+=(PO[5+i]-0.55*k-(onSnow?Math.abs(b.lean)*0.25:0)-a.rotation.x)*pk;a.rotation.z=(i?1:-1)*(onSnow?0.12+Math.abs(b.lean)*0.18:0);
    const rho=0.75-0.55*k;pl.rotation.x=rho;pl.position.set((i?1:-1)*0.05,-0.33-0.39*Math.cos(rho)+0.0,0.38-0.39*Math.sin(rho))}
  if(b.tumble&&b.bail>0){const t=b.tumble;const ts=mode==='play'&&!paused?1:0;b.rx+=t.rx*dt*3*ts;b.rz+=t.rz*dt*2.2*ts;skier.flip.rotation.x=b.rx;skier.flip.rotation.z=b.rz}else{b.rx=0;b.rz=0;skier.flip.rotation.z=0}
  poseRider();
  /* camera: behind the line of travel */
  b.ca+=wrapA(b.a-b.ca)*Math.min(1,dt*4);
  const cdx=Math.sin(b.ca),cdz=-Math.cos(b.ca);
  if(mode==='menu'){const t=now/7000;camera.position.set(b.x+Math.cos(t)*7,gy+2.4,z+Math.sin(t)*7);camera.lookAt(b.x,gy+1,z);camInit=false}
  else{const tk=mode==='play'&&!b.air&&!b.grind?b.tuck:0,fast=Math.min(1,Math.max(0,(b.v-12)/30));b.ft=(b.ft||0)+(tk*fast-(b.ft||0))*Math.min(1,dt*4);const back=7.2-b.ft*1.8,up=3.0-b.ft*1.1;const cz=z-cdz*back;tmp.set(b.x-cdx*back,ground(cz)+up+b.hy*0.55,cz);
    if(!camInit){camPos.copy(tmp);camInit=true}else camPos.lerp(tmp,1-Math.exp(-dt*6));
    camera.position.copy(camPos);if(!paused)shake=Math.max(0,shake-dt*1.4);const s2=shake*0.22+Math.min(1,b.v/35)*0.025+b.ft*0.07;camera.position.x+=(Math.random()-.5)*s2;camera.position.y+=(Math.random()-.5)*s2;
    const lz=z+cdz*5;camera.lookAt(b.x+cdx*5,ground(lz)+1.2+b.hy*0.75,lz);
    camera.fov+=((60+Math.min(1,b.v/30)*14+b.ft*16)-camera.fov)*Math.min(1,dt*3);camera.updateProjectionMatrix()}
  if(!paused)placeJimmy(dt,now);
  linesEl.style.opacity=mode==='play'&&!paused?(b.ft*0.9).toFixed(3):'0';
  if(!paused&&b.ft>0.3&&Math.random()<b.ft*dt*30){const a=Math.random()*TAU,r=1.5+Math.random()*2.5;puff(camera.position.x+Math.cos(a)*r+cdx*6,camera.position.y-0.6+Math.sin(a)*r*0.6,camera.position.z+cdz*6,0.12+Math.random()*0.1,{vx:-cdx*b.v*0.9,vy:0,vz:-cdz*b.v*0.9,fade:3,grow:0})}
  sun.target.position.set(b.x,gy,z);sun.position.set(b.x+SUN.x*150,gy+SUN.y*150,z+SUN.z*150);
  sky.position.copy(camera.position);ranges.position.set(camera.position.x,camera.position.y-260,camera.position.z);
  renderer.render(scene,camera)}
requestAnimationFrame(frame);
})();
